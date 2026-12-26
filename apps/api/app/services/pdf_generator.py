"""Server-side A4 PDF generation using ReportLab with full Arabic shaping and RTL support."""

from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
import re

import arabic_reshaper
from bidi.algorithm import get_display
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.db.models import Case, CaseNote, Prediction, Student, User
from app.services.student_feedback import build_student_feedback

_ARABIC_RE = re.compile(r"[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]")
_FONT_REGISTERED: str | None = None

PETROL_DARK = colors.HexColor("#0E4A52")
PETROL_MAIN = colors.HexColor("#12707A")
PETROL_TINT = colors.HexColor("#E8F4F5")
SLATE_TEXT = colors.HexColor("#111A1B")
SLATE_MUTED = colors.HexColor("#4B5B5E")
BORDER_COLOR = colors.HexColor("#D2DADB")
RISK_HIGH = colors.HexColor("#DC2626")
RISK_MED = colors.HexColor("#D97706")
RISK_LOW = colors.HexColor("#16A34A")


def _ensure_unicode_font() -> str:
    """Register a TrueType font that supports both Latin and Arabic glyphs."""
    global _FONT_REGISTERED
    if _FONT_REGISTERED:
        return _FONT_REGISTERED

    candidate_paths = [
        # Linux / Docker fonts
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        Path("/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf"),
        Path("/usr/share/fonts/truetype/freefont/FreeSans.ttf"),
        # Windows system fonts (Arabic + Latin)
        Path("C:/Windows/Fonts/arial.ttf"),
        Path("C:/Windows/Fonts/tahoma.ttf"),
        Path("C:/Windows/Fonts/segoeui.ttf"),
    ]
    for path in candidate_paths:
        if path.exists():
            try:
                pdfmetrics.registerFont(TTFont("AcadionUnicode", str(path)))
                _FONT_REGISTERED = "AcadionUnicode"
                return _FONT_REGISTERED
            except Exception:
                continue

    _FONT_REGISTERED = "Helvetica"
    return _FONT_REGISTERED


def shape_text(text: str) -> str:
    """Apply Arabic glyph reshaping and BiDi reordering when Arabic characters are present."""
    if not text:
        return ""
    if _ARABIC_RE.search(text):
        reshaped = arabic_reshaper.reshape(text)
        return get_display(reshaped)
    return text


def _make_styles(font_name: str, is_ar: bool) -> dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    align = TA_RIGHT if is_ar else TA_LEFT
    return {
        "title": ParagraphStyle(
            "AcadionTitle",
            parent=base["Title"],
            fontName=font_name,
            fontSize=17,
            leading=22,
            textColor=colors.white,
            alignment=align,
        ),
        "subtitle": ParagraphStyle(
            "AcadionSubtitle",
            parent=base["Normal"],
            fontName=font_name,
            fontSize=9.5,
            leading=13,
            textColor=colors.HexColor("#D1ECEE"),
            alignment=align,
        ),
        "h2": ParagraphStyle(
            "AcadionH2",
            parent=base["Heading2"],
            fontName=font_name,
            fontSize=12,
            leading=16,
            textColor=PETROL_DARK,
            spaceBefore=8,
            spaceAfter=4,
            alignment=align,
        ),
        "body": ParagraphStyle(
            "AcadionBody",
            parent=base["Normal"],
            fontName=font_name,
            fontSize=9.8,
            leading=14.5,
            textColor=SLATE_TEXT,
            alignment=align,
        ),
        "muted": ParagraphStyle(
            "AcadionMuted",
            parent=base["Normal"],
            fontName=font_name,
            fontSize=8.5,
            leading=12,
            textColor=SLATE_MUTED,
            alignment=align,
        ),
        "cell": ParagraphStyle(
            "AcadionCell",
            parent=base["Normal"],
            fontName=font_name,
            fontSize=9,
            leading=13,
            textColor=SLATE_TEXT,
            alignment=align,
        ),
    }


def _draw_page_footer(canvas, doc, footer_note: str, font_name: str) -> None:
    canvas.saveState()
    canvas.setStrokeColor(BORDER_COLOR)
    canvas.setLineWidth(0.5)
    canvas.line(18 * mm, 16 * mm, A4[0] - 18 * mm, 16 * mm)
    canvas.setFont(font_name, 8)
    canvas.setFillColor(SLATE_MUTED)
    canvas.drawString(18 * mm, 11 * mm, shape_text(footer_note))
    page_label = f"Page {doc.page}"
    canvas.drawRightString(A4[0] - 18 * mm, 11 * mm, page_label)
    canvas.restoreState()


