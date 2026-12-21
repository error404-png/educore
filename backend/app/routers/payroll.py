from calendar import monthrange
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Response, status

from app.core.security import require_role
from app.db.queries import get_school_info
from app.db.supabase_client import fetch_table_rows, insert_table_row, update_table_row
from app.schemas.common import (
    LeaveCreateRequest,
    LeaveRequestItem,
    LeaveReviewRequest,
    PayrollRecordItem,
    PayrollRunRequest,
    UserContext,
)
from app.services.audit_service import notify_user, record_audit_event
from app.services.pdf_service import generate_payslip_pdf

router = APIRouter(prefix="/payroll", tags=["Payroll"])


@router.get("/records", response_model=list[PayrollRecordItem])
async def list_payroll_records(
    current_user: UserContext = Depends(require_role("admin", "teacher")),
) -> list[PayrollRecordItem]:
    """Return immutable payroll records: all school records for Admin, own records for Teacher."""
    school_id = current_user.school_id
    filters = {"school_id": school_id}
    if current_user.role == "teacher":
        filters["teacher_id"] = current_user.user_id

    rows = fetch_table_rows("payroll_records", filters=filters)
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}

    sorted_rows = sorted(rows, key=lambda r: (int(r["pay_year"]), int(r["pay_month"])), reverse=True)
    return [
        PayrollRecordItem(
            id=str(r["id"]),
            teacher_id=str(r["teacher_id"]),
            teacher_name=profiles.get(str(r["teacher_id"]), {}).get("full_name"),
            pay_month=int(r["pay_month"]),
            pay_year=int(r["pay_year"]),
            working_days=int(r["working_days"]),
            unpaid_leave_days=float(r["unpaid_leave_days"]),
            gross_pay_inr=float(r["gross_pay_inr"]),
            pf_deduction_inr=float(r["pf_deduction_inr"]),
            tds_deduction_inr=float(r["tds_deduction_inr"]),
            professional_tax_inr=float(r["professional_tax_inr"]),
            leave_deduction_inr=float(r["leave_deduction_inr"]),
            net_pay_inr=float(r["net_pay_inr"]),
            status=r["status"],
            payslip_number=r["payslip_number"],
            paid_at=r["paid_at"],
        )
        for r in sorted_rows
    ]


@router.get("/leaves", response_model=list[LeaveRequestItem])
async def list_leave_requests(
    current_user: UserContext = Depends(require_role("admin", "teacher")),
) -> list[LeaveRequestItem]:
    """Return leave requests: school-wide for Admin, own leaves for Teacher."""
    school_id = current_user.school_id
    filters = {"school_id": school_id}
    if current_user.role == "teacher":
        filters["teacher_id"] = current_user.user_id

    rows = fetch_table_rows("leave_requests", filters=filters)
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}

    return [
        LeaveRequestItem(
            id=str(lr["id"]),
            teacher_id=str(lr["teacher_id"]),
            teacher_name=profiles.get(str(lr["teacher_id"]), {}).get("full_name"),
            leave_type=lr["leave_type"],
            start_date=lr["start_date"],
            end_date=lr["end_date"],
            total_days=float(lr["total_days"]),
            reason=lr["reason"],
            status=lr["status"],
        )
        for lr in rows
    ]


@router.post("/leaves", response_model=LeaveRequestItem, status_code=status.HTTP_201_CREATED)
async def submit_leave_request(
    payload: LeaveCreateRequest,
    current_user: UserContext = Depends(require_role("teacher")),
) -> LeaveRequestItem:
    """Submit a new leave request for the authenticated teacher."""
    if payload.end_date < payload.start_date:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="End date cannot be earlier than start date.",
        )

    total_days = float((payload.end_date - payload.start_date).days + 1)
    created = insert_table_row(
        "leave_requests",
        {
            "school_id": current_user.school_id,
            "teacher_id": current_user.user_id,
            "leave_type": payload.leave_type,
            "start_date": payload.start_date.isoformat(),
            "end_date": payload.end_date.isoformat(),
            "total_days": total_days,
            "reason": payload.reason,
            "status": "pending",
            "reviewed_by": None,
            "reviewed_at": None,
        },
    )
    return LeaveRequestItem(
        id=str(created["id"]),
        teacher_id=str(created["teacher_id"]),
        teacher_name=current_user.full_name,
        leave_type=created["leave_type"],
        start_date=created["start_date"],
        end_date=created["end_date"],
        total_days=float(created["total_days"]),
        reason=created["reason"],
        status=created["status"],
    )


