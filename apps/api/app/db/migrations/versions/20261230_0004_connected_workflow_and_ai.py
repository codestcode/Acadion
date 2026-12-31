"""Add majors, professor_majors, assignment history, portal extensions, messaging threads/attachments, and AI tables.

Revision ID: 20261230_0004
Revises: 20261226_0003
Create Date: 2026-12-30 23:05:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "20261230_0004"
down_revision: str | None = "20261226_0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    # 1. Majors & Professor-Major M2M
    if "majors" not in existing_tables:
        op.create_table(
            "majors",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("code", sa.String(32), nullable=False, unique=True),
            sa.Column("name_en", sa.String(160), nullable=False),
            sa.Column("name_ar", sa.String(160), nullable=False),
            sa.Column("description_en", sa.Text(), nullable=True),
            sa.Column("description_ar", sa.Text(), nullable=True),
            sa.Column("uci_course_code", sa.Integer(), nullable=True, unique=True),
            sa.Column("is_archived", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("created_by", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_majors_code", "majors", ["code"], unique=True)
        op.create_index("ix_majors_uci_course_code", "majors", ["uci_course_code"])

    if "professor_majors" not in existing_tables:
        op.create_table(
            "professor_majors",
            sa.Column("professor_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
            sa.Column("major_id", sa.String(36), sa.ForeignKey("majors.id", ondelete="CASCADE"), primary_key=True),
            sa.Column("assigned_by", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )

    # 2. Student major_id & Prediction limited_reliability
    student_cols = {c["name"] for c in inspector.get_columns("students")}
    if "major_id" not in student_cols:
        with op.batch_alter_table("students") as batch_op:
            batch_op.add_column(sa.Column("major_id", sa.String(36), nullable=True))
            batch_op.create_index("ix_students_major_id", ["major_id"])

    pred_cols = {c["name"] for c in inspector.get_columns("predictions")}
    if "limited_reliability" not in pred_cols:
        with op.batch_alter_table("predictions") as batch_op:
            batch_op.add_column(
                sa.Column("limited_reliability", sa.Boolean(), nullable=False, server_default=sa.text("false"))
            )
    if "reliability_reason" not in pred_cols:
        with op.batch_alter_table("predictions") as batch_op:
            batch_op.add_column(sa.Column("reliability_reason", sa.String(255), nullable=True))

    # 3. Assignment history
    if "student_assignment_history" not in existing_tables:
        op.create_table(
            "student_assignment_history",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("student_id", sa.String(36), sa.ForeignKey("students.id", ondelete="CASCADE"), nullable=False),
            sa.Column("from_advisor_id", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("to_advisor_id", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("changed_by", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("reason", sa.String(255), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_student_assignment_history_student_id", "student_assignment_history", ["student_id"])

    # 4. Connected Professor & Student Portal tables
    if "advisor_availability_slots" not in existing_tables:
        op.create_table(
            "advisor_availability_slots",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("advisor_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("location", sa.String(160), nullable=True),
            sa.Column("is_booked", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("booked_meeting_id", sa.String(36), sa.ForeignKey("meetings.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_advisor_slots_advisor_starts", "advisor_availability_slots", ["advisor_id", "starts_at"])

    if "major_resources" not in existing_tables:
        op.create_table(
            "major_resources",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("major_id", sa.String(36), sa.ForeignKey("majors.id", ondelete="CASCADE"), nullable=True),
            sa.Column("title_en", sa.String(180), nullable=False),
            sa.Column("title_ar", sa.String(180), nullable=False),
            sa.Column("description_en", sa.Text(), nullable=True),
            sa.Column("description_ar", sa.Text(), nullable=True),
            sa.Column("url", sa.String(500), nullable=True),
            sa.Column("resource_type", sa.String(32), nullable=False, server_default="guide"),
            sa.Column("created_by", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_major_resources_major_id", "major_resources", ["major_id"])

    if "announcements" not in existing_tables:
        op.create_table(
            "announcements",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("author_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("major_id", sa.String(36), sa.ForeignKey("majors.id", ondelete="SET NULL"), nullable=True),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_announcements_author_id", "announcements", ["author_id"])

    if "student_goals" not in existing_tables:
        op.create_table(
            "student_goals",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("student_id", sa.String(36), sa.ForeignKey("students.id", ondelete="CASCADE"), nullable=False),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("target_date", sa.Date(), nullable=True),
            sa.Column("progress", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("status", sa.String(20), nullable=False, server_default="active"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_student_goals_student_id", "student_goals", ["student_id"])

    if "task_submissions" not in existing_tables:
        op.create_table(
            "task_submissions",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("task_id", sa.String(36), sa.ForeignKey("student_tasks.id", ondelete="CASCADE"), nullable=False),
            sa.Column("student_id", sa.String(36), sa.ForeignKey("students.id", ondelete="CASCADE"), nullable=False),
            sa.Column("note", sa.Text(), nullable=True),
            sa.Column("original_filename", sa.String(255), nullable=True),
            sa.Column("stored_path", sa.String(500), nullable=True),
            sa.Column("content_type", sa.String(120), nullable=True),
            sa.Column("size_bytes", sa.Integer(), nullable=True),
            sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_task_submissions_task_id", "task_submissions", ["task_id"])

    if "help_requests" not in existing_tables:
        op.create_table(
            "help_requests",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("student_id", sa.String(36), sa.ForeignKey("students.id", ondelete="CASCADE"), nullable=False),
            sa.Column("advisor_id", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("category", sa.String(24), nullable=False),
            sa.Column("message", sa.Text(), nullable=False),
            sa.Column("status", sa.String(20), nullable=False, server_default="open"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
            sa.CheckConstraint("category IN ('academic', 'financial', 'personal')", name="ck_help_requests_category"),
            sa.CheckConstraint("status IN ('open', 'acknowledged', 'resolved')", name="ck_help_requests_status"),
        )
        op.create_index("ix_help_requests_student_id", "help_requests", ["student_id"])
        op.create_index("ix_help_requests_advisor_id", "help_requests", ["advisor_id"])

    # 5. Unified Messaging Threads & Attachments
    if "message_threads" not in existing_tables:
        op.create_table(
            "message_threads",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("thread_type", sa.String(32), nullable=False),
            sa.Column("student_id", sa.String(36), sa.ForeignKey("students.id", ondelete="CASCADE"), nullable=True),
            sa.Column("participant_a_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("participant_b_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("subject", sa.String(200), nullable=True),
            sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint("thread_type IN ('professor_student', 'admin_professor')", name="ck_message_threads_type"),
        )
        op.create_index("ix_message_threads_student_id", "message_threads", ["student_id"])
        op.create_index("ix_message_threads_participant_a", "message_threads", ["participant_a_id"])
        op.create_index("ix_message_threads_participant_b", "message_threads", ["participant_b_id"])
        op.create_index("ix_message_threads_last_msg", "message_threads", ["last_message_at"])

    if "portal_messages" not in existing_tables:
        op.create_table(
            "portal_messages",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("thread_id", sa.String(36), sa.ForeignKey("message_threads.id", ondelete="CASCADE"), nullable=True),
            sa.Column("student_id", sa.String(36), sa.ForeignKey("students.id", ondelete="CASCADE"), nullable=True),
            sa.Column("sender_id", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("recipient_id", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_portal_messages_student_id", "portal_messages", ["student_id"])
        op.create_index("ix_portal_messages_recipient_id", "portal_messages", ["recipient_id"])
        op.create_index("ix_portal_messages_thread_id", "portal_messages", ["thread_id"])
    else:
        msg_cols = {c["name"]: c for c in inspector.get_columns("portal_messages")}
        needs_thread = "thread_id" not in msg_cols
        needs_read_at = "read_at" not in msg_cols
        needs_nullable_student = not msg_cols.get("student_id", {}).get("nullable", True)
        if needs_thread or needs_read_at or needs_nullable_student:
            with op.batch_alter_table("portal_messages") as batch_op:
                if needs_thread:
                    batch_op.add_column(sa.Column("thread_id", sa.String(36), nullable=True))
                    batch_op.create_index("ix_portal_messages_thread_id", ["thread_id"])
                if needs_read_at:
                    batch_op.add_column(sa.Column("read_at", sa.DateTime(timezone=True), nullable=True))
                if needs_nullable_student:
                    batch_op.alter_column("student_id", existing_type=sa.String(36), nullable=True)

    if "message_attachments" not in existing_tables:
        op.create_table(
            "message_attachments",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("message_id", sa.String(36), sa.ForeignKey("portal_messages.id", ondelete="CASCADE"), nullable=False),
            sa.Column("original_filename", sa.String(255), nullable=False),
            sa.Column("stored_filename", sa.String(255), nullable=False),
            sa.Column("content_type", sa.String(120), nullable=False),
            sa.Column("size_bytes", sa.Integer(), nullable=False),
            sa.Column("uploaded_by", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_message_attachments_message_id", "message_attachments", ["message_id"])

    # 6. AI Assistant tables
    if "ai_generations" not in existing_tables:
        op.create_table(
            "ai_generations",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("student_id", sa.String(36), sa.ForeignKey("students.id", ondelete="CASCADE"), nullable=True),
            sa.Column("created_by", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("generation_type", sa.String(40), nullable=False),
            sa.Column("provider", sa.String(32), nullable=False),
            sa.Column("model_used", sa.String(100), nullable=False),
            sa.Column("language", sa.String(8), nullable=False, server_default="en"),
            sa.Column("draft_content", sa.Text(), nullable=False),
            sa.Column("edited_content", sa.Text(), nullable=True),
            sa.Column("status", sa.String(20), nullable=False, server_default="draft"),
            sa.Column("approved_by", sa.String(36), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
            sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint(
                "generation_type IN ('advisor_report', 'student_report', 'outreach_message', 'support_plan')",
                name="ck_ai_generations_type",
            ),
            sa.CheckConstraint("status IN ('draft', 'approved', 'sent')", name="ck_ai_generations_status"),
        )
        op.create_index("ix_ai_generations_student_id", "ai_generations", ["student_id"])

    if "ai_chat_messages" not in existing_tables:
        op.create_table(
            "ai_chat_messages",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("student_id", sa.String(36), sa.ForeignKey("students.id", ondelete="CASCADE"), nullable=True),
            sa.Column("role", sa.String(16), nullable=False),
            sa.Column("content", sa.Text(), nullable=False),
            sa.Column("provider", sa.String(32), nullable=True),
            sa.Column("crisis_flagged", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_ai_chat_messages_user_id", "ai_chat_messages", ["user_id"])


def downgrade() -> None:
    # Data-safe: drop only newly added tables/columns if explicitly rolled back
    for table in (
        "ai_chat_messages",
        "ai_generations",
        "message_attachments",
        "message_threads",
        "help_requests",
        "task_submissions",
        "student_goals",
        "announcements",
        "major_resources",
        "advisor_availability_slots",
        "student_assignment_history",
        "professor_majors",
        "majors",
    ):
        op.drop_table(table)
