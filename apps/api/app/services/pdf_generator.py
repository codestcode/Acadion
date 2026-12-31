"""Server-side A4 PDF generation using ReportLab with full Arabic shaping and RTL support."""

from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
import re
import textwrap
from xml.sax.saxutils import escape as xml_escape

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
    Image as RLImage,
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
    """Register a bundled TrueType font that supports both Latin and Arabic glyphs everywhere."""
    global _FONT_REGISTERED
    if _FONT_REGISTERED:
        return _FONT_REGISTERED

    bundled = Path(__file__).resolve().parents[1] / "assets" / "fonts" / "DejaVuSans.ttf"
    candidate_paths = [
        # Bundled open-source Arabic + Latin font (works identically on Windows & Azure Linux)
        bundled,
        # Linux / Docker system fonts
        Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
        Path("/usr/share/fonts/truetype/noto/NotoSansArabic-Regular.ttf"),
        Path("/usr/share/fonts/truetype/freefont/FreeSans.ttf"),
        # Windows system fonts (Arabic + Latin)
        Path("C:/Windows/Fonts/tahoma.ttf"),
        Path("C:/Windows/Fonts/arial.ttf"),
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


def shape_text(text: str, max_chars: int = 72, for_canvas: bool = False) -> str:
    """Apply Arabic glyph reshaping and line-by-line BiDi reordering for crisp RTL rendering.

    Wrapping BEFORE BiDi reordering prevents ReportLab Paragraph from reversing line order
    on multi-line Arabic sentences.
    """
    if not text:
        return ""
    if not _ARABIC_RE.search(text):
        return text if for_canvas else xml_escape(text)

    if for_canvas or len(text) <= max_chars:
        reshaped = arabic_reshaper.reshape(text)
        visual = get_display(reshaped)
        return visual if for_canvas else xml_escape(visual)

    lines: list[str] = []
    for raw_line in text.splitlines():
        wrapped = textwrap.wrap(raw_line, width=max_chars, break_long_words=False) or [""]
        for seg in wrapped:
            reshaped = arabic_reshaper.reshape(seg)
            lines.append(xml_escape(get_display(reshaped)))
    return "<br/>".join(lines)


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


_AR_RISK_TIER = {
    "high": "خطر مرتفع",
    "medium": "خطر متوسط",
    "low": "خطر منخفض",
}

_AR_CASE_STATUS = {
    "new": "جديدة",
    "contacted": "تم التواصل",
    "in_progress": "قيد المتابعة",
    "resolved": "تم الحل",
    "dropped_out": "ترك الدراسة",
}

_AR_DRIVER_CODE = {
    "zero_approved_sem2": "لم يجتز أي مقرر في الفصل الثاني (نسبة النجاح 0%)",
    "low_sem2_pass_rate": "انخفاض نسبة النجاح في الفصل الثاني (أقل من 50%)",
    "sem1_to_sem2_drop": "تراجع نسبة النجاح بين الفصل الأول والفصل الثاني",
    "sem1_to_sem2_grade_drop": "انخفاض متوسط الدرجات بين الفصل الأول والفصل الثاني",
    "tuition_overdue": "الرسوم الدراسية غير مسددة في موعدها",
    "debtor": "توجد مديونية مالية مستحقة للجامعة",
    "no_scholarship": "لا يحصل الطالب على منحة دراسية",
    "older_age": "العمر عند الالتحاق 25 عاماً فأكثر",
}

_AR_INTERVENTION_CAT = {
    "Academic Support": "دعم أكاديمي",
    "Financial Support": "دعم مالي",
    "Urgent Advisor Follow-Up": "متابعة عاجلة من المرشد الأكاديمي",
    "Routine Check-In": "متابعة دورية",
}

_AR_INTERVENTION_ACTION = {
    "Schedule tutoring and academic advising review": "جدولة جلسات تقوية ومراجعة خطة الإرشاد الأكاديمي",
    "Initiate immediate 1-on-1 advisor outreach within 48 hours": "بدء تواصل فردي عاجل من المرشد الأكاديمي خلال ٤٨ ساعة",
    "Refer to financial aid office for tuition payment plan": "الإحالة إلى مكتب الدعم المالي لترتيب خطة سداد الرسوم",
    "Review scholarship eligibility and emergency grant options": "مراجعة أهلية المنح الدراسية وخيارات الدعم الطارئ",
    "Conduct proactive mid-semester progress check-in": "إجراء متابعة استباقية للتقدم الدراسي في منتصف الفصل",
    "Continue standard periodic advising check-ins": "الاستمرار في جلسات المتابعة الإرشادية الدورية",
}

_AR_PRIORITY = {
    "high": "أولوية عالية",
    "medium": "أولوية متوسطة",
    "low": "أولوية منخفضة",
}


def _translate_driver_ar(code: str, fallback: str) -> str:
    if code in _AR_DRIVER_CODE:
        return _AR_DRIVER_CODE[code]
    low = fallback.lower()
    if "passed" in low and "semester 2" in low:
        return "انخفاض عدد المقررات المجتازة في الفصل الثاني"
    if "pass rate dropped" in low:
        return "تراجع ملحوظ في نسبة النجاح بين الفصل الأول والفصل الثاني"
    if "no scholarship" in low:
        return "لا توجد منحة دراسية مسجّلة لتخفيف العبء المالي"
    if "enrolled at age" in low:
        return "الالتحاق بعمر أكبر قد يرتبط بالتزامات إضافية خارج الدراسة"
    if "tuition" in low:
        return "تأخر في سداد الرسوم الدراسية"
    if "debtor" in low:
        return "وجود مديونية مالية مستحقة للجامعة"
    return fallback


def _draw_page_footer(canvas, doc, footer_note: str, font_name: str, is_ar: bool = False) -> None:
    canvas.saveState()
    canvas.setStrokeColor(BORDER_COLOR)
    canvas.setLineWidth(0.5)
    canvas.line(18 * mm, 16 * mm, A4[0] - 18 * mm, 16 * mm)
    canvas.setFont(font_name, 8)
    canvas.setFillColor(SLATE_MUTED)
    page_label = shape_text(f"صفحة {doc.page}", for_canvas=True) if is_ar else f"Page {doc.page}"
    if is_ar:
        canvas.drawRightString(A4[0] - 18 * mm, 11 * mm, shape_text(footer_note, for_canvas=True))
        canvas.drawString(18 * mm, 11 * mm, page_label)
    else:
        canvas.drawString(18 * mm, 11 * mm, shape_text(footer_note, for_canvas=True))
        canvas.drawRightString(A4[0] - 18 * mm, 11 * mm, page_label)
    canvas.restoreState()


def _build_header_banner(title_text: str, sub_text: str, styles: dict[str, ParagraphStyle], is_ar: bool) -> Table:
    """Build a crisp A4 header banner featuring the official ACADION logo mark."""
    logo_path = Path(__file__).resolve().parents[1] / "assets" / "brand" / "acadion-icon.png"
    text_block = [
        Paragraph(shape_text(title_text, max_chars=52), styles["title"]),
        Paragraph(shape_text(sub_text, max_chars=70), styles["subtitle"]),
    ]
    if logo_path.exists():
        logo = RLImage(str(logo_path), width=13 * mm, height=13 * mm)
        if is_ar:
            row = [[text_block, logo]]
            widths = [156 * mm, 18 * mm]
        else:
            row = [[logo, text_block]]
            widths = [18 * mm, 156 * mm]
    else:
        row = [[text_block]]
        widths = [174 * mm]

    tbl = Table(row, colWidths=widths)
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PETROL_DARK),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 10),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
            ]
        )
    )
    return tbl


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

    # Header banner with official ACADION brand mark
    student_display = (
        f"{student.full_name} ({student.external_student_id})"
        if student.full_name
        else student.external_student_id
    )
    story.append(
        _build_header_banner(
            feedback.headline,
            f"ACADION · {student_display} · {now_str}",
            styles,
            is_ar,
        )
    )
    story.append(Spacer(1, 10))

    # Friendly Opening Notice
    story.append(Paragraph(shape_text(feedback.opening_note), styles["body"]))
    story.append(Spacer(1, 8))

    # Academic Progress Summary Table (supportive factual overview — zero risk/model/finance)
    f = student.features or {}
    sem_rows = [
        [
            Paragraph(shape_text("الفصل الدراسي" if is_ar else "Semester"), styles["cell"]),
            Paragraph(shape_text("المسجّلة" if is_ar else "Enrolled"), styles["cell"]),
            Paragraph(shape_text("المجتازة" if is_ar else "Passed"), styles["cell"]),
            Paragraph(shape_text("متوسط الدرجة" if is_ar else "Avg Grade"), styles["cell"]),
            Paragraph(shape_text("نسبة الإنجاز" if is_ar else "Pass Rate"), styles["cell"]),
        ],
        [
            Paragraph(shape_text("الفصل الأول" if is_ar else "Semester 1"), styles["cell"]),
            Paragraph(str(int(f.get("cu_1st_sem_enrolled", 0))), styles["cell"]),
            Paragraph(str(int(f.get("cu_1st_sem_approved", 0))), styles["cell"]),
            Paragraph(f"{float(f.get('cu_1st_sem_grade', 0.0)):.1f} / 20", styles["cell"]),
            Paragraph(f"{student.sem1_pass_rate * 100:.0f}%", styles["cell"]),
        ],
        [
            Paragraph(shape_text("الفصل الثاني" if is_ar else "Semester 2"), styles["cell"]),
            Paragraph(str(int(f.get("cu_2nd_sem_enrolled", 0))), styles["cell"]),
            Paragraph(str(int(f.get("cu_2nd_sem_approved", 0))), styles["cell"]),
            Paragraph(f"{float(f.get('cu_2nd_sem_grade', 0.0)):.1f} / 20", styles["cell"]),
            Paragraph(f"{student.sem2_pass_rate * 100:.0f}%", styles["cell"]),
        ],
    ]
    if is_ar:
        sem_rows = [list(reversed(r)) for r in sem_rows]
    sem_tbl = Table(sem_rows, colWidths=[34 * mm, 32 * mm, 32 * mm, 36 * mm, 40 * mm])
    sem_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), PETROL_TINT),
                ("GRID", (0, 0), (-1, -1), 0.4, BORDER_COLOR),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(
        KeepTogether(
            [
                Paragraph(
                    shape_text("ملخص تقدمك الأكاديمي" if is_ar else "Your Academic Progress Summary"),
                    styles["h2"],
                ),
                sem_tbl,
            ]
        )
    )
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
        onFirstPage=lambda c, d: _draw_page_footer(c, d, footer_note, font_name, is_ar),
        onLaterPages=lambda c, d: _draw_page_footer(c, d, footer_note, font_name, is_ar),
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
    student_display = (
        f"{student.full_name} ({student.external_student_id})"
        if student.full_name
        else student.external_student_id
    )
    title_text = (
        f"تقرير المرشد الأكاديمي — {student_display}"
        if is_ar
        else f"Advisor Early-Warning Briefing — {student_display}"
    )
    model_name = latest_prediction.model_name if latest_prediction else "N/A"
    model_ver = latest_prediction.model_version if latest_prediction else "1.0"
    sub_text = (
        f"تاريخ التقرير: {now_str} · النموذج: {model_name} (الإصدار {model_ver})"
        if is_ar
        else f"Generated {now_str} · Model: {model_name} v{model_ver}"
    )
    story.append(_build_header_banner(title_text, sub_text, styles, is_ar))
    story.append(Spacer(1, 10))

    if latest_prediction and getattr(latest_prediction, "limited_reliability", False):
        rel_note = (
            "تنبيه موثوقية محدودة: هذا الطالب ينتمي إلى تخصص جديد بدون بيانات تدريب تاريخية، لذا اعتمد النموذج على المتوسطات العامة للدفعة."
            if is_ar
            else f"Limited Reliability Notice: {latest_prediction.reliability_reason or 'Custom major without historical training data; overall baseline averages were used.'}"
        )
        story.append(Paragraph(shape_text(rel_note), styles["muted"]))
        story.append(Spacer(1, 6))

    # Risk Summary Strip
    prob_pct = (
        f"{latest_prediction.dropout_probability * 100:.1f}%"
        if latest_prediction
        else ("غير مفحوص" if is_ar else "Unscreened")
    )
    tier = (
        _AR_RISK_TIER.get(latest_prediction.risk_level, latest_prediction.risk_level)
        if (is_ar and latest_prediction)
        else (latest_prediction.risk_level.upper() if latest_prediction else ("غير متاح" if is_ar else "N/A"))
    )
    case_status = (
        _AR_CASE_STATUS.get(active_case.status, active_case.status)
        if (is_ar and active_case)
        else (active_case.status if active_case else ("لا توجد حالة نشطة" if is_ar else "No active case"))
    )
    advisor_label = advisor.name if advisor else ("غير معيّن" if is_ar else "Unassigned")

    summary_headers = (
        [
            Paragraph(shape_text("المرشد الأكاديمي"), styles["muted"]),
            Paragraph(shape_text("حالة المتابعة"), styles["muted"]),
            Paragraph(shape_text("مستوى الخطر"), styles["muted"]),
            Paragraph(shape_text("احتمال ترك الدراسة"), styles["muted"]),
        ]
        if is_ar
        else [
            Paragraph("Dropout Probability", styles["muted"]),
            Paragraph("Risk Tier", styles["muted"]),
            Paragraph("Case Status", styles["muted"]),
            Paragraph("Assigned Advisor", styles["muted"]),
        ]
    )
    summary_values = (
        [
            Paragraph(shape_text(advisor_label), styles["cell"]),
            Paragraph(shape_text(case_status), styles["cell"]),
            Paragraph(shape_text(tier), styles["h2"]),
            Paragraph(shape_text(prob_pct), styles["h2"]),
        ]
        if is_ar
        else [
            Paragraph(shape_text(prob_pct), styles["h2"]),
            Paragraph(shape_text(tier), styles["h2"]),
            Paragraph(shape_text(case_status), styles["cell"]),
            Paragraph(shape_text(advisor_label), styles["cell"]),
        ]
    )
    summary_widths = [52 * mm, 44 * mm, 36 * mm, 42 * mm] if is_ar else [42 * mm, 36 * mm, 44 * mm, 52 * mm]
    summary_tbl = Table([summary_headers, summary_values], colWidths=summary_widths)
    summary_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), PETROL_TINT),
                ("BOX", (0, 0), (-1, -1), 0.75, BORDER_COLOR),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, BORDER_COLOR),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
            ]
        )
    )
    story.append(KeepTogether([summary_tbl]))
    story.append(Spacer(1, 10))

    # Academic Record Table (Sem 1 vs Sem 2, full RTL column order when Arabic)
    tuition_str = (
        ("الرسوم: منتظمة" if student.tuition_fees_up_to_date == 1 else "الرسوم: متأخرة")
        if is_ar
        else f"Tuition: {'Up to date' if student.tuition_fees_up_to_date == 1 else 'Overdue'}"
    )
    debt_schol_str = (
        f"مديونية: {'نعم' if student.debtor == 1 else 'لا'} | منحة: {'نعم' if student.scholarship_holder == 1 else 'لا'}"
        if is_ar
        else f"Debtor: {'Yes' if student.debtor == 1 else 'No'} | Scholarship: {'Yes' if student.scholarship_holder == 1 else 'No'}"
    )

    if is_ar:
        acad_rows = [
            [
                Paragraph(shape_text("الفصل الثاني"), styles["cell"]),
                Paragraph(shape_text("الفصل الأول"), styles["cell"]),
                Paragraph(shape_text("المؤشر"), styles["cell"]),
            ],
            [
                Paragraph(str(f.get("cu_2nd_sem_enrolled", 0)), styles["cell"]),
                Paragraph(str(f.get("cu_1st_sem_enrolled", 0)), styles["cell"]),
                Paragraph(shape_text("المقررات المسجلة"), styles["cell"]),
            ],
            [
                Paragraph(str(f.get("cu_2nd_sem_approved", 0)), styles["cell"]),
                Paragraph(str(f.get("cu_1st_sem_approved", 0)), styles["cell"]),
                Paragraph(shape_text("المقررات المجتازة"), styles["cell"]),
            ],
            [
                Paragraph(f"{student.sem2_pass_rate * 100:.0f}%", styles["cell"]),
                Paragraph(f"{student.sem1_pass_rate * 100:.0f}%", styles["cell"]),
                Paragraph(shape_text("نسبة النجاح"), styles["cell"]),
            ],
            [
                Paragraph(f"{float(f.get('cu_2nd_sem_grade', 0)):.2f}", styles["cell"]),
                Paragraph(f"{float(f.get('cu_1st_sem_grade', 0)):.2f}", styles["cell"]),
                Paragraph(shape_text("متوسط الدرجات (من 20)"), styles["cell"]),
            ],
            [
                Paragraph(shape_text(debt_schol_str), styles["cell"]),
                Paragraph(shape_text(tuition_str), styles["cell"]),
                Paragraph(shape_text("الوضع المالي"), styles["cell"]),
            ],
        ]
        acad_widths = [60 * mm, 60 * mm, 54 * mm]
    else:
        acad_rows = [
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
                Paragraph(tuition_str, styles["cell"]),
                Paragraph(debt_schol_str, styles["cell"]),
            ],
        ]
        acad_widths = [54 * mm, 60 * mm, 60 * mm]

    acad_tbl = Table(acad_rows, colWidths=acad_widths)
    acad_tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), PETROL_TINT),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER_COLOR),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ("LEFTPADDING", (0, 0), (-1, -1), 8),
                ("RIGHTPADDING", (0, 0), (-1, -1), 8),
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
            shape_text("أبرز عوامل احتمال ترك الدراسة" if is_ar else "Main Contributing Factors"),
            styles["h2"],
        )
    ]
    if reasons:
        for r in reasons[:6]:
            code = r.get("code", "")
            raw_label = r.get("label", "")
            label = _translate_driver_ar(code, raw_label) if is_ar else raw_label
            bullet = "•" if is_ar else ("+" if r.get("direction") == "risk" else "-")
            driver_block.append(Paragraph(shape_text(f"{bullet} {label}"), styles["body"]))
    else:
        driver_block.append(
            Paragraph(
                shape_text("لا توجد عوامل مسجلة بعد." if is_ar else "No prediction factors recorded yet."),
                styles["muted"],
            )
        )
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
            cat = inv.get("category", "")
            raw_action = inv.get("action", "")
            prio = str(inv.get("priority", "medium")).lower()
            if is_ar:
                ar_cat = _AR_INTERVENTION_CAT.get(cat, cat)
                ar_act = _AR_INTERVENTION_ACTION.get(raw_action, raw_action)
                ar_prio = _AR_PRIORITY.get(prio, prio)
                line = f"• [{ar_prio}] {ar_cat}: {ar_act}"
            else:
                line = f"• [{prio.upper()}] {cat}: {raw_action}"
            int_block.append(Paragraph(shape_text(line), styles["body"]))
    else:
        int_block.append(
            Paragraph(
                shape_text(
                    "يُوصى بجلسة متابعة إرشادية دورية."
                    if is_ar
                    else "Standard periodic advising check-in recommended."
                ),
                styles["body"],
            )
        )
    story.append(KeepTogether(int_block))
    story.append(Spacer(1, 8))

    # Case Notes
    if notes:
        notes_block = [
            Paragraph(
                shape_text("ملاحظات المرشد الأكاديمي" if is_ar else "Case History & Advisor Notes"),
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
        "تنبيه مهم: تدعم هذه التنبؤات قرار المرشد الأكاديمي البشري فقط، ولا يجوز استخدامها أبداً لفرض عقوبات أكاديمية أو مالية تلقائية."
        if is_ar
        else "IMPORTANT: Predictions support human academic advisor judgment and must never trigger automatic academic or financial penalties."
    )
    story.append(Paragraph(shape_text(disclaimer), styles["muted"]))

    footer_note = (
        "ACADION · تقرير سري للمرشد الأكاديمي"
        if is_ar
        else "ACADION · Confidential Advisor Briefing"
    )
    doc.build(
        story,
        onFirstPage=lambda c, d: _draw_page_footer(c, d, footer_note, font_name, is_ar),
        onLaterPages=lambda c, d: _draw_page_footer(c, d, footer_note, font_name, is_ar),
    )
    return buf.getvalue()
