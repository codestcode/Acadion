"""Cohort analytics overview and prediction risk trends."""

from collections import Counter, defaultdict

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_accessible_cohort_ids, require_roles
from app.core.errors import AppError
from app.db.models import Case, Cohort, ModelRegistryRecord, Prediction, Student, User
from app.db.session import get_db
from app.schemas.analytics import (
    ActiveModelKPI,
    AnalyticsConstellationResponse,
    AnalyticsOverviewResponse,
    AnalyticsTrendsResponse,
    ConstellationPoint,
    CourseRiskItem,
    RiskDistributionItem,
    StudentTrendItem,
    TopDriverItem,
)
from app.schemas.students import PredictionRecordRead, StudentListItem
from app.services.prediction_service import MODEL_ALIASES

router = APIRouter(prefix="/analytics", tags=["Analytics"])

DRIVER_LABELS: dict[str, str] = {
    "zero_approved_sem2": "0 approved courses in Semester 2",
    "low_sem2_pass_rate": "Low Semester 2 pass rate (< 50%)",
    "sem1_to_sem2_drop": "Semester 1 to Semester 2 pass-rate drop",
    "sem1_to_sem2_grade_drop": "Semester 1 to Semester 2 grade drop",
    "tuition_overdue": "Tuition fees not up to date",
    "debtor": "Outstanding institutional debt",
    "no_scholarship": "No scholarship support",
    "older_age": "Older age at enrollment (25+)",
}


