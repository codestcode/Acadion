"""Admin user management, workload, fairness/drift, thresholds, Excel export, backup, and audit log endpoints."""

from datetime import date, datetime
from io import BytesIO
import math
from typing import Any

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from openpyxl import Workbook
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.errors import AppError
from app.core.risk import RISK_HIGH_MIN, RISK_LOW_MAX
from app.core.security import hash_password
from app.db.base import utcnow
from app.db.models import (
    AuditLog,
    Case,
    Cohort,
    ModelRegistryRecord,
    Prediction,
    Student,
    SystemSetting,
    User,
)
from app.db.session import get_db
from app.schemas.admin import (
    AssignableUserRead,
    AuditLogRead,
    PaginatedAuditLogResponse,
    UserApproveRequest,
    UserCreateRequest,
    UserUpdateRequest,
)
from app.schemas.auth import UserRead, UserStatus
from app.services.audit_service import record_audit_log

router = APIRouter(tags=["Admin"])


@router.get("/users/assignable", response_model=list[AssignableUserRead])
def list_assignable_users(
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AssignableUserRead]:
    """Minimal list of active advisors/admins for case assignee selectors."""
    users = list(
        db.scalars(
            select(User)
            .where(User.is_active.is_(True), User.role.in_(["admin", "advisor"]))
            .order_by(User.name.asc())
        ).all()
    )
    return [AssignableUserRead.model_validate(u) for u in users]


