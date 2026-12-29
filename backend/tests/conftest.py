import os
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path

import pytest
import sqlalchemy as sa
from alembic import command
from alembic.config import Config
from flask import Flask
from flask.testing import FlaskClient
from sqlalchemy.orm import Session, scoped_session
from testcontainers.community.postgres import PostgresContainer
from testcontainers.core.config import testcontainers_config

DOCKER_SOCKET_INSIDE_DOCKER = "/var/run/docker.sock"
DOCKER_SOCKET_OVERRIDE_ENV = "TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE"
POSTGRES_IMAGE = "postgres:16@sha256:8c56a5f8982cf54400049fdfa1887ac6c3894f9a3c2e1c96646a69a7b9751084"
POSTGRES_WITHOUT_DURABILITY = "postgres -c fsync=off -c synchronous_commit=off -c full_page_writes=off"

_TEST_ENV = {
    "FLASK_ENV": "test",
    "SECRET_KEY": "test-secret-key",
    "LICHESS_CLIENT_ID": "test",
    "LICHESS_REDIRECT_URI": "http://localhost/callback",
    "MAX_USERS": "0",
}
_UNSET_ENV = ("SENTRY_DSN", "APP_ORIGIN", "DEV_LOGIN_ENABLED", "LICHESS_TOKEN", "SESSION_COOKIE_SECURE")
_ALEMBIC_INI = Path(__file__).resolve().parents[1] / "migrations" / "alembic.ini"


@pytest.fixture(scope="session")
def postgres_url() -> Iterator[str]:
    testcontainers_config.ryuk_docker_socket = os.environ.get(
        DOCKER_SOCKET_OVERRIDE_ENV, DOCKER_SOCKET_INSIDE_DOCKER
    )
    container = PostgresContainer(POSTGRES_IMAGE, driver="psycopg").with_command(POSTGRES_WITHOUT_DURABILITY)
    with container as postgres:
        yield postgres.get_connection_url()


@pytest.fixture(scope="session")
def app(postgres_url: str) -> Flask:
    for name in _UNSET_ENV:
        os.environ.pop(name, None)
    os.environ.update(_TEST_ENV)
    os.environ["DATABASE_URL"] = postgres_url
    from app import create_app

    flask_app = create_app()
    flask_app.config["TESTING"] = True
    return flask_app


@pytest.fixture(scope="session")
def _db_schema(app: Flask) -> Iterator[None]:
    command.upgrade(Config(_ALEMBIC_INI), "head")
    yield
    _assert_no_rows_left(app)


def _data_tables() -> list[str]:
    from app.extensions import Base

    return [table.name for table in Base.metadata.sorted_tables]


def _assert_no_rows_left(app: Flask) -> None:
    from app.extensions import db as _db

    with _db.engine.connect() as connection:
        leftovers = [
            table
            for table in _data_tables()
            if connection.execute(sa.text(f'SELECT EXISTS (SELECT 1 FROM "{table}")')).scalar()
        ]
    assert not leftovers, f"Tests left committed rows behind in: {', '.join(leftovers)}"


def _truncate_data_tables() -> None:
    from app.extensions import db as _db

    tables = ", ".join(f'"{table}"' for table in _data_tables())
    with _db.engine.begin() as connection:
        connection.execute(sa.text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))


@pytest.fixture()
def _rolled_back_db(app: Flask, _db_schema: None) -> Iterator[None]:
    from app.extensions import db as _db

    session_factory = _db.session.session_factory
    original_session_options = dict(session_factory.kw)
    connection = _db.engine.connect()
    outer_transaction = connection.begin()
    session_factory.configure(bind=connection, join_transaction_mode="create_savepoint")
    try:
        yield
    finally:
        session_factory.kw = original_session_options
        outer_transaction.rollback()
        connection.close()


@pytest.fixture()
def client(app: Flask, _rolled_back_db: None) -> FlaskClient:
    return app.test_client()


@pytest.fixture()
def db_session(app: Flask, _rolled_back_db: None) -> Iterator[scoped_session[Session]]:
    from app.extensions import db as _db

    with app.app_context():
        yield _db.session


