import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
import sqlalchemy as sa
from alembic import command
from alembic.config import Config

_ALEMBIC_INI = Path(__file__).resolve().parents[1] / "migrations" / "alembic.ini"
BEFORE_RUN_GOALS = "b509a1c2d3e4"
RUN_GOALS = "cd32a75299c8"


@pytest.fixture()
def scratch_engine(postgres_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[sa.Engine]:
    name = f"run_goals_{uuid.uuid4().hex}"
    admin = sa.create_engine(postgres_url, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(sa.text(f'CREATE DATABASE "{name}"'))
    url = sa.make_url(postgres_url).set(database=name)
    monkeypatch.setenv("DATABASE_URL", url.render_as_string(hide_password=False))
    engine = sa.create_engine(url)
    try:
        command.upgrade(Config(_ALEMBIC_INI), BEFORE_RUN_GOALS)
        yield engine
    finally:
        engine.dispose()
        with admin.connect() as connection:
            connection.execute(sa.text(f'DROP DATABASE "{name}" WITH (FORCE)'))
        admin.dispose()


def _seed_training(connection: sa.Connection, suffix: str) -> int:
    user_id = connection.execute(
        sa.text(
            "INSERT INTO users (lichess_username, display_name, created_at) "
            "VALUES (:name, :name, now()) RETURNING id"
        ),
        {"name": f"goals_{suffix}"},
    ).scalar_one()
    subset_id = connection.execute(
        sa.text("INSERT INTO subsets (user_id, name) VALUES (:user_id, 'Subset') RETURNING id"),
        {"user_id": user_id},
    ).scalar_one()
    schedule_id = connection.execute(
        sa.text(
            "INSERT INTO schedules (user_id, subset_id, name) VALUES (:user_id, :subset_id, 'Schedule') RETURNING id"
        ),
        {"user_id": user_id, "subset_id": subset_id},
    ).scalar_one()
    training_id: int = connection.execute(
        sa.text("INSERT INTO trainings (user_id, schedule_id) VALUES (:user_id, :schedule_id) RETURNING id"),
        {"user_id": user_id, "schedule_id": schedule_id},
    ).scalar_one()
    return training_id


def _add_run(
    connection: sa.Connection,
    training_id: int,
    run_index: int,
    accuracy: float | None,
    min_seconds: int | None,
    max_seconds: int | None,
) -> int:
    run_id: int = connection.execute(
        sa.text(
            "INSERT INTO runs (training_id, run_index, target_accuracy, target_min_solve_seconds, "
            "target_max_solve_seconds) VALUES (:training_id, :run_index, :accuracy, :min_seconds, :max_seconds) "
            "RETURNING id"
        ),
        {
            "training_id": training_id,
            "run_index": run_index,
            "accuracy": accuracy,
            "min_seconds": min_seconds,
            "max_seconds": max_seconds,
        },
    ).scalar_one()
    return run_id


def _goals(connection: sa.Connection) -> set[tuple[object, ...]]:
    rows = connection.execute(
        sa.text(
            "SELECT training_id, run_index, target_accuracy, target_min_solve_seconds, target_max_solve_seconds "
            "FROM run_goals"
        )
    ).all()
    return {tuple(row) for row in rows}


def _run_targets(connection: sa.Connection) -> dict[int, tuple[object, ...]]:
    rows = connection.execute(
        sa.text("SELECT id, target_accuracy, target_min_solve_seconds, target_max_solve_seconds FROM runs")
    ).all()
    return {row.id: tuple(row)[1:] for row in rows}


def test_backfill_takes_the_newest_run_per_slot(scratch_engine: sa.Engine) -> None:
    with scratch_engine.begin() as connection:
        training = _seed_training(connection, "several")
        _add_run(connection, training, 0, 50.0, 5, 20)
        _add_run(connection, training, 0, 80.0, 10, 40)
        _add_run(connection, training, 1, 90.0, None, 60)
        _add_run(connection, training, 2, None, None, None)

    command.upgrade(Config(_ALEMBIC_INI), RUN_GOALS)

    with scratch_engine.connect() as connection:
        assert _goals(connection) == {
            (training, 0, 80.0, 10, 40),
            (training, 1, 90.0, None, 60),
        }


def test_backfill_leaves_trainings_without_runs_without_goals(scratch_engine: sa.Engine) -> None:
    with scratch_engine.begin() as connection:
        _seed_training(connection, "no_runs")

    command.upgrade(Config(_ALEMBIC_INI), RUN_GOALS)

    with scratch_engine.connect() as connection:
        assert _goals(connection) == set()


def test_downgrade_copies_goals_back_onto_the_newest_run(scratch_engine: sa.Engine) -> None:
    with scratch_engine.begin() as connection:
        training = _seed_training(connection, "downgrade")
        older = _add_run(connection, training, 0, 50.0, None, 20)
        newest = _add_run(connection, training, 0, 60.0, None, 30)

    command.upgrade(Config(_ALEMBIC_INI), RUN_GOALS)
    with scratch_engine.begin() as connection:
        connection.execute(
            sa.text(
                "INSERT INTO run_goals (training_id, run_index, target_accuracy, target_max_solve_seconds) "
                "VALUES (:training_id, 1, 95.0, 90)"
            ),
            {"training_id": training},
        )
        connection.execute(
            sa.text(
                "UPDATE run_goals SET target_accuracy = 75.0, target_min_solve_seconds = 5, "
                "target_max_solve_seconds = 45 WHERE training_id = :training_id AND run_index = 0"
            ),
            {"training_id": training},
        )

    command.downgrade(Config(_ALEMBIC_INI), BEFORE_RUN_GOALS)

    with scratch_engine.connect() as connection:
        assert _run_targets(connection) == {
            older: (50.0, None, 20),
            newest: (75.0, 5, 45),
        }
        assert not connection.execute(sa.text("SELECT to_regclass('run_goals') IS NOT NULL")).scalar()
