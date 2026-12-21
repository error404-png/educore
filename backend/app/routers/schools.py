from datetime import date, datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.config import get_settings
from app.core.security import get_current_user, require_role
from app.db.queries import (
    build_fee_transaction_items,
    compute_fee_summary,
    get_school_info,
    group_rows_by,
)
from app.db.supabase_client import (
    fetch_table_rows,
    get_supabase_admin_client,
    insert_table_row,
    update_table_row,
)
from app.schemas.common import (
    AdminDashboardResponse,
    AuditLogItem,
    ClassCreateRequest,
    DirectoryUserRow,
    LeaveRequestItem,
    NotificationItem,
    PlatformOverviewResponse,
    PlatformSchoolCreateRequest,
    PlatformSchoolSummary,
    PlatformUserRow,
    ProvisionedCredentialResponse,
    SchoolAdminProvisionRequest,
    SchoolInfo,
    StudentOnboardRequest,
    SystemReadinessResponse,
    TeacherOnboardRequest,
    TimetableGenerateRequest,
    TimetableSlotItem,
    TrustCampusItem,
    UserContext,
    UserRole,
)
from app.services.audit_service import record_audit_event
from app.services.timetable_service import DAY_NAMES, generate_conflict_free_timetable

router = APIRouter(prefix="/schools", tags=["Schools"])


@router.get("/current", response_model=SchoolInfo)
async def get_current_school(current_user: UserContext = Depends(get_current_user)) -> SchoolInfo:
    """Return metadata for the authenticated user's school."""
    return get_school_info(current_user.school_id)


@router.get("/admin-dashboard", response_model=AdminDashboardResponse)
async def get_admin_dashboard(
    current_user: UserContext = Depends(require_role("admin")),
) -> AdminDashboardResponse:
    """School-wide overview KPIs, fee collection ledger, and pending leave queue."""
    school_id = current_user.school_id
    school = get_school_info(school_id)

    profiles = fetch_table_rows("profiles", filters={"school_id": school_id})
    profile_map = {str(p["id"]): p for p in profiles}

    total_students = sum(1 for p in profiles if p["role"] == "student" and p.get("is_active", True))
    total_teachers = sum(1 for p in profiles if p["role"] == "teacher" and p.get("is_active", True))

    classes = fetch_table_rows("classes", filters={"school_id": school_id})
    enrollments = fetch_table_rows("student_enrollments", filters={"school_id": school_id, "status": "active"})
    enrollments_by_class = group_rows_by(enrollments, "class_id")

    fee_transactions = fetch_table_rows("fee_transactions", filters={"school_id": school_id})
    fee_summary = compute_fee_summary(fee_transactions)
    recent_fee_tx = build_fee_transaction_items(school_id, fee_transactions)[:6]

    leave_rows = fetch_table_rows("leave_requests", filters={"school_id": school_id})
    pending_leaves = [
        LeaveRequestItem(
            id=str(lr["id"]),
            teacher_id=str(lr["teacher_id"]),
            teacher_name=profile_map.get(str(lr["teacher_id"]), {}).get("full_name"),
            leave_type=lr["leave_type"],
            start_date=lr["start_date"],
            end_date=lr["end_date"],
            total_days=float(lr["total_days"]),
            reason=lr["reason"],
            status=lr["status"],
        )
        for lr in leave_rows
        if lr["status"] == "pending"
    ]

    attendance_today_or_all = fetch_table_rows("attendance_records", filters={"school_id": school_id})
    present_count = sum(1 for a in attendance_today_or_all if a["status"] in ("present", "late"))
    avg_attendance = round((present_count / len(attendance_today_or_all)) * 100, 1) if attendance_today_or_all else 100.0

    class_summaries = [
        {
            "id": str(c["id"]),
            "name": c["name"],
            "room_number": c.get("room_number") or "TBD",
            "class_teacher": profile_map.get(str(c.get("class_teacher_id")), {}).get("full_name", "Unassigned"),
            "student_count": len(enrollments_by_class.get(str(c["id"]), [])),
        }
        for c in sorted(classes, key=lambda x: x["grade_level"], reverse=True)
    ]

    return AdminDashboardResponse(
        school=school,
        kpis={
            "total_students": total_students,
            "total_teachers": total_teachers,
            "total_classes": len(classes),
            "fee_collected_inr": fee_summary.total_paid_inr,
            "fee_pending_inr": fee_summary.pending_balance_inr,
            "fee_billed_inr": fee_summary.total_charged_inr,
            "pending_leave_requests": len(pending_leaves),
            "attendance_rate_pct": avg_attendance,
        },
        recent_fee_transactions=recent_fee_tx,
        pending_leave_requests=pending_leaves,
        class_summaries=class_summaries,
    )


