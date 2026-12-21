-- ============================================================================
-- EduCore Multi-Tenant School ERP & AI-Native LMS
-- Migration 004: Phase 2 Operational Constraints & Payroll Idempotency
-- ============================================================================

-- Prevent duplicate non-reversed payroll runs for the same teacher & pay period
CREATE UNIQUE INDEX IF NOT EXISTS uq_payroll_teacher_period_active
    ON public.payroll_records (school_id, teacher_id, pay_month, pay_year)
    WHERE status <> 'reversed';

-- Speed up class/date attendance lookups for bulk attendance sheet
CREATE INDEX IF NOT EXISTS idx_attendance_class_date_student
    ON public.attendance_records (school_id, class_id, attendance_date, student_id);
