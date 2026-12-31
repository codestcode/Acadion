"""Seed a realistic 300-student demo cohort through the real ML inference pipeline.

Run via: python -m app.scripts.seed_demo
Demo cohorts are flagged with `is_demo = True` so demo and real data never mix.
"""

import random
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select

from app.core.config import get_settings
from app.core.risk import classify_risk, compute_pass_rate
from app.db.models import (
    AdvisorAvailabilitySlot,
    Announcement,
    Case,
    CaseEvent,
    CaseNote,
    Cohort,
    CohortAdvisor,
    MajorResource,
    Prediction,
    ProfessorMajor,
    Student,
    StudentAssignmentHistory,
    StudentGoal,
    StudentTask,
)
from app.db.session import SessionLocal
from app.ml.features import StudentFeaturesRequest
from app.scripts.seed import (
    seed_default_majors,
    seed_default_professor_majors,
    seed_model_registry,
    seed_users,
)
from app.services.explain import build_rule_reasons
from app.services.interventions import recommend_interventions
from app.services.prediction_service import prediction_service

DEMO_COHORT_NAME = "Fall 2026 First-Year Cohort (Demo)"
COURSES = [9119, 9500, 9147, 9238, 9773, 9254, 9070, 9670, 171, 9085, 9853, 9991]

_FIRST_NAMES = [
    "Youssef", "Salma", "Omar", "Nour", "Karim", "Mariam", "Ziad", "Hana",
    "Tarek", "Laila", "Amr", "Farah", "Mostafa", "Jana", "Hassan", "Malak",
    "Ali", "Habiba", "Adam", "Yasmin", "Khaled", "Rana", "Seif", "Aya",
    "Lucas", "Sofia", "Mateo", "Elena", "Noah", "Maya",
]
_LAST_NAMES = [
    "Mansour", "Hassan", "Ibrahim", "El-Sayed", "Farouk", "Nasser", "Soliman", "Kamel",
    "Samir", "Gamal", "Fawzy", "Shaker", "Adel", "Helmy", "Zaki", "Mourad",
    "Costa", "Silva", "Pereira", "Almeida", "Santos", "Ferreira", "Oliveira", "Ribeiro",
]