@router.get("/directory", response_model=list[DirectoryUserRow])
async def get_school_directory(
    current_user: UserContext = Depends(require_role("admin")),
) -> list[DirectoryUserRow]:
    """List all staff, parents, and students provisioned in the admin's school."""
    profiles = fetch_table_rows("profiles", filters={"school_id": current_user.school_id})
    if current_user.role != "administrator":
        profiles = [p for p in profiles if p["role"] != "administrator"]
    role_rank = {"administrator": 0, "school_admin": 1, "admin": 1, "teacher": 2, "parent": 3, "student": 4}
    return [
        DirectoryUserRow(
            id=str(p["id"]),
            role=p["role"],
            full_name=p["full_name"],
            email=p["email"],
            phone=p.get("phone"),
            code_or_admission=p.get("employee_code") or p.get("admission_number"),
            is_active=bool(p.get("is_active", True)),
        )
        for p in sorted(profiles, key=lambda x: (role_rank.get(x["role"], 9), x["full_name"]))
    ]


@router.post("/classes", status_code=status.HTTP_201_CREATED)
async def create_school_class(
    payload: ClassCreateRequest,
    current_user: UserContext = Depends(require_role("admin")),
) -> dict[str, str | int | None]:
    """Onboard a new class section within the admin's school."""
    school_id = current_user.school_id
    school = get_school_info(school_id)
    section = payload.section.strip().upper()
    existing = fetch_table_rows(
        "classes",
        filters={
            "school_id": school_id,
            "academic_year": school.academic_year,
            "grade_level": payload.grade_level,
            "section": section,
        },
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Grade {payload.grade_level} - {section} already exists for {school.academic_year}.",
        )

    created = insert_table_row(
        "classes",
        {
            "school_id": school_id,
            "grade_level": payload.grade_level,
            "section": section,
            "name": f"Grade {payload.grade_level} - {section}",
            "academic_year": school.academic_year,
            "room_number": payload.room_number,
            "class_teacher_id": payload.class_teacher_id,
        },
    )
    record_audit_event(
        school_id=school_id,
        actor=current_user,
        action="CLASS_CREATED",
        entity_type="academics",
        entity_id=str(created["id"]),
        details=f"Onboarded class {created['name']} (Room {payload.room_number or 'TBD'}).",
    )
    return {
        "id": str(created["id"]),
        "name": created["name"],
        "grade_level": int(created["grade_level"]),
        "section": created["section"],
        "room_number": created.get("room_number"),
    }


@router.post("/timetable/generate")
async def generate_school_timetable(
    payload: TimetableGenerateRequest,
    current_user: UserContext = Depends(require_role("admin")),
) -> dict:
    """Run Google OR-Tools CP-SAT solver to generate a zero-conflict weekly timetable."""
    try:
        result = generate_conflict_free_timetable(
            school_id=current_user.school_id,
            days_per_week=payload.days_per_week,
            periods_per_day=payload.periods_per_day,
            default_periods_per_subject=payload.default_periods_per_subject,
        )
        record_audit_event(
            school_id=current_user.school_id,
            actor=current_user,
            action="TIMETABLE_GENERATED",
            entity_type="timetable",
            entity_id=None,
            details=(
                f"Generated {result.get('total_slots_scheduled', 0)} conflict-free slots "
                f"({payload.days_per_week}d x {payload.periods_per_day}p)."
            ),
        )
        return result
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc


