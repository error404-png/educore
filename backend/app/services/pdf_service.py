import re
from io import BytesIO
from typing import Any
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.schemas.common import AttendanceSummary, ExamMarkItem, SchoolInfo

BRAND_PRIMARY = colors.HexColor("#1E40AF")
BRAND_DARK = colors.HexColor("#0F172A")
BRAND_MUTED = colors.HexColor("#64748B")
SURFACE_BG = colors.HexColor("#F8FAFC")
BORDER_GRAY = colors.HexColor("#CBD5E1")
EMERALD_BG = colors.HexColor("#ECFDF5")
EMERALD_TXT = colors.HexColor("#065F46")


def _fmt_rs(amount: float) -> str:
    return f"Rs. {amount:,.2f}"


def _md_to_rl(text: str | None) -> str:
    """Convert common Markdown inline/block syntax into safe ReportLab Paragraph markup."""
    if not text:
        return ""
    cleaned_lines: list[str] = []
    for raw_line in text.splitlines():
        line = re.sub(r"^\s{0,3}#{1,6}\s+", "", raw_line)
        line = re.sub(r"^\s*>\s?", "", line)
        cleaned_lines.append(line)
    escaped = escape("\n".join(cleaned_lines))
    escaped = re.sub(r"`([^`]+)`", r"<font face='Courier'>\1</font>", escaped)
    escaped = re.sub(r"\*\*([^*]+)\*\*", r"<b>\1</b>", escaped)
    escaped = re.sub(r"\*([^*]+)\*", r"<i>\1</i>", escaped)
    return escaped.replace("\n", "<br/>")


def _build_document_shell(title: str, school: SchoolInfo, doc_ref: str) -> tuple[BytesIO, SimpleDocTemplate, list[Any], Any]:
    buf = BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=title,
    )
    styles = getSampleStyleSheet()
    story: list[Any] = []

    school_header = Paragraph(
        f"<b>{school.name}</b><br/>"
        f"<font size=9 color='#475569'>{school.board} Affiliation: {school.affiliation_number or 'N/A'} | "
        f"{school.address or ''}, {school.city or ''} {school.pincode or ''}<br/>"
        f"Academic Year: {school.academic_year} | Phone: {school.phone or ''}</font>",
        ParagraphStyle("SchoolHeader", parent=styles["Normal"], fontSize=14, leading=16, textColor=BRAND_DARK),
    )

    badge_para = Paragraph(
        f"<b>{title.upper()}</b><br/><font size=8 color='#475569'>{doc_ref}</font>",
        ParagraphStyle("DocBadge", parent=styles["Normal"], fontSize=10, leading=13, alignment=2, textColor=BRAND_PRIMARY),
    )

    hdr_table = Table([[school_header, badge_para]], colWidths=[122 * mm, 52 * mm])
    hdr_table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LINEBELOW", (0, 0), (-1, 0), 1.5, BRAND_PRIMARY),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 8),
            ]
        )
    )
    story.append(hdr_table)
    story.append(Spacer(1, 10))
    return buf, doc, story, styles


def _styled_grid_table(rows: list[list[Any]], col_widths: list[float], right_align_cols: tuple[int, ...] = ()) -> Table:
    tbl = Table(rows, colWidths=col_widths)
    cmds: list[tuple[Any, ...]] = [
        ("BACKGROUND", (0, 0), (-1, 0), BRAND_PRIMARY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("GRID", (0, 0), (-1, -1), 0.5, BORDER_GRAY),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, SURFACE_BG]),
        ("TOPPADDING", (0, 0), (-1, -1), 6),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
        ("LEFTPADDING", (0, 0), (-1, -1), 8),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
    ]
    for col in right_align_cols:
        cmds.append(("ALIGN", (col, 0), (col, -1), "RIGHT"))
    tbl.setStyle(TableStyle(cmds))
    return tbl


