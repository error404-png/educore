-- ============================================================================
-- EduCore Multi-Tenant School ERP & AI-Native LMS
-- Migration 001: Initial Schema
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- ----------------------------------------------------------------------------
-- 1. Custom Enums
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
        CREATE TYPE public.user_role AS ENUM ('admin', 'teacher', 'parent', 'student');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'attendance_status') THEN
        CREATE TYPE public.attendance_status AS ENUM ('present', 'absent', 'late', 'excused');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fee_payment_mode') THEN
        CREATE TYPE public.fee_payment_mode AS ENUM ('upi', 'card', 'netbanking', 'cash', 'cheque', 'neft');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fee_tx_type') THEN
        CREATE TYPE public.fee_tx_type AS ENUM ('charge', 'payment', 'scholarship', 'waiver', 'refund');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'leave_status') THEN
        CREATE TYPE public.leave_status AS ENUM ('pending', 'approved', 'rejected', 'cancelled');
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payroll_status') THEN
        CREATE TYPE public.payroll_status AS ENUM ('processed', 'paid', 'reversed');
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 2. Updated-At Trigger Helper (only for mutable master/profile tables)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- Append-only ledger guard trigger (enforces immutability even for privileged callers)
CREATE OR REPLACE FUNCTION public.prevent_ledger_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'Table % is an immutable append-only financial ledger; % is not permitted.', TG_TABLE_NAME, TG_OP;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Core Multi-Tenant Tables
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.schools (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    code TEXT NOT NULL UNIQUE,
    board TEXT NOT NULL DEFAULT 'CBSE',
    affiliation_number TEXT,
    address TEXT,
    city TEXT,
    state TEXT,
    pincode TEXT,
    phone TEXT,
    email TEXT,
    academic_year TEXT NOT NULL DEFAULT '2025-26',
    logo_url TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TRIGGER trg_schools_updated_at
    BEFORE UPDATE ON public.schools
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    role public.user_role NOT NULL,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    avatar_url TEXT,
    employee_code TEXT,
    admission_number TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_profiles_school_email UNIQUE (school_id, email)
);

CREATE INDEX IF NOT EXISTS idx_profiles_school_role ON public.profiles(school_id, role);

CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Academic Structure & Relationships
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.classes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    grade_level SMALLINT NOT NULL CHECK (grade_level BETWEEN 1 AND 12),
    section TEXT NOT NULL,
    name TEXT NOT NULL,
    academic_year TEXT NOT NULL DEFAULT '2025-26',
    room_number TEXT,
    class_teacher_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_classes_school_year_grade_section UNIQUE (school_id, academic_year, grade_level, section)
);

CREATE INDEX IF NOT EXISTS idx_classes_school ON public.classes(school_id);

CREATE TRIGGER trg_classes_updated_at
    BEFORE UPDATE ON public.classes
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.subjects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    code TEXT NOT NULL,
    max_marks NUMERIC(6,2) NOT NULL DEFAULT 100.00,
    is_elective BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_subjects_school_class_code UNIQUE (school_id, class_id, code)
);

CREATE INDEX IF NOT EXISTS idx_subjects_school_class ON public.subjects(school_id, class_id);

CREATE TRIGGER trg_subjects_updated_at
    BEFORE UPDATE ON public.subjects
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.student_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    academic_year TEXT NOT NULL DEFAULT '2025-26',
    roll_number INTEGER NOT NULL,
    enrolled_at DATE NOT NULL DEFAULT CURRENT_DATE,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'promoted', 'transferred', 'withdrawn')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_enrollment_student_year UNIQUE (school_id, student_id, academic_year),
    CONSTRAINT uq_enrollment_class_roll UNIQUE (school_id, class_id, academic_year, roll_number)
);

CREATE INDEX IF NOT EXISTS idx_enrollments_school_class ON public.student_enrollments(school_id, class_id);
CREATE INDEX IF NOT EXISTS idx_enrollments_student ON public.student_enrollments(student_id);

