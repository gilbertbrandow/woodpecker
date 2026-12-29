import sqlalchemy as sa

from app.exceptions import ConflictError
from app.extensions import db
from app.models.run import Run
from app.models.schedule import Schedule
from app.models.training import Training


def ensure_no_active_run_elsewhere(user_id: int, training_id: int | None = None) -> None:
    query = (
        sa.select(Schedule.name)
        .select_from(Run)
        .join(Training, Run.training_id == Training.id)
        .join(Schedule, Training.schedule_id == Schedule.id)
        .where(
            Training.user_id == user_id,
            Run.completed_at.is_(None),
            Run.aborted_at.is_(None),
        )
        .limit(1)
    )
    if training_id is not None:
        query = query.where(Run.training_id != training_id)
    schedule_name = db.session.scalar(query)
    if schedule_name is not None:
        raise ConflictError(
            "Active run elsewhere",
            f'You have a run in progress in "{schedule_name}". Finish or abort it before starting a new one.',
        )