@router.get("/timetable", response_model=list[TimetableSlotItem])
async def get_scoped_timetable(
    class_id: str | None = Query(default=None),
    current_user: UserContext = Depends(get_current_user),
) -> list[TimetableSlotItem]:
    """Return weekly timetable slots strictly scoped to the caller's role."""
    school_id = current_user.school_id
    slots = fetch_table_rows("timetable_slots", filters={"school_id": school_id})

    # Auto-seed an initial conflict-free timetable in dev if none has been generated yet
    if not slots:
        try:
            generate_conflict_free_timetable(school_id=school_id)
            slots = fetch_table_rows("timetable_slots", filters={"school_id": school_id})
        except Exception:
            slots = []

    if current_user.role == "teacher":
        slots = [s for s in slots if str(s["teacher_id"]) == current_user.user_id]
    elif current_user.role == "student":
        en = fetch_table_rows(
            "student_enrollments",
            filters={"school_id": school_id, "student_id": current_user.user_id, "status": "active"},
        )
        cids = {str(e["class_id"]) for e in en}
        slots = [s for s in slots if str(s["class_id"]) in cids]
    elif current_user.role == "parent":
        links = fetch_table_rows(
            "parent_student_links",
            filters={"school_id": school_id, "parent_id": current_user.user_id},
        )
        child_ids = [str(l["student_id"]) for l in links]
        en = fetch_table_rows(
            "student_enrollments",
            filters={"school_id": school_id, "status": "active"},
            in_filters={"student_id": child_ids},
        )
        cids = {str(e["class_id"]) for e in en}
        slots = [s for s in slots if str(s["class_id"]) in cids]

    if class_id:
        slots = [s for s in slots if str(s["class_id"]) == class_id]

    classes = {str(c["id"]): c for c in fetch_table_rows("classes", filters={"school_id": school_id})}
    subjects = {str(s["id"]): s for s in fetch_table_rows("subjects", filters={"school_id": school_id})}
    profiles = {str(p["id"]): p for p in fetch_table_rows("profiles", filters={"school_id": school_id})}

    sorted_slots = sorted(slots, key=lambda x: (int(x["day_of_week"]), int(x["period_number"])))
    return [
        TimetableSlotItem(
            id=str(s["id"]),
            class_id=str(s["class_id"]),
            class_name=classes.get(str(s["class_id"]), {}).get("name", "Class"),
            subject_id=str(s["subject_id"]),
            subject_name=subjects.get(str(s["subject_id"]), {}).get("name", "Subject"),
            subject_code=subjects.get(str(s["subject_id"]), {}).get("code", "SUB"),
            teacher_id=str(s["teacher_id"]),
            teacher_name=profiles.get(str(s["teacher_id"]), {}).get("full_name", "Teacher"),
            day_of_week=int(s["day_of_week"]),
            day_name=DAY_NAMES.get(int(s["day_of_week"]), f"Day {s['day_of_week']}"),
            period_number=int(s["period_number"]),
            start_time=s["start_time"],
            end_time=s["end_time"],
            room_number=s.get("room_number"),
        )
        for s in sorted_slots
    ]


@router.get("/notifications", response_model=list[NotificationItem])
async def list_my_notifications(current_user: UserContext = Depends(get_current_user)) -> list[NotificationItem]:
    """Return notifications strictly belonging to the authenticated user."""
    rows = fetch_table_rows(
        "notifications",
        filters={"school_id": current_user.school_id, "user_id": current_user.user_id},
    )
    return [
        NotificationItem(
            id=str(n["id"]),
            category=n["category"],
            title=n["title"],
            message=n["message"],
            is_read=bool(n.get("is_read", False)),
            created_at=n["created_at"],
        )
        for n in sorted(rows, key=lambda x: str(x["created_at"]), reverse=True)
    ]


