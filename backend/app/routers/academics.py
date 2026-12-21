from datetime import date, datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status

from app.core.security import get_current_user, require_role
from app.db.queries import (
    build_fee_transaction_items,
    build_student_marks,
    compute_attendance_summary,
    compute_fee_summary,
    get_school_info,
    group_rows_by,
)
from app.db.supabase_client import (
    fetch_table_rows,
    get_supabase_admin_client,
    insert_table_row,
    update_table_row,
    upsert_table_rows,
)
from app.schemas.common import (
    AssignmentCreateRequest,
    AssignmentGradeRequest,
    AssignmentItem,
    AssignmentSubmissionItem,
    AssignmentSubmitRequest,
    BulkAttendanceRequest,
    BulkMarksRequest,
    ChildOverview,
    ClassStudentRow,
    ExamOption,
    LeaveRequestItem,
    MarkEntryRow,
    MessageCreateRequest,
    MessageItem,
    ParentDashboardResponse,
    PayrollRecordItem,
    StudentDashboardResponse,
    StudyNoteItem,
    TeacherClassSummary,
    TeacherDashboardResponse,
    UserContext,
)
from app.services.ai_service import extract_text_from_image_ocr, suggest_assignment_grade
from app.services.audit_service import notify_student_and_parents, notify_user, record_audit_event
from app.services.pdf_service import generate_report_card_pdf
from app.services.rag_service import extract_text_from_upload, index_note_chunks

router = APIRouter(prefix="/academics", tags=["Academics"])


