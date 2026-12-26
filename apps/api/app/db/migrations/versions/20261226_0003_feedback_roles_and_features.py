"""Add student email, advisor assignment, student-account linking, 2FA, and feedback/portal tables.

Revision ID: 20261226_0003
Revises: 20261226_0002
Create Date: 2026-12-26 09:10:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "20261226_0003"
down_revision: str | None = "20261226_0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json_type() -> sa.JSON:
    return sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    json_col = _json_type()
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())
    user_cols = {c["name"] for c in inspector.get_columns("users")}
    student_cols = {c["name"] for c in inspector.get_columns("students")}

    # Users additions (idempotent for Postgres & SQLite)
    if "student_id" not in user_cols:
        op.add_column("users", sa.Column("student_id", sa.String(36), nullable=True))
    if "avatar_url" not in user_cols:
        op.add_column("users", sa.Column("avatar_url", sa.String(500), nullable=True))
    if "office_hours" not in user_cols:
        op.add_column("users", sa.Column("office_hours", sa.String(255), nullable=True))
    if "email_signature" not in user_cols:
        op.add_column("users", sa.Column("email_signature", sa.Text(), nullable=True))
    if "message_templates" not in user_cols:
        op.add_column("users", sa.Column("message_templates", json_col, nullable=True))
    if "notification_prefs" not in user_cols:
        op.add_column("users", sa.Column("notification_prefs", json_col, nullable=True))
    if "totp_secret" not in user_cols:
        op.add_column("users", sa.Column("totp_secret", sa.String(64), nullable=True))
    if "totp_enabled" not in user_cols:
        op.add_column(
            "users",
            sa.Column("totp_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        )
    user_indexes = {idx["name"] for idx in inspector.get_indexes("users")}
    if "ux_users_student_id" not in user_indexes:
        op.create_index("ux_users_student_id", "users", ["student_id"], unique=True)

    # Students additions (email + direct advisor assignment)
    if "email" not in student_cols:
        op.add_column("students", sa.Column("email", sa.String(255), nullable=True))
    if "advisor_id" not in student_cols:
        op.add_column("students", sa.Column("advisor_id", sa.String(36), nullable=True))
    student_indexes = {idx["name"] for idx in inspector.get_indexes("students")}
    if "ix_students_advisor_id" not in student_indexes:
        op.create_index("ix_students_advisor_id", "students", ["advisor_id"])

    # email_logs
    if "email_logs" not in existing_tables:
        op.create_table(
            "email_logs",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column(
                "student_id",
                sa.String(36),
                sa.ForeignKey("students.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("recipient_email", sa.String(255), nullable=False),
            sa.Column("recipient_role", sa.String(20), nullable=False),
            sa.Column("subject", sa.String(255), nullable=False),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column("pdf_type", sa.String(20), nullable=False),
            sa.Column("status", sa.String(20), nullable=False, server_default="dry_run"),
            sa.Column("error_message", sa.Text(), nullable=True),
            sa.Column(
                "sent_by",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_email_logs_student_id", "email_logs", ["student_id"])
        op.create_index("ix_email_logs_sent_by", "email_logs", ["sent_by"])

    # student_tasks
    if "student_tasks" not in existing_tables:
        op.create_table(
            "student_tasks",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column(
                "student_id",
                sa.String(36),
                sa.ForeignKey("students.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "created_by",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("title", sa.String(200), nullable=False),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("category", sa.String(40), nullable=False, server_default="academic"),
            sa.Column("due_date", sa.Date(), nullable=True),
            sa.Column("completed", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_student_tasks_student_id", "student_tasks", ["student_id"])

    # meetings
    if "meetings" not in existing_tables:
        op.create_table(
            "meetings",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column(
                "student_id",
                sa.String(36),
                sa.ForeignKey("students.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "advisor_id",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("scheduled_for", sa.DateTime(timezone=True), nullable=False),
            sa.Column("duration_minutes", sa.Integer(), nullable=False, server_default="30"),
            sa.Column("topic", sa.String(200), nullable=False),
            sa.Column("status", sa.String(20), nullable=False, server_default="requested"),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column(
                "created_by",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_meetings_student_id", "meetings", ["student_id"])
        op.create_index("ix_meetings_advisor_id", "meetings", ["advisor_id"])

    # portal_messages (avoids collision with pre-existing Supabase 'messages' table)
    if "portal_messages" not in existing_tables:
        op.create_table(
            "portal_messages",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column(
                "student_id",
                sa.String(36),
                sa.ForeignKey("students.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "sender_id",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column(
                "recipient_id",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_portal_messages_student_id", "portal_messages", ["student_id"])
        op.create_index("ix_portal_messages_recipient_id", "portal_messages", ["recipient_id"])

    # academic_checkins (attendance & midterms, strictly separate from ML predictions)
    if "academic_checkins" not in existing_tables:
        op.create_table(
            "academic_checkins",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column(
                "student_id",
                sa.String(36),
                sa.ForeignKey("students.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("course_label", sa.String(120), nullable=False),
            sa.Column("attendance_rate", sa.Float(), nullable=False),
            sa.Column("midterm_score", sa.Float(), nullable=False),
            sa.Column("warning_level", sa.String(20), nullable=False, server_default="none"),
            sa.Column("warning_reasons", json_col, nullable=False),
            sa.Column(
                "recorded_by",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_academic_checkins_student_id", "academic_checkins", ["student_id"])

    # wellbeing_checkins (private unless student explicitly opts in)
    if "wellbeing_checkins" not in existing_tables:
        op.create_table(
            "wellbeing_checkins",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column(
                "student_id",
                sa.String(36),
                sa.ForeignKey("students.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("mood_score", sa.Integer(), nullable=False),
            sa.Column("stress_level", sa.Integer(), nullable=False),
            sa.Column("note", sa.Text(), nullable=True),
            sa.Column(
                "shared_with_advisor", sa.Boolean(), nullable=False, server_default=sa.false()
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_wellbeing_checkins_student_id", "wellbeing_checkins", ["student_id"])

    # course_help_requests (anonymous to professors)
    if "course_help_requests" not in existing_tables:
        op.create_table(
            "course_help_requests",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column(
                "cohort_id",
                sa.String(36),
                sa.ForeignKey("cohorts.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("course_code", sa.Integer(), nullable=False),
            sa.Column("topic", sa.String(160), nullable=False),
            sa.Column("details", sa.Text(), nullable=False),
            sa.Column("student_hash", sa.String(64), nullable=False),
            sa.Column("status", sa.String(20), nullable=False, server_default="open"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index(
            "ix_course_help_cohort_course", "course_help_requests", ["cohort_id", "course_code"]
        )

    # notifications
    if "notifications" not in existing_tables:
        op.create_table(
            "notifications",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column(
                "user_id",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("title", sa.String(160), nullable=False),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column("kind", sa.String(32), nullable=False, server_default="info"),
            sa.Column("link", sa.String(255), nullable=True),
            sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_notifications_user_read", "notifications", ["user_id", "is_read"])

    # system_settings
    if "system_settings" not in existing_tables:
        op.create_table(
            "system_settings",
            sa.Column("key", sa.String(80), primary_key=True),
            sa.Column("value", json_col, nullable=False),
            sa.Column(
                "updated_by",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )


def downgrade() -> None:
    op.drop_table("system_settings")
    op.drop_index("ix_notifications_user_read", table_name="notifications")
    op.drop_table("notifications")
    op.drop_index("ix_course_help_cohort_course", table_name="course_help_requests")
    op.drop_table("course_help_requests")
    op.drop_index("ix_wellbeing_checkins_student_id", table_name="wellbeing_checkins")
    op.drop_table("wellbeing_checkins")
    op.drop_index("ix_academic_checkins_student_id", table_name="academic_checkins")
    op.drop_table("academic_checkins")
    op.drop_index("ix_portal_messages_recipient_id", table_name="portal_messages")
    op.drop_index("ix_portal_messages_student_id", table_name="portal_messages")
    op.drop_table("portal_messages")
    op.drop_index("ix_meetings_advisor_id", table_name="meetings")
    op.drop_index("ix_meetings_student_id", table_name="meetings")
    op.drop_table("meetings")
    op.drop_index("ix_student_tasks_student_id", table_name="student_tasks")
    op.drop_table("student_tasks")
    op.drop_index("ix_email_logs_sent_by", table_name="email_logs")
    op.drop_index("ix_email_logs_student_id", table_name="email_logs")
    op.drop_table("email_logs")

    op.drop_index("ix_students_advisor_id", table_name="students")
    op.drop_column("students", "advisor_id")
    op.drop_column("students", "email")

    op.drop_index("ux_users_student_id", table_name="users")
    op.drop_column("users", "totp_enabled")
    op.drop_column("users", "totp_secret")
    op.drop_column("users", "notification_prefs")
    op.drop_column("users", "message_templates")
    op.drop_column("users", "email_signature")
    op.drop_column("users", "office_hours")
    op.drop_column("users", "avatar_url")
    op.drop_column("users", "student_id")
