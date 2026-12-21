export type UserRole = "administrator" | "school_admin" | "admin" | "teacher" | "parent" | "student";

export interface UserContext {
  user_id: string;
  school_id: string;
  role: UserRole;
  full_name: string;
  email: string;
  phone?: string | null;
  employee_code?: string | null;
  admission_number?: string | null;
  auth_mode: "jwt" | "dev_switch";
}

export interface SchoolInfo {
  id: string;
  name: string;
  code: string;
  board: string;
  affiliation_number?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  phone?: string | null;
  email?: string | null;
  academic_year: string;
  is_active: boolean;
}

export interface AuthMeResponse {
  user: UserContext;
  school: SchoolInfo;
  data_source: "supabase" | "seed_fallback";
}

export interface DemoAccountInfo {
  user_id: string;
  role: UserRole;
  full_name: string;
  email: string;
  subtitle: string;
}

export interface AttendanceSummary {
  total_days: number;
  present_days: number;
  absent_days: number;
  late_days: number;
  percentage: number;
}

export interface ExamMarkItem {
  id: string;
  exam_id: string;
  exam_name: string;
  term: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  marks_obtained: number;
  max_marks: number;
  percentage: number;
  grade?: string | null;
  teacher_remarks?: string | null;
}

export interface FeeSummary {
  total_charged_inr: number;
  total_paid_inr: number;
  pending_balance_inr: number;
  last_receipt_number?: string | null;
  last_payment_date?: string | null;
}

export interface FeeTransactionItem {
  id: string;
  student_id: string;
  student_name?: string | null;
  transaction_type: string;
  amount_inr: number;
  payment_mode?: string | null;
  receipt_number?: string | null;
  reference_id?: string | null;
  fee_head: string;
  billing_period?: string | null;
  transaction_at: string;
  notes?: string | null;
}

export interface PayrollRecordItem {
  id: string;
  teacher_id: string;
  teacher_name?: string | null;
  pay_month: number;
  pay_year: number;
  working_days: number;
  unpaid_leave_days: number;
  gross_pay_inr: number;
  pf_deduction_inr: number;
  tds_deduction_inr: number;
  professional_tax_inr: number;
  leave_deduction_inr: number;
  net_pay_inr: number;
  status: string;
  payslip_number: string;
  paid_at: string;
}

export interface LeaveRequestItem {
  id: string;
  teacher_id: string;
  teacher_name?: string | null;
  leave_type: string;
  start_date: string;
  end_date: string;
  total_days: number;
  reason: string;
  status: string;
}

export interface StudyNoteItem {
  id: string;
  class_id: string;
  class_name: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  title: string;
  chapter?: string | null;
  description?: string | null;
  file_path: string;
  file_size_bytes?: number | null;
  is_indexed: boolean;
  uploaded_by_name?: string | null;
  created_at: string;
}

export interface TeacherClassSummary {
  class_id: string;
  class_name: string;
  room_number?: string | null;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  is_class_teacher: boolean;
  student_count: number;
}

export interface ChildOverview {
  student_id: string;
  full_name: string;
  admission_number?: string | null;
  class_id: string;
  class_name: string;
  roll_number: number;
  relationship: string;
  attendance: AttendanceSummary;
  recent_marks: ExamMarkItem[];
  fee_summary: FeeSummary;
  recent_fee_transactions: FeeTransactionItem[];
}

export interface AdminDashboardResponse {
  school: SchoolInfo;
  kpis: {
    total_students: number;
    total_teachers: number;
    total_classes: number;
    fee_collected_inr: number;
    fee_pending_inr: number;
    fee_billed_inr: number;
    pending_leave_requests: number;
    attendance_rate_pct: number;
  };
  recent_fee_transactions: FeeTransactionItem[];
  pending_leave_requests: LeaveRequestItem[];
  class_summaries: Array<{
    id: string;
    name: string;
    room_number: string;
    class_teacher: string;
    student_count: number;
  }>;
}

