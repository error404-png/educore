"""Phase 2 end-to-end ASGI & RBAC verification suite."""

import json
from datetime import date

from app.db.supabase_client import (
    CLASS_10A_ID,
    EXAM_10_MID,
    STUDENT_1_ID,
    STUDENT_2_ID,
    STUDENT_3_ID,
    SUB_10_MATH,
    SUB_10_PHY,
    update_table_row,
)
from app.main import app


def call_asgi(method: str, path: str, headers: dict[str, str] | None = None, json_body: dict | None = None):
    raw_headers = [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    body_bytes = json.dumps(json_body).encode() if json_body is not None else b""
    if json_body is not None:
        raw_headers.append((b"content-type", b"application/json"))
        raw_headers.append((b"content-length", str(len(body_bytes)).encode()))

    path_only, _, qs = path.partition("?")
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path_only,
        "raw_path": path_only.encode(),
        "query_string": qs.encode(),
        "headers": raw_headers,
        "server": ("testserver", 80),
        "client": ("127.0.0.1", 50000),
    }
    sent = False

    async def receive():
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": body_bytes, "more_body": False}
        return {"type": "http.disconnect"}

    status_code, ctype, chunks = None, None, []

    async def send(msg):
        nonlocal status_code, ctype
        if msg["type"] == "http.response.start":
            status_code = msg["status"]
            for k, v in msg.get("headers", []):
                if k == b"content-type":
                    ctype = v.decode()
        elif msg["type"] == "http.response.body":
            chunks.append(msg.get("body", b""))

    coro = app(scope, receive, send)
    while True:
        try:
            coro.send(None)
        except StopIteration:
            break

    raw = b"".join(chunks)
    parsed = json.loads(raw) if (raw and ctype and "json" in ctype) else raw
    return status_code, ctype, parsed