@router.get("/teacher-dashboard", response_model=TeacherDashboardResponse)
async def get_teacher_dashboard(
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> TeacherDashboardResponse:
    """Assigned classes, student counts, salary/payslip preview, and leave history."""
    school_id = current_user.school_id
    teacher_id = current_user.user_id

    assignments = fetch_table_rows(
        "teacher_assignments",
        filters={"school_id": school_id, "teacher_id": teacher_id},
    )
    classes = {str(c["id"]): c for c in fetch_table_rows("classes", filters={"school_id": school_id})}
    subjects = {str(s["id"]): s for s in fetch_table_rows("subjects", filters={"school_id": school_id})}
    enrollments = fetch_table_rows("student_enrollments", filters={"school_id": school_id, "status": "active"})
    enrollments_by_class = group_rows_by(enrollments, "class_id")

    assigned_classes: list[TeacherClassSummary] = []
    taught_student_ids: set[str] = set()
    for ta in assignments:
        cid = str(ta["class_id"])
        sid = str(ta["subject_id"])
        cls = classes.get(cid, {})
        sub = subjects.get(sid, {})
        class_students = enrollments_by_class.get(cid, [])
        for st in class_students:
            taught_student_ids.add(str(st["student_id"]))

        assigned_classes.append(
            TeacherClassSummary(
                class_id=cid,
                class_name=cls.get("name", "Class"),
                room_number=cls.get("room_number"),
                subject_id=sid,
                subject_name=sub.get("name", "Subject"),
                subject_code=sub.get("code", "SUB"),
                is_class_teacher=bool(ta.get("is_class_teacher", False)),
                student_count=len(class_students),
            )
        )

    payroll_rows = sorted(
        fetch_table_rows("payroll_records", filters={"school_id": school_id, "teacher_id": teacher_id}),
        key=lambda r: (int(r["pay_year"]), int(r["pay_month"])),
        reverse=True,
    )
    latest_payslip = (
        PayrollRecordItem(
            id=str(payroll_rows[0]["id"]),
            teacher_id=str(payroll_rows[0]["teacher_id"]),
            teacher_name=current_user.full_name,
            pay_month=int(payroll_rows[0]["pay_month"]),
            pay_year=int(payroll_rows[0]["pay_year"]),
            working_days=int(payroll_rows[0]["working_days"]),
            unpaid_leave_days=float(payroll_rows[0]["unpaid_leave_days"]),
            gross_pay_inr=float(payroll_rows[0]["gross_pay_inr"]),
            pf_deduction_inr=float(payroll_rows[0]["pf_deduction_inr"]),
            tds_deduction_inr=float(payroll_rows[0]["tds_deduction_inr"]),
            professional_tax_inr=float(payroll_rows[0]["professional_tax_inr"]),
            leave_deduction_inr=float(payroll_rows[0]["leave_deduction_inr"]),
            net_pay_inr=float(payroll_rows[0]["net_pay_inr"]),
            status=payroll_rows[0]["status"],
            payslip_number=payroll_rows[0]["payslip_number"],
            paid_at=payroll_rows[0]["paid_at"],
        )
        if payroll_rows
        else None
    )

    salary_rows = fetch_table_rows(
        "teacher_salary_structures",
        filters={"school_id": school_id, "teacher_id": teacher_id, "is_active": True},
    )
    salary_structure = (
        {
            "basic_pay_inr": float(salary_rows[0]["basic_pay_inr"]),
            "hra_inr": float(salary_rows[0]["hra_inr"]),
            "da_inr": float(salary_rows[0]["da_inr"]),
            "special_allowance_inr": float(salary_rows[0]["special_allowance_inr"]),
            "pf_employee_pct": float(salary_rows[0]["pf_employee_pct"]),
            "professional_tax_inr": float(salary_rows[0]["professional_tax_inr"]),
            "tds_monthly_inr": float(salary_rows[0]["tds_monthly_inr"]),
            "casual_leave_quota": int(salary_rows[0]["casual_leave_quota"]),
        }
        if salary_rows
        else None
    )

    leave_rows = fetch_table_rows("leave_requests", filters={"school_id": school_id, "teacher_id": teacher_id})
    leave_requests = [
        LeaveRequestItem(
            id=str(lr["id"]),
            teacher_id=str(lr["teacher_id"]),
            teacher_name=current_user.full_name,
            leave_type=lr["leave_type"],
            start_date=lr["start_date"],
            end_date=lr["end_date"],
            total_days=float(lr["total_days"]),
            reason=lr["reason"],
            status=lr["status"],
        )
        for lr in leave_rows
    ]

    return TeacherDashboardResponse(
        teacher=current_user,
        assigned_classes=assigned_classes,
        latest_payslip=latest_payslip,
        salary_structure=salary_structure,
        leave_requests=leave_requests,
        total_students_taught=len(taught_student_ids),
    )


@router.get("/parent-dashboard", response_model=ParentDashboardResponse)
async def get_parent_dashboard(
    current_user: UserContext = Depends(require_role("parent")),
) -> ParentDashboardResponse:
    """Linked children overview: attendance, recent exam marks, and fee summary."""
    school_id = current_user.school_id
    links = fetch_table_rows(
        "parent_student_links",
        filters={"school_id": school_id, "parent_id": current_user.user_id},
    )
    if not links:
        return ParentDashboardResponse(parent=current_user, children=[])

    student_ids = [str(l["student_id"]) for l in links]
    profiles = {
        str(p["id"]): p
        for p in fetch_table_rows("profiles", filters={"school_id": school_id}, in_filters={"id": student_ids})
    }
    enrollments = {
        str(e["student_id"]): e
        for e in fetch_table_rows(
            "student_enrollments",
            filters={"school_id": school_id, "status": "active"},
            in_filters={"student_id": student_ids},
        )
    }
    classes = {str(c["id"]): c for c in fetch_table_rows("classes", filters={"school_id": school_id})}

    children: list[ChildOverview] = []
    for link in links:
        sid = str(link["student_id"])
        student_profile = profiles.get(sid)
        enrollment = enrollments.get(sid)
        if not student_profile or not enrollment:
            continue

        cid = str(enrollment["class_id"])
        cls = classes.get(cid, {})

        att_rows = fetch_table_rows("attendance_records", filters={"school_id": school_id, "student_id": sid})
        attendance = compute_attendance_summary(att_rows)

        marks = build_student_marks(school_id, sid)

        fee_tx = fetch_table_rows("fee_transactions", filters={"school_id": school_id, "student_id": sid})
        fee_summary = compute_fee_summary(fee_tx)
        recent_fee_tx = build_fee_transaction_items(school_id, fee_tx)[:5]

        children.append(
            ChildOverview(
                student_id=sid,
                full_name=student_profile["full_name"],
                admission_number=student_profile.get("admission_number"),
                class_id=cid,
                class_name=cls.get("name", "Class"),
                roll_number=int(enrollment["roll_number"]),
                relationship=link["relationship"],
                attendance=attendance,
                recent_marks=marks,
                fee_summary=fee_summary,
                recent_fee_transactions=recent_fee_tx,
            )
        )

    return ParentDashboardResponse(parent=current_user, children=children)


@router.get("/student-dashboard", response_model=StudentDashboardResponse)
async def get_student_dashboard(
    current_user: UserContext = Depends(require_role("student")),
) -> StudentDashboardResponse:
    """Enrolled subjects, scoped study notes, attendance summary, and AI tutor scope."""
    school_id = current_user.school_id
    student_id = current_user.user_id

    enrollments = fetch_table_rows(
        "student_enrollments",
        filters={"school_id": school_id, "student_id": student_id, "status": "active"},
    )
    if not enrollments:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active class enrollment found for student.",
        )

    enrollment = enrollments[0]
    class_id = str(enrollment["class_id"])
    classes = {str(c["id"]): c for c in fetch_table_rows("classes", filters={"school_id": school_id})}
    cls = classes.get(class_id, {})

    subjects = fetch_table_rows("subjects", filters={"school_id": school_id, "class_id": class_id})
    subject_map = {str(s["id"]): s for s in subjects}

    assignments = fetch_table_rows("teacher_assignments", filters={"school_id": school_id, "class_id": class_id})
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}
    teacher_by_subject = {
        str(ta["subject_id"]): profiles.get(str(ta["teacher_id"]), {}).get("full_name")
        for ta in assignments
    }

    att_rows = fetch_table_rows("attendance_records", filters={"school_id": school_id, "student_id": student_id})
    attendance = compute_attendance_summary(att_rows)
    marks = build_student_marks(school_id, student_id)

    notes_rows = fetch_table_rows("study_notes", filters={"school_id": school_id, "class_id": class_id})
    notes_by_subject: dict[str, int] = {}
    for n in notes_rows:
        sub_id = str(n["subject_id"])
        notes_by_subject[sub_id] = notes_by_subject.get(sub_id, 0) + 1

    subject_cards = [
        {
            "id": str(s["id"]),
            "name": s["name"],
            "code": s["code"],
            "teacher_name": teacher_by_subject.get(str(s["id"]), "Faculty"),
            "notes_count": notes_by_subject.get(str(s["id"]), 0),
        }
        for s in subjects
    ]

    recent_notes = [
        StudyNoteItem(
            id=str(n["id"]),
            class_id=class_id,
            class_name=cls.get("name", "Class"),
            subject_id=str(n["subject_id"]),
            subject_name=subject_map.get(str(n["subject_id"]), {}).get("name", "Subject"),
            subject_code=subject_map.get(str(n["subject_id"]), {}).get("code", "SUB"),
            title=n["title"],
            chapter=n.get("chapter"),
            description=n.get("description"),
            file_path=n["file_path"],
            file_size_bytes=n.get("file_size_bytes"),
            is_indexed=bool(n.get("is_indexed", False)),
            uploaded_by_name=profiles.get(str(n["uploaded_by"]), {}).get("full_name"),
            created_at=n["created_at"],
        )
        for n in sorted(notes_rows, key=lambda x: str(x["created_at"]), reverse=True)
    ]

    return StudentDashboardResponse(
        student=current_user,
        class_id=class_id,
        class_name=cls.get("name", "Class"),
        roll_number=int(enrollment["roll_number"]),
        attendance=attendance,
        subjects=subject_cards,
        recent_notes=recent_notes,
        recent_marks=marks,
        ai_tutor_ready=True,
        ai_tutor_scope={
            "school_id": school_id,
            "class_id": class_id,
            "class_name": cls.get("name", "Class"),
            "indexed_notes_count": str(sum(1 for n in recent_notes if n.is_indexed)),
        },
    )