CREATE TABLE IF NOT EXISTS public.parent_student_links (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    parent_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    relationship TEXT NOT NULL DEFAULT 'parent' CHECK (relationship IN ('mother', 'father', 'guardian', 'parent')),
    is_primary BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_parent_student_link UNIQUE (school_id, parent_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_parent_links_parent ON public.parent_student_links(parent_id);
CREATE INDEX IF NOT EXISTS idx_parent_links_student ON public.parent_student_links(student_id);

CREATE TABLE IF NOT EXISTS public.teacher_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    academic_year TEXT NOT NULL DEFAULT '2025-26',
    is_class_teacher BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_teacher_assignment UNIQUE (school_id, teacher_id, class_id, subject_id, academic_year)
);

CREATE INDEX IF NOT EXISTS idx_teacher_assignments_teacher ON public.teacher_assignments(school_id, teacher_id);
CREATE INDEX IF NOT EXISTS idx_teacher_assignments_class ON public.teacher_assignments(school_id, class_id);

-- ----------------------------------------------------------------------------
-- 5. Attendance & Assessments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    attendance_date DATE NOT NULL,
    status public.attendance_status NOT NULL,
    marked_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    remarks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_attendance_student_date UNIQUE (school_id, student_id, attendance_date)
);

CREATE INDEX IF NOT EXISTS idx_attendance_school_class_date ON public.attendance_records(school_id, class_id, attendance_date);
CREATE INDEX IF NOT EXISTS idx_attendance_student ON public.attendance_records(student_id, attendance_date DESC);

CREATE TRIGGER trg_attendance_updated_at
    BEFORE UPDATE ON public.attendance_records
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.exams (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    term TEXT NOT NULL,
    academic_year TEXT NOT NULL DEFAULT '2025-26',
    start_date DATE,
    end_date DATE,
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_exam_class_name UNIQUE (school_id, class_id, academic_year, name)
);

CREATE INDEX IF NOT EXISTS idx_exams_school_class ON public.exams(school_id, class_id);

CREATE TRIGGER trg_exams_updated_at
    BEFORE UPDATE ON public.exams
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.exam_marks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    exam_id UUID NOT NULL REFERENCES public.exams(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    marks_obtained NUMERIC(6,2) NOT NULL CHECK (marks_obtained >= 0),
    max_marks NUMERIC(6,2) NOT NULL DEFAULT 100.00 CHECK (max_marks > 0),
    grade TEXT,
    teacher_remarks TEXT,
    entered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_exam_mark_entry UNIQUE (school_id, exam_id, subject_id, student_id),
    CONSTRAINT chk_marks_within_max CHECK (marks_obtained <= max_marks)
);

CREATE INDEX IF NOT EXISTS idx_exam_marks_student ON public.exam_marks(school_id, student_id);
CREATE INDEX IF NOT EXISTS idx_exam_marks_exam ON public.exam_marks(exam_id, subject_id);

CREATE TRIGGER trg_exam_marks_updated_at
    BEFORE UPDATE ON public.exam_marks
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. AI-Native LMS: Scoped Study Notes & pgvector Embeddings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.study_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    uploaded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    chapter TEXT,
    description TEXT,
    storage_bucket TEXT NOT NULL DEFAULT 'study-notes',
    file_path TEXT NOT NULL,
    file_type TEXT NOT NULL DEFAULT 'application/pdf',
    file_size_bytes BIGINT,
    is_indexed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_study_notes_scope ON public.study_notes(school_id, class_id, subject_id);

CREATE TRIGGER trg_study_notes_updated_at
    BEFORE UPDATE ON public.study_notes
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.note_embeddings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    note_id UUID NOT NULL REFERENCES public.study_notes(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
    chunk_text TEXT NOT NULL,
    token_count INTEGER,
    embedding VECTOR(768) NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_note_chunk UNIQUE (note_id, chunk_index)
);

-- Strict scoped retrieval index + cosine similarity HNSW index
CREATE INDEX IF NOT EXISTS idx_note_embeddings_scope ON public.note_embeddings(school_id, class_id, subject_id);
CREATE INDEX IF NOT EXISTS idx_note_embeddings_hnsw ON public.note_embeddings USING hnsw (embedding vector_cosine_ops);

-- ----------------------------------------------------------------------------
-- 7. Immutable Fee Ledger
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fee_structures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    academic_year TEXT NOT NULL DEFAULT '2025-26',
    fee_head TEXT NOT NULL,
    amount_inr NUMERIC(12,2) NOT NULL CHECK (amount_inr >= 0),
    frequency TEXT NOT NULL DEFAULT 'quarterly' CHECK (frequency IN ('monthly', 'quarterly', 'annual', 'one_time')),
    due_day SMALLINT CHECK (due_day BETWEEN 1 AND 28),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_fee_structure UNIQUE (school_id, class_id, academic_year, fee_head)
);

CREATE INDEX IF NOT EXISTS idx_fee_structures_school_class ON public.fee_structures(school_id, class_id);