def main() -> None:
    # 1. Immutable ledger guard
    try:
        update_table_row("fee_transactions", {"id": "ft1"}, {"amount_inr": 1.0})
        raise AssertionError("Expected ValueError on immutable ledger update")
    except ValueError:
        print("1. IMMUTABILITY GUARD -> OK")

    # 2. Teacher bulk attendance
    today_str = date.today().isoformat()
    code, _, roster = call_asgi(
        "GET",
        f"/api/v1/academics/classes/{CLASS_10A_ID}/students?attendance_date={today_str}",
        {"X-Dev-Role": "teacher"},
    )
    assert code == 200 and len(roster) == 2, (code, roster)

    code, _, att_res = call_asgi(
        "POST",
        "/api/v1/academics/attendance/bulk",
        {"X-Dev-Role": "teacher"},
        {
            "class_id": CLASS_10A_ID,
            "attendance_date": today_str,
            "records": [
                {"student_id": STUDENT_1_ID, "status": "present"},
                {"student_id": STUDENT_3_ID, "status": "late"},
            ],
        },
    )
    assert code == 200 and att_res["records_saved"] == 2, (code, att_res)
    print("2. BULK ATTENDANCE ->", att_res)

    # 3. Teacher bulk marks + subject RBAC check
    code, _, _ = call_asgi(
        "POST",
        "/api/v1/academics/marks/bulk",
        {"X-Dev-Role": "teacher"},
        {
            "exam_id": EXAM_10_MID,
            "subject_id": SUB_10_PHY,
            "entries": [{"student_id": STUDENT_1_ID, "marks_obtained": 99, "max_marks": 100}],
        },
    )
    assert code == 403, f"Expected 403 for unassigned subject, got {code}"

    code, _, marks_res = call_asgi(
        "POST",
        "/api/v1/academics/marks/bulk",
        {"X-Dev-Role": "teacher"},
        {
            "exam_id": EXAM_10_MID,
            "subject_id": SUB_10_MATH,
            "entries": [
                {
                    "student_id": STUDENT_1_ID,
                    "marks_obtained": 94,
                    "max_marks": 100,
                    "teacher_remarks": "Great improvement",
                }
            ],
        },
    )
    assert code == 200 and marks_res["marks_saved"] == 1, (code, marks_res)
    print("3. BULK MARKS + SUBJECT RBAC ->", marks_res)

    # 4. Teacher leave submit + Admin approval
    code, _, lv = call_asgi(
        "POST",
        "/api/v1/payroll/leaves",
        {"X-Dev-Role": "teacher"},
        {
            "leave_type": "unpaid",
            "start_date": "2025-10-14",
            "end_date": "2025-10-15",
            "reason": "Family function in Pune",
        },
    )
    assert code == 201 and lv["total_days"] == 2.0, (code, lv)
    leave_id = lv["id"]
    code, _, lv_upd = call_asgi(
        "PATCH",
        f"/api/v1/payroll/leaves/{leave_id}",
        {"X-Dev-Role": "admin"},
        {"status": "approved"},
    )
    assert code == 200 and lv_upd["status"] == "approved", (code, lv_upd)
    print("4. LEAVE SUBMIT & APPROVE ->", lv_upd["total_days"], "days", lv_upd["status"])

    # 5. Admin monthly payroll run + LOP calculation + duplicate 409 check
    code, _, pr_run = call_asgi(
        "POST",
        "/api/v1/payroll/run",
        {"X-Dev-Role": "admin"},
        {"pay_month": 10, "pay_year": 2025, "working_days": 26},
    )
    assert code == 201 and len(pr_run) == 2, (code, pr_run)
    t1_pr = [p for p in pr_run if p["unpaid_leave_days"] == 2.0][0]
    assert t1_pr["leave_deduction_inr"] > 0

    code, _, _ = call_asgi(
        "POST",
        "/api/v1/payroll/run",
        {"X-Dev-Role": "admin"},
        {"pay_month": 10, "pay_year": 2025, "working_days": 26},
    )
    assert code == 409, f"Expected 409 on duplicate payroll run, got {code}"
    print("5. PAYROLL RUN + LOP + 409 GUARD -> net:", t1_pr["net_pay_inr"], "lop:", t1_pr["leave_deduction_inr"])

    # 6. Admin immutable fee payment
    code, _, fee_tx = call_asgi(
        "POST",
        "/api/v1/fees/transactions",
        {"X-Dev-Role": "admin"},
        {
            "student_id": STUDENT_2_ID,
            "transaction_type": "payment",
            "amount_inr": 16500,
            "fee_head": "Q2 Tuition Settlement",
            "billing_period": "Q2 (Jul-Sep 2025)",
            "payment_mode": "upi",
            "reference_id": "UPI/998877",
        },
    )
    assert code == 201 and fee_tx["receipt_number"].startswith("VBPS-REC-"), (code, fee_tx)
    print("6. FEE PAYMENT ->", fee_tx["receipt_number"])

    # 7. Real ReportLab PDF generation (Receipt, Payslip, Report Card) + RBAC check
    fee_tx_id = fee_tx["id"]
    payslip_id = t1_pr["id"]
    code, ctype, pdf1 = call_asgi("GET", f"/api/v1/fees/receipts/{fee_tx_id}/pdf", {"X-Dev-Role": "parent"})
    assert code == 200 and ctype == "application/pdf" and pdf1.startswith(b"%PDF-"), (code, ctype)

    code, ctype, pdf2 = call_asgi("GET", f"/api/v1/payroll/payslips/{payslip_id}/pdf", {"X-Dev-Role": "teacher"})
    assert code == 200 and ctype == "application/pdf" and pdf2.startswith(b"%PDF-"), (code, ctype)

    code, ctype, pdf3 = call_asgi("GET", f"/api/v1/academics/students/{STUDENT_1_ID}/report-card/pdf", {"X-Dev-Role": "student"})
    assert code == 200 and ctype == "application/pdf" and pdf3.startswith(b"%PDF-"), (code, ctype)

    code, _, _ = call_asgi("GET", f"/api/v1/academics/students/{STUDENT_3_ID}/report-card/pdf", {"X-Dev-Role": "student"})
    assert code == 403, f"Expected 403 on cross-student report card, got {code}"
    print("7. REPORTLAB PDFs (Receipt/Payslip/ReportCard + RBAC) -> OK", len(pdf1), len(pdf2), len(pdf3))

    # 8. Admin class onboarding & directory
    code, _, cls_new = call_asgi(
        "POST",
        "/api/v1/schools/classes",
        {"X-Dev-Role": "admin"},
        {"grade_level": 8, "section": "A", "room_number": "Block A - 102"},
    )
    assert code == 201 and cls_new["name"] == "Grade 8 - A", (code, cls_new)
    code, _, dir_list = call_asgi("GET", "/api/v1/schools/directory", {"X-Dev-Role": "admin"})
    assert code == 200 and len(dir_list) == 8, (code, dir_list)
    print("8. ADMIN CLASS ONBOARD & DIRECTORY ->", cls_new["name"], "users:", len(dir_list))
    print("ALL PHASE 2 BACKEND CHECKS PASSED!")


if __name__ == "__main__":
    main()
