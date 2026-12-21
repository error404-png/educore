from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

UserRole = Literal["administrator", "school_admin", "admin", "teacher", "parent", "student"]


class UserContext(BaseModel):
    user_id: str
    school_id: str
    role: UserRole
    full_name: str
    email: str
    phone: str | None = None
    employee_code: str | None = None
    admission_number: str | None = None
    auth_mode: Literal["jwt", "dev_switch"] = "jwt"


class SchoolInfo(BaseModel):
    id: str
    name: str
    code: str
    board: str
    affiliation_number: str | None = None
    address: str | None = None
    city: str | None = None
    state: str | None = None
    pincode: str | None = None
    phone: str | None = None
    email: str | None = None
    academic_year: str
    is_active: bool = True


class AuthMeResponse(BaseModel):
    user: UserContext
    school: SchoolInfo
    data_source: Literal["supabase", "seed_fallback"]


class DemoAccountInfo(BaseModel):
    user_id: str
    role: UserRole
    full_name: str
    email: str
    subtitle: str


class AttendanceSummary(BaseModel):
    total_days: int
    present_days: int
    absent_days: int
    late_days: int
    percentage: float


class ExamMarkItem(BaseModel):
    id: str
    exam_id: str
    exam_name: str
    term: str
    subject_id: str
    subject_name: str
    subject_code: str
    marks_obtained: float
    max_marks: float
    percentage: float
    grade: str | None = None
    teacher_remarks: str | None = None


class FeeSummary(BaseModel):
    total_charged_inr: float
    total_paid_inr: float
    pending_balance_inr: float
    last_receipt_number: str | None = None
    last_payment_date: str | None = None


class FeeTransactionItem(BaseModel):
    id: str
    student_id: str
    student_name: str | None = None
    transaction_type: str
    amount_inr: float
    payment_mode: str | None = None
    receipt_number: str | None = None
    reference_id: str | None = None
    fee_head: str
    billing_period: str | None = None
    transaction_at: datetime | str
    notes: str | None = None


class PayrollRecordItem(BaseModel):
    id: str
    teacher_id: str
    teacher_name: str | None = None
    pay_month: int
    pay_year: int
    working_days: int
    unpaid_leave_days: float
    gross_pay_inr: float
    pf_deduction_inr: float
    tds_deduction_inr: float
    professional_tax_inr: float
    leave_deduction_inr: float
    net_pay_inr: float
    status: str
    payslip_number: str
    paid_at: datetime | str


class LeaveRequestItem(BaseModel):
    id: str
    teacher_id: str
    teacher_name: str | None = None
    leave_type: str
    start_date: date | str
    end_date: date | str
    total_days: float
    reason: str
    status: str


class StudyNoteItem(BaseModel):
    id: str
    class_id: str
    class_name: str
    subject_id: str
    subject_name: str
    subject_code: str
    title: str
    chapter: str | None = None
    description: str | None = None
    file_path: str
    file_size_bytes: int | None = None
    is_indexed: bool = False
    uploaded_by_name: str | None = None
    created_at: datetime | str


class TeacherClassSummary(BaseModel):
    class_id: str
    class_name: str
    room_number: str | None = None
    subject_id: str
    subject_name: str
    subject_code: str
    is_class_teacher: bool
    student_count: int


class ChildOverview(BaseModel):
    student_id: str
    full_name: str
    admission_number: str | None = None
    class_id: str
    class_name: str
    roll_number: int
    relationship: str
    attendance: AttendanceSummary
    recent_marks: list[ExamMarkItem]
    fee_summary: FeeSummary
    recent_fee_transactions: list[FeeTransactionItem]


class AdminDashboardResponse(BaseModel):
    school: SchoolInfo
    kpis: dict[str, float | int]
    recent_fee_transactions: list[FeeTransactionItem]
    pending_leave_requests: list[LeaveRequestItem]
    class_summaries: list[dict[str, str | int]]


class TeacherDashboardResponse(BaseModel):
    teacher: UserContext
    assigned_classes: list[TeacherClassSummary]
    latest_payslip: PayrollRecordItem | None = None
    salary_structure: dict[str, float | int | str] | None = None
    leave_requests: list[LeaveRequestItem]
    total_students_taught: int


class ParentDashboardResponse(BaseModel):
    parent: UserContext
    children: list[ChildOverview]


class StudentDashboardResponse(BaseModel):
    student: UserContext
    class_id: str
    class_name: str
    roll_number: int
    attendance: AttendanceSummary
    subjects: list[dict[str, str | float | int | None]]
    recent_notes: list[StudyNoteItem]
    recent_marks: list[ExamMarkItem]
    ai_tutor_ready: bool = False
    ai_tutor_scope: dict[str, str] = Field(default_factory=dict)


