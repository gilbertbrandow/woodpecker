"""backfill null last_login_at with created_at

Revision ID: b509a1c2d3e4
Revises: 4dd9314ac71f
Create Date: 2026-12-23 10:00:00.000000

"""
from alembic import op

revision = "b509a1c2d3e4"
down_revision = "4dd9314ac71f"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("UPDATE users SET last_login_at = created_at WHERE last_login_at IS NULL")


def downgrade() -> None:
    pass