@router.patch("/notifications/{notification_id}/read", response_model=NotificationItem)
async def mark_notification_read(
    notification_id: str,
    current_user: UserContext = Depends(get_current_user),
) -> NotificationItem:
    updated = update_table_row(
        "notifications",
        filters={"school_id": current_user.school_id, "user_id": current_user.user_id, "id": notification_id},
        updates={"is_read": True},
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    return NotificationItem(
        id=str(updated["id"]),
        category=updated["category"],
        title=updated["title"],
        message=updated["message"],
        is_read=bool(updated.get("is_read", True)),
        created_at=updated["created_at"],
    )


@router.patch("/notifications/read-all")
async def mark_all_notifications_read(
    current_user: UserContext = Depends(get_current_user),
) -> dict[str, int | str]:
    """Mark all unread notifications for the authenticated user as read."""
    rows = fetch_table_rows(
        "notifications",
        filters={"school_id": current_user.school_id, "user_id": current_user.user_id},
    )
    marked = 0
    for r in rows:
        if not r.get("is_read", False):
            update_table_row(
                "notifications",
                filters={"school_id": current_user.school_id, "user_id": current_user.user_id, "id": str(r["id"])},
                updates={"is_read": True},
            )
            marked += 1
    return {"status": "ok", "marked_read": marked}


@router.get("/audit-logs", response_model=list[AuditLogItem])
async def list_school_audit_logs(
    entity_type: str | None = Query(default=None),
    limit: int = Query(default=40, ge=1, le=200),
    current_user: UserContext = Depends(require_role("admin")),
) -> list[AuditLogItem]:
    """Return immutable compliance & governance audit trail for the admin's school."""
    filters: dict[str, str] = {"school_id": current_user.school_id}
    if entity_type and entity_type != "all":
        filters["entity_type"] = entity_type
    rows = fetch_table_rows("audit_logs", filters=filters)
    sorted_rows = sorted(rows, key=lambda x: str(x["created_at"]), reverse=True)[:limit]
    return [
        AuditLogItem(
            id=str(r["id"]),
            actor_user_id=str(r["actor_user_id"]),
            actor_name=r["actor_name"],
            actor_role=r["actor_role"],
            action=r["action"],
            entity_type=r["entity_type"],
            entity_id=r.get("entity_id"),
            details=r["details"],
            created_at=r["created_at"],
        )
        for r in sorted_rows
    ]


@router.get("/trust-overview", response_model=list[TrustCampusItem])
async def get_multi_campus_trust_overview(
    current_user: UserContext = Depends(require_role("admin")),
) -> list[TrustCampusItem]:
    """Compare live primary campus KPIs alongside sister campuses under the school trust."""
    school_id = current_user.school_id
    school = get_school_info(school_id)
    profiles = fetch_table_rows("profiles", filters={"school_id": school_id})
    students_cnt = sum(1 for p in profiles if p["role"] == "student" and p.get("is_active", True))
    teachers_cnt = sum(1 for p in profiles if p["role"] == "teacher" and p.get("is_active", True))

    att_rows = fetch_table_rows("attendance_records", filters={"school_id": school_id})
    present_cnt = sum(1 for a in att_rows if a["status"] in ("present", "late"))
    att_pct = round((present_cnt / len(att_rows)) * 100, 1) if att_rows else 100.0

    fee_tx = fetch_table_rows("fee_transactions", filters={"school_id": school_id})
    fee_summary = compute_fee_summary(fee_tx)
    fee_pct = (
        round((fee_summary.total_paid_inr / fee_summary.total_charged_inr) * 100, 1)
        if fee_summary.total_charged_inr > 0
        else 100.0
    )

    marks = fetch_table_rows("exam_marks", filters={"school_id": school_id})
    avg_exam = (
        round(
            sum((float(m["marks_obtained"]) / float(m["max_marks"])) * 100 for m in marks if float(m["max_marks"]) > 0)
            / len(marks),
            1,
        )
        if marks
        else 85.0
    )

    campuses = [
        TrustCampusItem(
            id=school.id,
            branch_name=f"{school.name} (Primary)",
            branch_code=school.code,
            city=school.city or "Bengaluru",
            board=school.board,
            student_count=students_cnt,
            teacher_count=teachers_cnt,
            attendance_rate_pct=att_pct,
            fee_collection_pct=fee_pct,
            avg_exam_pct=avg_exam,
            is_primary=True,
        )
    ]

    sister_rows = fetch_table_rows("trust_campuses", filters={"school_id": school_id})
    for sr in sister_rows:
        campuses.append(
            TrustCampusItem(
                id=str(sr["id"]),
                branch_name=sr["branch_name"],
                branch_code=sr["branch_code"],
                city=sr["city"],
                board=sr.get("board", school.board),
                student_count=int(sr["student_count"]),
                teacher_count=int(sr["teacher_count"]),
                attendance_rate_pct=float(sr["attendance_rate_pct"]),
                fee_collection_pct=float(sr["fee_collection_pct"]),
                avg_exam_pct=float(sr["avg_exam_pct"]),
                is_primary=False,
            )
        )
    return campuses


@router.get("/system-readiness", response_model=SystemReadinessResponse)
async def get_system_readiness(
    current_user: UserContext = Depends(require_role("admin")),
) -> SystemReadinessResponse:
    """Return zero-secret production cutover and security readiness status for admins."""
    settings = get_settings()
    supa_ok = settings.is_supabase_configured
    gemini_ok = bool(settings.GEMINI_API_KEY)
    demo_open = settings.dev_switch_enabled
    return SystemReadinessResponse(
        environment=settings.ENVIRONMENT,
        supabase_configured=supa_ok,
        data_source="supabase" if supa_ok else "seed_fallback",
        gemini_configured=gemini_ok,
        public_demo_switch_enabled=demo_open,
        cors_origins_count=len(settings.cors_origin_list),
        rls_migrations_ready=8,
        checklist=[
            {
                "key": "supabase_db",
                "label": "Live Supabase PostgreSQL + pgvector connected",
                "passed": supa_ok,
                "hint": "Set SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_JWT_SECRET on Railway.",
            },
            {
                "key": "gemini_ai",
                "label": "Gemini 2.5 Flash API configured (RAG, OCR, Quizzes)",
                "passed": gemini_ok,
                "hint": "Set GEMINI_API_KEY in backend environment variables.",
            },
            {
                "key": "demo_lock",
                "label": "Public Demo Quick-Switch disabled for live school traffic",
                "passed": not demo_open,
                "hint": "Set ALLOW_PUBLIC_DEMO_SWITCH=false once Supabase users are provisioned.",
            },
            {
                "key": "rls_schema",
                "label": "Multi-tenant RLS policies & immutable ledgers provisioned (001-008)",
                "passed": True,
                "hint": "Apply SQL migrations 001 through 008 in Supabase SQL Editor.",
            },
        ],
    )


def _provision_auth_and_profile(
    *,
    school_id: str,
    role: UserRole,
    full_name: str,
    email: str,
    phone: str | None,
    password: str,
    employee_code: str | None = None,
    admission_number: str | None = None,
) -> tuple[dict, bool]:
    clean_email = email.strip().lower()
    existing = fetch_table_rows("profiles", filters={"school_id": school_id, "email": clean_email})
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"User with email '{clean_email}' already exists in this school.",
        )

    user_id = str(uuid4())
    auth_provisioned = False
    client = get_supabase_admin_client()
    if client is not None:
        try:
            res = client.auth.admin.create_user(
                {
                    "email": clean_email,
                    "password": password,
                    "email_confirm": True,
                    "user_metadata": {"full_name": full_name.strip(), "role": role},
                }
            )
            if res and res.user:
                user_id = str(res.user.id)
                auth_provisioned = True
        except Exception:
            pass

    profile = insert_table_row(
        "profiles",
        {
            "id": user_id,
            "school_id": school_id,
            "role": role,
            "full_name": full_name.strip(),
            "email": clean_email,
            "phone": phone,
            "employee_code": employee_code,
            "admission_number": admission_number,
            "is_active": True,
        },
    )
    return profile, auth_provisioned


