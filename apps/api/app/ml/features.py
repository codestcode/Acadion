"""Exact 36-feature UCI 697 input schema and column mappings."""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


FIELD_TO_UCI_COLUMN: dict[str, str] = {
    "marital_status": "Marital Status",
    "application_mode": "Application mode",
    "application_order": "Application order",
    "course": "Course",
    "daytime_evening_attendance": "Daytime/evening attendance",
    "previous_qualification": "Previous qualification",
    "previous_qualification_grade": "Previous qualification (grade)",
    "nationality": "Nacionality",
    "mothers_qualification": "Mother's qualification",
    "fathers_qualification": "Father's qualification",
    "mothers_occupation": "Mother's occupation",
    "fathers_occupation": "Father's occupation",
    "admission_grade": "Admission grade",
    "displaced": "Displaced",
    "educational_special_needs": "Educational special needs",
    "debtor": "Debtor",
    "tuition_fees_up_to_date": "Tuition fees up to date",
    "gender": "Gender",
    "scholarship_holder": "Scholarship holder",
    "age_at_enrollment": "Age at enrollment",
    "international": "International",
    "cu_1st_sem_credited": "Curricular units 1st sem (credited)",
    "cu_1st_sem_enrolled": "Curricular units 1st sem (enrolled)",
    "cu_1st_sem_evaluations": "Curricular units 1st sem (evaluations)",
    "cu_1st_sem_approved": "Curricular units 1st sem (approved)",
    "cu_1st_sem_grade": "Curricular units 1st sem (grade)",
    "cu_1st_sem_without_evaluations": "Curricular units 1st sem (without evaluations)",
    "cu_2nd_sem_credited": "Curricular units 2nd sem (credited)",
    "cu_2nd_sem_enrolled": "Curricular units 2nd sem (enrolled)",
    "cu_2nd_sem_evaluations": "Curricular units 2nd sem (evaluations)",
    "cu_2nd_sem_approved": "Curricular units 2nd sem (approved)",
    "cu_2nd_sem_grade": "Curricular units 2nd sem (grade)",
    "cu_2nd_sem_without_evaluations": "Curricular units 2nd sem (without evaluations)",
    "unemployment_rate": "Unemployment rate",
    "inflation_rate": "Inflation rate",
    "gdp": "GDP",
}

UCI_COLUMN_TO_FIELD: dict[str, str] = {v: k for k, v in FIELD_TO_UCI_COLUMN.items()}


