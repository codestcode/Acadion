"""Initial ACADION schema with all 12 tables, explicit ON DELETE FKs, and indexes.

Revision ID: 20261216_0001
Revises:
Create Date: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "20261216_0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _jsonb() -> sa.JSON:
    return sa.JSON().with_variant(postgresql.JSONB(), "postgresql")


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(120), nullable=False),
        sa.Column("email", sa.String(255), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("role", sa.String(20), nullable=False, server_default="advisor"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("role IN ('admin', 'advisor', 'viewer')", name="ck_users_role"),
    )
    op.create_index("ux_users_email_lower", "users", [sa.text("lower(email)")], unique=True)

    op.create_table(
        "refresh_tokens",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"])

    op.create_table(
        "cohorts",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("academic_year", sa.String(32), nullable=False),
        sa.Column("source_filename", sa.String(255), nullable=True),
        sa.Column("is_demo", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column(
            "created_by",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_cohorts_is_demo_deleted", "cohorts", ["is_demo", "deleted_at"])

    op.create_table(
        "cohort_advisors",
        sa.Column(
            "cohort_id",
            sa.String(36),
            sa.ForeignKey("cohorts.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "user_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("assigned_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "batch_jobs",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "cohort_id",
            sa.String(36),
            sa.ForeignKey("cohorts.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("model_name", sa.String(64), nullable=False, server_default="lightgbm"),
        sa.Column("status", sa.String(20), nullable=False, server_default="queued"),
        sa.Column("total", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("processed", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("error_report", _jsonb(), nullable=True),
        sa.Column(
            "created_by",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "status IN ('queued', 'running', 'done', 'failed', 'cancelled')",
            name="ck_batch_jobs_status",
        ),
    )
    op.create_index("ix_batch_jobs_cohort_status", "batch_jobs", ["cohort_id", "status"])

    op.create_table(
        "students",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("external_student_id", sa.String(64), nullable=False),
        sa.Column(
            "cohort_id",
            sa.String(36),
            sa.ForeignKey("cohorts.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("features", _jsonb(), nullable=False),
        sa.Column("course", sa.Integer(), nullable=False),
        sa.Column("debtor", sa.Integer(), nullable=False),
        sa.Column("tuition_fees_up_to_date", sa.Integer(), nullable=False),
        sa.Column("scholarship_holder", sa.Integer(), nullable=False),
        sa.Column("age_at_enrollment", sa.Integer(), nullable=False),
        sa.Column("sem1_pass_rate", sa.Float(), nullable=False, server_default="0"),
        sa.Column("sem2_pass_rate", sa.Float(), nullable=False, server_default="0"),
        sa.Column("latest_prediction_id", sa.String(36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_students_cohort_id", "students", ["cohort_id"])
    op.create_index("ix_students_latest_prediction_id", "students", ["latest_prediction_id"])
    op.create_index("ix_students_course", "students", ["course"])
    op.create_index("ix_students_financial", "students", ["debtor", "tuition_fees_up_to_date"])

    op.create_table(
        "predictions",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "student_id",
            sa.String(36),
            sa.ForeignKey("students.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "batch_job_id",
            sa.String(36),
            sa.ForeignKey("batch_jobs.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("model_name", sa.String(64), nullable=False),
        sa.Column("model_version", sa.String(32), nullable=False),
        sa.Column("dropout_probability", sa.Float(), nullable=False),
        sa.Column("predicted_label", sa.String(32), nullable=False),
        sa.Column("risk_level", sa.String(16), nullable=False),
        sa.Column("input_snapshot", _jsonb(), nullable=False),
        sa.Column("feature_contributions", _jsonb(), nullable=True),
        sa.Column("reasons", _jsonb(), nullable=True),
        sa.Column("interventions", _jsonb(), nullable=True),
        sa.Column(
            "created_by",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "risk_level IN ('low', 'medium', 'high')", name="ck_predictions_risk_level"
        ),
    )
    op.create_index(
        "ix_predictions_student_created_desc",
        "predictions",
        ["student_id", sa.text("created_at DESC")],
    )

    # Deferred FK for students.latest_prediction_id -> predictions.id ON DELETE SET NULL
    with op.batch_alter_table("students") as batch_op:
        batch_op.create_foreign_key(
            "fk_students_latest_prediction_id",
            "predictions",
            ["latest_prediction_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "cases",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "student_id",
            sa.String(36),
            sa.ForeignKey("students.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("status", sa.String(20), nullable=False, server_default="new"),
        sa.Column(
            "assignee_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("recommended_interventions", _jsonb(), nullable=False),
        sa.Column("risk_at_creation", sa.Float(), nullable=True),
        sa.Column(
            "created_by",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('new', 'contacted', 'in_progress', 'resolved', 'dropped_out')",
            name="ck_cases_status",
        ),
    )
    op.create_index("ix_cases_status_assignee", "cases", ["status", "assignee_id"])
    op.create_index("ix_cases_student_id", "cases", ["student_id"])
    op.create_index(
        "ux_cases_one_active_per_student",
        "cases",
        ["student_id"],
        unique=True,
        postgresql_where=sa.text("status NOT IN ('resolved', 'dropped_out')"),
        sqlite_where=sa.text("status NOT IN ('resolved', 'dropped_out')"),
    )

    op.create_table(
        "case_notes",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "case_id",
            sa.String(36),
            sa.ForeignKey("cases.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "author_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_case_notes_case_id", "case_notes", ["case_id"])

    op.create_table(
        "case_events",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "case_id",
            sa.String(36),
            sa.ForeignKey("cases.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("from_status", sa.String(20), nullable=True),
        sa.Column("to_status", sa.String(20), nullable=False),
        sa.Column(
            "actor_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_case_events_case_id", "case_events", ["case_id"])

    op.create_table(
        "audit_log",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column(
            "actor_id",
            sa.String(36),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("action", sa.String(64), nullable=False),
        sa.Column("entity_type", sa.String(64), nullable=False),
        sa.Column("entity_id", sa.String(64), nullable=True),
        sa.Column("metadata", _jsonb(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_audit_log_created_at", "audit_log", ["created_at"])
    op.create_index("ix_audit_log_actor_id", "audit_log", ["actor_id"])

    op.create_table(
        "model_registry",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("name", sa.String(64), nullable=False, unique=True),
        sa.Column("display_name", sa.String(128), nullable=False),
        sa.Column("version", sa.String(32), nullable=False, server_default="1.0.0"),
        sa.Column("is_production", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("is_servable", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("metrics", _jsonb(), nullable=False),
        sa.Column("loaded_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_table("model_registry")
    op.drop_index("ix_audit_log_actor_id", table_name="audit_log")
    op.drop_index("ix_audit_log_created_at", table_name="audit_log")
    op.drop_table("audit_log")
    op.drop_index("ix_case_events_case_id", table_name="case_events")
    op.drop_table("case_events")
    op.drop_index("ix_case_notes_case_id", table_name="case_notes")
    op.drop_table("case_notes")
    op.drop_index("ux_cases_one_active_per_student", table_name="cases")
    op.drop_index("ix_cases_student_id", table_name="cases")
    op.drop_index("ix_cases_status_assignee", table_name="cases")
    op.drop_table("cases")
    with op.batch_alter_table("students") as batch_op:
        batch_op.drop_constraint("fk_students_latest_prediction_id", type_="foreignkey")
    op.drop_index("ix_predictions_student_created_desc", table_name="predictions")
    op.drop_table("predictions")
    op.drop_index("ix_students_financial", table_name="students")
    op.drop_index("ix_students_course", table_name="students")
    op.drop_index("ix_students_latest_prediction_id", table_name="students")
    op.drop_index("ix_students_cohort_id", table_name="students")
    op.drop_table("students")
    op.drop_index("ix_batch_jobs_cohort_status", table_name="batch_jobs")
    op.drop_table("batch_jobs")
    op.drop_table("cohort_advisors")
    op.drop_index("ix_cohorts_is_demo_deleted", table_name="cohorts")
    op.drop_table("cohorts")
    op.drop_index("ix_refresh_tokens_user_id", table_name="refresh_tokens")
    op.drop_table("refresh_tokens")
    op.drop_index("ux_users_email_lower", table_name="users")
    op.drop_table("users")