def generate_fee_receipt_pdf(
    school: SchoolInfo,
    student_name: str,
    admission_number: str | None,
    class_name: str,
    tx: dict[str, Any],
) -> bytes:
    receipt_no = tx.get("receipt_number") or f"TX-{str(tx['id'])[:8].upper()}"
    buf, doc, story, styles = _build_document_shell("Official Fee Receipt", school, f"Receipt #: {receipt_no}")

    meta_rows = [
        ["Student Name:", student_name, "Admission #:", admission_number or "N/A"],
        ["Class / Section:", class_name, "Transaction Date:", str(tx.get("transaction_at", ""))[:10]],
        ["Payment Mode:", str(tx.get("payment_mode") or "N/A").upper(), "Reference ID:", str(tx.get("reference_id") or "-")],
    ]
    meta_tbl = Table(meta_rows, colWidths=[34 * mm, 56 * mm, 34 * mm, 50 * mm])
    meta_tbl.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("BACKGROUND", (0, 0), (-1, -1), SURFACE_BG),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER_GRAY),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(meta_tbl)
    story.append(Spacer(1, 12))

    line_items = [
        ["Fee Head / Description", "Billing Period", "Type", "Amount"],
        [
            tx["fee_head"],
            tx.get("billing_period") or school.academic_year,
            str(tx["transaction_type"]).title(),
            _fmt_rs(float(tx["amount_inr"])),
        ],
        ["Total Received", "", "", _fmt_rs(float(tx["amount_inr"]))],
    ]
    tbl = _styled_grid_table(line_items, [72 * mm, 44 * mm, 24 * mm, 34 * mm], right_align_cols=(3,))
    tbl.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("BACKGROUND", (0, -1), (-1, -1), EMERALD_BG),
                ("TEXTCOLOR", (0, -1), (-1, -1), EMERALD_TXT),
            ]
        )
    )
    story.append(tbl)
    story.append(Spacer(1, 12))

    if tx.get("notes"):
        story.append(Paragraph(f"<b>Notes:</b> {tx['notes']}", styles["Normal"]))
        story.append(Spacer(1, 8))

    story.append(
        Paragraph(
            "<font size=8 color='#64748B'>Generated from EduCore Immutable Fee Ledger. "
            "This is a system-verified receipt and does not require a physical signature.</font>",
            styles["Normal"],
        )
    )
    doc.build(story)
    return buf.getvalue()


def generate_payslip_pdf(
    school: SchoolInfo,
    teacher_name: str,
    employee_code: str | None,
    record: dict[str, Any],
    salary_structure: dict[str, Any] | None,
) -> bytes:
    payslip_no = record["payslip_number"]
    buf, doc, story, styles = _build_document_shell("Salary Payslip", school, f"Payslip #: {payslip_no}")

    period_label = f"{int(record['pay_month']):02d}/{record['pay_year']}"
    meta_rows = [
        ["Employee Name:", teacher_name, "Employee Code:", employee_code or "N/A"],
        ["Pay Period:", period_label, "Working Days:", str(record["working_days"])],
        ["Unpaid Leaves (LOP):", f"{record['unpaid_leave_days']} day(s)", "Status:", str(record["status"]).upper()],
    ]
    meta_tbl = Table(meta_rows, colWidths=[38 * mm, 52 * mm, 36 * mm, 48 * mm])
    meta_tbl.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("BACKGROUND", (0, 0), (-1, -1), SURFACE_BG),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER_GRAY),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(meta_tbl)
    story.append(Spacer(1, 12))

    basic = float(salary_structure["basic_pay_inr"]) if salary_structure else float(record["gross_pay_inr"])
    hra = float(salary_structure["hra_inr"]) if salary_structure else 0.0
    da = float(salary_structure["da_inr"]) if salary_structure else 0.0
    special = float(salary_structure["special_allowance_inr"]) if salary_structure else 0.0

    rows = [
        ["Earnings Component", "Amount", "Deductions Component", "Amount"],
        ["Basic Pay", _fmt_rs(basic), "Employee PF (12%)", _fmt_rs(float(record["pf_deduction_inr"]))],
        ["House Rent Allowance (HRA)", _fmt_rs(hra), "TDS (Income Tax)", _fmt_rs(float(record["tds_deduction_inr"]))],
        ["Dearness Allowance (DA)", _fmt_rs(da), "Professional Tax (PT)", _fmt_rs(float(record["professional_tax_inr"]))],
        ["Special Allowance", _fmt_rs(special), "Unpaid Leave (LOP)", _fmt_rs(float(record["leave_deduction_inr"]))],
        [
            "Gross Earnings",
            _fmt_rs(float(record["gross_pay_inr"])),
            "Net Credited Pay",
            _fmt_rs(float(record["net_pay_inr"])),
        ],
    ]
    tbl = _styled_grid_table(rows, [56 * mm, 31 * mm, 56 * mm, 31 * mm], right_align_cols=(1, 3))
    tbl.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("BACKGROUND", (2, -1), (3, -1), EMERALD_BG),
                ("TEXTCOLOR", (2, -1), (3, -1), EMERALD_TXT),
            ]
        )
    )
    story.append(tbl)
    story.append(Spacer(1, 12))
    story.append(
        Paragraph(
            "<font size=8 color='#64748B'>Generated from EduCore Immutable Payroll Ledger (`payroll_records`).</font>",
            styles["Normal"],
        )
    )
    doc.build(story)
    return buf.getvalue()


