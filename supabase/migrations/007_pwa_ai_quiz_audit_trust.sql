-- ============================================================================
-- EduCore Multi-Tenant School ERP & AI-Native LMS
-- Migration 007: Immutable Audit Logs, AI Practice Quizzes & Multi-Campus Trust
-- ============================================================================

-- 1. Immutable Audit Logs (Append-only compliance ledger)
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    actor_user_id UUID NOT NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    details TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_school_created ON public.audit_logs(school_id, created_at DESC);

-- 2. AI Practice Quiz Attempts & Subject Mastery
CREATE TABLE IF NOT EXISTS public.quiz_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    score INTEGER NOT NULL CHECK (score >= 0),
    total_questions INTEGER NOT NULL CHECK (total_questions > 0),
    percentage NUMERIC(5,2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_student ON public.quiz_attempts(school_id, student_id, created_at DESC);

-- 3. Multi-Campus Trust Sister Branches Registry (for Multi-Branch Analytics)
CREATE TABLE IF NOT EXISTS public.trust_campuses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    branch_name TEXT NOT NULL,
    branch_code TEXT NOT NULL,
    city TEXT NOT NULL,
    board TEXT NOT NULL DEFAULT 'CBSE',
    student_count INTEGER NOT NULL DEFAULT 0,
    teacher_count INTEGER NOT NULL DEFAULT 0,
    attendance_rate_pct NUMERIC(5,2) NOT NULL DEFAULT 92.0,
    fee_collection_pct NUMERIC(5,2) NOT NULL DEFAULT 88.0,
    avg_exam_pct NUMERIC(5,2) NOT NULL DEFAULT 82.0,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Expand notifications category check constraint for marks & assignments
ALTER TABLE public.notifications DROP CONSTRAINT IF EXISTS notifications_category_check;
ALTER TABLE public.notifications
    ADD CONSTRAINT notifications_category_check
    CHECK (category IN ('fee_reminder', 'attendance_alert', 'payroll', 'marks_alert', 'assignment', 'general'));

-- 5. Enable RLS & Policies
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trust_campuses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "audit_logs_admin_select"
    ON public.audit_logs FOR SELECT
    USING (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY "audit_logs_school_insert"
    ON public.audit_logs FOR INSERT
    WITH CHECK (school_id = public.current_user_school_id());

CREATE POLICY "quiz_attempts_select_scoped"
    ON public.quiz_attempts FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR student_id = auth.uid()
            OR public.is_parent_of_student(student_id)
            OR public.is_teacher_for_subject(class_id, subject_id)
        )
    );

CREATE POLICY "quiz_attempts_student_insert"
    ON public.quiz_attempts FOR INSERT
    WITH CHECK (
        school_id = public.current_user_school_id()
        AND student_id = auth.uid()
        AND public.current_user_role() = 'student'
    );

CREATE POLICY "trust_campuses_admin_select"
    ON public.trust_campuses FOR SELECT
    USING (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY "submissions_teacher_admin_grade"
    ON public.assignment_submissions FOR UPDATE
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR EXISTS (
                SELECT 1 FROM public.assignments a
                WHERE a.id = assignment_submissions.assignment_id
                  AND public.is_teacher_for_subject(a.class_id, a.subject_id)
            )
        )
    );
