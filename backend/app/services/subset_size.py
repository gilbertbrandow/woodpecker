import sqlalchemy as sa

from app.extensions import db
from app.models.subset import Subset, SubsetTrainingItem


def training_puzzle_count(subset: Subset) -> int:
    if subset.locked_at is None:
        return subset.puzzle_count or 0
    held: int = db.session.execute(
        sa.select(sa.func.count()).where(SubsetTrainingItem.subset_id == subset.id)
    ).scalar_one()
    return held
