import sqlalchemy as sa

from app.extensions import db
from app.models.run import RunGoal


def get_run_goal(training_id: int, run_index: int) -> RunGoal | None:
    return db.session.scalar(
        sa.select(RunGoal).where(
            RunGoal.training_id == training_id,
            RunGoal.run_index == run_index,
        )
    )


def list_run_goals(training_id: int) -> list[RunGoal]:
    return list(
        db.session.scalars(
            sa.select(RunGoal)
            .where(RunGoal.training_id == training_id)
            .order_by(RunGoal.run_index)
        ).all()
    )


def seconds_to_tenths(seconds: int | None) -> int | None:
    return seconds * 10 if seconds is not None else None
