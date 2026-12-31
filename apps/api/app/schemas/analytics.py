"""Schemas for cohort overview KPIs, risk distributions, drivers, and risk trends."""

from pydantic import BaseModel

from app.schemas.students import StudentListItem


class ActiveModelKPI(BaseModel):
    name: str
    display_name: str
    test_accuracy: float | None = None
    test_roc_auc: float | None = None


class RiskDistributionItem(BaseModel):
    risk_level: str
    count: int
    percentage: float


class CourseRiskItem(BaseModel):
    course: int
    student_count: int
    high_risk_count: int
    average_risk: float


class TopDriverItem(BaseModel):
    code: str
    label: str
    count: int
    percentage: float


class AnalyticsOverviewResponse(BaseModel):
    total_students: int
    screened_students: int
    high_risk_count: int
    high_risk_percentage: float
    medium_risk_count: int
    low_risk_count: int
    average_cohort_risk: float | None = None
    active_model: ActiveModelKPI
    risk_distribution: list[RiskDistributionItem]
    risk_by_course: list[CourseRiskItem]
    top_drivers: list[TopDriverItem]
    priority_students: list[StudentListItem]


class StudentTrendItem(BaseModel):
    student_id: str
    external_student_id: str
    full_name: str | None = None
    course: int
    first_probability: float
    latest_probability: float
    delta_probability: float
    first_risk_level: str
    latest_risk_level: str
    prediction_count: int


class AnalyticsTrendsResponse(BaseModel):
    students_with_history: int
    improved_count: int
    worsened_count: int
    unchanged_count: int
    average_delta: float | None = None
    items: list[StudentTrendItem]


class ConstellationPoint(BaseModel):
    student_id: str
    external_student_id: str
    full_name: str | None = None
    course: int
    dropout_probability: float
    risk_level: str
    sem2_pass_rate: float
    tuition_fees_up_to_date: int
    debtor: int
    active_case_id: str | None = None
    active_case_status: str | None = None


class AnalyticsConstellationResponse(BaseModel):
    total: int
    points: list[ConstellationPoint]
