"""Add students.full_name and allow admin_student messaging threads.

Revision ID: 20261231_0005
Revises: 20261230_0004
Create Date: 2026-12-31 01:40:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261231_0005"
down_revision: str | None = "20261230_0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    student_cols = {c["name"] for c in inspector.get_columns("students")}

    if "full_name" not in student_cols:
        with op.batch_alter_table("students") as batch_op:
            batch_op.add_column(sa.Column("full_name", sa.String(160), nullable=True))
            batch_op.create_index("ix_students_full_name", ["full_name"])

    if "message_threads" in set(inspector.get_table_names()):
        dialect = bind.dialect.name
        if dialect == "postgresql":
            op.execute("ALTER TABLE message_threads DROP CONSTRAINT IF EXISTS ck_message_threads_type")
            op.execute(
                "ALTER TABLE message_threads ADD CONSTRAINT ck_message_threads_type "
                "CHECK (thread_type IN ('professor_student', 'admin_professor', 'admin_student'))"
            )
        else:
            # SQLite: rebuild check constraint cleanly via batch_alter_table
            with op.batch_alter_table("message_threads", recreate="always") as batch_op:
                batch_op.create_check_constraint(
                    "ck_message_threads_type",
                    "thread_type IN ('professor_student', 'admin_professor', 'admin_student')",
                )


def downgrade() -> None:
    pass