def generate_student_feedback_pdf(
    student: Student,
    advisor: User | None,
    lang: str = "en",
) -> bytes:
    """Generate a supportive 1-2 page A4 Student Feedback PDF.

    Strictly omits raw risk %, demographics, financial details, and ML model names.
    """
    is_ar = lang == "ar"
    font_name = _ensure_unicode_font()
    styles = _make_styles(font_name, is_ar)
    feedback = build_student_feedback(student, advisor, lang=lang)
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=22 * mm,
        title=f"ACADION Student Progress Notice - {student.external_student_id}",
    )

    story: list = []

    # Header banner
    header_tbl = Table(
        [
            [Paragraph(shape_text(feedback.headline), styles["title"])],
            [
                Paragraph(
                    shape_text(
                        f"ACADION · {student.external_student_id} · {now_str}"
                    ),
                    styles["subtitle"],
                )
            ],
        ],
        colWidths=[174 * mm],
    )
    header_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PETROL_DARK),
                ("TOPPADDING", (0, 0), (-1, 0), 12),
                ("BOTTOMPADDING", (0, -1), (-1, -1), 12),
                ("LEFTPADDING", (0, 0), (-1, -1), 14),
                ("RIGHTPADDING", (0, 0), (-1, -1), 14),
            ]
        )
    )
    story.append(header_tbl)
    story.append(Spacer(1, 10))

    # Friendly Opening Notice
    story.append(Paragraph(shape_text(feedback.opening_note), styles["body"]))
    story.append(Spacer(1, 10))

    # What is going well
    well_items = [
        Paragraph(
            shape_text("ما يسير بشكل جيد" if is_ar else "What is going well"),
            styles["h2"],
        )
    ]
    for item in feedback.going_well:
        well_items.append(Paragraph(shape_text(f"• {item}"), styles["body"]))
    story.append(KeepTogether(well_items))
    story.append(Spacer(1, 8))

    # Areas needing attention
    attn_items = [
        Paragraph(
            shape_text("مجالات تحتاج إلى اهتمام مبكر" if is_ar else "Areas that need attention"),
            styles["h2"],
        )
    ]
    for item in feedback.needs_attention:
        attn_items.append(Paragraph(shape_text(f"• {item}"), styles["body"]))
    story.append(KeepTogether(attn_items))
    story.append(Spacer(1, 10))

    # 3-5 Specific Actions Table
    action_header = (
        [
            Paragraph(shape_text("الإطار الزمني"), styles["cell"]),
            Paragraph(shape_text("التفاصيل"), styles["cell"]),
            Paragraph(shape_text("الخطوة المقترحة"), styles["cell"]),
        ]
        if is_ar
        else [
            Paragraph("Action Step", styles["cell"]),
            Paragraph("Details", styles["cell"]),
            Paragraph("Timeline", styles["cell"]),
        ]
    )
    action_rows = [action_header]
    for step in feedback.action_plan:
        if is_ar:
            action_rows.append(
                [
                    Paragraph(shape_text(step.timeline), styles["cell"]),
                    Paragraph(shape_text(step.detail), styles["cell"]),
                    Paragraph(shape_text(step.title), styles["cell"]),
                ]
            )
        else:
            action_rows.append(
                [
                    Paragraph(shape_text(step.title), styles["cell"]),
                    Paragraph(shape_text(step.detail), styles["cell"]),
                    Paragraph(shape_text(step.timeline), styles["cell"]),
                ]
            )

    col_widths = [34 * mm, 92 * mm, 48 * mm] if is_ar else [48 * mm, 92 * mm, 34 * mm]
    action_tbl = Table(action_rows, colWidths=col_widths, repeatRows=1)
    action_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), PETROL_TINT),
                ("TEXTCOLOR", (0, 0), (-1, 0), PETROL_DARK),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_COLOR),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    story.append(
        KeepTogether(
            [
                Paragraph(
                    shape_text("خطتك العملية للأسابيع القادمة" if is_ar else "Recommended Next Steps"),
                    styles["h2"],
                ),
                action_tbl,
            ]
        )
    )
    story.append(Spacer(1, 12))

    # Advisor Contact & Meeting Invitation Box
    advisor_box = Table(
        [
            [
                Paragraph(
                    shape_text(
                        "مرشدك الأكاديمي ودعوة للاجتماع"
                        if is_ar
                        else "Your Academic Advisor & Meeting Invitation"
                    ),
                    styles["h2"],
                )
            ],
            [Paragraph(shape_text(feedback.meeting_invitation), styles["body"])],
            [
                Paragraph(
                    shape_text(
                        f"{feedback.advisor_name}  |  {feedback.advisor_email}  |  {feedback.advisor_office_hours}"
                    ),
                    styles["muted"],
                )
            ],
        ],
        colWidths=[174 * mm],
    )
    advisor_box.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PETROL_TINT),
                ("BOX", (0, 0), (-1, -1), 0.75, PETROL_MAIN),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
            ]
        )
    )
    story.append(KeepTogether([advisor_box]))

    footer_note = (
        "ACADION · ملخص دعم أكاديمي للطالب"
        if is_ar
        else "ACADION · Student Academic Support Notice"
    )
    doc.build(
        story,
        onFirstPage=lambda c, d: _draw_page_footer(c, d, footer_note, font_name),
        onLaterPages=lambda c, d: _draw_page_footer(c, d, footer_note, font_name),
    )
    return buf.getvalue()


