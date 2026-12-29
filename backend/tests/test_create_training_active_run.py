from datetime import UTC, datetime

import pytest
import sqlalchemy as sa
from flask.testing import FlaskClient

from tests.conftest import _seed_world  # type: ignore[import]


def _second_locked_schedule(session, run_id: object) -> int:  # type: ignore[no-untyped-def]
    from app.models.run import Run
    from app.models.schedule import Schedule
    from app.models.training import Training

    run = session.get(Run, run_id)
    training = session.get(Training, run.training_id)
    first = session.get(Schedule, training.schedule_id)
    schedule = Schedule(
        user_id=training.user_id,
        subset_id=first.subset_id,
        name="Second schedule",
        config=first.config,
        locked_at=datetime.now(UTC),
    )
    session.add(schedule)
    session.flush()
    return schedule.id


def _training_count(session, user_id: object) -> int:  # type: ignore[no-untyped-def]
    from app.models.training import Training

    return session.scalar(sa.select(sa.func.count()).select_from(Training).where(Training.user_id == user_id))


@pytest.mark.integration
class TestCreateTrainingWithActiveRun:
    def test_refused_and_nothing_created_while_a_run_is_active_elsewhere(
        self, client: FlaskClient, db_session
    ) -> None:
        world = _seed_world(db_session)
        schedule_id = _second_locked_schedule(db_session, world["run_id"])
        before = _training_count(db_session, world["user_id"])

        with client.session_transaction() as sess:
            sess["user_id"] = world["user_id"]

        resp = client.post("/training", json={"scheduleId": schedule_id})

        assert resp.status_code == 409
        body = resp.get_json()
        assert body["title"] == "Active run elsewhere"
        assert '"Test schedule"' in body["detail"]
        assert _training_count(db_session, world["user_id"]) == before

    def test_allowed_once_the_active_run_is_aborted(
        self, client: FlaskClient, db_session
    ) -> None:
        from app.models.run import Run

        world = _seed_world(db_session)
        schedule_id = _second_locked_schedule(db_session, world["run_id"])
        db_session.get(Run, world["run_id"]).aborted_at = datetime.now(UTC)
        db_session.flush()

        with client.session_transaction() as sess:
            sess["user_id"] = world["user_id"]

        resp = client.post("/training", json={"scheduleId": schedule_id})

        assert resp.status_code == 201