-- Append-only ledger: never update or delete rows; represent reversals via compensating entries.
CREATE TABLE IF NOT EXISTS public.fee_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    fee_structure_id UUID REFERENCES public.fee_structures(id) ON DELETE RESTRICT,
    academic_year TEXT NOT NULL DEFAULT '2025-26',
    transaction_type public.fee_tx_type NOT NULL,
    -- Positive for 'charge', negative or tracked by type; we store positive magnitude + explicit type
    amount_inr NUMERIC(12,2) NOT NULL CHECK (amount_inr > 0),
    payment_mode public.fee_payment_mode,
    receipt_number TEXT UNIQUE,
    reference_id TEXT,
    fee_head TEXT NOT NULL,
    billing_period TEXT,
    recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    notes TEXT,
    transaction_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_fee_tx_school_student ON public.fee_transactions(school_id, student_id, transaction_at DESC);

CREATE TRIGGER trg_fee_transactions_immutable
    BEFORE UPDATE OR DELETE ON public.fee_transactions
    FOR EACH ROW EXECUTE FUNCTION public.prevent_ledger_mutation();

-- ----------------------------------------------------------------------------
-- 8. Teacher Salary Structures, Immutable Payroll Ledger & Leave Requests
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.teacher_salary_structures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    effective_from DATE NOT NULL,
    basic_pay_inr NUMERIC(12,2) NOT NULL CHECK (basic_pay_inr >= 0),
    hra_inr NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (hra_inr >= 0),
    da_inr NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (da_inr >= 0),
    special_allowance_inr NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (special_allowance_inr >= 0),
    pf_employee_pct NUMERIC(5,2) NOT NULL DEFAULT 12.00 CHECK (pf_employee_pct BETWEEN 0 AND 100),
    professional_tax_inr NUMERIC(10,2) NOT NULL DEFAULT 200.00 CHECK (professional_tax_inr >= 0),
    tds_monthly_inr NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (tds_monthly_inr >= 0),
    casual_leave_quota SMALLINT NOT NULL DEFAULT 12,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_teacher_salary_effective UNIQUE (school_id, teacher_id, effective_from)
);

CREATE INDEX IF NOT EXISTS idx_salary_structures_teacher ON public.teacher_salary_structures(school_id, teacher_id);

-- Append-only payroll ledger
CREATE TABLE IF NOT EXISTS public.payroll_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    salary_structure_id UUID NOT NULL REFERENCES public.teacher_salary_structures(id) ON DELETE RESTRICT,
    pay_month SMALLINT NOT NULL CHECK (pay_month BETWEEN 1 AND 12),
    pay_year SMALLINT NOT NULL CHECK (pay_year BETWEEN 2020 AND 2100),
    working_days SMALLINT NOT NULL DEFAULT 26,
    unpaid_leave_days NUMERIC(4,1) NOT NULL DEFAULT 0 CHECK (unpaid_leave_days >= 0),
    gross_pay_inr NUMERIC(12,2) NOT NULL CHECK (gross_pay_inr >= 0),
    pf_deduction_inr NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (pf_deduction_inr >= 0),
    tds_deduction_inr NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (tds_deduction_inr >= 0),
    professional_tax_inr NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (professional_tax_inr >= 0),
    leave_deduction_inr NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (leave_deduction_inr >= 0),
    net_pay_inr NUMERIC(12,2) NOT NULL CHECK (net_pay_inr >= 0),
    status public.payroll_status NOT NULL DEFAULT 'paid',
    payslip_number TEXT NOT NULL UNIQUE,
    paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    generated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_payroll_school_teacher ON public.payroll_records(school_id, teacher_id, pay_year DESC, pay_month DESC);

CREATE TRIGGER trg_payroll_records_immutable
    BEFORE UPDATE OR DELETE ON public.payroll_records
    FOR EACH ROW EXECUTE FUNCTION public.prevent_ledger_mutation();

CREATE TABLE IF NOT EXISTS public.leave_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    leave_type TEXT NOT NULL CHECK (leave_type IN ('casual', 'sick', 'earned', 'unpaid')),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    total_days NUMERIC(4,1) NOT NULL CHECK (total_days > 0),
    reason TEXT NOT NULL,
    status public.leave_status NOT NULL DEFAULT 'pending',
    reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_leave_dates CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_leave_requests_school_status ON public.leave_requests(school_id, status);
CREATE INDEX IF NOT EXISTS idx_leave_requests_teacher ON public.leave_requests(teacher_id);

CREATE TRIGGER trg_leave_requests_updated_at
    BEFORE UPDATE ON public.leave_requests
    FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