@router.patch("/leaves/{leave_id}", response_model=LeaveRequestItem)
async def review_leave_request(
    leave_id: str,
    payload: LeaveReviewRequest,
    current_user: UserContext = Depends(require_role("admin")),
) -> LeaveRequestItem:
    """Approve or reject a pending leave request within the admin's school."""
    school_id = current_user.school_id
    existing = fetch_table_rows("leave_requests", filters={"school_id": school_id, "id": leave_id})
    if not existing:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Leave request not found.")
    if existing[0]["status"] != "pending":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Leave request is already '{existing[0]['status']}'.",
        )

    updated = update_table_row(
        "leave_requests",
        filters={"school_id": school_id, "id": leave_id},
        updates={
            "status": payload.status,
            "reviewed_by": current_user.user_id,
            "reviewed_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    assert updated is not None
    teachers = fetch_table_rows("profiles", filters={"school_id": school_id, "id": str(updated["teacher_id"])})
    t_name = teachers[0]["full_name"] if teachers else "Teacher"
    record_audit_event(
        school_id=school_id,
        actor=current_user,
        action=f"LEAVE_{payload.status.upper()}",
        entity_type="payroll",
        entity_id=leave_id,
        details=f"{payload.status.title()} {updated['leave_type']} leave ({updated['total_days']}d) for {t_name}.",
    )
    notify_user(
        school_id=school_id,
        user_id=str(updated["teacher_id"]),
        category="payroll",
        title=f"Leave Request {payload.status.title()}",
        message=f"Your {updated['leave_type']} leave ({updated['start_date']} to {updated['end_date']}) was {payload.status}.",
    )
    return LeaveRequestItem(
        id=str(updated["id"]),
        teacher_id=str(updated["teacher_id"]),
        teacher_name=t_name if teachers else None,
        leave_type=updated["leave_type"],
        start_date=updated["start_date"],
        end_date=updated["end_date"],
        total_days=float(updated["total_days"]),
        reason=updated["reason"],
        status=updated["status"],
    )


def _approved_unpaid_days_in_month(leaves: list[dict], pay_year: int, pay_month: int) -> float:
    month_start = date(pay_year, pay_month, 1)
    month_end = date(pay_year, pay_month, monthrange(pay_year, pay_month)[1])
    total = 0.0
    for lr in leaves:
        if lr.get("status") != "approved" or lr.get("leave_type") != "unpaid":
            continue
        start_d = date.fromisoformat(str(lr["start_date"])[:10])
        end_d = date.fromisoformat(str(lr["end_date"])[:10])
        overlap_start = max(start_d, month_start)
        overlap_end = min(end_d, month_end)
        if overlap_end >= overlap_start:
            total += float((overlap_end - overlap_start).days + 1)
    return total


@router.post("/run", response_model=list[PayrollRecordItem], status_code=status.HTTP_201_CREATED)
async def run_monthly_payroll(
    payload: PayrollRunRequest,
    current_user: UserContext = Depends(require_role("admin")),
) -> list[PayrollRecordItem]:
    """
    Append-only monthly payroll processor: computes gross, PF, TDS, PT, and approved
    unpaid leave (LOP) deductions for every active teacher not yet paid for the period.
    """
    school_id = current_user.school_id
    school = get_school_info(school_id)
    prefix = school.code.split("-")[0]

    salary_structures = fetch_table_rows(
        "teacher_salary_structures",
        filters={"school_id": school_id, "is_active": True},
    )
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}
    existing_records = fetch_table_rows(
        "payroll_records",
        filters={"school_id": school_id, "pay_month": payload.pay_month, "pay_year": payload.pay_year},
    )
    already_paid_teachers = {str(r["teacher_id"]) for r in existing_records if r.get("status") != "reversed"}

    all_leaves = fetch_table_rows("leave_requests", filters={"school_id": school_id})
    created_items: list[PayrollRecordItem] = []
    now_iso = datetime.now(timezone.utc).isoformat()

    for idx, sal in enumerate(salary_structures, start=1):
        tid = str(sal["teacher_id"])
        if tid in already_paid_teachers:
            continue

        basic = float(sal["basic_pay_inr"])
        gross = round(
            basic
            + float(sal["hra_inr"])
            + float(sal["da_inr"])
            + float(sal["special_allowance_inr"]),
            2,
        )
        pf = round(basic * (float(sal["pf_employee_pct"]) / 100.0), 2)
        tds = round(float(sal["tds_monthly_inr"]), 2)
        pt = round(float(sal["professional_tax_inr"]), 2)

        teacher_leaves = [lr for lr in all_leaves if str(lr["teacher_id"]) == tid]
        unpaid_days = _approved_unpaid_days_in_month(teacher_leaves, payload.pay_year, payload.pay_month)
        lop = round((gross / payload.working_days) * unpaid_days, 2) if unpaid_days > 0 else 0.0
        net = round(max(gross - pf - tds - pt - lop, 0.0), 2)

        teacher_prof = profiles.get(tid, {})
        emp_suffix = (teacher_prof.get("employee_code") or f"{idx:03d}").split("-")[-1]
        payslip_no = f"{prefix}-PAY-{payload.pay_year}{payload.pay_month:02d}-{emp_suffix}"

        created = insert_table_row(
            "payroll_records",
            {
                "school_id": school_id,
                "teacher_id": tid,
                "salary_structure_id": str(sal["id"]),
                "pay_month": payload.pay_month,
                "pay_year": payload.pay_year,
                "working_days": payload.working_days,
                "unpaid_leave_days": unpaid_days,
                "gross_pay_inr": gross,
                "pf_deduction_inr": pf,
                "tds_deduction_inr": tds,
                "professional_tax_inr": pt,
                "leave_deduction_inr": lop,
                "net_pay_inr": net,
                "status": "paid",
                "payslip_number": payslip_no,
                "paid_at": now_iso,
                "generated_by": current_user.user_id,
            },
        )
        created_items.append(
            PayrollRecordItem(
                id=str(created["id"]),
                teacher_id=tid,
                teacher_name=teacher_prof.get("full_name"),
                pay_month=int(created["pay_month"]),
                pay_year=int(created["pay_year"]),
                working_days=int(created["working_days"]),
                unpaid_leave_days=float(created["unpaid_leave_days"]),
                gross_pay_inr=float(created["gross_pay_inr"]),
                pf_deduction_inr=float(created["pf_deduction_inr"]),
                tds_deduction_inr=float(created["tds_deduction_inr"]),
                professional_tax_inr=float(created["professional_tax_inr"]),
                leave_deduction_inr=float(created["leave_deduction_inr"]),
                net_pay_inr=float(created["net_pay_inr"]),
                status=created["status"],
                payslip_number=created["payslip_number"],
                paid_at=created["paid_at"],
            )
        )

    if not created_items:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Payroll for {payload.pay_month:02d}/{payload.pay_year} has already been processed for all active teachers.",
        )

    for item in created_items:
        notify_user(
            school_id=school_id,
            user_id=item.teacher_id,
            category="payroll",
            title=f"Payslip Credited ({payload.pay_month:02d}/{payload.pay_year})",
            message=f"Net salary INR {item.net_pay_inr:.2f} processed ({item.payslip_number}).",
        )
    record_audit_event(
        school_id=school_id,
        actor=current_user,
        action="PAYROLL_PROCESSED",
        entity_type="payroll",
        entity_id=f"{payload.pay_year}-{payload.pay_month:02d}",
        details=f"Processed monthly payroll ({payload.pay_month:02d}/{payload.pay_year}) for {len(created_items)} teacher(s).",
    )

    return created_items