@pytest.fixture()
def committed_db_session(app: Flask, _db_schema: None) -> Iterator[scoped_session[Session]]:
    from app.extensions import db as _db

    try:
        with app.app_context():
            yield _db.session
    finally:
        _truncate_data_tables()


def _seed_world(session) -> dict[str, object]:  # type: ignore[misc]
    from app.models.game import SourceGame
    from app.models.lichess_tactic import LichessTactic
    from app.models.run import Run, RunTrainingItem, TrainingAttempt
    from app.models.schedule import Schedule
    from app.models.source_import_run import (
        SourceImportOperation,
        SourceImportRun,
        SourceImportSource,
        SourceImportStatus,
    )
    from app.models.subset import Subset, SubsetTrainingItem
    from app.models.training import Training
    from app.models.training_item import TrainingItem, TrainingItemSource
    from app.models.user import User

    PUZZLE_ID = "test_spec17_001"
    PUZZLE_FEN = "4k3/1Q5R/8/8/3K4/8/8/R7 b - - 0 1"
    PUZZLE_SOLUTION = "e8d8 a1a8"
    CHECKMATE_ALT = "h7h8"

    source_run = SourceImportRun(
        source=SourceImportSource.LICHESS_TACTICS,
        operation=SourceImportOperation.LICHESS_TACTICS_IMPORT,
        status=SourceImportStatus.SUCCEEDED,
        started_at=datetime.now(UTC),
        finished_at=datetime.now(UTC),
    )
    session.add(source_run)
    session.flush()

    game = SourceGame(white="?", black="?", moves="e2e4", source_import_run_id=source_run.id)
    session.add(game)
    session.flush()

    training_item = TrainingItem(
        source_type=TrainingItemSource.LICHESS_TACTIC,
        source_import_run_id=source_run.id,
    )
    session.add(training_item)
    session.flush()

    tactic = LichessTactic(
        training_item_id=training_item.id,
        puzzle_id=PUZZLE_ID,
        fen=PUZZLE_FEN,
        moves=PUZZLE_SOLUTION,
        rating=1500,
        rating_deviation=100,
        popularity=90,
        nb_plays=100,
        game_id=game.id,
    )
    session.add(tactic)
    session.flush()

    user = User(
        lichess_username=f"testuser_{tactic.id}",
        display_name=f"testuser_{tactic.id}",
        created_at=datetime.now(UTC),
    )
    session.add(user)
    session.flush()

    subset = Subset(
        user_id=user.id,
        name="Test subset",
        puzzle_count=1,
        locked_at=datetime.now(UTC),
        locked_puzzle_count=1,
    )
    session.add(subset)
    session.flush()

    session.add(SubsetTrainingItem(subset_id=subset.id, training_item_id=training_item.id, position=0))
    session.flush()

    schedule_config: dict[str, object] = {
        "runs": [{"target_hours": 168, "break_after_hours": 0}],
        "puzzle_order": "fixed",
        "failed_repetition": {"mode": "queue", "max_repeats": 1},
    }
    schedule = Schedule(
        user_id=user.id,
        subset_id=subset.id,
        name="Test schedule",
        config=schedule_config,
        locked_at=datetime.now(UTC),
    )
    session.add(schedule)
    session.flush()

    participation = Training(
        user_id=user.id,
        schedule_id=schedule.id,
        started_at=datetime.now(UTC),
    )
    session.add(participation)
    session.flush()

    run = Run(
        training_id=participation.id,
        run_index=0,
        started_at=datetime.now(UTC),
    )
    session.add(run)
    session.flush()

    run_training_item = RunTrainingItem(run_id=run.id, position=0, training_item_id=training_item.id)
    session.add(run_training_item)
    session.flush()

    attempt = TrainingAttempt(
        run_training_item_id=run_training_item.id,
        try_number=1,
        status="in_progress",
        started_at=datetime.now(UTC),
        moves=[],
    )
    session.add(attempt)
    session.flush()

    return {
        "user_id": user.id,
        "run_id": run.id,
        "run_puzzle_id": run_training_item.id,
        "attempt_id": attempt.id,
        "puzzle_fen": PUZZLE_FEN,
        "puzzle_solution": PUZZLE_SOLUTION,
        "solution_player_move": "a1a8",
        "checkmate_alt_move": CHECKMATE_ALT,
    }