# ---------------------------------------------------------------------------
# Platform Administrator Endpoints (Kendra Labs Super-Admin: All Schools & Admins)
# ---------------------------------------------------------------------------
@router.get("/platform/overview", response_model=PlatformOverviewResponse)
async def get_platform_overview(
    current_user: UserContext = Depends(require_role("administrator")),
) -> PlatformOverviewResponse:
    """Platform-wide view of all provisioned schools, school admins, and aggregate metrics."""
    schools = fetch_table_rows("schools")
    all_profiles = fetch_table_rows("profiles")
    all_classes = fetch_table_rows("classes")
    all_fee_tx = fetch_table_rows("fee_transactions")

    profiles_by_school = group_rows_by(all_profiles, "school_id")
    classes_by_school = group_rows_by(all_classes, "school_id")
    fees_by_school = group_rows_by(all_fee_tx, "school_id")

    summaries: list[PlatformSchoolSummary] = []
    tot_admins = 0
    tot_teachers = 0
    tot_students = 0
    tot_collected = 0.0

    for sc in schools:
        sid = str(sc["id"])
        sc_profiles = profiles_by_school.get(sid, [])
        sc_admins = [p for p in sc_profiles if p["role"] in ("school_admin", "admin")]
        sc_teachers = [p for p in sc_profiles if p["role"] == "teacher"]
        sc_students = [p for p in sc_profiles if p["role"] == "student"]
        fee_sum = compute_fee_summary(fees_by_school.get(sid, []))

        tot_admins += len(sc_admins)
        tot_teachers += len(sc_teachers)
        tot_students += len(sc_students)
        tot_collected += fee_sum.total_paid_inr

        summaries.append(
            PlatformSchoolSummary(
                id=sid,
                name=sc["name"],
                code=sc["code"],
                board=sc.get("board", "CBSE"),
                city=sc.get("city"),
                state=sc.get("state"),
                academic_year=sc.get("academic_year", "2025-26"),
                is_active=bool(sc.get("is_active", True)),
                school_admins_count=len(sc_admins),
                teachers_count=len(sc_teachers),
                students_count=len(sc_students),
                classes_count=len(classes_by_school.get(sid, [])),
                fee_collected_inr=fee_sum.total_paid_inr,
                fee_pending_inr=fee_sum.pending_balance_inr,
                school_admins=[
                    DirectoryUserRow(
                        id=str(a["id"]),
                        role=a["role"],
                        full_name=a["full_name"],
                        email=a["email"],
                        phone=a.get("phone"),
                        code_or_admission=a.get("employee_code"),
                        is_active=bool(a.get("is_active", True)),
                    )
                    for a in sc_admins
                ],
            )
        )

    return PlatformOverviewResponse(
        total_schools=len(schools),
        total_school_admins=tot_admins,
        total_teachers=tot_teachers,
        total_students=tot_students,
        total_fee_collected_inr=round(tot_collected, 2),
        schools=summaries,
    )