export interface TeacherDashboardResponse {
  teacher: UserContext;
  assigned_classes: TeacherClassSummary[];
  latest_payslip?: PayrollRecordItem | null;
  salary_structure?: {
    basic_pay_inr: number;
    hra_inr: number;
    da_inr: number;
    special_allowance_inr: number;
    pf_employee_pct: number;
    professional_tax_inr: number;
    tds_monthly_inr: number;
    casual_leave_quota: number;
  } | null;
  leave_requests: LeaveRequestItem[];
  total_students_taught: number;
}

export interface ParentDashboardResponse {
  parent: UserContext;
  children: ChildOverview[];
}

export interface StudentDashboardResponse {
  student: UserContext;
  class_id: string;
  class_name: string;
  roll_number: number;
  attendance: AttendanceSummary;
  subjects: Array<{
    id: string;
    name: string;
    code: string;
    teacher_name: string;
    notes_count: number;
  }>;
  recent_notes: StudyNoteItem[];
  recent_marks: ExamMarkItem[];
  ai_tutor_ready: boolean;
  ai_tutor_scope: Record<string, string>;
}

export type AttendanceStatusType = "present" | "absent" | "late" | "excused";
export type FeeTxType = "charge" | "payment" | "scholarship" | "waiver" | "refund";
export type FeePaymentMode = "upi" | "card" | "netbanking" | "cash" | "cheque" | "neft";
export type LeaveType = "casual" | "sick" | "earned" | "unpaid";

export interface ClassStudentRow {
  student_id: string;
  full_name: string;
  roll_number: number;
  admission_number?: string | null;
  attendance_status?: AttendanceStatusType | null;
  remarks?: string | null;
}

export interface ExamOption {
  id: string;
  class_id: string;
  name: string;
  term: string;
  is_published: boolean;
}

export interface MarkEntryRow {
  student_id: string;
  full_name: string;
  roll_number: number;
  marks_obtained?: number | null;
  max_marks: number;
  grade?: string | null;
  teacher_remarks?: string | null;
}

export interface StudentFeeBalanceRow {
  student_id: string;
  full_name: string;
  admission_number?: string | null;
  class_name: string;
  roll_number: number;
  summary: FeeSummary;
}

export interface DirectoryUserRow {
  id: string;
  role: UserRole;
  full_name: string;
  email: string;
  phone?: string | null;
  code_or_admission?: string | null;
  is_active: boolean;
}

export interface CitationItem {
  note_id: string;
  title: string;
  chapter: string;
  excerpt: string;
  similarity: number;
}

export interface ScopedTutorResponse {
  status: string;
  model: string;
  scope: Record<string, string>;
  matched_notes: Array<{ id: string; title: string; chapter: string }>;
  citations: CitationItem[];
  answer: string;
}

export interface ParentTrajectoryAnalysis {
  mode: string;
  student_id: string;
  student_name: string;
  overall_trajectory: "improving" | "steady" | "needs_attention";
  average_percentage: number;
  summary: string;
  strengths: string[];
  focus_areas: string[];
  action_plan_for_parents: string[];
  subject_deltas: Array<{
    subject: string;
    latest_exam: string;
    latest_pct: number;
    previous_pct: number | null;
    delta_pct: number;
    grade: string;
  }>;
}

export interface QuestionPaperResponse {
  mode: string;
  exam_title: string;
  class_name: string;
  subject_name: string;
  total_marks: number;
  difficulty: string;
  instructions: string[];
  grounded_notes_count: number;
  sections: Array<{
    title: string;
    description: string;
    questions: Array<{
      q_no: number;
      question: string;
      marks: number;
      bloom_level?: string;
      answer_key?: string | null;
    }>;
  }>;
}

export interface TimetableSlotItem {
  id: string;
  class_id: string;
  class_name: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  teacher_id: string;
  teacher_name: string;
  day_of_week: number;
  day_name: string;
  period_number: number;
  start_time: string;
  end_time: string;
  room_number?: string | null;
}

export interface TimetableGenerateResponse {
  status: string;
  solver: string;
  total_slots_scheduled: number;
  days_per_week: number;
  periods_per_day: number;
  teacher_conflicts: number;
  class_conflicts: number;
  subjects_scheduled: number;
}