@router.get("/notes", response_model=list[StudyNoteItem])
async def list_scoped_notes(current_user: UserContext = Depends(get_current_user)) -> list[StudyNoteItem]:
    """Return study notes strictly scoped to the caller's role and class assignments."""
    school_id = current_user.school_id
    classes = {str(c["id"]): c for c in fetch_table_rows("classes", filters={"school_id": school_id})}
    subjects = {str(s["id"]): s for s in fetch_table_rows("subjects", filters={"school_id": school_id})}
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}

    if current_user.role == "admin":
        notes = fetch_table_rows("study_notes", filters={"school_id": school_id})
    elif current_user.role == "teacher":
        ta_rows = fetch_table_rows("teacher_assignments", filters={"school_id": school_id, "teacher_id": current_user.user_id})
        class_ids = list({str(ta["class_id"]) for ta in ta_rows})
        notes = fetch_table_rows("study_notes", filters={"school_id": school_id}, in_filters={"class_id": class_ids})
    elif current_user.role == "student":
        enrollments = fetch_table_rows(
            "student_enrollments",
            filters={"school_id": school_id, "student_id": current_user.user_id, "status": "active"},
        )
        class_ids = [str(e["class_id"]) for e in enrollments]
        notes = fetch_table_rows("study_notes", filters={"school_id": school_id}, in_filters={"class_id": class_ids})
    else:
        # Parents see notes for their linked children's classes
        links = fetch_table_rows("parent_student_links", filters={"school_id": school_id, "parent_id": current_user.user_id})
        child_ids = [str(l["student_id"]) for l in links]
        enrollments = fetch_table_rows(
            "student_enrollments",
            filters={"school_id": school_id, "status": "active"},
            in_filters={"student_id": child_ids},
        )
        class_ids = list({str(e["class_id"]) for e in enrollments})
        notes = fetch_table_rows("study_notes", filters={"school_id": school_id}, in_filters={"class_id": class_ids})

    return [
        StudyNoteItem(
            id=str(n["id"]),
            class_id=str(n["class_id"]),
            class_name=classes.get(str(n["class_id"]), {}).get("name", "Class"),
            subject_id=str(n["subject_id"]),
            subject_name=subjects.get(str(n["subject_id"]), {}).get("name", "Subject"),
            subject_code=subjects.get(str(n["subject_id"]), {}).get("code", "SUB"),
            title=n["title"],
            chapter=n.get("chapter"),
            description=n.get("description"),
            file_path=n["file_path"],
            file_size_bytes=n.get("file_size_bytes"),
            is_indexed=bool(n.get("is_indexed", False)),
            uploaded_by_name=profiles.get(str(n["uploaded_by"]), {}).get("full_name"),
            created_at=n["created_at"],
        )
        for n in sorted(notes, key=lambda x: str(x["created_at"]), reverse=True)
    ]


def _compute_cbse_grade(obtained: float, max_marks: float) -> str:
    pct = (obtained / max_marks) * 100.0 if max_marks > 0 else 0.0
    if pct >= 90:
        return "A+"
    if pct >= 80:
        return "A"
    if pct >= 70:
        return "B+"
    if pct >= 60:
        return "B"
    if pct >= 50:
        return "C"
    if pct >= 35:
        return "D"
    return "E"


def _assert_teacher_class_access(current_user: UserContext, class_id: str, subject_id: str | None = None) -> None:
    if current_user.role == "admin":
        classes = fetch_table_rows("classes", filters={"school_id": current_user.school_id, "id": class_id})
        if not classes:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Class not found in school.")
        return

    filters: dict[str, str] = {
        "school_id": current_user.school_id,
        "teacher_id": current_user.user_id,
        "class_id": class_id,
    }
    if subject_id:
        filters["subject_id"] = subject_id
    assignments = fetch_table_rows("teacher_assignments", filters=filters)
    if not assignments:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not assigned to this class/subject.",
        )


def _assert_student_report_access(current_user: UserContext, student_id: str) -> None:
    if current_user.role == "admin":
        return
    if current_user.role == "student" and current_user.user_id == student_id:
        return
    if current_user.role == "parent":
        links = fetch_table_rows(
            "parent_student_links",
            filters={"school_id": current_user.school_id, "parent_id": current_user.user_id, "student_id": student_id},
        )
        if links:
            return
    raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to access this student's report card.")