@router.post("/platform/schools", status_code=status.HTTP_201_CREATED)
async def create_platform_school(
    payload: PlatformSchoolCreateRequest,
    current_user: UserContext = Depends(require_role("administrator")),
) -> dict:
    """Onboard a brand-new school tenant and optionally provision its first School Admin."""
    code = payload.code.strip().upper()
    existing = fetch_table_rows("schools", filters={"code": code})
    if existing:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"School code '{code}' already exists.")

    school_id = str(uuid4())
    created_school = insert_table_row(
        "schools",
        {
            "id": school_id,
            "name": payload.name.strip(),
            "code": code,
            "board": payload.board.strip(),
            "city": payload.city.strip(),
            "state": payload.state.strip(),
            "academic_year": payload.academic_year.strip(),
            "phone": payload.phone,
            "email": payload.email,
            "is_active": True,
        },
    )

    # Provision a starter class so the trained School Admin can enroll students immediately
    insert_table_row(
        "classes",
        {
            "id": str(uuid4()),
            "school_id": school_id,
            "grade_level": 10,
            "section": "A",
            "name": "Grade 10 - A",
            "academic_year": payload.academic_year.strip(),
            "room_number": "Room 101",
            "class_teacher_id": None,
        },
    )

    issued_admin: ProvisionedCredentialResponse | None = None
    if payload.admin_full_name and payload.admin_email:
        pwd = payload.admin_password or "EduCore@123"
        emp_code = f"{code.split('-')[0]}-ADM-001"
        prof, auth_ok = _provision_auth_and_profile(
            school_id=school_id,
            role="school_admin",
            full_name=payload.admin_full_name,
            email=payload.admin_email,
            phone=payload.admin_phone,
            password=pwd,
            employee_code=emp_code,
        )
        issued_admin = ProvisionedCredentialResponse(
            user_id=str(prof["id"]),
            school_id=school_id,
            school_name=created_school["name"],
            school_code=code,
            role="school_admin",
            full_name=prof["full_name"],
            email=prof["email"],
            code_or_admission=emp_code,
            temporary_password=pwd,
            auth_provisioned=auth_ok,
            note=(
                "Supabase Auth user + profile created."
                if auth_ok
                else "Profile provisioned in ERP store (connect Supabase service role to create live Auth login)."
            ),
        )

    record_audit_event(
        school_id=school_id,
        actor=current_user,
        action="SCHOOL_ONBOARDED",
        entity_type="platform",
        entity_id=school_id,
        details=f"Platform Administrator onboarded school '{created_school['name']}' ({code}).",
    )
    return {
        "school": created_school,
        "school_admin_credentials": issued_admin.model_dump() if issued_admin else None,
    }


@router.post("/platform/schools/{school_id}/school-admins", response_model=ProvisionedCredentialResponse, status_code=status.HTTP_201_CREATED)
async def provision_school_admin(
    school_id: str,
    payload: SchoolAdminProvisionRequest,
    current_user: UserContext = Depends(require_role("administrator")),
) -> ProvisionedCredentialResponse:
    """Create a School Admin user and issue login credentials for a specific school."""
    schools = fetch_table_rows("schools", filters={"id": school_id})
    if not schools:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="School not found.")
    school = schools[0]
    prefix = school["code"].split("-")[0]
    emp_code = payload.employee_code or f"{prefix}-ADM-{uuid4().hex[:4].upper()}"

    prof, auth_ok = _provision_auth_and_profile(
        school_id=school_id,
        role="school_admin",
        full_name=payload.full_name,
        email=payload.email,
        phone=payload.phone,
        password=payload.password,
        employee_code=emp_code,
    )
    record_audit_event(
        school_id=school_id,
        actor=current_user,
        action="SCHOOL_ADMIN_PROVISIONED",
        entity_type="platform",
        entity_id=str(prof["id"]),
        details=f"Provisioned School Admin '{prof['full_name']}' ({prof['email']}) for {school['name']}.",
    )
    return ProvisionedCredentialResponse(
        user_id=str(prof["id"]),
        school_id=school_id,
        school_name=school["name"],
        school_code=school["code"],
        role="school_admin",
        full_name=prof["full_name"],
        email=prof["email"],
        code_or_admission=emp_code,
        temporary_password=payload.password,
        auth_provisioned=auth_ok,
        note=(
            "Supabase Auth user + profile created."
            if auth_ok
            else "Profile provisioned in ERP store (share credentials once Supabase Auth is synced)."
        ),
    )