export interface AssignmentItem {
  id: string;
  class_id: string;
  class_name: string;
  subject_id: string;
  subject_name: string;
  subject_code: string;
  teacher_name: string;
  title: string;
  instructions: string;
  due_date: string;
  max_marks: number;
  my_submission_status?: string | null;
  my_submission_text?: string | null;
  my_marks_awarded?: number | null;
  my_teacher_feedback?: string | null;
  submissions_count: number;
}

export interface AssignmentSubmissionItem {
  id: string;
  assignment_id: string;
  student_id: string;
  student_name: string;
  roll_number: number;
  submission_text: string;
  submitted_at: string;
  status: string;
  marks_awarded?: number | null;
  teacher_feedback?: string | null;
}

export interface AiGradeSuggestion {
  mode: string;
  suggested_marks: number;
  suggested_feedback: string;
}

export interface QuizQuestion {
  id: string;
  topic: string;
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
}

export interface QuizGenerateResponse {
  mode: string;
  class_name: string;
  subject_id: string;
  subject_name: string;
  topic: string;
  questions: QuizQuestion[];
}

export interface QuizSubmitResponse {
  score: number;
  total_questions: number;
  percentage: number;
  results: Array<{
    question_id: string;
    is_correct: boolean;
    selected_index: number;
    correct_index: number;
    explanation: string;
  }>;
}

export interface SubjectMasteryItem {
  subject_id: string;
  subject_name: string;
  subject_code: string;
  attempts_count: number;
  average_pct: number;
  latest_topic: string;
  latest_pct: number;
}

export interface AuditLogItem {
  id: string;
  actor_user_id: string;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  details: string;
  created_at: string;
}

export interface TrustCampusItem {
  id: string;
  branch_name: string;
  branch_code: string;
  city: string;
  board: string;
  student_count: number;
  teacher_count: number;
  attendance_rate_pct: number;
  fee_collection_pct: number;
  avg_exam_pct: number;
  is_primary: boolean;
}

export interface SystemReadinessResponse {
  environment: string;
  supabase_configured: boolean;
  data_source: string;
  gemini_configured: boolean;
  public_demo_switch_enabled: boolean;
  cors_origins_count: number;
  rls_migrations_ready: number;
  checklist: Array<{
    key: string;
    label: string;
    passed: boolean;
    hint: string;
  }>;
}

export interface ProvisionedCredentialResponse {
  user_id: string;
  school_id: string;
  school_name: string;
  school_code: string;
  role: UserRole;
  full_name: string;
  email: string;
  code_or_admission?: string | null;
  temporary_password: string;
  auth_provisioned: boolean;
  note: string;
}

export interface PlatformSchoolSummary {
  id: string;
  name: string;
  code: string;
  board: string;
  city?: string | null;
  state?: string | null;
  academic_year: string;
  is_active: boolean;
  school_admins_count: number;
  teachers_count: number;
  students_count: number;
  classes_count: number;
  fee_collected_inr: number;
  fee_pending_inr: number;
  school_admins: DirectoryUserRow[];
}

export interface PlatformOverviewResponse {
  total_schools: number;
  total_school_admins: number;
  total_teachers: number;
  total_students: number;
  total_fee_collected_inr: number;
  schools: PlatformSchoolSummary[];
}

export interface PlatformUserRow extends DirectoryUserRow {
  school_id: string;
  school_name: string;
  school_code: string;
}

export interface MessagingContact {
  student_id: string;
  student_name: string;
  recipient_id: string;
  recipient_name: string;
  recipient_role: string;
}

export interface MessageItem {
  id: string;
  student_id: string;
  student_name: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  recipient_id: string;
  recipient_name: string;
  subject: string;
  body: string;
  is_read: boolean;
  sent_at: string;
}

export interface NotificationItem {
  id: string;
  category: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export interface PersonalRagSource {
  title: string;
  category: string;
  similarity: number;
  excerpt: string;
}

export interface PersonalRagChatResponse {
  status: string;
  model: string;
  user_name: string;
  user_role: string;
  answer: string;
  sources: PersonalRagSource[];
  suggested_prompts: string[];
}
