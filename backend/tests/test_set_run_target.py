from typing import cast

import pytest

from app.exceptions import ValidationError
from tests.conftest import _seed_world  # type: ignore[import]


def _get_training_id(db_session, run_id: int) -> int:
    from app.models.run import Run
    run = db_session.get(Run, run_id)
    assert run is not None
    return run.training_id


def test_set_run_target_max_only(db_session) -> None:  # type: ignore[misc]
    world = _seed_world(db_session)
    from app.services import training as svc

    run = svc.set_run_target(
        _get_training_id(db_session, cast(int, world["run_id"])),
        cast(int, world["user_id"]),
        0,
        None,
        None,
        30,
    )
    assert run.target_max_solve_seconds == 30
    assert run.target_min_solve_seconds is None


def test_set_run_target_min_and_max(db_session) -> None:  # type: ignore[misc]
    world = _seed_world(db_session)
    from app.services import training as svc

    run = svc.set_run_target(
        _get_training_id(db_session, cast(int, world["run_id"])),
        cast(int, world["user_id"]),
        0,
        None,
        10,
        30,
    )
    assert run.target_min_solve_seconds == 10
    assert run.target_max_solve_seconds == 30


def test_set_run_target_max_too_small(db_session) -> None:  # type: ignore[misc]
    world = _seed_world(db_session)
    from app.services import training as svc

    with pytest.raises(ValidationError):
        svc.set_run_target(
            _get_training_id(db_session, cast(int, world["run_id"])),
            cast(int, world["user_id"]),
            0,
            None,
            None,
            0,
        )


def test_set_run_target_min_without_max(db_session) -> None:  # type: ignore[misc]
    world = _seed_world(db_session)
    from app.services import training as svc

    with pytest.raises(ValidationError, match="minimum solve time requires a maximum"):
        svc.set_run_target(
            _get_training_id(db_session, cast(int, world["run_id"])),
            cast(int, world["user_id"]),
            0,
            None,
            10,
            None,
        )


def test_set_run_target_min_too_small(db_session) -> None:  # type: ignore[misc]
    world = _seed_world(db_session)
    from app.services import training as svc

    with pytest.raises(ValidationError, match="minimum solve time must be at least"):
        svc.set_run_target(
            _get_training_id(db_session, cast(int, world["run_id"])),
            cast(int, world["user_id"]),
            0,
            None,
            0,
            30,
        )


def test_set_run_target_min_equals_max(db_session) -> None:  # type: ignore[misc]
    world = _seed_world(db_session)
    from app.services import training as svc

    with pytest.raises(ValidationError, match="minimum solve time must be less than"):
        svc.set_run_target(
            _get_training_id(db_session, cast(int, world["run_id"])),
            cast(int, world["user_id"]),
            0,
            None,
            30,
            30,
        )


def test_set_run_target_min_greater_than_max(db_session) -> None:  # type: ignore[misc]
    world = _seed_world(db_session)
    from app.services import training as svc

    with pytest.raises(ValidationError, match="minimum solve time must be less than"):
        svc.set_run_target(
            _get_training_id(db_session, cast(int, world["run_id"])),
            cast(int, world["user_id"]),
            0,
            None,
            60,
            30,
        )


def _three_run_world(db_session) -> tuple[int, int, int]:  # type: ignore[misc]
    from app.models.run import Run
    from app.models.schedule import Schedule
    from app.models.training import Training

    world = _seed_world(db_session)
    run = db_session.get(Run, cast(int, world["run_id"]))
    assert run is not None
    training = db_session.get(Training, run.training_id)
    assert training is not None
    schedule = db_session.get(Schedule, training.schedule_id)
    assert schedule is not None
    schedule.config = {
        **schedule.config,
        "runs": [{"target_hours": 168, "break_after_hours": 0} for _ in range(3)],
    }
    db_session.flush()
    return training.id, cast(int, world["user_id"]), run.id


def test_goal_for_a_run_not_started_yet_is_stored(db_session) -> None:  # type: ignore[misc]
    from app.models.run import Run
    from app.services import training as svc

    training_id, user_id, _ = _three_run_world(db_session)

    goal = svc.set_run_target(training_id, user_id, 2, 85.0, 20, 90)

    assert (goal.run_index, goal.target_accuracy, goal.target_min_solve_seconds, goal.target_max_solve_seconds) == (2, 85.0, 20, 90)
    assert db_session.query(Run).filter_by(training_id=training_id, run_index=2).count() == 0


def test_training_lists_goals_for_runs_not_started_yet(db_session) -> None:  # type: ignore[misc]
    from app.models.training import Training
    from app.services import training as svc

    training_id, user_id, _ = _three_run_world(db_session)
    svc.set_run_target(training_id, user_id, 1, 70.0, None, 120)

    training = db_session.get(Training, training_id)
    assert training is not None
    targets = svc.training_full_dict(training)["runTargets"]

    assert targets == [{"runIndex": 1, "targetAccuracy": 70.0, "targetMinSolveSeconds": None, "targetMaxSolveSeconds": 120}]