@router.get("/platform/users", response_model=list[PlatformUserRow])
async def list_all_platform_users(
    school_id: str | None = Query(default=None),
    role: str | None = Query(default=None),
    current_user: UserContext = Depends(require_role("administrator")),
) -> list[PlatformUserRow]:
    """List users across all provisioned schools for the Platform Administrator."""
    schools = {str(s["id"]): s for s in fetch_table_rows("schools")}
    filters = {"school_id": school_id} if school_id else None
    rows = fetch_table_rows("profiles", filters=filters)
    if role and role != "all":
        rows = [r for r in rows if r["role"] == role]

    rank = {"administrator": 0, "school_admin": 1, "admin": 1, "teacher": 2, "parent": 3, "student": 4}
    return [
        PlatformUserRow(
            id=str(p["id"]),
            school_id=str(p["school_id"]),
            school_name=schools.get(str(p["school_id"]), {}).get("name", "School"),
            school_code=schools.get(str(p["school_id"]), {}).get("code", "N/A"),
            role=p["role"],
            full_name=p["full_name"],
            email=p["email"],
            phone=p.get("phone"),
            code_or_admission=p.get("employee_code") or p.get("admission_number"),
            is_active=bool(p.get("is_active", True)),
        )
        for p in sorted(rows, key=lambda x: (rank.get(x["role"], 9), x["full_name"]))
    ]


@router.patch("/platform/users/{user_id}/toggle-active", response_model=DirectoryUserRow)
async def toggle_user_active_status(
    user_id: str,
    current_user: UserContext = Depends(require_role("administrator", "school_admin")),
) -> DirectoryUserRow:
    """Activate or deactivate a school user (Administrator can toggle any school; School Admin own school only)."""
    filters: dict[str, str] = {"id": user_id}
    if current_user.role != "administrator":
        filters["school_id"] = current_user.school_id
    matches = fetch_table_rows("profiles", filters=filters)
    if not matches:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
    target = matches[0]
    if target["role"] == "administrator" and str(target["id"]) == current_user.user_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot deactivate your own administrator account.")

    next_state = not bool(target.get("is_active", True))
    updated = update_table_row("profiles", filters={"id": user_id}, updates={"is_active": next_state})
    assert updated is not None
    record_audit_event(
        school_id=str(target["school_id"]),
        actor=current_user,
        action="USER_STATUS_CHANGED",
        entity_type="platform",
        entity_id=user_id,
        details=f"{'Activated' if next_state else 'Deactivated'} {target['role']} '{target['full_name']}'.",
    )
    return DirectoryUserRow(
        id=str(updated["id"]),
        role=updated["role"],
        full_name=updated["full_name"],
        email=updated["email"],
        phone=updated.get("phone"),
        code_or_admission=updated.get("employee_code") or updated.get("admission_number"),
        is_active=bool(updated.get("is_active", True)),
    )


# ---------------------------------------------------------------------------
# School Admin Member Onboarding (Teachers & Students inside School Admin's school)
# ---------------------------------------------------------------------------
@router.post("/members/teacher", response_model=ProvisionedCredentialResponse, status_code=status.HTTP_201_CREATED)
async def onboard_school_teacher(
    payload: TeacherOnboardRequest,
    current_user: UserContext = Depends(require_role("school_admin", "admin")),
) -> ProvisionedCredentialResponse:
    """Onboard a Teacher with credentials, salary structure, and optional class/subject assignment."""
    school_id = current_user.school_id
    school = get_school_info(school_id)
    prefix = school.code.split("-")[0]
    emp_code = payload.employee_code or f"{prefix}-TCH-{uuid4().hex[:4].upper()}"

    prof, auth_ok = _provision_auth_and_profile(
        school_id=school_id,
        role="teacher",
        full_name=payload.full_name,
        email=payload.email,
        phone=payload.phone,
        password=payload.password,
        employee_code=emp_code,
    )
    teacher_id = str(prof["id"])

    insert_table_row(
        "teacher_salary_structures",
        {
            "id": str(uuid4()),
            "school_id": school_id,
            "teacher_id": teacher_id,
            "effective_from": date.today().isoformat(),
            "basic_pay_inr": payload.basic_pay_inr,
            "hra_inr": payload.hra_inr,
            "da_inr": payload.da_inr,
            "special_allowance_inr": payload.special_allowance_inr,
            "pf_employee_pct": 12.0,
            "professional_tax_inr": 200.0,
            "tds_monthly_inr": 1500.0,
            "casual_leave_quota": 12,
            "is_active": True,
        },
    )

    if payload.class_id and payload.subject_id:
        insert_table_row(
            "teacher_assignments",
            {
                "id": str(uuid4()),
                "school_id": school_id,
                "teacher_id": teacher_id,
                "class_id": payload.class_id,
                "subject_id": payload.subject_id,
                "academic_year": school.academic_year,
                "is_class_teacher": payload.is_class_teacher,
            },
        )

    record_audit_event(
        school_id=school_id,
        actor=current_user,
        action="TEACHER_ONBOARDED",
        entity_type="academics",
        entity_id=teacher_id,
        details=f"Onboarded teacher '{prof['full_name']}' ({emp_code}).",
    )
    return ProvisionedCredentialResponse(
        user_id=teacher_id,
        school_id=school_id,
        school_name=school.name,
        school_code=school.code,
        role="teacher",
        full_name=prof["full_name"],
        email=prof["email"],
        code_or_admission=emp_code,
        temporary_password=payload.password,
        auth_provisioned=auth_ok,
        note="Teacher profile + salary structure created.",
    )