@router.get("/classes/{class_id}/students", response_model=list[ClassStudentRow])
async def get_class_students_for_attendance(
    class_id: str,
    attendance_date: date = Query(default_factory=date.today),
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> list[ClassStudentRow]:
    """Return enrolled students in a class with any existing attendance status for the selected date."""
    _assert_teacher_class_access(current_user, class_id)
    school_id = current_user.school_id

    enrollments = fetch_table_rows(
        "student_enrollments",
        filters={"school_id": school_id, "class_id": class_id, "status": "active"},
    )
    if not enrollments:
        return []

    student_ids = [str(e["student_id"]) for e in enrollments]
    profiles = {
        str(p["id"]): p
        for p in fetch_table_rows("profiles", filters={"school_id": school_id}, in_filters={"id": student_ids})
    }
    existing_att = {
        str(a["student_id"]): a
        for a in fetch_table_rows(
            "attendance_records",
            filters={"school_id": school_id, "class_id": class_id, "attendance_date": attendance_date.isoformat()},
        )
    }

    rows: list[ClassStudentRow] = []
    for en in sorted(enrollments, key=lambda x: int(x["roll_number"])):
        sid = str(en["student_id"])
        prof = profiles.get(sid, {})
        att = existing_att.get(sid)
        rows.append(
            ClassStudentRow(
                student_id=sid,
                full_name=prof.get("full_name", "Student"),
                roll_number=int(en["roll_number"]),
                admission_number=prof.get("admission_number"),
                attendance_status=att["status"] if att else None,
                remarks=att.get("remarks") if att else None,
            )
        )
    return rows


@router.post("/attendance/bulk")
async def mark_bulk_attendance(
    payload: BulkAttendanceRequest,
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> dict[str, int | str]:
    """Upsert daily attendance records for an assigned class."""
    _assert_teacher_class_access(current_user, payload.class_id)
    school_id = current_user.school_id

    enrolled_ids = {
        str(e["student_id"])
        for e in fetch_table_rows(
            "student_enrollments",
            filters={"school_id": school_id, "class_id": payload.class_id, "status": "active"},
        )
    }
    date_iso = payload.attendance_date.isoformat()

    rows_to_upsert: list[dict] = []
    for entry in payload.records:
        if entry.student_id not in enrolled_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Student {entry.student_id} is not actively enrolled in this class.",
            )
        rows_to_upsert.append(
            {
                "school_id": school_id,
                "class_id": payload.class_id,
                "student_id": entry.student_id,
                "attendance_date": date_iso,
                "status": entry.status,
                "marked_by": current_user.user_id,
                "remarks": entry.remarks,
            }
        )

    saved = upsert_table_rows("attendance_records", rows_to_upsert, ["school_id", "student_id", "attendance_date"])
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}
    classes = {str(c["id"]): c for c in fetch_table_rows("classes", filters={"school_id": school_id})}
    cls_name = classes.get(payload.class_id, {}).get("name", "Class")
    for entry in payload.records:
        if entry.status in ("absent", "late"):
            st_name = profiles.get(entry.student_id, {}).get("full_name", "Student")
            notify_student_and_parents(
                school_id=school_id,
                student_id=entry.student_id,
                category="attendance_alert",
                title=f"Attendance Alert: {entry.status.title()} ({date_iso})",
                message=f"{st_name} ({cls_name}) was marked {entry.status} on {date_iso}.",
            )
    record_audit_event(
        school_id=school_id,
        actor=current_user,
        action="ATTENDANCE_SAVED",
        entity_type="academics",
        entity_id=payload.class_id,
        details=f"Recorded attendance for {len(saved)} student(s) in {cls_name} on {date_iso}.",
    )
    return {"status": "saved", "attendance_date": date_iso, "records_saved": len(saved)}