# ---------------------------------------------------------------------------
# Phase 2 Operational Request / Response Schemas
# ---------------------------------------------------------------------------
AttendanceStatusType = Literal["present", "absent", "late", "excused"]
FeeTxType = Literal["charge", "payment", "scholarship", "waiver", "refund"]
FeePaymentMode = Literal["upi", "card", "netbanking", "cash", "cheque", "neft"]
LeaveType = Literal["casual", "sick", "earned", "unpaid"]


class ClassStudentRow(BaseModel):
    student_id: str
    full_name: str
    roll_number: int
    admission_number: str | None = None
    attendance_status: AttendanceStatusType | None = None
    remarks: str | None = None


class AttendanceEntryInput(BaseModel):
    student_id: str
    status: AttendanceStatusType
    remarks: str | None = None


class BulkAttendanceRequest(BaseModel):
    class_id: str
    attendance_date: date
    records: list[AttendanceEntryInput] = Field(..., min_length=1)


class ExamOption(BaseModel):
    id: str
    class_id: str
    name: str
    term: str
    is_published: bool


class MarkEntryRow(BaseModel):
    student_id: str
    full_name: str
    roll_number: int
    marks_obtained: float | None = None
    max_marks: float = 100.0
    grade: str | None = None
    teacher_remarks: str | None = None


class MarkEntryInput(BaseModel):
    student_id: str
    marks_obtained: float = Field(..., ge=0)
    max_marks: float = Field(default=100.0, gt=0)
    teacher_remarks: str | None = None


class BulkMarksRequest(BaseModel):
    exam_id: str
    subject_id: str
    entries: list[MarkEntryInput] = Field(..., min_length=1)


class FeeTransactionCreateRequest(BaseModel):
    student_id: str
    transaction_type: FeeTxType
    amount_inr: float = Field(..., gt=0)
    fee_head: str = Field(..., min_length=2, max_length=120)
    billing_period: str | None = None
    payment_mode: FeePaymentMode | None = None
    reference_id: str | None = None
    notes: str | None = None


class StudentFeeBalanceRow(BaseModel):
    student_id: str
    full_name: str
    admission_number: str | None = None
    class_name: str
    roll_number: int
    summary: FeeSummary


class LeaveCreateRequest(BaseModel):
    leave_type: LeaveType
    start_date: date
    end_date: date
    reason: str = Field(..., min_length=4, max_length=500)


class LeaveReviewRequest(BaseModel):
    status: Literal["approved", "rejected"]


class PayrollRunRequest(BaseModel):
    pay_month: int = Field(..., ge=1, le=12)
    pay_year: int = Field(..., ge=2020, le=2100)
    working_days: int = Field(default=26, ge=1, le=31)


class ClassCreateRequest(BaseModel):
    grade_level: int = Field(..., ge=1, le=12)
    section: str = Field(..., min_length=1, max_length=4)
    room_number: str | None = None
    class_teacher_id: str | None = None


class DirectoryUserRow(BaseModel):
    id: str
    role: UserRole
    full_name: str
    email: str
    phone: str | None = None
    code_or_admission: str | None = None
    is_active: bool = True


# ---------------------------------------------------------------------------
# Phase 4 Operational Schemas (Timetable, Assignments, Messaging, Notifications)
# ---------------------------------------------------------------------------
class TimetableGenerateRequest(BaseModel):
    days_per_week: int = Field(default=5, ge=5, le=6)
    periods_per_day: int = Field(default=6, ge=4, le=8)
    default_periods_per_subject: int = Field(default=4, ge=1, le=8)


class TimetableSlotItem(BaseModel):
    id: str
    class_id: str
    class_name: str
    subject_id: str
    subject_name: str
    subject_code: str
    teacher_id: str
    teacher_name: str
    day_of_week: int
    day_name: str
    period_number: int
    start_time: str
    end_time: str
    room_number: str | None = None


class AssignmentCreateRequest(BaseModel):
    class_id: str
    subject_id: str
    title: str = Field(..., min_length=3, max_length=150)
    instructions: str = Field(..., min_length=5, max_length=2000)
    due_date: date
    max_marks: float = Field(default=20.0, gt=0, le=200)


class AssignmentSubmitRequest(BaseModel):
    submission_text: str = Field(..., min_length=3, max_length=4000)


class AssignmentItem(BaseModel):
    id: str
    class_id: str
    class_name: str
    subject_id: str
    subject_name: str
    subject_code: str
    teacher_name: str
    title: str
    instructions: str
    due_date: date | str
    max_marks: float
    my_submission_status: str | None = None
    my_submission_text: str | None = None
    my_marks_awarded: float | None = None
    my_teacher_feedback: str | None = None
    submissions_count: int = 0