@router.get("/users", response_model=list[UserRead])
def list_users(
    status: UserStatus | None = Query(default=None),
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> list[UserRead]:
    stmt = select(User)
    if status is not None:
        stmt = stmt.where(User.status == status)
    users = list(db.scalars(stmt.order_by(User.created_at.desc())).all())
    return [UserRead.model_validate(u) for u in users]


@router.post("/users/{user_id}/approve", response_model=UserRead)
def approve_user(
    user_id: str,
    payload: UserApproveRequest,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> UserRead:
    user = db.get(User, user_id)
    if user is None:
        raise AppError(code="USER_NOT_FOUND", message="User not found.", status_code=404)

    user.status = "active"
    user.is_active = True
    user.role = payload.role
    user.approved_by = admin.id
    user.approved_at = utcnow()

    record_audit_log(
        db,
        actor_id=admin.id,
        action="user.approve",
        entity_type="user",
        entity_id=user.id,
        metadata={"assigned_role": payload.role},
    )
    db.commit()
    db.refresh(user)
    return UserRead.model_validate(user)


@router.post("/users/{user_id}/reject", response_model=UserRead)
def reject_user(
    user_id: str,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> UserRead:
    user = db.get(User, user_id)
    if user is None:
        raise AppError(code="USER_NOT_FOUND", message="User not found.", status_code=404)
    if user.id == admin.id:
        raise AppError(
            code="CANNOT_REJECT_SELF",
            message="Administrators cannot reject their own account.",
            status_code=400,
        )

    user.status = "rejected"
    user.is_active = False

    record_audit_log(
        db,
        actor_id=admin.id,
        action="user.reject",
        entity_type="user",
        entity_id=user.id,
        metadata={},
    )
    db.commit()
    db.refresh(user)
    return UserRead.model_validate(user)


@router.post("/users", response_model=UserRead, status_code=201)
def create_user(
    payload: UserCreateRequest,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> UserRead:
    email_norm = payload.email.strip().lower()
    user = User(
        name=payload.name.strip(),
        email=email_norm,
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=True,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            code="EMAIL_ALREADY_EXISTS",
            message="A user with this email already exists.",
            status_code=409,
        ) from exc

    record_audit_log(
        db,
        actor_id=admin.id,
        action="user.create",
        entity_type="user",
        entity_id=user.id,
        metadata={"role": user.role},
    )
    db.commit()
    db.refresh(user)
    return UserRead.model_validate(user)


@router.patch("/users/{user_id}", response_model=UserRead)
def update_user(
    user_id: str,
    payload: UserUpdateRequest,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> UserRead:
    user = db.get(User, user_id)
    if user is None:
        raise AppError(code="USER_NOT_FOUND", message="User not found.", status_code=404)

    changes = payload.model_dump(exclude_unset=True)
    if user.id == admin.id and changes.get("is_active") is False:
        raise AppError(
            code="CANNOT_DEACTIVATE_SELF",
            message="Administrators cannot deactivate their own account.",
            status_code=400,
        )

    if "name" in changes and changes["name"] is not None:
        user.name = changes["name"].strip()
    if "email" in changes and changes["email"] is not None:
        new_email = str(changes["email"]).strip().lower()
        if new_email != user.email.lower():
            clash = db.scalar(
                select(User.id).where(func.lower(User.email) == new_email, User.id != user.id)
            )
            if clash is not None:
                raise AppError(
                    code="EMAIL_ALREADY_EXISTS",
                    message="Another account already uses this email address.",
                    status_code=409,
                )
            user.email = new_email
    if "password" in changes and changes["password"]:
        user.password_hash = hash_password(changes["password"])
        # Revoke active refresh tokens on password reset
        from app.db.models import RefreshToken
        from sqlalchemy import update as sa_update

        db.execute(
            sa_update(RefreshToken)
            .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
            .values(revoked_at=utcnow())
        )
    if "role" in changes and changes["role"] is not None:
        user.role = changes["role"]
    if "is_active" in changes and changes["is_active"] is not None:
        user.is_active = changes["is_active"]
    if "office_hours" in changes:
        user.office_hours = (changes["office_hours"] or "").strip() or None
    if "email_signature" in changes:
        user.email_signature = (changes["email_signature"] or "").strip() or None
    if "student_id" in changes:
        sid = (changes["student_id"] or "").strip() or None
        if sid is not None:
            st = db.get(Student, sid)
            if st is None or st.deleted_at is not None:
                raise AppError(code="STUDENT_NOT_FOUND", message="Selected student not found.", status_code=404)
            clash_st = db.scalar(
                select(User.id).where(User.student_id == sid, User.id != user.id)
            )
            if clash_st is not None:
                raise AppError(
                    code="STUDENT_ALREADY_LINKED",
                    message="This student record is already linked to another user account.",
                    status_code=409,
                )
        user.student_id = sid

    record_audit_log(
        db,
        actor_id=admin.id,
        action="user.update",
        entity_type="user",
        entity_id=user.id,
        metadata={"fields": sorted(changes.keys()), "password_changed": bool(changes.get("password"))},
    )
    db.commit()
    db.refresh(user)
    return UserRead.model_validate(user)


@router.get("/audit-log", response_model=PaginatedAuditLogResponse)
def list_audit_logs(
    actor_id: str | None = Query(default=None),
    action: str | None = Query(default=None),
    entity_type: str | None = Query(default=None),
    date_from: datetime | None = Query(default=None),
    date_to: datetime | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> PaginatedAuditLogResponse:
    stmt = select(AuditLog, User.name, User.email).outerjoin(User, AuditLog.actor_id == User.id)
    if actor_id:
        stmt = stmt.where(AuditLog.actor_id == actor_id)
    if action:
        stmt = stmt.where(AuditLog.action.ilike(f"%{action.strip()}%"))
    if entity_type:
        stmt = stmt.where(AuditLog.entity_type == entity_type)
    if date_from:
        stmt = stmt.where(AuditLog.created_at >= date_from)
    if date_to:
        stmt = stmt.where(AuditLog.created_at <= date_to)

    total = int(db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
    rows = db.execute(
        stmt.order_by(AuditLog.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    items = [
        AuditLogRead(
            id=entry.id,
            actor_id=entry.actor_id,
            actor_name=actor_name,
            actor_email=actor_email,
            action=entry.action,
            entity_type=entry.entity_type,
            entity_id=entry.entity_id,
            metadata=entry.meta,
            created_at=entry.created_at,
        )
        for entry, actor_name, actor_email in rows
    ]
    _ = math.ceil(total / page_size) if total else 0
    return PaginatedAuditLogResponse(items=items, total=total, page=page, page_size=page_size)


class BulkAssignRequest(BaseModel):
    professor_id: str
    student_ids: list[str] = Field(min_length=1, max_length=500)


class ThresholdsUpdateRequest(BaseModel):
    medium_threshold: float = Field(ge=0.1, le=0.6)
    high_threshold: float = Field(ge=0.4, le=0.95)


@router.delete("/users/{user_id}", status_code=204)
def delete_user(
    user_id: str,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> Response:
    if user_id == admin.id:
        raise AppError(
            code="CANNOT_DELETE_SELF",
            message="Administrators cannot delete their own account.",
            status_code=400,
        )
    target = db.get(User, user_id)
    if target is None:
        raise AppError(code="USER_NOT_FOUND", message="User not found.", status_code=404)
    record_audit_log(
        db,
        actor_id=admin.id,
        action="user.delete",
        entity_type="user",
        entity_id=target.id,
        metadata={"deleted_role": target.role},
    )
    db.delete(target)
    db.commit()
    return Response(status_code=204)


@router.post("/admin/assign-students")
def bulk_assign_students(
    payload: BulkAssignRequest,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    prof = db.get(User, payload.professor_id)
    if prof is None or prof.role not in ("advisor", "admin") or not prof.is_active:
        raise AppError(
            code="INVALID_PROFESSOR",
            message="Target professor account not found or inactive.",
            status_code=404,
        )
    updated = 0
    for sid in payload.student_ids:
        st = db.get(Student, sid)
        if st is not None and st.deleted_at is None:
            st.advisor_id = prof.id
            updated += 1
    record_audit_log(
        db,
        actor_id=admin.id,
        action="student.bulk_assign",
        entity_type="user",
        entity_id=prof.id,
        metadata={"assigned_count": updated},
    )
    db.commit()
    return {"professor_id": prof.id, "professor_name": prof.name, "assigned_count": updated}


@router.get("/admin/workload")
def get_professor_workload(
    is_demo: bool | None = Query(default=None),
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    today = date.today()
    professors = list(
        db.scalars(
            select(User).where(User.role.in_(["advisor", "admin"]), User.is_active.is_(True))
        ).all()
    )
    student_stmt = (
        select(Student, Prediction)
        .join(Cohort, Student.cohort_id == Cohort.id)
        .outerjoin(Prediction, Student.latest_prediction_id == Prediction.id)
        .where(Student.deleted_at.is_(None), Cohort.deleted_at.is_(None))
    )
    if is_demo is not None:
        student_stmt = student_stmt.where(Cohort.is_demo == is_demo)
    student_rows = db.execute(student_stmt).all()

    active_cases = list(
        db.scalars(select(Case).where(Case.status.notin_(["resolved", "dropped_out"]))).all()
    )

    workload = []
    for p in professors:
        assigned = [(s, pred) for s, pred in student_rows if s.advisor_id == p.id]
        high_cnt = sum(1 for _, pred in assigned if pred and pred.risk_level == "high")
        p_cases = [c for c in active_cases if c.assignee_id == p.id]
        overdue = sum(1 for c in p_cases if c.due_date and c.due_date < today)
        workload.append(
            {
                "professor_id": p.id,
                "name": p.name,
                "email": p.email,
                "role": p.role,
                "assigned_students": len(assigned),
                "high_risk_students": high_cnt,
                "active_cases": len(p_cases),
                "overdue_cases": overdue,
            }
        )

    unassigned = [
        {
            "id": s.id,
            "external_student_id": s.external_student_id,
            "full_name": s.full_name,
            "course": s.course,
            "risk_level": pred.risk_level if pred else None,
            "dropout_probability": pred.dropout_probability if pred else None,
        }
        for s, pred in student_rows
        if s.advisor_id is None
    ]

    return {
        "professors": workload,
        "unassigned_count": len(unassigned),
        "unassigned_students": unassigned[:100],
    }


@router.get("/admin/fairness-and-drift")
def get_fairness_and_drift_report(
    is_demo: bool | None = Query(default=None),
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Admin-only subgroup fairness rates & prediction score drift."""
    stmt = (
        select(Student, Prediction)
        .join(Cohort, Student.cohort_id == Cohort.id)
        .join(Prediction, Student.latest_prediction_id == Prediction.id)
        .where(Student.deleted_at.is_(None), Cohort.deleted_at.is_(None))
    )
    if is_demo is not None:
        stmt = stmt.where(Cohort.is_demo == is_demo)
    rows = db.execute(stmt).all()

    def _group_stats(label_fn) -> list[dict[str, Any]]:
        buckets: dict[str, list[Prediction]] = {}
        for s, p in rows:
            key = label_fn(s)
            buckets.setdefault(key, []).append(p)
        out = []
        for k, preds in sorted(buckets.items()):
            high = sum(1 for p in preds if p.risk_level == "high")
            avg = sum(p.dropout_probability for p in preds) / len(preds)
            out.append(
                {
                    "group": k,
                    "count": len(preds),
                    "high_risk_rate": round(high / len(preds), 4),
                    "avg_probability": round(avg, 4),
                }
            )
        return out

    gender_groups = _group_stats(
        lambda s: "Male" if int((s.features or {}).get("gender", 0)) == 1 else "Female"
    )
    scholarship_groups = _group_stats(
        lambda s: "Scholarship" if s.scholarship_holder == 1 else "No Scholarship"
    )
    age_groups = _group_stats(
        lambda s: "25+ years" if s.age_at_enrollment >= 25 else "Under 25"
    )

    mean_prob = round(sum(p.dropout_probability for _, p in rows) / len(rows), 4) if rows else 0.0
    baseline_prob = 0.3212
    drift_delta = round(mean_prob - baseline_prob, 4)
    drift_alert = abs(drift_delta) >= 0.12

    return {
        "screened_count": len(rows),
        "subgroups": {
            "gender": gender_groups,
            "scholarship": scholarship_groups,
            "age_band": age_groups,
        },
        "drift": {
            "baseline_prevalence": baseline_prob,
            "current_mean_risk": mean_prob,
            "delta": drift_delta,
            "alert": drift_alert,
            "status": "drift_warning" if drift_alert else "stable",
        },
    }


@router.get("/admin/thresholds")
def get_risk_thresholds(
    _admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict[str, float]:
    row = db.get(SystemSetting, "risk_thresholds")
    if row and isinstance(row.value, dict):
        return {
            "medium_threshold": float(row.value.get("medium_threshold", RISK_LOW_MAX)),
            "high_threshold": float(row.value.get("high_threshold", RISK_HIGH_MIN)),
        }
    return {
        "medium_threshold": RISK_LOW_MAX,
        "high_threshold": RISK_HIGH_MIN,
    }


@router.patch("/admin/thresholds")
def update_risk_thresholds(
    payload: ThresholdsUpdateRequest,
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict[str, float]:
    if payload.medium_threshold >= payload.high_threshold:
        raise AppError(
            code="INVALID_THRESHOLDS",
            message="medium_threshold must be strictly less than high_threshold.",
            status_code=422,
        )
    val = {
        "medium_threshold": round(payload.medium_threshold, 3),
        "high_threshold": round(payload.high_threshold, 3),
    }
    row = db.get(SystemSetting, "risk_thresholds")
    if row is None:
        row = SystemSetting(key="risk_thresholds", value=val, updated_by=admin.id)
        db.add(row)
    else:
        row.value = val
        row.updated_by = admin.id
        row.updated_at = utcnow()
    record_audit_log(
        db,
        actor_id=admin.id,
        action="settings.update_thresholds",
        entity_type="system_settings",
        entity_id="risk_thresholds",
        metadata=val,
    )
    db.commit()
    return val


@router.get("/admin/export-excel")
def export_students_excel(
    cohort_id: str | None = Query(default=None),
    is_demo: bool | None = Query(default=None),
    user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> Response:
    """Export screened students and risk summary as a real .xlsx Excel workbook."""
    stmt = (
        select(Student, Prediction)
        .join(Cohort, Student.cohort_id == Cohort.id)
        .outerjoin(Prediction, Student.latest_prediction_id == Prediction.id)
        .where(Student.deleted_at.is_(None), Cohort.deleted_at.is_(None))
        .order_by(Prediction.dropout_probability.desc().nullslast())
    )
    if cohort_id:
        stmt = stmt.where(Student.cohort_id == cohort_id)
    if is_demo is not None:
        stmt = stmt.where(Cohort.is_demo == is_demo)
    if user.role == "advisor":
        stmt = stmt.where(Student.advisor_id == user.id)
    rows = db.execute(stmt).all()

    wb = Workbook()
    ws = wb.active
    ws.title = "ACADION Outreach"
    ws.append(
        [
            "Student ID",
            "Email",
            "Course Code",
            "Sem 1 Pass %",
            "Sem 2 Pass %",
            "Tuition Current",
            "Risk Tier",
            "Dropout Prob %",
            "Model",
        ]
    )
    for st, pred in rows:
        ws.append(
            [
                st.external_student_id,
                st.email or "",
                st.course,
                round(st.sem1_pass_rate * 100, 1),
                round(st.sem2_pass_rate * 100, 1),
                "Yes" if st.tuition_fees_up_to_date == 1 else "Overdue",
                pred.risk_level if pred else "unscreened",
                round(pred.dropout_probability * 100, 1) if pred else "",
                pred.model_name if pred else "",
            ]
        )
    buf = BytesIO()
    wb.save(buf)
    record_audit_log(
        db,
        actor_id=user.id,
        action="export.excel",
        entity_type="cohort",
        entity_id=cohort_id,
        metadata={"row_count": len(rows)},
    )
    db.commit()
    return Response(
        content=buf.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="acadion-outreach.xlsx"'},
    )


@router.get("/admin/backup")
def export_admin_backup(
    admin: User = Depends(require_roles("admin")),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """Admin-only structured JSON metadata backup (cohorts, models, settings)."""
    cohorts = list(db.scalars(select(Cohort).where(Cohort.deleted_at.is_(None))).all())
    models = list(db.scalars(select(ModelRegistryRecord)).all())
    settings_rows = list(db.scalars(select(SystemSetting)).all())
    record_audit_log(
        db,
        actor_id=admin.id,
        action="admin.backup_export",
        entity_type="system",
        entity_id=None,
        metadata={"cohort_count": len(cohorts)},
    )
    db.commit()
    return {
        "exported_at": utcnow().isoformat(),
        "cohorts": [
            {
                "id": c.id,
                "name": c.name,
                "academic_year": c.academic_year,
                "is_demo": c.is_demo,
            }
            for c in cohorts
        ],
        "models": [
            {
                "name": m.name,
                "version": m.version,
                "is_production": m.is_production,
            }
            for m in models
        ],
        "settings": {s.key: s.value for s in settings_rows},
    }
