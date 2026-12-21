-- ============================================================================
-- EduCore Multi-Tenant School ERP & AI-Native LMS
-- Migration 006: Timetable Slots, Assignments, Messaging & Notifications
-- ============================================================================

-- 1. Timetable Slots (Conflict-free via unique class & teacher slot constraints)
CREATE TABLE IF NOT EXISTS public.timetable_slots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    academic_year TEXT NOT NULL DEFAULT '2025-26',
    day_of_week SMALLINT NOT NULL CHECK (day_of_week BETWEEN 1 AND 6), -- 1=Mon..6=Sat
    period_number SMALLINT NOT NULL CHECK (period_number BETWEEN 1 AND 10),
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    room_number TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_timetable_class_slot UNIQUE (school_id, academic_year, class_id, day_of_week, period_number),
    CONSTRAINT uq_timetable_teacher_slot UNIQUE (school_id, academic_year, teacher_id, day_of_week, period_number)
);

CREATE INDEX IF NOT EXISTS idx_timetable_school_class ON public.timetable_slots(school_id, class_id, day_of_week, period_number);
CREATE INDEX IF NOT EXISTS idx_timetable_school_teacher ON public.timetable_slots(school_id, teacher_id, day_of_week, period_number);

-- 2. Assignments & Submissions
CREATE TABLE IF NOT EXISTS public.assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    class_id UUID NOT NULL REFERENCES public.classes(id) ON DELETE CASCADE,
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    instructions TEXT NOT NULL,
    due_date DATE NOT NULL,
    max_marks NUMERIC(6,2) NOT NULL DEFAULT 20.00,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assignments_school_class ON public.assignments(school_id, class_id, due_date);

CREATE TABLE IF NOT EXISTS public.assignment_submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    submission_text TEXT NOT NULL,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'graded')),
    marks_awarded NUMERIC(6,2),
    teacher_feedback TEXT,
    CONSTRAINT uq_assignment_student UNIQUE (assignment_id, student_id)
);

-- 3. Parent-Teacher Messaging
CREATE TABLE IF NOT EXISTS public.parent_teacher_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    recipient_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ptm_participants ON public.parent_teacher_messages(school_id, recipient_id, sent_at DESC);

-- 4. Automated Notifications (Fee Reminders, Attendance Alerts, Payroll)
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID NOT NULL REFERENCES public.schools(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK (category IN ('fee_reminder', 'attendance_alert', 'payroll', 'general')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON public.notifications(school_id, user_id, created_at DESC);

-- 5. Enable RLS & Policies
ALTER TABLE public.timetable_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parent_teacher_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "timetable_select_scoped"
    ON public.timetable_slots FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR teacher_id = auth.uid()
            OR public.is_student_in_class(class_id)
            OR EXISTS (
                SELECT 1 FROM public.parent_student_links psl
                JOIN public.student_enrollments se ON se.student_id = psl.student_id
                WHERE psl.parent_id = auth.uid() AND se.class_id = timetable_slots.class_id
            )
        )
    );

CREATE POLICY "timetable_admin_all"
    ON public.timetable_slots FOR ALL
    USING (school_id = public.current_user_school_id() AND public.is_school_admin())
    WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY "assignments_select_scoped"
    ON public.assignments FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR public.is_teacher_for_class(class_id)
            OR public.is_student_in_class(class_id)
            OR EXISTS (
                SELECT 1 FROM public.parent_student_links psl
                JOIN public.student_enrollments se ON se.student_id = psl.student_id
                WHERE psl.parent_id = auth.uid() AND se.class_id = assignments.class_id
            )
        )
    );

CREATE POLICY "assignments_teacher_admin_write"
    ON public.assignments FOR INSERT
    WITH CHECK (
        school_id = public.current_user_school_id()
        AND (public.is_school_admin() OR public.is_teacher_for_subject(class_id, subject_id))
    );

CREATE POLICY "submissions_select_scoped"
    ON public.assignment_submissions FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR student_id = auth.uid()
            OR public.is_parent_of_student(student_id)
            OR EXISTS (
                SELECT 1 FROM public.assignments a
                WHERE a.id = assignment_submissions.assignment_id
                  AND public.is_teacher_for_subject(a.class_id, a.subject_id)
            )
        )
    );

CREATE POLICY "submissions_student_insert"
    ON public.assignment_submissions FOR INSERT
    WITH CHECK (
        school_id = public.current_user_school_id()
        AND student_id = auth.uid()
        AND public.current_user_role() = 'student'
    );

CREATE POLICY "ptm_select_own"
    ON public.parent_teacher_messages FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (public.is_school_admin() OR sender_id = auth.uid() OR recipient_id = auth.uid())
    );

CREATE POLICY "ptm_insert_sender"
    ON public.parent_teacher_messages FOR INSERT
    WITH CHECK (
        school_id = public.current_user_school_id()
        AND sender_id = auth.uid()
    );

CREATE POLICY "notifications_select_own"
    ON public.notifications FOR SELECT
    USING (school_id = public.current_user_school_id() AND user_id = auth.uid());

CREATE POLICY "notifications_admin_insert"
    ON public.notifications FOR INSERT
    WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

-- 6. Seed Sample Assignments, Messages & Notifications
DO $$
DECLARE
    v_school_id   UUID := '11111111-1111-1111-1111-111111111101';
    v_teacher1_id UUID := '22222222-2222-2222-2222-222222222101';
    v_teacher2_id UUID := '22222222-2222-2222-2222-222222222102';
    v_parent1_id  UUID := '22222222-2222-2222-2222-222222222201';
    v_student1_id UUID := '22222222-2222-2222-2222-222222222301';
    v_class_10a   UUID := '33333333-3333-3333-3333-333333333010';
    v_sub_10_math UUID := '44444444-4444-4444-4444-444444444101';
    v_sub_10_cs   UUID := '44444444-4444-4444-4444-444444444103';
BEGIN
    INSERT INTO public.assignments (school_id, class_id, subject_id, teacher_id, title, instructions, due_date, max_marks) VALUES
        (v_school_id, v_class_10a, v_sub_10_math, v_teacher1_id, 'Quadratic Equations Practice Set', 'Solve NCERT Exercise 4.3 Q1 to Q8 showing discriminant checks.', CURRENT_DATE + 4, 20),
        (v_school_id, v_class_10a, v_sub_10_cs,   v_teacher2_id, 'SQL Joins & GROUP BY Lab',        'Write parameterized Python + SQL queries for Student-Marks join.', CURRENT_DATE + 6, 25)
    ON CONFLICT DO NOTHING;

    INSERT INTO public.parent_teacher_messages (school_id, student_id, sender_id, recipient_id, subject, body) VALUES
        (v_school_id, v_student1_id, v_parent1_id, v_teacher1_id, 'Mid-Term Math Progress', 'Thank you Ms. Deshmukh! Aarav enjoyed the geometry revision worksheet.'),
        (v_school_id, v_student1_id, v_teacher1_id, v_parent1_id, 'Re: Mid-Term Math Progress', 'You are welcome! Aarav scored 91/100 in Mid-Term Mathematics and is doing great.')
    ON CONFLICT DO NOTHING;
END $$;