@router.get("/exams", response_model=list[ExamOption])
async def list_class_exams(
    class_id: str = Query(...),
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> list[ExamOption]:
    """List exams configured for an assigned class."""
    _assert_teacher_class_access(current_user, class_id)
    exams = fetch_table_rows("exams", filters={"school_id": current_user.school_id, "class_id": class_id})
    return [
        ExamOption(
            id=str(e["id"]),
            class_id=str(e["class_id"]),
            name=e["name"],
            term=e["term"],
            is_published=bool(e.get("is_published", False)),
        )
        for e in exams
    ]


@router.get("/marks", response_model=list[MarkEntryRow])
async def get_marks_sheet(
    exam_id: str = Query(...),
    subject_id: str = Query(...),
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> list[MarkEntryRow]:
    """Return all students in the exam's class along with existing marks for the subject."""
    school_id = current_user.school_id
    exams = fetch_table_rows("exams", filters={"school_id": school_id, "id": exam_id})
    if not exams:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam not found.")
    class_id = str(exams[0]["class_id"])
    _assert_teacher_class_access(current_user, class_id, subject_id=subject_id)

    enrollments = fetch_table_rows(
        "student_enrollments",
        filters={"school_id": school_id, "class_id": class_id, "status": "active"},
    )
    student_ids = [str(e["student_id"]) for e in enrollments]
    profiles = {
        str(p["id"]): p
        for p in fetch_table_rows("profiles", filters={"school_id": school_id}, in_filters={"id": student_ids})
    }
    subjects = fetch_table_rows("subjects", filters={"school_id": school_id, "id": subject_id})
    default_max = float(subjects[0]["max_marks"]) if subjects else 100.0

    existing = {
        str(m["student_id"]): m
        for m in fetch_table_rows("exam_marks", filters={"school_id": school_id, "exam_id": exam_id, "subject_id": subject_id})
    }

    sheet: list[MarkEntryRow] = []
    for en in sorted(enrollments, key=lambda x: int(x["roll_number"])):
        sid = str(en["student_id"])
        mark = existing.get(sid)
        sheet.append(
            MarkEntryRow(
                student_id=sid,
                full_name=profiles.get(sid, {}).get("full_name", "Student"),
                roll_number=int(en["roll_number"]),
                marks_obtained=float(mark["marks_obtained"]) if mark else None,
                max_marks=float(mark["max_marks"]) if mark else default_max,
                grade=mark.get("grade") if mark else None,
                teacher_remarks=mark.get("teacher_remarks") if mark else None,
            )
        )
    return sheet


@router.post("/marks/bulk")
async def save_bulk_marks(
    payload: BulkMarksRequest,
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> dict[str, int | str]:
    """Save or update subject marks for an exam with automatic CBSE grading."""
    school_id = current_user.school_id
    exams = fetch_table_rows("exams", filters={"school_id": school_id, "id": payload.exam_id})
    if not exams:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Exam not found.")
    class_id = str(exams[0]["class_id"])
    _assert_teacher_class_access(current_user, class_id, subject_id=payload.subject_id)

    enrolled_ids = {
        str(e["student_id"])
        for e in fetch_table_rows(
            "student_enrollments",
            filters={"school_id": school_id, "class_id": class_id, "status": "active"},
        )
    }

    rows_to_upsert: list[dict] = []
    for entry in payload.entries:
        if entry.student_id not in enrolled_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Student {entry.student_id} is not enrolled in the exam's class.",
            )
        if entry.marks_obtained > entry.max_marks:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Marks obtained ({entry.marks_obtained}) cannot exceed max marks ({entry.max_marks}).",
            )
        rows_to_upsert.append(
            {
                "school_id": school_id,
                "exam_id": payload.exam_id,
                "subject_id": payload.subject_id,
                "student_id": entry.student_id,
                "marks_obtained": entry.marks_obtained,
                "max_marks": entry.max_marks,
                "grade": _compute_cbse_grade(entry.marks_obtained, entry.max_marks),
                "teacher_remarks": entry.teacher_remarks,
                "entered_by": current_user.user_id,
            }
        )

    saved = upsert_table_rows("exam_marks", rows_to_upsert, ["school_id", "exam_id", "subject_id", "student_id"])
    exam_name = exams[0].get("name", "Exam")
    subs = fetch_table_rows("subjects", filters={"school_id": school_id, "id": payload.subject_id})
    sub_name = subs[0].get("name", "Subject") if subs else "Subject"
    for entry in payload.entries:
        notify_student_and_parents(
            school_id=school_id,
            student_id=entry.student_id,
            category="marks_alert",
            title=f"Exam Marks Published: {sub_name}",
            message=f"{exam_name} marks recorded: {entry.marks_obtained:g}/{entry.max_marks:g} (Grade {_compute_cbse_grade(entry.marks_obtained, entry.max_marks)}).",
        )
    record_audit_event(
        school_id=school_id,
        actor=current_user,
        action="MARKS_SAVED",
        entity_type="academics",
        entity_id=payload.exam_id,
        details=f"Published {len(saved)} {sub_name} mark(s) for {exam_name}.",
    )
    return {"status": "saved", "marks_saved": len(saved)}


@router.get("/students/{student_id}/report-card/pdf")
async def download_report_card_pdf(
    student_id: str,
    current_user: UserContext = Depends(require_role("admin", "parent", "student")),
) -> Response:
    """Generate and stream a PDF academic report card for an authorized student."""
    _assert_student_report_access(current_user, student_id)
    school_id = current_user.school_id

    profiles = fetch_table_rows("profiles", filters={"school_id": school_id, "id": student_id, "role": "student"})
    if not profiles:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student not found.")
    student = profiles[0]

    enrollments = fetch_table_rows(
        "student_enrollments",
        filters={"school_id": school_id, "student_id": student_id, "status": "active"},
    )
    if not enrollments:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Active enrollment not found.")
    enrollment = enrollments[0]
    classes = fetch_table_rows("classes", filters={"school_id": school_id, "id": str(enrollment["class_id"])})
    class_name = classes[0]["name"] if classes else "Class"

    school = get_school_info(school_id)
    attendance = compute_attendance_summary(
        fetch_table_rows("attendance_records", filters={"school_id": school_id, "student_id": student_id})
    )
    marks = build_student_marks(school_id, student_id)

    pdf_bytes = generate_report_card_pdf(
        school=school,
        student_name=student["full_name"],
        admission_number=student.get("admission_number"),
        class_name=class_name,
        roll_number=int(enrollment["roll_number"]),
        attendance=attendance,
        marks=marks,
    )
    filename = f"report-card-{student.get('admission_number') or student_id[:8]}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/notes/ocr-preview")
