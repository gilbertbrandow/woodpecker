"""add joined_at to waitlist

Revision ID: 4dd9314ac71f
Revises: dac7281fe6ef
Create Date: 2026-12-22 14:35:55.679504

"""
import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision = '4dd9314ac71f'
down_revision = 'dac7281fe6ef'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('waitlist', schema=None) as batch_op:
        batch_op.add_column(sa.Column('joined_at', sa.DateTime(), nullable=True))


def downgrade():
    with op.batch_alter_table('waitlist', schema=None) as batch_op:
        batch_op.drop_column('joined_at')
