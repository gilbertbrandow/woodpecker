import os

revision = "rehearsal0broken"
down_revision = os.environ["REHEARSAL_DOWN_REVISION"]
branch_labels = None
depends_on = None


def upgrade() -> None:
    raise RuntimeError("deliberately broken migration for the deploy rehearsal")


def downgrade() -> None:
    pass