async def ocr_preview_board_photo(
    file: UploadFile = File(...),
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> dict[str, str]:
    """Extract syllabus text and formulas from an uploaded classroom board or notebook photo."""
    if not file.filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Image file is required.")
    image_bytes = await file.read()
    mode, extracted_text = extract_text_from_image_ocr(
        image_bytes=image_bytes,
        mime_type=file.content_type or "image/jpeg",
        filename=file.filename,
    )
    return {"mode": mode, "filename": file.filename, "extracted_text": extracted_text}


@router.post("/notes/upload", status_code=status.HTTP_201_CREATED)
async def upload_and_index_study_note(
    class_id: str = Form(...),
    subject_id: str = Form(...),
    title: str = Form(...),
    chapter: str = Form(""),
    description: str = Form(""),
    content_text: str = Form(""),
    file: UploadFile | None = File(default=None),
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> dict[str, str | int | bool]:
    """
    Upload a study note (PDF/TXT file or pasted syllabus text), store it in scoped storage,
    and automatically chunk + embed into note_embeddings tagged with (school_id, class_id, subject_id).
    """
    _assert_teacher_class_access(current_user, class_id, subject_id=subject_id)
    school_id = current_user.school_id

    extracted = content_text.strip()
    file_bytes = b""
    file_name = f"{uuid4().hex[:8]}-notes.txt"
    file_type = "text/plain"

    if file is not None and file.filename:
        file_bytes = await file.read()
        file_name = file.filename
        file_type = file.content_type or "application/octet-stream"
        lower_name = file.filename.lower()
        if file_type.startswith("image/") or lower_name.endswith((".png", ".jpg", ".jpeg", ".webp", ".heic")):
            _, file_text = extract_text_from_image_ocr(
                image_bytes=file_bytes,
                mime_type=file_type,
                filename=file.filename,
            )
        else:
            file_text = extract_text_from_upload(file.filename, file_bytes)
        if file_text:
            extracted = f"{extracted}\n\n{file_text}".strip() if extracted else file_text

    if len(extracted) < 20:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide at least 20 characters of syllabus text or upload a readable PDF/TXT file.",
        )

    storage_path = f"{school_id}/{class_id}/{uuid4().hex[:6]}-{file_name}"
    client = get_supabase_admin_client()
    if client is not None and file_bytes:
        try:
            client.storage.from_("study-notes").upload(storage_path, file_bytes, {"content-type": file_type})
        except Exception:
            # Storage upload failure should not block metadata + vector indexing if bucket isn't provisioned yet
            pass

    note_id = str(uuid4())
    insert_table_row(
        "study_notes",
        {
            "id": note_id,
            "school_id": school_id,
            "class_id": class_id,
            "subject_id": subject_id,
            "uploaded_by": current_user.user_id,
            "title": title.strip(),
            "chapter": chapter.strip() or None,
            "description": description.strip() or None,
            "storage_bucket": "study-notes",
            "file_path": storage_path,
            "file_type": file_type,
            "file_size_bytes": len(file_bytes) if file_bytes else len(extracted.encode("utf-8")),
            "is_indexed": True,
            "created_at": datetime.now(timezone.utc).isoformat(),
        },
    )

    chunks_indexed = index_note_chunks(
        school_id=school_id,
        class_id=class_id,
        subject_id=subject_id,
        note_id=note_id,
        title=title.strip(),
        chapter=chapter.strip() or None,
        raw_text=extracted,
    )
    record_audit_event(
        school_id=school_id,
        actor=current_user,
        action="NOTE_INDEXED",
        entity_type="academics",
        entity_id=note_id,
        details=f"Uploaded '{title.strip()}' ({chunks_indexed} vector chunk(s)) for student RAG.",
    )

    return {
        "status": "indexed",
        "note_id": note_id,
        "title": title.strip(),
        "chunks_indexed": chunks_indexed,
        "is_indexed": True,
    }


@router.get("/assignments", response_model=list[AssignmentItem])
async def list_scoped_assignments(current_user: UserContext = Depends(get_current_user)) -> list[AssignmentItem]:
    """List assignments scoped to the user's enrolled/assigned/linked classes."""
    school_id = current_user.school_id
    all_assignments = fetch_table_rows("assignments", filters={"school_id": school_id})

    if current_user.role == "teacher":
        ta_rows = fetch_table_rows("teacher_assignments", filters={"school_id": school_id, "teacher_id": current_user.user_id})
        cids = {str(ta["class_id"]) for ta in ta_rows}
        all_assignments = [a for a in all_assignments if str(a["class_id"]) in cids]
    elif current_user.role == "student":
        en = fetch_table_rows(
            "student_enrollments",
            filters={"school_id": school_id, "student_id": current_user.user_id, "status": "active"},
        )
        cids = {str(e["class_id"]) for e in en}
        all_assignments = [a for a in all_assignments if str(a["class_id"]) in cids]
    elif current_user.role == "parent":
        links = fetch_table_rows("parent_student_links", filters={"school_id": school_id, "parent_id": current_user.user_id})
        en = fetch_table_rows(
            "student_enrollments",
            filters={"school_id": school_id, "status": "active"},
            in_filters={"student_id": [str(l["student_id"]) for l in links]},
        )
        cids = {str(e["class_id"]) for e in en}
        all_assignments = [a for a in all_assignments if str(a["class_id"]) in cids]

    classes = {str(c["id"]): c for c in fetch_table_rows("classes", filters={"school_id": school_id})}
    subjects = {str(s["id"]): s for s in fetch_table_rows("subjects", filters={"school_id": school_id})}
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}
    submissions = fetch_table_rows("assignment_submissions", filters={"school_id": school_id})
    subs_by_assignment = group_rows_by(submissions, "assignment_id")

    items: list[AssignmentItem] = []
    for a in sorted(all_assignments, key=lambda x: str(x["due_date"])):
        aid = str(a["id"])
        asg_subs = subs_by_assignment.get(aid, [])
        my_sub = next((s for s in asg_subs if str(s["student_id"]) == current_user.user_id), None)
        sub = subjects.get(str(a["subject_id"]), {})
        items.append(
            AssignmentItem(
                id=aid,
                class_id=str(a["class_id"]),
                class_name=classes.get(str(a["class_id"]), {}).get("name", "Class"),
                subject_id=str(a["subject_id"]),
                subject_name=sub.get("name", "Subject"),
                subject_code=sub.get("code", "SUB"),
                teacher_name=profiles.get(str(a["teacher_id"]), {}).get("full_name", "Teacher"),
                title=a["title"],
                instructions=a["instructions"],
                due_date=a["due_date"],
                max_marks=float(a["max_marks"]),
                my_submission_status=my_sub["status"] if my_sub else None,
                my_submission_text=my_sub["submission_text"] if my_sub else None,
                my_marks_awarded=float(my_sub["marks_awarded"]) if my_sub and my_sub.get("marks_awarded") is not None else None,
                my_teacher_feedback=my_sub.get("teacher_feedback") if my_sub else None,
                submissions_count=len(asg_subs),
            )
        )
    return items