class AssignmentSubmissionItem(BaseModel):
    id: str
    assignment_id: str
    student_id: str
    student_name: str
    roll_number: int
    submission_text: str
    submitted_at: datetime | str
    status: str
    marks_awarded: float | None = None
    teacher_feedback: str | None = None


class AssignmentGradeRequest(BaseModel):
    marks_awarded: float = Field(..., ge=0, le=200)
    teacher_feedback: str = Field(..., min_length=2, max_length=1500)


class AuditLogItem(BaseModel):
    id: str
    actor_user_id: str
    actor_name: str
    actor_role: str
    action: str
    entity_type: str
    entity_id: str | None = None
    details: str
    created_at: datetime | str


class TrustCampusItem(BaseModel):
    id: str
    branch_name: str
    branch_code: str
    city: str
    board: str
    student_count: int
    teacher_count: int
    attendance_rate_pct: float
    fee_collection_pct: float
    avg_exam_pct: float
    is_primary: bool = False


class SystemReadinessResponse(BaseModel):
    environment: str
    supabase_configured: bool
    data_source: str
    gemini_configured: bool
    public_demo_switch_enabled: bool
    cors_origins_count: int
    rls_migrations_ready: int
    checklist: list[dict[str, str | bool]]


# ---------------------------------------------------------------------------
# Phase 6 Role Hierarchy: Platform Administrator & School Admin Onboarding
# ---------------------------------------------------------------------------
class PlatformSchoolCreateRequest(BaseModel):
    name: str = Field(..., min_length=3, max_length=150)
    code: str = Field(..., min_length=3, max_length=30)
    board: str = Field(default="CBSE", min_length=2, max_length=30)
    city: str = Field(..., min_length=2, max_length=80)
    state: str = Field(default="Karnataka", min_length=2, max_length=80)
    academic_year: str = Field(default="2025-26", min_length=4, max_length=20)
    phone: str | None = None
    email: str | None = None
    admin_full_name: str | None = None
    admin_email: str | None = None
    admin_phone: str | None = None
    admin_password: str | None = None


class SchoolAdminProvisionRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=160)
    phone: str | None = None
    employee_code: str | None = None
    password: str = Field(default="EduCore@123", min_length=6, max_length=128)


class TeacherOnboardRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=160)
    phone: str | None = None
    employee_code: str | None = None
    password: str = Field(default="EduCore@123", min_length=6, max_length=128)
    basic_pay_inr: float = Field(default=42000.0, ge=0)
    hra_inr: float = Field(default=14000.0, ge=0)
    da_inr: float = Field(default=4000.0, ge=0)
    special_allowance_inr: float = Field(default=4000.0, ge=0)
    class_id: str | None = None
    subject_id: str | None = None
    is_class_teacher: bool = False


class StudentOnboardRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=160)
    phone: str | None = None
    admission_number: str | None = None
    password: str = Field(default="EduCore@123", min_length=6, max_length=128)
    class_id: str
    roll_number: int = Field(..., ge=1, le=500)
    initial_fee_inr: float = Field(default=0.0, ge=0)
    initial_fee_head: str = Field(default="Quarterly Tuition Fee", max_length=120)


class ProvisionedCredentialResponse(BaseModel):
    user_id: str
    school_id: str
    school_name: str
    school_code: str
    role: UserRole
    full_name: str
    email: str
    code_or_admission: str | None = None
    temporary_password: str
    auth_provisioned: bool
    note: str


class PlatformSchoolSummary(BaseModel):
    id: str
    name: str
    code: str
    board: str
    city: str | None = None
    state: str | None = None
    academic_year: str
    is_active: bool
    school_admins_count: int
    teachers_count: int
    students_count: int
    classes_count: int
    fee_collected_inr: float
    fee_pending_inr: float
    school_admins: list[DirectoryUserRow]


class PlatformOverviewResponse(BaseModel):
    total_schools: int
    total_school_admins: int
    total_teachers: int
    total_students: int
    total_fee_collected_inr: float
    schools: list[PlatformSchoolSummary]


class PlatformUserRow(DirectoryUserRow):
    school_id: str
    school_name: str
    school_code: str


class MessageCreateRequest(BaseModel):
    student_id: str
    recipient_id: str
    subject: str = Field(..., min_length=2, max_length=120)
    body: str = Field(..., min_length=2, max_length=2000)


class MessageItem(BaseModel):
    id: str
    student_id: str
    student_name: str
    sender_id: str
    sender_name: str
    sender_role: str
    recipient_id: str
    recipient_name: str
    subject: str
    body: str
    is_read: bool
    sent_at: datetime | str


class NotificationItem(BaseModel):
    id: str
    category: str
    title: str
    message: str
    is_read: bool
    created_at: datetime | str