def generate_advisor_report_pdf(
    student: Student,
    latest_prediction: Prediction | None,
    active_case: Case | None,
    notes: list[CaseNote],
    advisor: User | None,
    lang: str = "en",
) -> bytes:
    """Generate the full Professor/Advisor A4 Briefing PDF with risk, factors, academic record, and case notes."""
    is_ar = lang == "ar"
    font_name = _ensure_unicode_font()
    styles = _make_styles(font_name, is_ar)
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    f = student.features or {}

    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=22 * mm,
        title=f"ACADION Advisor Briefing - {student.external_student_id}",
    )

    story: list = []

    # Header
    title_text = (
        f"تقرير المرشد الأكاديمي — {student.external_student_id}"
        if is_ar
        else f"Advisor Early-Warning Briefing — {student.external_student_id}"
    )
    sub_text = (
        f"Generated {now_str} · Model: {latest_prediction.model_name if latest_prediction else 'N/A'} "
        f"v{latest_prediction.model_version if latest_prediction else '1.0'}"
    )
    header_tbl = Table(
        [
            [Paragraph(shape_text(title_text), styles["title"])],
            [Paragraph(shape_text(sub_text), styles["subtitle"])],
        ],
        colWidths=[174 * mm],
    )
    header_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PETROL_DARK),
                ("TOPPADDING", (0, 0), (-1, 0), 12),
                ("BOTTOMPADDING", (0, -1), (-1, -1), 12),
                ("LEFTPADDING", (0, 0), (-1, -1), 14),
                ("RIGHTPADDING", (0, 0), (-1, -1), 14),
            ]
        )
    )
    story.append(header_tbl)
    story.append(Spacer(1, 10))

    # Risk Summary Strip
    prob_pct = f"{latest_prediction.dropout_probability * 100:.1f}%" if latest_prediction else "Unscreened"
    tier = (latest_prediction.risk_level.upper() if latest_prediction else "N/A")
    case_status = active_case.status if active_case else "No active case"
    summary_tbl = Table(
        [
            [
                Paragraph(shape_text("Dropout Probability" if not is_ar else "احتمالية التسرب"), styles["muted"]),
                Paragraph(shape_text("Risk Tier" if not is_ar else "مستوى الخطورة"), styles["muted"]),
                Paragraph(shape_text("Case Status" if not is_ar else "حالة المتابعة"), styles["muted"]),
                Paragraph(shape_text("Assigned Advisor" if not is_ar else "المرشد المسؤول"), styles["muted"]),
            ],
            [
                Paragraph(shape_text(prob_pct), styles["h2"]),
                Paragraph(shape_text(tier), styles["h2"]),
                Paragraph(shape_text(case_status), styles["cell"]),
                Paragraph(shape_text(advisor.name if advisor else "Unassigned"), styles["cell"]),
            ],
        ],
        colWidths=[42 * mm, 36 * mm, 44 * mm, 52 * mm],
    )
    summary_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PETROL_TINT),
                ("BOX", (0, 0), (-1, -1), 0.75, BORDER_COLOR),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER_COLOR),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(KeepTogether([summary_tbl]))
    story.append(Spacer(1, 10))

    # Academic Record Table (Sem 1 vs Sem 2)
    acad_tbl = Table(
        [
            [
                Paragraph("Metric", styles["cell"]),
                Paragraph("Semester 1", styles["cell"]),
                Paragraph("Semester 2", styles["cell"]),
            ],
            [
                Paragraph("Enrolled Units", styles["cell"]),
                Paragraph(str(f.get("cu_1st_sem_enrolled", 0)), styles["cell"]),
                Paragraph(str(f.get("cu_2nd_sem_enrolled", 0)), styles["cell"]),
            ],
            [
                Paragraph("Approved Units", styles["cell"]),
                Paragraph(str(f.get("cu_1st_sem_approved", 0)), styles["cell"]),
                Paragraph(str(f.get("cu_2nd_sem_approved", 0)), styles["cell"]),
            ],
            [
                Paragraph("Pass Rate", styles["cell"]),
                Paragraph(f"{student.sem1_pass_rate * 100:.0f}%", styles["cell"]),
                Paragraph(f"{student.sem2_pass_rate * 100:.0f}%", styles["cell"]),
            ],
            [
                Paragraph("Average Grade (/20)", styles["cell"]),
                Paragraph(f"{float(f.get('cu_1st_sem_grade', 0)):.2f}", styles["cell"]),
                Paragraph(f"{float(f.get('cu_2nd_sem_grade', 0)):.2f}", styles["cell"]),
            ],
            [
                Paragraph("Financial Standing", styles["cell"]),
                Paragraph(
                    f"Tuition: {'Up to date' if student.tuition_fees_up_to_date == 1 else 'Overdue'}",
                    styles["cell"],
                ),
                Paragraph(
                    f"Debtor: {'Yes' if student.debtor == 1 else 'No'} | Scholarship: {'Yes' if student.scholarship_holder == 1 else 'No'}",
                    styles["cell"],
                ),
            ],
        ],
        colWidths=[54 * mm, 60 * mm, 60 * mm],
    )
    acad_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), PETROL_TINT),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_COLOR),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(
        KeepTogether(
            [
                Paragraph(
                    shape_text("السجل الأكاديمي والمالي" if is_ar else "Academic & Financial Record"),
                    styles["h2"],
                ),
                acad_tbl,
            ]
        )
    )
    story.append(Spacer(1, 10))

    # Key Risk Drivers
    reasons = (latest_prediction.reasons or []) if latest_prediction else []
    driver_block = [
        Paragraph(
            shape_text("العوامل الرئيسية المؤثرة" if is_ar else "Main Contributing Factors"),
            styles["h2"],
        )
    ]
    if reasons:
        for r in reasons[:6]:
            direction = "+" if r.get("direction") == "risk" else "-"
            driver_block.append(
                Paragraph(shape_text(f"[{direction}] {r.get('label', '')}"), styles["body"])
            )
    else:
        driver_block.append(Paragraph("No prediction factors recorded yet.", styles["muted"]))
    story.append(KeepTogether(driver_block))
    story.append(Spacer(1, 8))

    # Recommended Interventions
    interventions = (latest_prediction.interventions or []) if latest_prediction else []
    int_block = [
        Paragraph(
            shape_text("التدخلات الموصى بها وخطة المتابعة" if is_ar else "Recommended Interventions & Follow-up Plan"),
            styles["h2"],
        )
    ]
    if interventions:
        for inv in interventions:
            int_block.append(
                Paragraph(
                    shape_text(
                        f"• [{inv.get('priority', 'medium').upper()}] {inv.get('category', '')}: {inv.get('action', '')}"
                    ),
                    styles["body"],
                )
            )
    else:
        int_block.append(Paragraph("Standard periodic advising check-in recommended.", styles["body"]))
    story.append(KeepTogether(int_block))
    story.append(Spacer(1, 8))

    # Case Notes
    if notes:
        notes_block = [
            Paragraph(
                shape_text("ملاحظات الحالة" if is_ar else "Case History & Advisor Notes"),
                styles["h2"],
            )
        ]
        for n in notes[:8]:
            ts = n.created_at.strftime("%Y-%m-%d %H:%M") if n.created_at else ""
            notes_block.append(Paragraph(shape_text(f"[{ts}] {n.body}"), styles["body"]))
        story.append(KeepTogether(notes_block))
        story.append(Spacer(1, 8))

    # Mandatory Disclaimer
    disclaimer = (
        "تنبيه مهم: هذه التنبؤات مخصصة لدعم قرار المرشد الأكاديمي البشري فقط، ولا يجوز استخدامها أبداً لفرض عقوبات أكاديمية أو مالية تلقائية."
        if is_ar
        else "IMPORTANT: Predictions support human academic advisor judgment and must never trigger automatic academic or financial penalties."
    )
    story.append(Paragraph(shape_text(disclaimer), styles["muted"]))

    footer_note = "ACADION · Confidential Advisor Briefing"
    doc.build(
        story,
        onFirstPage=lambda c, d: _draw_page_footer(c, d, footer_note, font_name),
        onLaterPages=lambda c, d: _draw_page_footer(c, d, footer_note, font_name),
    )
    return buf.getvalue()