@router.post("/assignments", response_model=AssignmentItem, status_code=status.HTTP_201_CREATED)
async def create_assignment(
    payload: AssignmentCreateRequest,
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> AssignmentItem:
    _assert_teacher_class_access(current_user, payload.class_id, subject_id=payload.subject_id)
    school_id = current_user.school_id
    created = insert_table_row(
        "assignments",
        {
            "school_id": school_id,
            "class_id": payload.class_id,
            "subject_id": payload.subject_id,
            "teacher_id": current_user.user_id,
            "title": payload.title.strip(),
            "instructions": payload.instructions.strip(),
            "due_date": payload.due_date.isoformat(),
            "max_marks": payload.max_marks,
            "created_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    classes = {str(c["id"]): c for c in fetch_table_rows("classes", filters={"school_id": school_id})}
    subjects = {str(s["id"]): s for s in fetch_table_rows("subjects", filters={"school_id": school_id})}
    sub = subjects.get(payload.subject_id, {})
    return AssignmentItem(
        id=str(created["id"]),
        class_id=payload.class_id,
        class_name=classes.get(payload.class_id, {}).get("name", "Class"),
        subject_id=payload.subject_id,
        subject_name=sub.get("name", "Subject"),
        subject_code=sub.get("code", "SUB"),
        teacher_name=current_user.full_name,
        title=created["title"],
        instructions=created["instructions"],
        due_date=created["due_date"],
        max_marks=float(created["max_marks"]),
        submissions_count=0,
    )


@router.post("/assignments/{assignment_id}/submit")
async def submit_assignment(
    assignment_id: str,
    payload: AssignmentSubmitRequest,
    current_user: UserContext = Depends(require_role("student")),
) -> dict[str, str]:
    school_id = current_user.school_id
    asg = fetch_table_rows("assignments", filters={"school_id": school_id, "id": assignment_id})
    if not asg:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found.")

    enrollments = fetch_table_rows(
        "student_enrollments",
        filters={"school_id": school_id, "student_id": current_user.user_id, "class_id": str(asg[0]["class_id"]), "status": "active"},
    )
    if not enrollments:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Assignment is outside your enrolled class.")

    upsert_table_rows(
        "assignment_submissions",
        [
            {
                "school_id": school_id,
                "assignment_id": assignment_id,
                "student_id": current_user.user_id,
                "submission_text": payload.submission_text.strip(),
                "submitted_at": datetime.now(timezone.utc).isoformat(),
                "status": "submitted",
            }
        ],
        ["assignment_id", "student_id"],
    )
    return {"status": "submitted", "assignment_id": assignment_id}


@router.get("/assignments/{assignment_id}/submissions", response_model=list[AssignmentSubmissionItem])
async def list_assignment_submissions(
    assignment_id: str,
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> list[AssignmentSubmissionItem]:
    """List student homework submissions for grading by the assigned teacher or admin."""
    school_id = current_user.school_id
    asgs = fetch_table_rows("assignments", filters={"school_id": school_id, "id": assignment_id})
    if not asgs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found.")
    asg = asgs[0]
    _assert_teacher_class_access(current_user, str(asg["class_id"]), subject_id=str(asg["subject_id"]))

    subs = fetch_table_rows("assignment_submissions", filters={"school_id": school_id, "assignment_id": assignment_id})
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}
    enrollments = {
        str(e["student_id"]): e
        for e in fetch_table_rows("student_enrollments", filters={"school_id": school_id, "class_id": str(asg["class_id"])})
    }

    return [
        AssignmentSubmissionItem(
            id=str(s["id"]),
            assignment_id=assignment_id,
            student_id=str(s["student_id"]),
            student_name=profiles.get(str(s["student_id"]), {}).get("full_name", "Student"),
            roll_number=int(enrollments.get(str(s["student_id"]), {}).get("roll_number", 0)),
            submission_text=s["submission_text"],
            submitted_at=s["submitted_at"],
            status=s["status"],
            marks_awarded=float(s["marks_awarded"]) if s.get("marks_awarded") is not None else None,
            teacher_feedback=s.get("teacher_feedback"),
        )
        for s in sorted(subs, key=lambda x: str(x["submitted_at"]), reverse=True)
    ]


@router.post("/assignments/{assignment_id}/submissions/{submission_id}/ai-suggest")
async def ai_suggest_submission_grade(
    assignment_id: str,
    submission_id: str,
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> dict[str, str | float]:
    """Generate an AI-suggested rubric score and constructive feedback for a submission."""
    school_id = current_user.school_id
    asgs = fetch_table_rows("assignments", filters={"school_id": school_id, "id": assignment_id})
    if not asgs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found.")
    asg = asgs[0]
    _assert_teacher_class_access(current_user, str(asg["class_id"]), subject_id=str(asg["subject_id"]))

    subs = fetch_table_rows(
        "assignment_submissions",
        filters={"school_id": school_id, "assignment_id": assignment_id, "id": submission_id},
    )
    if not subs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found.")

    return suggest_assignment_grade(
        assignment_title=asg["title"],
        instructions=asg["instructions"],
        max_marks=float(asg["max_marks"]),
        submission_text=subs[0]["submission_text"],
    )


@router.patch("/assignments/{assignment_id}/submissions/{submission_id}/grade", response_model=AssignmentSubmissionItem)
async def grade_assignment_submission(
    assignment_id: str,
    submission_id: str,
    payload: AssignmentGradeRequest,
    current_user: UserContext = Depends(require_role("teacher", "admin")),
) -> AssignmentSubmissionItem:
    """Save teacher-approved marks and feedback for a student assignment submission."""
    school_id = current_user.school_id
    asgs = fetch_table_rows("assignments", filters={"school_id": school_id, "id": assignment_id})
    if not asgs:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignment not found.")
    asg = asgs[0]
    _assert_teacher_class_access(current_user, str(asg["class_id"]), subject_id=str(asg["subject_id"]))

    if payload.marks_awarded > float(asg["max_marks"]):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Marks awarded cannot exceed max marks ({asg['max_marks']}).",
        )

    updated = update_table_row(
        "assignment_submissions",
        filters={"school_id": school_id, "assignment_id": assignment_id, "id": submission_id},
        updates={
            "status": "graded",
            "marks_awarded": round(payload.marks_awarded, 2),
            "teacher_feedback": payload.teacher_feedback.strip(),
        },
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Submission not found.")

    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}
    enrollments = {
        str(e["student_id"]): e
        for e in fetch_table_rows("student_enrollments", filters={"school_id": school_id, "class_id": str(asg["class_id"])})
    }
    student_id = str(updated["student_id"])
    student_name = profiles.get(student_id, {}).get("full_name", "Student")

    notify_user(
        school_id=school_id,
        user_id=student_id,
        category="assignment",
        title=f"Homework Graded: {asg['title']}",
        message=f"Scored {payload.marks_awarded:g}/{float(asg['max_marks']):g}. Feedback: {payload.teacher_feedback.strip()}",
    )
    record_audit_event(
        school_id=school_id,
        actor=current_user,
        action="ASSIGNMENT_GRADED",
        entity_type="academics",
        entity_id=submission_id,
        details=f"Graded '{asg['title']}' for {student_name}: {payload.marks_awarded:g}/{asg['max_marks']}.",
    )

    return AssignmentSubmissionItem(
        id=str(updated["id"]),
        assignment_id=assignment_id,
        student_id=student_id,
        student_name=student_name,
        roll_number=int(enrollments.get(student_id, {}).get("roll_number", 0)),
        submission_text=updated["submission_text"],
        submitted_at=updated["submitted_at"],
        status=updated["status"],
        marks_awarded=float(updated["marks_awarded"]),
        teacher_feedback=updated.get("teacher_feedback"),
    )


@router.get("/messaging/contacts")
async def list_messaging_contacts(current_user: UserContext = Depends(require_role("parent", "teacher"))) -> list[dict[str, str]]:
    """Return valid parent-teacher messaging pairs for the logged-in parent or teacher."""
    school_id = current_user.school_id
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}
    enrollments = fetch_table_rows("student_enrollments", filters={"school_id": school_id, "status": "active"})
    en_by_student = {str(e["student_id"]): e for e in enrollments}
    links = fetch_table_rows("parent_student_links", filters={"school_id": school_id})
    assignments = fetch_table_rows("teacher_assignments", filters={"school_id": school_id})

    contacts: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()

    if current_user.role == "parent":
        my_links = [l for l in links if str(l["parent_id"]) == current_user.user_id]
        for l in my_links:
            sid = str(l["student_id"])
            en = en_by_student.get(sid)
            if not en:
                continue
            cid = str(en["class_id"])
            for ta in assignments:
                if str(ta["class_id"]) == cid:
                    tid = str(ta["teacher_id"])
                    if (sid, tid) in seen:
                        continue
                    seen.add((sid, tid))
                    contacts.append(
                        {
                            "student_id": sid,
                            "student_name": profiles.get(sid, {}).get("full_name", "Student"),
                            "recipient_id": tid,
                            "recipient_name": profiles.get(tid, {}).get("full_name", "Teacher"),
                            "recipient_role": "teacher",
                        }
                    )
    else:
        my_cids = {str(ta["class_id"]) for ta in assignments if str(ta["teacher_id"]) == current_user.user_id}
        for sid, en in en_by_student.items():
            if str(en["class_id"]) not in my_cids:
                continue
            for l in links:
                if str(l["student_id"]) == sid:
                    pid = str(l["parent_id"])
                    if (sid, pid) in seen:
                        continue
                    seen.add((sid, pid))
                    contacts.append(
                        {
                            "student_id": sid,
                            "student_name": profiles.get(sid, {}).get("full_name", "Student"),
                            "recipient_id": pid,
                            "recipient_name": profiles.get(pid, {}).get("full_name", "Parent"),
                            "recipient_role": "parent",
                        }
                    )
    return contacts


@router.get("/messages", response_model=list[MessageItem])
async def list_messages(current_user: UserContext = Depends(require_role("parent", "teacher", "admin"))) -> list[MessageItem]:
    school_id = current_user.school_id
    rows = fetch_table_rows("parent_teacher_messages", filters={"school_id": school_id})
    if current_user.role != "admin":
        rows = [
            m
            for m in rows
            if str(m["sender_id"]) == current_user.user_id or str(m["recipient_id"]) == current_user.user_id
        ]
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}
    return [
        MessageItem(
            id=str(m["id"]),
            student_id=str(m["student_id"]),
            student_name=profiles.get(str(m["student_id"]), {}).get("full_name", "Student"),
            sender_id=str(m["sender_id"]),
            sender_name=profiles.get(str(m["sender_id"]), {}).get("full_name", "User"),
            sender_role=profiles.get(str(m["sender_id"]), {}).get("role", "user"),
            recipient_id=str(m["recipient_id"]),
            recipient_name=profiles.get(str(m["recipient_id"]), {}).get("full_name", "User"),
            subject=m["subject"],
            body=m["body"],
            is_read=bool(m.get("is_read", False)),
            sent_at=m["sent_at"],
        )
        for m in sorted(rows, key=lambda x: str(x["sent_at"]), reverse=True)
    ]


@router.post("/messages", response_model=MessageItem, status_code=status.HTTP_201_CREATED)
async def send_message(
    payload: MessageCreateRequest,
    current_user: UserContext = Depends(require_role("parent", "teacher")),
) -> MessageItem:
    school_id = current_user.school_id
    valid_contacts = await list_messaging_contacts(current_user)
    is_valid = any(
        c["student_id"] == payload.student_id and c["recipient_id"] == payload.recipient_id
        for c in valid_contacts
    )
    if not is_valid:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Messaging is restricted to linked parent-teacher pairs for the student.",
        )

    created = insert_table_row(
        "parent_teacher_messages",
        {
            "school_id": school_id,
            "student_id": payload.student_id,
            "sender_id": current_user.user_id,
            "recipient_id": payload.recipient_id,
            "subject": payload.subject.strip(),
            "body": payload.body.strip(),
            "is_read": False,
            "sent_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}
    return MessageItem(
        id=str(created["id"]),
        student_id=payload.student_id,
        student_name=profiles.get(payload.student_id, {}).get("full_name", "Student"),
        sender_id=current_user.user_id,
        sender_name=current_user.full_name,
        sender_role=current_user.role,
        recipient_id=payload.recipient_id,
        recipient_name=profiles.get(payload.recipient_id, {}).get("full_name", "Recipient"),
        subject=created["subject"],
        body=created["body"],
        is_read=False,
        sent_at=created["sent_at"],
    )