class StudentFeaturesRequest(BaseModel):
    """All 36 original student features required by the UCI 697 dropout models."""

    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "marital_status": 1,
                "application_mode": 17,
                "application_order": 5,
                "course": 171,
                "daytime_evening_attendance": 1,
                "previous_qualification": 1,
                "previous_qualification_grade": 122.0,
                "nationality": 1,
                "mothers_qualification": 19,
                "fathers_qualification": 12,
                "mothers_occupation": 5,
                "fathers_occupation": 9,
                "admission_grade": 127.3,
                "displaced": 1,
                "educational_special_needs": 0,
                "debtor": 0,
                "tuition_fees_up_to_date": 1,
                "gender": 1,
                "scholarship_holder": 0,
                "age_at_enrollment": 20,
                "international": 0,
                "cu_1st_sem_credited": 0,
                "cu_1st_sem_enrolled": 6,
                "cu_1st_sem_evaluations": 6,
                "cu_1st_sem_approved": 0,
                "cu_1st_sem_grade": 0.0,
                "cu_1st_sem_without_evaluations": 0,
                "cu_2nd_sem_credited": 0,
                "cu_2nd_sem_enrolled": 6,
                "cu_2nd_sem_evaluations": 6,
                "cu_2nd_sem_approved": 0,
                "cu_2nd_sem_grade": 0.0,
                "cu_2nd_sem_without_evaluations": 0,
                "unemployment_rate": 10.8,
                "inflation_rate": 1.4,
                "gdp": 1.74,
            }
        },
    )

    marital_status: int = Field(..., description="Marital status code (UCI categorical ID)")
    application_mode: int = Field(..., description="Application mode code (UCI categorical ID)")
    application_order: int = Field(..., ge=0, le=9, description="Application preference order (0-9)")
    course: int = Field(..., description="Course / major code (UCI categorical ID)")
    daytime_evening_attendance: int = Field(..., ge=0, le=1, description="1 = daytime, 0 = evening")
    previous_qualification: int = Field(..., description="Previous qualification code (UCI categorical ID)")
    previous_qualification_grade: float = Field(
        ..., ge=0.0, le=200.0, description="Previous qualification grade (0-200)"
    )
    nationality: int = Field(..., description="Nationality code (UCI 'Nacionality' categorical ID)")
    mothers_qualification: int = Field(..., description="Mother's qualification code (UCI categorical ID)")
    fathers_qualification: int = Field(..., description="Father's qualification code (UCI categorical ID)")
    mothers_occupation: int = Field(..., description="Mother's occupation code (UCI categorical ID)")
    fathers_occupation: int = Field(..., description="Father's occupation code (UCI categorical ID)")
    admission_grade: float = Field(..., ge=0.0, le=200.0, description="Admission grade (0-200)")
    displaced: int = Field(..., ge=0, le=1, description="1 = displaced student, 0 = no")
    educational_special_needs: int = Field(..., ge=0, le=1, description="1 = yes, 0 = no")
    debtor: int = Field(..., ge=0, le=1, description="1 = student is a debtor, 0 = no")
    tuition_fees_up_to_date: int = Field(..., ge=0, le=1, description="1 = tuition up to date, 0 = overdue")
    gender: int = Field(..., ge=0, le=1, description="1 = male, 0 = female")
    scholarship_holder: int = Field(..., ge=0, le=1, description="1 = scholarship holder, 0 = no")
    age_at_enrollment: int = Field(..., ge=15, le=100, description="Student age at enrollment")
    international: int = Field(..., ge=0, le=1, description="1 = international student, 0 = no")
    cu_1st_sem_credited: int = Field(..., ge=0, description="1st semester curricular units credited")
    cu_1st_sem_enrolled: int = Field(..., ge=0, description="1st semester curricular units enrolled")
    cu_1st_sem_evaluations: int = Field(..., ge=0, description="1st semester curricular units evaluations")
    cu_1st_sem_approved: int = Field(..., ge=0, description="1st semester curricular units approved")
    cu_1st_sem_grade: float = Field(..., ge=0.0, le=20.0, description="1st semester average grade (0-20)")
    cu_1st_sem_without_evaluations: int = Field(
        ..., ge=0, description="1st semester units without evaluations"
    )
    cu_2nd_sem_credited: int = Field(..., ge=0, description="2nd semester curricular units credited")
    cu_2nd_sem_enrolled: int = Field(..., ge=0, description="2nd semester curricular units enrolled")
    cu_2nd_sem_evaluations: int = Field(..., ge=0, description="2nd semester curricular units evaluations")
    cu_2nd_sem_approved: int = Field(..., ge=0, description="2nd semester curricular units approved")
    cu_2nd_sem_grade: float = Field(..., ge=0.0, le=20.0, description="2nd semester average grade (0-20)")
    cu_2nd_sem_without_evaluations: int = Field(
        ..., ge=0, description="2nd semester units without evaluations"
    )
    unemployment_rate: float = Field(..., description="Unemployment rate (%)")
    inflation_rate: float = Field(..., description="Inflation rate (%)")
    gdp: float = Field(..., description="GDP growth indicator")

    def to_uci_record(self) -> dict[str, Any]:
        """Convert validated snake_case request into exact UCI 697 column dictionary."""
        dumped = self.model_dump()
        return {uci_col: dumped[field_name] for field_name, uci_col in FIELD_TO_UCI_COLUMN.items()}