def generate_report_card_pdf(
    school: SchoolInfo,
    student_name: str,
    admission_number: str | None,
    class_name: str,
    roll_number: int,
    attendance: AttendanceSummary,
    marks: list[ExamMarkItem],
) -> bytes:
    buf, doc, story, styles = _build_document_shell(
        "Academic Progress Report",
        school,
        f"Adm #: {admission_number or 'N/A'}",
    )

    meta_rows = [
        ["Student Name:", student_name, "Class & Roll:", f"{class_name} (Roll #{roll_number})"],
        ["Attendance:", f"{attendance.percentage}% ({attendance.present_days}/{attendance.total_days} days)", "Academic Year:", school.academic_year],
    ]
    meta_tbl = Table(meta_rows, colWidths=[34 * mm, 56 * mm, 32 * mm, 52 * mm])
    meta_tbl.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("BACKGROUND", (0, 0), (-1, -1), SURFACE_BG),
                ("BOX", (0, 0), (-1, -1), 0.6, BORDER_GRAY),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(meta_tbl)
    story.append(Spacer(1, 12))

    rows: list[list[Any]] = [["Exam", "Subject", "Marks", "Max", "%", "Grade", "Remarks"]]
    total_obt = 0.0
    total_max = 0.0
    for m in marks:
        total_obt += m.marks_obtained
        total_max += m.max_marks
        rows.append(
            [
                m.exam_name,
                f"{m.subject_name} ({m.subject_code})",
                f"{m.marks_obtained:.0f}",
                f"{m.max_marks:.0f}",
                f"{m.percentage:.1f}%",
                m.grade or "-",
                (m.teacher_remarks or "-")[:32],
            ]
        )

    overall_pct = round((total_obt / total_max) * 100, 1) if total_max > 0 else 0.0
    rows.append(["Aggregate", "All Recorded Exams", f"{total_obt:.0f}", f"{total_max:.0f}", f"{overall_pct:.1f}%", "", ""])

    tbl = _styled_grid_table(
        rows,
        [32 * mm, 42 * mm, 16 * mm, 14 * mm, 16 * mm, 14 * mm, 40 * mm],
        right_align_cols=(2, 3, 4),
    )
    tbl.setStyle(
        TableStyle(
            [
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("BACKGROUND", (0, -1), (-1, -1), EMERALD_BG),
                ("TEXTCOLOR", (0, -1), (-1, -1), EMERALD_TXT),
            ]
        )
    )
    story.append(tbl)
    story.append(Spacer(1, 12))
    story.append(
        Paragraph(
            "<font size=8 color='#64748B'>Issued by EduCore Academic Office. Subject scores are verified against CBSE grading norms.</font>",
            styles["Normal"],
        )
    )
    doc.build(story)
    return buf.getvalue()


def generate_question_paper_pdf(school: SchoolInfo, paper: dict[str, Any]) -> bytes:
    buf, doc, story, styles = _build_document_shell(
        paper.get("exam_title", "Question Paper"),
        school,
        f"{paper.get('class_name', '')} | Max Marks: {paper.get('total_marks', 0)}",
    )

    story.append(
        Paragraph(
            f"<b>Subject:</b> {paper.get('subject_name', '')} &nbsp;&nbsp;|&nbsp;&nbsp; "
            f"<b>Difficulty:</b> {str(paper.get('difficulty', 'balanced')).title()} &nbsp;&nbsp;|&nbsp;&nbsp; "
            f"<b>Total Marks:</b> {paper.get('total_marks', 0)}",
            styles["Normal"],
        )
    )
    story.append(Spacer(1, 8))

    instructions = paper.get("instructions") or []
    if instructions:
        story.append(Paragraph("<b>General Instructions:</b>", styles["Normal"]))
        for idx, instr in enumerate(instructions, start=1):
            story.append(Paragraph(f"{idx}. {_md_to_rl(str(instr))}", styles["Normal"]))
        story.append(Spacer(1, 8))

    for sec in paper.get("sections", []):
        story.append(
            Paragraph(
                f"<b><font color='#1E40AF'>{_md_to_rl(sec['title'])}</font></b> "
                f"<font size=9 color='#64748B'>({_md_to_rl(sec.get('description', ''))})</font>",
                styles["Normal"],
            )
        )
        story.append(Spacer(1, 4))
        for q in sec.get("questions", []):
            story.append(
                Paragraph(
                    f"<b>Q{q['q_no']}.</b> {_md_to_rl(q['question'])} <b>[{q['marks']}M]</b>",
                    styles["Normal"],
                )
            )
            if q.get("answer_key"):
                story.append(
                    Paragraph(
                        f"<font size=8 color='#065F46'><i>Marking Key: {_md_to_rl(q['answer_key'])}</i></font>",
                        styles["Normal"],
                    )
                )
            story.append(Spacer(1, 4))
        story.append(Spacer(1, 6))

    doc.build(story)
    return buf.getvalue()
