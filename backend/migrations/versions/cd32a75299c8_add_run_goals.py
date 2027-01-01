"""add run goals and copy existing run targets into it

Revision ID: cd32a75299c8
Revises: b509a1c2d3e4
Create Date: 2027-01-01 22:20:19.116779

"""
import sqlalchemy as sa
from alembic import op

revision = "cd32a75299c8"
down_revision = "b509a1c2d3e4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "run_goals",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("training_id", sa.Integer(), nullable=False),
        sa.Column("run_index", sa.Integer(), nullable=False),
        sa.Column("target_accuracy", sa.Float(), nullable=True),
        sa.Column("target_min_solve_seconds", sa.Integer(), nullable=True),
        sa.Column("target_max_solve_seconds", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["training_id"], ["trainings.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("training_id", "run_index", name="uq_run_goals_training_run_index"),
    )
    op.execute(
        sa.text(
            """
            INSERT INTO run_goals (training_id, run_index, target_accuracy, target_min_solve_seconds, target_max_solve_seconds)
            SELECT training_id, run_index, target_accuracy, target_min_solve_seconds, target_max_solve_seconds
            FROM (
                SELECT DISTINCT ON (training_id, run_index)
                    training_id, run_index, target_accuracy, target_min_solve_seconds, target_max_solve_seconds
                FROM runs
                ORDER BY training_id, run_index, id DESC
            ) AS latest
            WHERE target_accuracy IS NOT NULL
               OR target_min_solve_seconds IS NOT NULL
               OR target_max_solve_seconds IS NOT NULL
            """
        )
    )


def downgrade() -> None:
    op.execute(
        sa.text(
            """
            UPDATE runs
            SET target_accuracy = g.target_accuracy,
                target_min_solve_seconds = g.target_min_solve_seconds,
                target_max_solve_seconds = g.target_max_solve_seconds
            FROM run_goals AS g
            WHERE g.training_id = runs.training_id
              AND g.run_index = runs.run_index
              AND runs.id = (
                  SELECT max(r.id) FROM runs AS r
                  WHERE r.training_id = runs.training_id AND r.run_index = runs.run_index
              )
            """
        )
    )
    op.drop_table("run_goals")
