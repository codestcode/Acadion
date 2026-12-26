"""Server-side CSV parsing and row-level validation against the 36-feature UCI 697 schema."""

import csv
import io
from dataclasses import dataclass
from typing import Any

from pydantic import ValidationError

from app.core.config import get_settings
from app.core.errors import AppError
from app.ml.features import FIELD_TO_UCI_COLUMN, StudentFeaturesRequest

# Lookup mapping normalized header names (both snake_case and UCI headers) -> snake_case field
_HEADER_MAP: dict[str, str] = {}
for _snake, _uci in FIELD_TO_UCI_COLUMN.items():
    _HEADER_MAP[_snake.lower()] = _snake
    _HEADER_MAP[_uci.lower()] = _snake

_ID_HEADERS = {"external_student_id", "student_id", "id"}
_EMAIL_HEADERS = {"email", "student_email", "email_address"}
REQUIRED_FIELDS = set(FIELD_TO_UCI_COLUMN.keys())


@dataclass
class CsvRowError:
    row: int
    column: str
    reason: str

    def to_dict(self) -> dict[str, Any]:
        return {"row": self.row, "column": self.column, "reason": self.reason}


@dataclass
class ParsedStudentRow:
    external_student_id: str
    features: StudentFeaturesRequest
    email: str | None = None


@dataclass
class CsvValidationResult:
    valid_rows: list[ParsedStudentRow]
    errors: list[CsvRowError]
    total_rows: int


def parse_and_validate_csv(raw_bytes: bytes) -> CsvValidationResult:
    """Validate CSV size, headers, row count, and every row against StudentFeaturesRequest."""
    settings = get_settings()
    if len(raw_bytes) > settings.max_csv_size_bytes:
        raise AppError(
            code="CSV_TOO_LARGE",
            message=f"CSV exceeds maximum size of {settings.max_csv_size_bytes // (1024 * 1024)} MB.",
            status_code=413,
        )

    try:
        text_content = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise AppError(
            code="CSV_ENCODING_ERROR",
            message="CSV file must be UTF-8 encoded.",
            status_code=422,
        ) from exc

    reader = csv.DictReader(io.StringIO(text_content))
    if not reader.fieldnames:
        raise AppError(
            code="CSV_EMPTY",
            message="CSV file has no header row.",
            status_code=422,
        )

    col_mapping: dict[str, str] = {}
    id_column: str | None = None
    email_column: str | None = None
    for raw_header in reader.fieldnames:
        cleaned = raw_header.strip().lower()
        if cleaned in _ID_HEADERS and id_column is None:
            id_column = raw_header
        elif cleaned in _EMAIL_HEADERS and email_column is None:
            email_column = raw_header
        elif cleaned in _HEADER_MAP:
            col_mapping[raw_header] = _HEADER_MAP[cleaned]

    missing_fields = sorted(REQUIRED_FIELDS - set(col_mapping.values()))
    if missing_fields:
        return CsvValidationResult(
            valid_rows=[],
            errors=[
                CsvRowError(row=1, column=field, reason="Missing required column in CSV header")
                for field in missing_fields
            ],
            total_rows=0,
        )

    valid_rows: list[ParsedStudentRow] = []
    errors: list[CsvRowError] = []
    total_rows = 0

    for row_index, raw_row in enumerate(reader, start=2):
        # Skip completely blank trailing lines
        if not any((v or "").strip() for v in raw_row.values()):
            continue

        total_rows += 1
        if total_rows > settings.max_csv_rows:
            raise AppError(
                code="CSV_TOO_MANY_ROWS",
                message=f"CSV exceeds maximum allowed row count ({settings.max_csv_rows}).",
                status_code=422,
            )

        ext_id = (raw_row.get(id_column, "") or "").strip() if id_column else ""
        if not ext_id:
            ext_id = f"STU-{total_rows:04d}"

        candidate: dict[str, Any] = {}
        row_has_blank = False
        for raw_header, field_name in col_mapping.items():
            val = (raw_row.get(raw_header) or "").strip()
            if val == "":
                errors.append(
                    CsvRowError(row=row_index, column=field_name, reason="Value is required")
                )
                row_has_blank = True
            else:
                candidate[field_name] = val

        if row_has_blank:
            continue

        try:
            validated = StudentFeaturesRequest.model_validate(candidate)
            raw_email = (raw_row.get(email_column, "") or "").strip().lower() if email_column else ""
            valid_rows.append(
                ParsedStudentRow(
                    external_student_id=ext_id,
                    features=validated,
                    email=raw_email if ("@" in raw_email and "." in raw_email) else None,
                )
            )
        except ValidationError as exc:
            for err in exc.errors():
                loc = err.get("loc", ("row",))
                col = str(loc[0]) if loc else "row"
                errors.append(
                    CsvRowError(row=row_index, column=col, reason=err.get("msg", "Invalid value"))
                )

    if total_rows == 0:
        raise AppError(
            code="CSV_NO_ROWS",
            message="CSV file contains headers but no student rows.",
            status_code=422,
        )

    return CsvValidationResult(valid_rows=valid_rows, errors=errors, total_rows=total_rows)