def _demo_student_name(index_1based: int) -> str:
    first = _FIRST_NAMES[(index_1based - 1) % len(_FIRST_NAMES)]
    last = _LAST_NAMES[((index_1based - 1) // len(_FIRST_NAMES) + (index_1based * 3)) % len(_LAST_NAMES)]
    return f"{first} {last}"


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
        viewer_user = users.get("dean@acadion.edu")
        majors_by_uci = seed_default_majors(db, created_by=admin.id)
        seed_default_professor_majors(db, users, majors_by_uci, assigned_by=admin.id)

        # Map each major to eligible advisor IDs
        prof_major_rows = db.execute(select(ProfessorMajor.professor_id, ProfessorMajor.major_id)).all()
        major_to_profs: dict[str, list[str]] = {}
        for prof_id, major_id in prof_major_rows:
            major_to_profs.setdefault(major_id, []).append(prof_id)

        def _backfill_connected_demo_data(cohort_id: str) -> None:
            students = list(
                db.scalars(
                    select(Student)
                    .where(Student.cohort_id == cohort_id, Student.deleted_at.is_(None))
                    .order_by(Student.external_student_id.asc())
                ).all()
            )
            # Assign ~85% of unassigned demo students strictly matching professor_majors
            assigned_count = 0
            for idx, st in enumerate(students):
                if not st.full_name:
                    st.full_name = _demo_student_name(idx + 1)
                if not st.email:
                    st.email = f"student{idx + 1:04d}@demo.acadion.edu"
                if st.major_id is None and st.course in majors_by_uci:
                    st.major_id = majors_by_uci[st.course].id
                if st.advisor_id is None and st.major_id and idx % 7 != 0:
                    eligible = major_to_profs.get(st.major_id, [])
                    if eligible:
                        chosen = eligible[idx % len(eligible)]
                        st.advisor_id = chosen
                        db.add(
                            StudentAssignmentHistory(
                                student_id=st.id,
                                from_advisor_id=None,
                                to_advisor_id=chosen,
                                changed_by=admin.id,
                                reason="Initial demo cohort assignment",
                            )
                        )
                        assigned_count += 1
            db.flush()

            # Link demo student viewer account to the first assigned student if not yet linked
            first_assigned = next((s for s in students if s.advisor_id is not None), None)
            if viewer_user is not None and viewer_user.student_id is None and first_assigned is not None:
                viewer_user.student_id = first_assigned.id
                if not first_assigned.email:
                    first_assigned.email = viewer_user.email
                db.flush()

            # Ensure the demo student account's student ALWAYS has an active Case
            from app.core.security import hash_password as _hash_pw
            from app.db.models import User as _User
            from sqlalchemy import func as _func

            demo_linked_st = (
                db.get(Student, viewer_user.student_id)
                if viewer_user and viewer_user.student_id
                else first_assigned
            )
            if demo_linked_st is not None:
                has_case = db.scalar(
                    select(Case.id).where(
                        Case.student_id == demo_linked_st.id,
                        Case.status.notin_(["resolved", "dropped_out"]),
                    )
                )
                if has_case is None:
                    lpred = (
                        db.get(Prediction, demo_linked_st.latest_prediction_id)
                        if demo_linked_st.latest_prediction_id
                        else None
                    )
                    demo_case = Case(
                        student_id=demo_linked_st.id,
                        status="new",
                        assignee_id=demo_linked_st.advisor_id or advisors[0].id,
                        due_date=date.today() + timedelta(days=3),
                        recommended_interventions=[
                            item.get("category", "")
                            for item in ((lpred.interventions if lpred else None) or [])
                            if item.get("category")
                        ],
                        risk_at_creation=lpred.dropout_probability if lpred else None,
                        created_by=admin.id,
                    )
                    db.add(demo_case)
                    db.flush()
                    db.add(
                        CaseEvent(
                            case_id=demo_case.id,
                            from_status=None,
                            to_status="new",
                            actor_id=admin.id,
                        )
                    )

            # Also create active portal accounts for students with active cases so in-app messaging works immediately
            case_student_ids = list(
                db.scalars(
                    select(Case.student_id).where(Case.status.notin_(["resolved", "dropped_out"])).limit(15)
                ).all()
            )
            for c_sid in case_student_ids:
                c_st = db.get(Student, c_sid)
                if c_st is None or not c_st.email:
                    continue
                if db.scalar(select(_User.id).where(_User.student_id == c_st.id)) is not None:
                    continue
                if db.scalar(select(_User.id).where(_func.lower(_User.email) == c_st.email.lower())) is not None:
                    continue
                db.add(
                    _User(
                        name=c_st.full_name or c_st.external_student_id,
                        email=c_st.email.lower(),
                        password_hash=_hash_pw("StudentPass123!"),
                        role="viewer",
                        status="active",
                        is_active=True,
                        student_id=c_st.id,
                    )
                )
            db.flush()

            # Seed sample resources, slots, announcements, tasks, goals if empty
            if db.scalar(select(MajorResource.id).limit(1)) is None:
                db.add_all(
                    [
                        MajorResource(
                            major_id=None,
                            title_en="Academic Advising & Tutoring Center",
                            title_ar="مركز الإرشاد الأكاديمي والدروس المساندة",
                            description_en="Free peer tutoring, study workshops, and writing support for all first-year students.",
                            description_ar="دروس مساندة مجانية وورش مهارات دراسة ودعم في الكتابة لجميع طلاب السنة الأولى.",
                            url="https://acadion.edu/resources/tutoring",
                            resource_type="support",
                            created_by=admin.id,
                        ),
                        MajorResource(
                            major_id=None,
                            title_en="Financial Aid & Installment Guide",
                            title_ar="دليل الدعم المالي وتقسيط الرسوم",
                            description_en="Explore scholarships, fee payment plans, and emergency student grants.",
                            description_ar="تعرّف على المنح الدراسية وخطط تقسيط الرسوم ومساعدات الطوارئ الطلابية.",
                            url="https://acadion.edu/resources/financial-aid",
                            resource_type="guide",
                            created_by=admin.id,
                        ),
                        MajorResource(
                            major_id=majors_by_uci[9119].id if 9119 in majors_by_uci else None,
                            title_en="Informatics Engineering Study Lab",
                            title_ar="مختبر دراسة هندسة المعلوماتية",
                            description_en="Weekly office hours and programming practice sets for Informatics first-year courses.",
                            description_ar="ساعات مكتبية أسبوعية وتمارين برمجة لمقررات السنة الأولى في هندسة المعلوماتية.",
                            url="https://acadion.edu/resources/informatics-lab",
                            resource_type="link",
                            created_by=admin.id,
                        ),
                    ]
                )

            if db.scalar(select(AdvisorAvailabilitySlot.id).limit(1)) is None:
                base = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) + timedelta(days=1)
                for adv in advisors:
                    for offset in (10, 14, 34):
                        starts = base + timedelta(hours=offset)
                        db.add(
                            AdvisorAvailabilitySlot(
                                advisor_id=adv.id,
                                starts_at=starts,
                                ends_at=starts + timedelta(minutes=30),
                                location="Advising Office / Online",
                                is_booked=False,
                            )
                        )

            if db.scalar(select(Announcement.id).limit(1)) is None:
                for adv in advisors:
                    db.add(
                        Announcement(
                            author_id=adv.id,
                            title="Midterm Check-in & Office Hours",
                            body="Please review your weekly study plan and book an advising slot this week if you need help with any course.",
                        )
                    )

            target_student = (
                db.get(Student, viewer_user.student_id)
                if viewer_user and viewer_user.student_id
                else first_assigned
            )
            if target_student is not None:
                if db.scalar(select(StudentGoal.id).where(StudentGoal.student_id == target_student.id)) is None:
                    db.add(
                        StudentGoal(
                            student_id=target_student.id,
                            title="Complete all weekly problem sets before Friday",
                            target_date=date.today() + timedelta(days=14),
                            progress=45,
                            status="active",
                        )
                    )
                if db.scalar(select(StudentTask.id).where(StudentTask.student_id == target_student.id)) is None:
                    db.add(
                        StudentTask(
                            student_id=target_student.id,
                            title="Review Semester 2 study schedule with your professor",
                            description="Bring questions about your toughest module to our next advising check-in.",
                            category="academic",
                            due_date=date.today() + timedelta(days=5),
                            created_by=target_student.advisor_id or admin.id,
                        )
                    )
            if assigned_count:
                print(f"Backfilled {assigned_count} major-matched student assignments.")

        existing = db.scalar(
            select(Cohort).where(
                Cohort.name == DEMO_COHORT_NAME,
                Cohort.is_demo.is_(True),
                Cohort.deleted_at.is_(None),
            )
        )
        if existing is not None:
            _backfill_connected_demo_data(existing.id)
            db.commit()
            print(f"Demo cohort '{DEMO_COHORT_NAME}' already exists (id={existing.id}); connected workflow data ensured.")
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
            course_code = int(dumped["course"])
            major = majors_by_uci.get(course_code)

            student = Student(
                external_student_id=f"DEMO-26-{i:04d}",
                full_name=_demo_student_name(i),
                email=f"student{i:04d}@demo.acadion.edu",
                cohort_id=cohort.id,
                major_id=major.id if major else None,
                features=dumped,
                course=course_code,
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

        _backfill_connected_demo_data(cohort.id)
        db.commit()
        print(
            f"Seeded demo cohort '{DEMO_COHORT_NAME}' with {count} students "
            f"(high={tier_counts['high']}, medium={tier_counts['medium']}, low={tier_counts['low']}) "
            f"and {min(20, len(high_risk_students))} cases."
        )


if __name__ == "__main__":
    seed_demo()
