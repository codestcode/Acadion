"""Single source of truth for advisor intervention recommendations."""

from typing import Any

from app.core.risk import RiskLevel, compute_pass_rate


def recommend_interventions(
    features: dict[str, Any],
    risk_level: RiskLevel,
) -> list[dict[str, str]]:
    """Return recommended advisor intervention tags based on concept doc rules.

    Categories:
      - Academic Support: low Sem 2 pass rate (<50%), 0 approved units in Sem 2, or Sem 1->2 drop
      - Financial Support: Debtor == 1 or Tuition fees up to date == 0
      - Urgent Advisor Follow-Up: High risk (>= 70%)
    """
    tags: list[dict[str, str]] = []

    enr1 = int(features.get("cu_1st_sem_enrolled", 0))
    app1 = int(features.get("cu_1st_sem_approved", 0))
    enr2 = int(features.get("cu_2nd_sem_enrolled", 0))
    app2 = int(features.get("cu_2nd_sem_approved", 0))
    grd1 = float(features.get("cu_1st_sem_grade", 0.0))
    grd2 = float(features.get("cu_2nd_sem_grade", 0.0))

    sem1_rate = compute_pass_rate(app1, enr1)
    sem2_rate = compute_pass_rate(app2, enr2)
    pass_drop = sem1_rate - sem2_rate
    grade_drop = grd1 - grd2

    academic_trigger = (
        (enr2 > 0 and sem2_rate < 0.50)
        or (enr2 > 0 and app2 == 0)
        or pass_drop >= 0.20
        or grade_drop >= 2.0
    )
    if academic_trigger:
        tags.append(
            {
                "category": "Academic Support",
                "action": "Schedule tutoring and academic advising review",
                "priority": "high" if (enr2 > 0 and app2 == 0) else "medium",
            }
        )

    debtor = int(features.get("debtor", 0))
    tuition_ok = int(features.get("tuition_fees_up_to_date", 1))
    if debtor == 1 or tuition_ok == 0:
        tags.append(
            {
                "category": "Financial Support",
                "action": "Connect with Financial Aid for payment plan or emergency grant",
                "priority": "high" if tuition_ok == 0 else "medium",
            }
        )

    if risk_level == "high":
        tags.append(
            {
                "category": "Urgent Advisor Follow-Up",
                "action": "Initiate immediate 1-on-1 advisor outreach within 48 hours",
                "priority": "high",
            }
        )

    return tags