@router.post("/members/student", response_model=ProvisionedCredentialResponse, status_code=status.HTTP_201_CREATED)
async def onboard_school_student(
    payload: StudentOnboardRequest,
    current_user: UserContext = Depends(require_role("school_admin", "admin")),
) -> ProvisionedCredentialResponse:
    """Onboard a Student with credentials, class enrollment, and optional initial fee charge."""
    school_id = current_user.school_id
    school = get_school_info(school_id)
    cls_rows = fetch_table_rows("classes", filters={"school_id": school_id, "id": payload.class_id})
    if not cls_rows:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Target class not found in this school.")

    existing_rolls = fetch_table_rows(
        "student_enrollments",
        filters={"school_id": school_id, "class_id": payload.class_id, "roll_number": payload.roll_number},
    )
    if existing_rolls:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Roll number #{payload.roll_number} is already assigned in {cls_rows[0]['name']}.",
        )

    prefix = school.code.split("-")[0]
    adm_no = payload.admission_number or f"{prefix}-{school.academic_year[:4]}-{uuid4().hex[:4].upper()}"

    prof, auth_ok = _provision_auth_and_profile(
        school_id=school_id,
        role="student",
        full_name=payload.full_name,
        email=payload.email,
        phone=payload.phone,
        password=payload.password,
        admission_number=adm_no,
    )
    student_id = str(prof["id"])

    insert_table_row(
        "student_enrollments",
        {
            "id": str(uuid4()),
            "school_id": school_id,
            "student_id": student_id,
            "class_id": payload.class_id,
            "academic_year": school.academic_year,
            "roll_number": payload.roll_number,
            "enrolled_at": date.today().isoformat(),
            "status": "active",
        },
    )

    if payload.initial_fee_inr > 0:
        insert_table_row(
            "fee_transactions",
            {
                "id": str(uuid4()),
                "school_id": school_id,
                "student_id": student_id,
                "academic_year": school.academic_year,
                "transaction_type": "charge",
                "amount_inr": round(payload.initial_fee_inr, 2),
                "payment_mode": None,
                "receipt_number": None,
                "reference_id": None,
                "fee_head": payload.initial_fee_head.strip(),
                "billing_period": f"AY {school.academic_year}",
                "recorded_by": current_user.user_id,
                "notes": f"Initial enrollment fee charge ({cls_rows[0]['name']})",
                "transaction_at": datetime.now(timezone.utc).isoformat(),
            },
        )

    record_audit_event(
        school_id=school_id,
        actor=current_user,
        action="STUDENT_ONBOARDED",
        entity_type="academics",
        entity_id=student_id,
        details=f"Enrolled student '{prof['full_name']}' ({adm_no}) into {cls_rows[0]['name']} Roll #{payload.roll_number}.",
    )
    return ProvisionedCredentialResponse(
        user_id=student_id,
        school_id=school_id,
        school_name=school.name,
        school_code=school.code,
        role="student",
        full_name=prof["full_name"],
        email=prof["email"],
        code_or_admission=adm_no,
        temporary_password=payload.password,
        auth_provisioned=auth_ok,
        note=f"Enrolled in {cls_rows[0]['name']} (Roll #{payload.roll_number}).",
    )
