"""Seed a realistic 300-student demo cohort through the real ML inference pipeline.

Run via: python -m app.scripts.seed_demo
Demo cohorts are flagged with `is_demo = True` so demo and real data never mix.
"""

import random
from datetime import date, timedelta

from sqlalchemy import select

from app.core.config import get_settings
from app.core.risk import classify_risk, compute_pass_rate
from app.db.models import Case, CaseEvent, CaseNote, Cohort, CohortAdvisor, Prediction, Student, User
from app.db.session import SessionLocal
from app.ml.features import StudentFeaturesRequest
from app.scripts.seed import seed_model_registry, seed_users
from app.services.explain import build_rule_reasons
from app.services.interventions import recommend_interventions
from app.services.prediction_service import prediction_service

DEMO_COHORT_NAME = "Fall 2026 First-Year Cohort (Demo)"
COURSES = [9119, 9500, 9147, 9238, 9773, 9254, 9070, 9670, 171, 9085, 9853, 9991]


def _generate_student_features(rng: random.Random, archetype: str) -> StudentFeaturesRequest:
    course = rng.choice(COURSES)
    enr1 = rng.choice([5, 6, 6, 6, 7])
    enr2 = rng.choice([5, 6, 6, 6, 7])

    if archetype == "high":
        app1 = rng.randint(0, max(1, enr1 // 2))
        app2 = rng.randint(0, min(2, app1))
        grd1 = round(rng.uniform(0.0, 11.2), 1) if app1 > 0 else 0.0
        grd2 = round(rng.uniform(0.0, 10.5), 1) if app2 > 0 else 0.0
        tuition_ok = rng.choices([0, 1], weights=[68, 32])[0]
        debtor = rng.choices([1, 0], weights=[58, 42])[0]
        scholarship = rng.choices([0, 1], weights=[90, 10])[0]
        age = rng.randint(20, 34)
        adm = round(rng.uniform(102.0, 128.0), 1)
    elif archetype == "medium":
        app1 = rng.randint(max(2, enr1 - 3), enr1)
        app2 = rng.randint(max(1, enr2 - 4), max(2, enr2 - 2))
        grd1 = round(rng.uniform(10.8, 13.0), 1)
        grd2 = round(rng.uniform(10.0, 12.2), 1)
        tuition_ok = rng.choices([0, 1], weights=[22, 78])[0]
        debtor = rng.choices([1, 0], weights=[25, 75])[0]
        scholarship = rng.choices([0, 1], weights=[72, 28])[0]
        age = rng.randint(19, 27)
        adm = round(rng.uniform(118.0, 138.0), 1)
    else:
        app1 = rng.randint(max(4, enr1 - 1), enr1)
        app2 = rng.randint(max(4, enr2 - 1), enr2)
        grd1 = round(rng.uniform(12.5, 16.4), 1)
        grd2 = round(rng.uniform(12.8, 16.8), 1)
        tuition_ok = 1
        debtor = 0
        scholarship = rng.choices([1, 0], weights=[42, 58])[0]
        age = rng.randint(18, 22)
        adm = round(rng.uniform(130.0, 165.0), 1)

    return StudentFeaturesRequest(
        marital_status=rng.choices([1, 2, 4], weights=[86, 10, 4])[0],
        application_mode=rng.choices([1, 17, 39, 43], weights=[55, 22, 13, 10])[0],
        application_order=rng.randint(1, 5),
        course=course,
        daytime_evening_attendance=0 if course in (8014, 9991) else 1,
        previous_qualification=1,
        previous_qualification_grade=round(max(95.0, min(195.0, adm + rng.uniform(-6, 6))), 1),
        nationality=1,
        mothers_qualification=rng.choice([1, 3, 19, 37, 38]),
        fathers_qualification=rng.choice([1, 3, 19, 37, 38]),
        mothers_occupation=rng.choice([2, 3, 4, 5, 7, 9]),
        fathers_occupation=rng.choice([2, 3, 4, 5, 7, 9]),
        admission_grade=adm,
        displaced=rng.choices([0, 1], weights=[55, 45])[0],
        educational_special_needs=rng.choices([0, 1], weights=[97, 3])[0],
        debtor=debtor,
        tuition_fees_up_to_date=tuition_ok,
        gender=rng.choice([0, 1]),
        scholarship_holder=scholarship,
        age_at_enrollment=age,
        international=rng.choices([0, 1], weights=[95, 5])[0],
        cu_1st_sem_credited=0,
        cu_1st_sem_enrolled=enr1,
        cu_1st_sem_evaluations=max(app1, min(enr1 + 2, app1 + rng.randint(0, 2))),
        cu_1st_sem_approved=app1,
        cu_1st_sem_grade=grd1,
        cu_1st_sem_without_evaluations=0 if app1 > 0 else rng.randint(0, 2),
        cu_2nd_sem_credited=0,
        cu_2nd_sem_enrolled=enr2,
        cu_2nd_sem_evaluations=max(app2, min(enr2 + 2, app2 + rng.randint(0, 2))),
        cu_2nd_sem_approved=app2,
        cu_2nd_sem_grade=grd2,
        cu_2nd_sem_without_evaluations=0 if app2 > 0 else rng.randint(0, 2),
        unemployment_rate=10.8,
        inflation_rate=1.4,
        gdp=1.74,
    )


def seed_demo(count: int = 300) -> None:
    settings = get_settings()
    prediction_service.load_all()
    rng = random.Random(42)

    with SessionLocal() as db:
        users = seed_users(db)
        seed_model_registry(db)
        admin = users["admin@acadion.edu"]
        advisors = [users["advisor1@acadion.edu"], users["advisor2@acadion.edu"]]

        existing = db.scalar(
            select(Cohort).where(
                Cohort.name == DEMO_COHORT_NAME,
                Cohort.is_demo.is_(True),
                Cohort.deleted_at.is_(None),
            )
        )
        if existing is not None:
            print(f"Demo cohort '{DEMO_COHORT_NAME}' already exists (id={existing.id}).")
            return

        cohort = Cohort(
            name=DEMO_COHORT_NAME,
            academic_year="2026-2027",
            source_filename="demo_fall_2026_300.csv",
            is_demo=True,
            created_by=admin.id,
        )
        db.add(cohort)
        db.flush()

        for adv in advisors:
            db.add(CohortAdvisor(cohort_id=cohort.id, user_id=adv.id))

        high_risk_students: list[tuple[Student, Prediction]] = []
        tier_counts = {"low": 0, "medium": 0, "high": 0}

        for i in range(1, count + 1):
            archetype = rng.choices(["low", "medium", "high"], weights=[55, 22, 23])[0]
            req = _generate_student_features(rng, archetype)
            dumped = req.model_dump()

            student = Student(
                external_student_id=f"DEMO-26-{i:04d}",
                cohort_id=cohort.id,
                features=dumped,
                course=int(dumped["course"]),
                debtor=int(dumped["debtor"]),
                tuition_fees_up_to_date=int(dumped["tuition_fees_up_to_date"]),
                scholarship_holder=int(dumped["scholarship_holder"]),
                age_at_enrollment=int(dumped["age_at_enrollment"]),
                sem1_pass_rate=compute_pass_rate(
                    dumped["cu_1st_sem_approved"], dumped["cu_1st_sem_enrolled"]
                ),
                sem2_pass_rate=compute_pass_rate(
                    dumped["cu_2nd_sem_approved"], dumped["cu_2nd_sem_enrolled"]
                ),
            )
            db.add(student)
            db.flush()

            raw = prediction_service.predict("lightgbm", req)
            prob = float(raw["dropout_probability"])
            risk_level = classify_risk(prob)
            tier_counts[risk_level] += 1

            reasons = build_rule_reasons(dumped, risk_level)
            interventions = recommend_interventions(dumped, risk_level)
            pred = Prediction(
                student_id=student.id,
                model_name="lightgbm",
                model_version=settings.model_version,
                dropout_probability=prob,
                predicted_label=raw["predicted_label"],
                risk_level=risk_level,
                input_snapshot=dumped,
                feature_contributions=None,
                reasons=reasons,
                interventions=interventions,
                created_by=admin.id,
            )
            db.add(pred)
            db.flush()
            student.latest_prediction_id = pred.id

            if risk_level == "high":
                high_risk_students.append((student, pred))

        # Open 20 sample intervention cases across statuses for realistic advising workflow
        statuses = ["new", "contacted", "in_progress", "resolved", "dropped_out"]
        for idx, (st, pred) in enumerate(high_risk_students[:20]):
            status = statuses[idx % len(statuses)]
            assignee = advisors[idx % len(advisors)]
            due = date.today() + timedelta(days=(-3 if idx % 4 == 0 else idx % 7 + 1))
            case = Case(
                student_id=st.id,
                status=status,
                assignee_id=assignee.id,
                due_date=due,
                recommended_interventions=[
                    item["category"] for item in (pred.interventions or [])
                ],
                risk_at_creation=pred.dropout_probability,
                created_by=admin.id,
            )
            db.add(case)
            db.flush()
            db.add(
                CaseEvent(
                    case_id=case.id,
                    from_status=None,
                    to_status="new",
                    actor_id=admin.id,
                )
            )
            if status != "new":
                db.add(
                    CaseEvent(
                        case_id=case.id,
                        from_status="new",
                        to_status=status,
                        actor_id=assignee.id,
                    )
                )
            db.add(
                CaseNote(
                    case_id=case.id,
                    author_id=assignee.id,
                    body="Reviewed semester pass rate and financial standing; outreach initiated.",
                )
            )

        db.commit()
        print(
            f"Seeded demo cohort '{DEMO_COHORT_NAME}' with {count} students "
            f"(high={tier_counts['high']}, medium={tier_counts['medium']}, low={tier_counts['low']}) "
            f"and {min(20, len(high_risk_students))} cases."
        )


if __name__ == "__main__":
    seed_demo()
