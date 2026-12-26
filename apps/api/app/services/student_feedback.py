"""Rule-based supportive feedback generator tied strictly to real student academic fields.

For Student PDFs and the Student Portal, this module NEVER exposes raw risk probabilities,
demographics, financial/tuition status, or ML model names.
"""

from dataclasses import dataclass
from typing import Any

from app.db.models import Student, User


@dataclass(frozen=True)
class ActionStep:
    title: str
    detail: str
    timeline: str
    category: str


@dataclass(frozen=True)
class StudentFeedbackSummary:
    headline: str
    opening_note: str
    going_well: list[str]
    needs_attention: list[str]
    action_plan: list[ActionStep]
    advisor_name: str
    advisor_email: str
    advisor_office_hours: str
    meeting_invitation: str


def build_student_feedback(
    student: Student,
    advisor: User | None,
    lang: str = "en",
) -> StudentFeedbackSummary:
    """Derive supportive strengths, focus areas, and 3-5 timed actions from real academic data."""
    is_ar = lang == "ar"
    f: dict[str, Any] = student.features or {}

    sem1_enrolled = int(f.get("cu_1st_sem_enrolled", 0))
    sem1_approved = int(f.get("cu_1st_sem_approved", 0))
    sem1_grade = float(f.get("cu_1st_sem_grade", 0.0))
    sem2_enrolled = int(f.get("cu_2nd_sem_enrolled", 0))
    sem2_approved = int(f.get("cu_2nd_sem_approved", 0))
    sem2_grade = float(f.get("cu_2nd_sem_grade", 0.0))
    sem2_no_eval = int(f.get("cu_2nd_sem_without_evaluations", 0))

    sem1_rate = float(student.sem1_pass_rate or 0.0)
    sem2_rate = float(student.sem2_pass_rate or 0.0)

    going_well: list[str] = []
    needs_attention: list[str] = []
    actions: list[ActionStep] = []

    # --- Strengths (Rule-based from real academic metrics) ---
    if sem1_enrolled > 0 and sem1_rate >= 0.70:
        going_well.append(
            f"أنجزت {sem1_approved} من أصل {sem1_enrolled} مقرراً في الفصل الأول ({round(sem1_rate * 100)}%)."
            if is_ar
            else f"Completed {sem1_approved} of {sem1_enrolled} enrolled units in Semester 1 ({round(sem1_rate * 100)}%)."
        )
    if sem2_enrolled > 0 and sem2_rate >= 0.70:
        going_well.append(
            f"حافظت على معدل إنجاز قوي في الفصل الثاني ({sem2_approved} من {sem2_enrolled} مقرراً)."
            if is_ar
            else f"Maintained a strong completion pace in Semester 2 ({sem2_approved} of {sem2_enrolled} units approved)."
        )
    if sem2_grade >= 12.0 or sem1_grade >= 12.0:
        best_grade = max(sem1_grade, sem2_grade)
        going_well.append(
            f"متوسط درجاتك الأكاديمية يصل إلى {best_grade:.1f}/20، مما يعكس قدرة جيدة على استيعاب المواد."
            if is_ar
            else f"Achieved a solid academic grade average up to {best_grade:.1f}/20, showing strong subject capability."
        )
    if sem2_no_eval == 0 and sem2_enrolled > 0:
        going_well.append(
            "حضرت جميع التقييمات المقررة في الفصل الثاني دون غياب عن الامتحانات."
            if is_ar
            else "Attended all scheduled course evaluations in Semester 2 with no missed assessments."
        )
    if not going_well:
        going_well.append(
            "تسجيلك المستمر في المقررات الدراسية يتيح لنا بناء خطة دعم مبكرة ومخصصة لك هذا الفصل."
            if is_ar
            else "Your active enrollment gives us a great opportunity to build a tailored support plan early in the term."
        )

    # --- Areas needing attention (Real academic fields only; no demographics/finance/risk %) ---
    if sem2_enrolled > 0 and sem2_approved == 0:
        needs_attention.append(
            f"لم تُعتمد بعد أي وحدات من أصل {sem2_enrolled} مقرراً مسجلاً في الفصل الثاني."
            if is_ar
            else f"No approved units recorded yet out of {sem2_enrolled} enrolled units in Semester 2."
        )
    elif sem2_enrolled > 0 and sem2_rate < 0.60:
        needs_attention.append(
            f"معدل إنجاز الفصل الثاني حالياً {round(sem2_rate * 100)}% ({sem2_approved} من {sem2_enrolled}) ويحتاج إلى دعم إضافي."
            if is_ar
            else f"Semester 2 unit completion is currently {round(sem2_rate * 100)}% ({sem2_approved} of {sem2_enrolled}), leaving room for targeted academic support."
        )

    if sem1_rate - sem2_rate >= 0.15:
        needs_attention.append(
            f"انخفض معدل الإنجاز بين الفصل الأول ({round(sem1_rate * 100)}%) والفصل الثاني ({round(sem2_rate * 100)}%)."
            if is_ar
            else f"Course completion dipped from Semester 1 ({round(sem1_rate * 100)}%) to Semester 2 ({round(sem2_rate * 100)}%)."
        )

    if sem2_enrolled > 0 and sem2_grade < 11.0:
        needs_attention.append(
            f"متوسط درجات الفصل الثاني ({sem2_grade:.1f}/20) أقل من المستوى المستهدف (12/20)."
            if is_ar
            else f"Semester 2 grade average ({sem2_grade:.1f}/20) is below the 12.0/20 target benchmark."
        )

    if sem2_no_eval > 0:
        needs_attention.append(
            f"يوجد {sem2_no_eval} مقرر بدون تقييمات مسجلة في الفصل الثاني."
            if is_ar
            else f"{sem2_no_eval} enrolled unit(s) in Semester 2 currently have no recorded evaluations."
        )

    if not needs_attention:
        needs_attention.append(
            "مؤشراتك الأكاديمية مستقرة؛ نوصي بمراجعة دورية للحفاظ على الزخم الدراسي طوال العام."
            if is_ar
            else "Your core academic indicators are on track; periodic check-ins will help keep momentum strong."
        )

    # --- 3-5 Specific Actions with Timeline ---
    actions.append(
        ActionStep(
            title="حجز جلسة إرشاد أكاديمي فردية" if is_ar else "Schedule a 1-on-1 advising check-in",
            detail=(
                "مراجعة خطة المقررات وتحديد أولويات الدراسة لهذا الشهر مع مرشدك الأكاديمي."
                if is_ar
                else "Review your current course load and agree on a focused study roadmap with your advisor."
            ),
            timeline="هذا الأسبوع" if is_ar else "This week",
            category="advising",
        )
    )

    if sem2_rate < 0.65 or sem2_grade < 12.0:
        actions.append(
            ActionStep(
                title="الانضمام إلى مركز الدعم الأكاديمي" if is_ar else "Book peer tutoring for priority courses",
                detail=(
                    "تخصيص جلستين أسبوعياً للمواد التي تحتاج إلى رفع معدل الإنجاز أو الدرجات."
                    if is_ar
                    else "Set up two weekly tutoring or study-group sessions targeting your most challenging courses."
                ),
                timeline="خلال أسبوعين" if is_ar else "Within 2 weeks",
                category="academic",
            )
        )

    if sem2_no_eval > 0:
        actions.append(
            ActionStep(
                title="متابعة التقييمات المعلّقة مع الأساتذة" if is_ar else "Clarify pending course evaluations",
                detail=(
                    "التواصل مع مدرّسي المقررات غير المقيّمة لمعرفة مواعيد الاختبارات أو التسليمات التعويضية."
                    if is_ar
                    else "Contact instructors for unevaluated units to confirm upcoming assessment or makeup deadlines."
                ),
                timeline="خلال ٧ أيام" if is_ar else "Within 7 days",
                category="academic",
            )
        )

    actions.append(
        ActionStep(
            title="بناء جدول مراجعة أسبوعي ثابت" if is_ar else "Create a weekly study schedule",
            detail=(
                "توزيع ساعات المذاكرة على كتل قصيرة (٤٥ دقيقة) قبل مواعيد الاختبارات النصفية."
                if is_ar
                else "Block 3–4 focused 45-minute study sessions per week ahead of upcoming assessments."
            ),
            timeline="الأسبوع القادم" if is_ar else "Next 7 days",
            category="study_skills",
        )
    )

    actions.append(
        ActionStep(
            title="متابعة التقدم بعد ٣٠ يوماً" if is_ar else "30-day progress review",
            detail=(
                "إعادة تقييم مستوى الإنجاز في المقررات وتحديث أهدافك الدراسية لنهاية الفصل."
                if is_ar
                else "Check back in on completed units, recent quiz scores, and updated goals for the rest of the term."
            ),
            timeline="خلال ٣٠ يوماً" if is_ar else "Within 30 days",
            category="followup",
        )
    )

    advisor_name = advisor.name if advisor else ("فريق الإرشاد الأكاديمي" if is_ar else "Academic Advising Office")
    advisor_email = advisor.email if advisor else "advising@acadion.edu"
    advisor_hours = (
        (advisor.office_hours if advisor and advisor.office_hours else None)
        or ("الأحد – الخميس، 10:00 صباحاً – 2:00 ظهراً" if is_ar else "Mon–Thu, 10:00 AM – 2:00 PM")
    )

    headline = (
        "رسالة دعم ومتابعة أكاديمية مبكرة"
        if is_ar
        else "Early Academic Support & Progress Summary"
    )
    opening_note = (
        "نحرص في جامعتك على دعم نجاحك الدراسي منذ الخطوات الأولى. أعددنا لك هذا الملخص الودّي لمساعدتك على البناء على نقاط قوتك ومعالجة أي تحديات مبكراً."
        if is_ar
        else "We want to support your success throughout your first year. This brief progress notice highlights what is going well and outlines practical next steps we can take together."
    )
    meeting_invitation = (
        f"يسعد {advisor_name} بلقائك في جلسة سريعة مدتها ٢٠ دقيقة لمناقشة هذه الخطة والإجابة عن أي استفسارات."
        if is_ar
        else f"{advisor_name} would be glad to meet with you for a quick 20-minute check-in to tailor this plan and connect you with campus resources."
    )

    return StudentFeedbackSummary(
        headline=headline,
        opening_note=opening_note,
        going_well=going_well,
        needs_attention=needs_attention,
        action_plan=actions[:5],
        advisor_name=advisor_name,
        advisor_email=advisor_email,
        advisor_office_hours=advisor_hours,
        meeting_invitation=meeting_invitation,
    )