@router.get("/overview", response_model=AnalyticsOverviewResponse)
def analytics_overview(
    cohort_id: str | None = Query(default=None),
    is_demo: bool | None = Query(default=None),
    model: str | None = Query(default=None),
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> AnalyticsOverviewResponse:
    allowed_ids = get_accessible_cohort_ids(db, current_user)
    if cohort_id and current_user.role != "admin" and cohort_id not in set(allowed_ids):
        raise AppError(code="FORBIDDEN", message="Cohort not accessible.", status_code=403)

    selected_record: ModelRegistryRecord | None = None
    if model:
        normalized_model = MODEL_ALIASES.get(model.strip().lower(), model.strip().lower())
        selected_record = db.scalar(
            select(ModelRegistryRecord).where(ModelRegistryRecord.name == normalized_model)
        )
    if selected_record is None:
        selected_record = db.scalar(
            select(ModelRegistryRecord).where(ModelRegistryRecord.is_production.is_(True))
        )

    # Fallback metrics for confirmed models if not yet seeded into model_registry table
    confirmed_fallback: dict[str, tuple[str, float, float]] = {
        "confirmed_ensemble": ("Confirmed Outcomes Ensemble", 0.9380, 0.9763),
        "confirmed_lightgbm": ("Confirmed Outcomes LightGBM", 0.9366, 0.9737),
    }
    requested_norm = (
        MODEL_ALIASES.get(model.strip().lower(), model.strip().lower()) if model else None
    )
    if selected_record is not None and (
        requested_norm is None or selected_record.name == requested_norm
    ):
        active_model = ActiveModelKPI(
            name=selected_record.name,
            display_name=selected_record.display_name,
            test_accuracy=(selected_record.metrics or {}).get("test_accuracy"),
            test_roc_auc=(selected_record.metrics or {}).get("test_roc_auc"),
        )
    elif requested_norm in confirmed_fallback:
        disp, acc, auc = confirmed_fallback[requested_norm]
        active_model = ActiveModelKPI(
            name=requested_norm,
            display_name=disp,
            test_accuracy=acc,
            test_roc_auc=auc,
        )
    else:
        active_model = ActiveModelKPI(
            name=selected_record.name if selected_record else "lightgbm",
            display_name=selected_record.display_name if selected_record else "LightGBM",
            test_accuracy=(selected_record.metrics or {}).get("test_accuracy")
            if selected_record
            else None,
            test_roc_auc=(selected_record.metrics or {}).get("test_roc_auc")
            if selected_record
            else None,
        )

    if not allowed_ids:
        return AnalyticsOverviewResponse(
            total_students=0,
            screened_students=0,
            high_risk_count=0,
            high_risk_percentage=0.0,
            medium_risk_count=0,
            low_risk_count=0,
            average_cohort_risk=None,
            active_model=active_model,
            risk_distribution=[
                RiskDistributionItem(risk_level=lvl, count=0, percentage=0.0)
                for lvl in ("low", "medium", "high")
            ],
            risk_by_course=[],
            top_drivers=[],
            priority_students=[],
        )

    active_case_subq = (
        select(Case.student_id, Case.id.label("case_id"), Case.status.label("case_status"))
        .where(Case.status.notin_(["resolved", "dropped_out"]))
        .subquery()
    )

    stmt = (
        select(Student, Prediction, active_case_subq.c.case_id, active_case_subq.c.case_status)
        .join(Cohort, Student.cohort_id == Cohort.id)
        .outerjoin(Prediction, Student.latest_prediction_id == Prediction.id)
        .outerjoin(active_case_subq, Student.id == active_case_subq.c.student_id)
        .where(
            Student.deleted_at.is_(None),
            Cohort.deleted_at.is_(None),
        )
    )
    if current_user.role == "advisor":
        stmt = stmt.where(Student.advisor_id == current_user.id)
    elif current_user.role != "admin":
        stmt = stmt.where(Student.cohort_id.in_(allowed_ids))
    if cohort_id:
        stmt = stmt.where(Student.cohort_id == cohort_id)
    if is_demo is not None:
        stmt = stmt.where(Cohort.is_demo == is_demo)

    rows = db.execute(stmt).all()
    total_students = len(rows)

    screened: list[tuple[Student, Prediction, str | None, str | None]] = []
    tier_counts: Counter[str] = Counter()
    course_buckets: dict[int, list[Prediction]] = defaultdict(list)
    driver_counts: Counter[str] = Counter()

    for student, pred, case_id, case_status in rows:
        if pred is not None:
            screened.append((student, pred, case_id, case_status))
            tier_counts[pred.risk_level] += 1
            course_buckets[student.course].append(pred)
            for r in pred.reasons or []:
                if r.get("direction") == "risk" and r.get("code") in DRIVER_LABELS:
                    driver_counts[r["code"]] += 1

    screened_count = len(screened)
    high_count = tier_counts["high"]
    med_count = tier_counts["medium"]
    low_count = tier_counts["low"]
    high_pct = round((high_count / screened_count) * 100.0, 2) if screened_count else 0.0
    avg_risk = (
        round(sum(p.dropout_probability for _, p, _, _ in screened) / screened_count, 4)
        if screened_count
        else None
    )

    risk_distribution = [
        RiskDistributionItem(
            risk_level=lvl,
            count=tier_counts[lvl],
            percentage=round((tier_counts[lvl] / screened_count) * 100.0, 2)
            if screened_count
            else 0.0,
        )
        for lvl in ("low", "medium", "high")
    ]

    risk_by_course = sorted(
        [
            CourseRiskItem(
                course=course_code,
                student_count=len(preds),
                high_risk_count=sum(1 for p in preds if p.risk_level == "high"),
                average_risk=round(sum(p.dropout_probability for p in preds) / len(preds), 4),
            )
            for course_code, preds in course_buckets.items()
        ],
        key=lambda x: x.average_risk,
        reverse=True,
    )

    top_drivers = [
        TopDriverItem(
            code=code,
            label=DRIVER_LABELS[code],
            count=cnt,
            percentage=round((cnt / screened_count) * 100.0, 2) if screened_count else 0.0,
        )
        for code, cnt in driver_counts.most_common(6)
    ]

    screened.sort(key=lambda item: item[1].dropout_probability, reverse=True)
    priority_students = [
        StudentListItem(
            id=student.id,
            external_student_id=student.external_student_id,
            full_name=student.full_name,
            cohort_id=student.cohort_id,
            course=student.course,
            debtor=student.debtor,
            tuition_fees_up_to_date=student.tuition_fees_up_to_date,
            scholarship_holder=student.scholarship_holder,
            age_at_enrollment=student.age_at_enrollment,
            sem1_pass_rate=student.sem1_pass_rate,
            sem2_pass_rate=student.sem2_pass_rate,
            latest_prediction=PredictionRecordRead.model_validate(pred),
            active_case_id=case_id,
            active_case_status=case_status,
            created_at=student.created_at,
        )
        for student, pred, case_id, case_status in screened[:20]
    ]

    return AnalyticsOverviewResponse(
        total_students=total_students,
        screened_students=screened_count,
        high_risk_count=high_count,
        high_risk_percentage=high_pct,
        medium_risk_count=med_count,
        low_risk_count=low_count,
        average_cohort_risk=avg_risk,
        active_model=active_model,
        risk_distribution=risk_distribution,
        risk_by_course=risk_by_course,
        top_drivers=top_drivers,
        priority_students=priority_students,
    )


@router.get("/trends", response_model=AnalyticsTrendsResponse)
def analytics_trends(
    cohort_id: str | None = Query(default=None),
    is_demo: bool | None = Query(default=None),
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> AnalyticsTrendsResponse:
    allowed_ids = get_accessible_cohort_ids(db, current_user)
    if cohort_id and current_user.role != "admin" and cohort_id not in set(allowed_ids):
        raise AppError(code="FORBIDDEN", message="Cohort not accessible.", status_code=403)
    if not allowed_ids and current_user.role != "admin":
        return AnalyticsTrendsResponse(
            students_with_history=0,
            improved_count=0,
            worsened_count=0,
            unchanged_count=0,
            average_delta=None,
            items=[],
        )

    stmt = (
        select(Prediction, Student)
        .join(Student, Prediction.student_id == Student.id)
        .join(Cohort, Student.cohort_id == Cohort.id)
        .where(
            Student.deleted_at.is_(None),
            Cohort.deleted_at.is_(None),
        )
        .order_by(Prediction.student_id, Prediction.created_at.asc())
    )
    if current_user.role == "advisor":
        stmt = stmt.where(Student.advisor_id == current_user.id)
    if cohort_id:
        stmt = stmt.where(Student.cohort_id == cohort_id)
    if is_demo is not None:
        stmt = stmt.where(Cohort.is_demo == is_demo)

    rows = db.execute(stmt).all()
    by_student: dict[str, tuple[Student, list[Prediction]]] = {}
    for pred, student in rows:
        if student.id not in by_student:
            by_student[student.id] = (student, [])
        by_student[student.id][1].append(pred)

    items: list[StudentTrendItem] = []
    improved = 0
    worsened = 0
    unchanged = 0
    for student, preds in by_student.values():
        if len(preds) < 2:
            continue
        first = preds[0]
        latest = preds[-1]
        delta = round(latest.dropout_probability - first.dropout_probability, 6)
        if delta < -0.01:
            improved += 1
        elif delta > 0.01:
            worsened += 1
        else:
            unchanged += 1
        items.append(
            StudentTrendItem(
                student_id=student.id,
                external_student_id=student.external_student_id,
                full_name=student.full_name,
                course=student.course,
                first_probability=first.dropout_probability,
                latest_probability=latest.dropout_probability,
                delta_probability=delta,
                first_risk_level=first.risk_level,
                latest_risk_level=latest.risk_level,
                prediction_count=len(preds),
            )
        )

    items.sort(key=lambda x: abs(x.delta_probability), reverse=True)
    avg_delta = (
        round(sum(i.delta_probability for i in items) / len(items), 6) if items else None
    )
    return AnalyticsTrendsResponse(
        students_with_history=len(items),
        improved_count=improved,
        worsened_count=worsened,
        unchanged_count=unchanged,
        average_delta=avg_delta,
        items=items[:50],
    )


@router.get("/constellation", response_model=AnalyticsConstellationResponse)
def analytics_constellation(
    cohort_id: str | None = Query(default=None),
    is_demo: bool | None = Query(default=None),
    current_user: User = Depends(require_roles("admin", "advisor")),
    db: Session = Depends(get_db),
) -> AnalyticsConstellationResponse:
    allowed_ids = get_accessible_cohort_ids(db, current_user)
    if cohort_id and current_user.role != "admin" and cohort_id not in set(allowed_ids):
        raise AppError(code="FORBIDDEN", message="Cohort not accessible.", status_code=403)
    if not allowed_ids and current_user.role != "admin":
        return AnalyticsConstellationResponse(total=0, points=[])

    active_case_subq = (
        select(Case.student_id, Case.id.label("case_id"), Case.status.label("case_status"))
        .where(Case.status.notin_(["resolved", "dropped_out"]))
        .subquery()
    )

    stmt = (
        select(
            Student.id,
            Student.external_student_id,
            Student.full_name,
            Student.course,
            Student.sem2_pass_rate,
            Student.tuition_fees_up_to_date,
            Student.debtor,
            Prediction.dropout_probability,
            Prediction.risk_level,
            active_case_subq.c.case_id,
            active_case_subq.c.case_status,
        )
        .join(Cohort, Student.cohort_id == Cohort.id)
        .join(Prediction, Student.latest_prediction_id == Prediction.id)
        .outerjoin(active_case_subq, Student.id == active_case_subq.c.student_id)
        .where(
            Student.deleted_at.is_(None),
            Cohort.deleted_at.is_(None),
        )
        .order_by(Student.course.asc(), Prediction.dropout_probability.desc())
    )
    if current_user.role == "advisor":
        stmt = stmt.where(Student.advisor_id == current_user.id)
    if cohort_id:
        stmt = stmt.where(Student.cohort_id == cohort_id)
    if is_demo is not None:
        stmt = stmt.where(Cohort.is_demo == is_demo)

    rows = db.execute(stmt).all()
    points = [
        ConstellationPoint(
            student_id=row.id,
            external_student_id=row.external_student_id,
            full_name=row.full_name,
            course=row.course,
            dropout_probability=row.dropout_probability,
            risk_level=row.risk_level,
            sem2_pass_rate=row.sem2_pass_rate,
            tuition_fees_up_to_date=row.tuition_fees_up_to_date,
            debtor=row.debtor,
            active_case_id=row.case_id,
            active_case_status=row.case_status,
        )
        for row in rows
    ]
    return AnalyticsConstellationResponse(total=len(points), points=points)