@router.get("/payslips/{payroll_id}/pdf")
async def download_payslip_pdf(
    payroll_id: str,
    current_user: UserContext = Depends(require_role("admin", "teacher")),
) -> Response:
    """Generate and stream a PDF salary payslip for an authorized teacher or admin."""
    school_id = current_user.school_id
    rows = fetch_table_rows("payroll_records", filters={"school_id": school_id, "id": payroll_id})
    if not rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Payroll record not found.")
    record = rows[0]

    if current_user.role == "teacher" and str(record["teacher_id"]) != current_user.user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot download another teacher's payslip.")

    teachers = fetch_table_rows("profiles", filters={"school_id": school_id, "id": str(record["teacher_id"])})
    teacher = teachers[0] if teachers else {"full_name": "Teacher", "employee_code": None}
    sal_rows = fetch_table_rows(
        "teacher_salary_structures",
        filters={"school_id": school_id, "id": str(record["salary_structure_id"])},
    )
    school = get_school_info(school_id)

    pdf_bytes = generate_payslip_pdf(
        school=school,
        teacher_name=teacher["full_name"],
        employee_code=teacher.get("employee_code"),
        record=record,
        salary_structure=sal_rows[0] if sal_rows else None,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="payslip-{record["payslip_number"]}.pdf"'},
    )