def test_setting_a_goal_twice_updates_the_same_goal(db_session) -> None:  # type: ignore[misc]
    from app.models.run import RunGoal
    from app.services import training as svc

    training_id, user_id, _ = _three_run_world(db_session)
    svc.set_run_target(training_id, user_id, 1, 70.0, None, 120)
    svc.set_run_target(training_id, user_id, 1, None, None, None)

    goals = db_session.query(RunGoal).filter_by(training_id=training_id, run_index=1).all()
    assert [(g.target_accuracy, g.target_max_solve_seconds) for g in goals] == [(None, None)]


def test_goal_on_the_active_run_is_also_written_to_the_run(db_session) -> None:  # type: ignore[misc]
    from app.models.run import Run
    from app.services import training as svc

    training_id, user_id, run_id = _three_run_world(db_session)
    svc.set_run_target(training_id, user_id, 0, 60.0, 10, 45)

    run = db_session.get(Run, run_id)
    assert run is not None
    assert (run.target_accuracy, run.target_min_solve_seconds, run.target_max_solve_seconds) == (60.0, 10, 45)


def test_starting_a_run_carries_its_planned_goal(db_session) -> None:  # type: ignore[misc]
    from datetime import UTC, datetime

    from app.models.run import Run
    from app.services import run as run_svc
    from app.services import training as svc

    training_id, user_id, run_id = _three_run_world(db_session)
    svc.set_run_target(training_id, user_id, 1, 90.0, 15, 60)
    first = db_session.get(Run, run_id)
    assert first is not None
    first.completed_at = datetime.now(UTC)
    db_session.flush()

    second = run_svc.start_run(training_id, user_id)
    summary = run_svc.run_dict(second)

    assert second.run_index == 1
    assert (second.target_accuracy, second.target_min_solve_seconds, second.target_max_solve_seconds) == (90.0, 15, 60)
    assert (summary["targetAccuracy"], summary["targetMinSolveSeconds"], summary["targetMaxSolveSeconds"]) == (90.0, 15, 60)


def test_goal_for_a_finished_run_is_refused(db_session) -> None:  # type: ignore[misc]
    from datetime import UTC, datetime

    from app.exceptions import ConflictError
    from app.models.run import Run
    from app.services import training as svc

    training_id, user_id, run_id = _three_run_world(db_session)
    run = db_session.get(Run, run_id)
    assert run is not None
    run.completed_at = datetime.now(UTC)
    db_session.flush()

    with pytest.raises(ConflictError, match="run has ended"):
        svc.set_run_target(training_id, user_id, 0, 80.0, None, None)


def test_goal_for_a_run_outside_the_schedule_is_refused(db_session) -> None:  # type: ignore[misc]
    from app.exceptions import NotFoundError
    from app.services import training as svc

    training_id, user_id, _ = _three_run_world(db_session)

    with pytest.raises(NotFoundError, match="no run with that number"):
        svc.set_run_target(training_id, user_id, 3, 80.0, None, None)


def test_goal_on_an_ended_training_is_refused(db_session) -> None:  # type: ignore[misc]
    from datetime import UTC, datetime

    from app.exceptions import ConflictError
    from app.models.training import Training
    from app.services import training as svc

    training_id, user_id, _ = _three_run_world(db_session)
    training = db_session.get(Training, training_id)
    assert training is not None
    training.aborted_at = datetime.now(UTC)
    db_session.flush()

    with pytest.raises(ConflictError, match="training has ended"):
        svc.set_run_target(training_id, user_id, 1, 80.0, None, None)


def test_goal_for_a_slot_retried_after_an_abort_is_stored_and_written_to_the_retry(db_session) -> None:  # type: ignore[misc]
    from datetime import UTC, datetime

    from app.models.run import Run
    from app.services import run as run_svc
    from app.services import training as svc

    training_id, user_id, run_id = _three_run_world(db_session)
    aborted = db_session.get(Run, run_id)
    assert aborted is not None
    aborted.aborted_at = datetime.now(UTC)
    db_session.flush()
    retry = run_svc.start_run(training_id, user_id)

    svc.set_run_target(training_id, user_id, 0, 70.0, None, 50)

    assert retry.run_index == 0
    assert (retry.target_accuracy, retry.target_max_solve_seconds) == (70.0, 50)
    assert (aborted.target_accuracy, aborted.target_max_solve_seconds) == (None, None)


def test_run_detail_reads_the_goal_not_the_run_columns(db_session) -> None:  # type: ignore[misc]
    from app.models.run import Run, RunGoal
    from app.services import run as run_svc

    training_id, _, run_id = _three_run_world(db_session)
    run = db_session.get(Run, run_id)
    assert run is not None
    run.target_accuracy = 10.0
    db_session.add(RunGoal(training_id=training_id, run_index=0, target_accuracy=88.0, target_max_solve_seconds=30))
    db_session.flush()

    summary = run_svc.run_dict(run)

    assert (summary["targetAccuracy"], summary["targetMaxSolveSeconds"]) == (88.0, 30)
