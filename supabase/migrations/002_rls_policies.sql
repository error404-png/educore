-- ============================================================================
-- EduCore Multi-Tenant School ERP & AI-Native LMS
-- Migration 002: Row-Level Security (RLS) Policies & Access Helpers
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Helper Functions (SECURITY DEFINER to avoid recursive RLS lookups)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_school_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT school_id FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT role FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_school_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid() AND role = 'admin' AND is_active = TRUE
    );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_for_class(p_class_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.teacher_assignments ta
        WHERE ta.teacher_id = auth.uid()
          AND ta.class_id = p_class_id
          AND ta.school_id = public.current_user_school_id()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher_for_subject(p_class_id UUID, p_subject_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.teacher_assignments ta
        WHERE ta.teacher_id = auth.uid()
          AND ta.class_id = p_class_id
          AND ta.subject_id = p_subject_id
          AND ta.school_id = public.current_user_school_id()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_parent_of_student(p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.parent_student_links psl
        WHERE psl.parent_id = auth.uid()
          AND psl.student_id = p_student_id
          AND psl.school_id = public.current_user_school_id()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_student_in_class(p_class_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.student_enrollments se
        WHERE se.student_id = auth.uid()
          AND se.class_id = p_class_id
          AND se.school_id = public.current_user_school_id()
          AND se.status = 'active'
    );
$$;

-- ----------------------------------------------------------------------------
-- 2. Enable RLS on All Tables
-- ----------------------------------------------------------------------------
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.parent_student_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.study_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.note_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_salary_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 3. Policies: schools & profiles
-- ----------------------------------------------------------------------------
CREATE POLICY "schools_select_own"
    ON public.schools FOR SELECT
    USING (id = public.current_user_school_id());

CREATE POLICY "schools_admin_update"
    ON public.schools FOR UPDATE
    USING (id = public.current_user_school_id() AND public.is_school_admin())
    WITH CHECK (id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY "profiles_select_scoped"
    ON public.profiles FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            id = auth.uid()
            OR public.is_school_admin()
            -- Teachers can view students in their assigned classes and parents of those students
            OR (
                public.current_user_role() = 'teacher'
                AND (
                    role = 'teacher'
                    OR EXISTS (
                        SELECT 1 FROM public.student_enrollments se
                        WHERE se.student_id = profiles.id
                          AND public.is_teacher_for_class(se.class_id)
                    )
                )
            )
            -- Parents can view their linked children and teachers of their children's classes
            OR (
                public.current_user_role() = 'parent'
                AND (
                    public.is_parent_of_student(profiles.id)
                    OR (
                        role = 'teacher'
                        AND EXISTS (
                            SELECT 1
                            FROM public.parent_student_links psl
                            JOIN public.student_enrollments se ON se.student_id = psl.student_id
                            JOIN public.teacher_assignments ta ON ta.class_id = se.class_id
                            WHERE psl.parent_id = auth.uid()
                              AND ta.teacher_id = profiles.id
                        )
                    )
                )
            )
            -- Students can view teachers of their class
            OR (
                public.current_user_role() = 'student'
                AND role = 'teacher'
                AND EXISTS (
                    SELECT 1
                    FROM public.student_enrollments se
                    JOIN public.teacher_assignments ta ON ta.class_id = se.class_id
                    WHERE se.student_id = auth.uid()
                      AND ta.teacher_id = profiles.id
                )
            )
        )
    );

CREATE POLICY "profiles_admin_insert"
    ON public.profiles FOR INSERT
    WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY "profiles_admin_or_self_update"
    ON public.profiles FOR UPDATE
    USING (school_id = public.current_user_school_id() AND (public.is_school_admin() OR id = auth.uid()))
    WITH CHECK (school_id = public.current_user_school_id() AND (public.is_school_admin() OR id = auth.uid()));

-- ----------------------------------------------------------------------------
-- 4. Policies: classes, subjects, enrollments, links, assignments
-- ----------------------------------------------------------------------------
CREATE POLICY "classes_select_scoped"
    ON public.classes FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR public.is_teacher_for_class(id)
            OR public.is_student_in_class(id)
            OR EXISTS (
                SELECT 1
                FROM public.parent_student_links psl
                JOIN public.student_enrollments se ON se.student_id = psl.student_id
                WHERE psl.parent_id = auth.uid() AND se.class_id = classes.id
            )
        )
    );

CREATE POLICY "classes_admin_all"
    ON public.classes FOR ALL
    USING (school_id = public.current_user_school_id() AND public.is_school_admin())
    WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY "subjects_select_scoped"
    ON public.subjects FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR public.is_teacher_for_class(class_id)
            OR public.is_student_in_class(class_id)
            OR EXISTS (
                SELECT 1
                FROM public.parent_student_links psl
                JOIN public.student_enrollments se ON se.student_id = psl.student_id
                WHERE psl.parent_id = auth.uid() AND se.class_id = subjects.class_id
            )
        )
    );

CREATE POLICY "subjects_admin_all"
    ON public.subjects FOR ALL
    USING (school_id = public.current_user_school_id() AND public.is_school_admin())
    WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY "enrollments_select_scoped"
    ON public.student_enrollments FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR student_id = auth.uid()
            OR public.is_parent_of_student(student_id)
            OR public.is_teacher_for_class(class_id)
        )
    );

CREATE POLICY "enrollments_admin_all"
    ON public.student_enrollments FOR ALL
    USING (school_id = public.current_user_school_id() AND public.is_school_admin())
    WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY "parent_links_select_scoped"
    ON public.parent_student_links FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR parent_id = auth.uid()
            OR student_id = auth.uid()
        )
    );

CREATE POLICY "parent_links_admin_all"
    ON public.parent_student_links FOR ALL
    USING (school_id = public.current_user_school_id() AND public.is_school_admin())
    WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY "teacher_assignments_select_scoped"
    ON public.teacher_assignments FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR teacher_id = auth.uid()
            OR public.is_student_in_class(class_id)
            OR EXISTS (
                SELECT 1
                FROM public.parent_student_links psl
                JOIN public.student_enrollments se ON se.student_id = psl.student_id
                WHERE psl.parent_id = auth.uid() AND se.class_id = teacher_assignments.class_id
            )
        )
    );

CREATE POLICY "teacher_assignments_admin_all"
    ON public.teacher_assignments FOR ALL
    USING (school_id = public.current_user_school_id() AND public.is_school_admin())
    WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

-- ----------------------------------------------------------------------------
-- 5. Policies: Attendance, Exams & Marks
-- ----------------------------------------------------------------------------
CREATE POLICY "attendance_select_scoped"
    ON public.attendance_records FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR student_id = auth.uid()
            OR public.is_parent_of_student(student_id)
            OR public.is_teacher_for_class(class_id)
        )
    );

CREATE POLICY "attendance_teacher_admin_write"
    ON public.attendance_records FOR INSERT
    WITH CHECK (
        school_id = public.current_user_school_id()
        AND (public.is_school_admin() OR public.is_teacher_for_class(class_id))
    );

CREATE POLICY "attendance_teacher_admin_update"
    ON public.attendance_records FOR UPDATE
    USING (
        school_id = public.current_user_school_id()
        AND (public.is_school_admin() OR public.is_teacher_for_class(class_id))
    )
    WITH CHECK (
        school_id = public.current_user_school_id()
        AND (public.is_school_admin() OR public.is_teacher_for_class(class_id))
    );

CREATE POLICY "exams_select_scoped"
    ON public.exams FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR public.is_teacher_for_class(class_id)
            OR public.is_student_in_class(class_id)
            OR EXISTS (
                SELECT 1
                FROM public.parent_student_links psl
                JOIN public.student_enrollments se ON se.student_id = psl.student_id
                WHERE psl.parent_id = auth.uid() AND se.class_id = exams.class_id
            )
        )
    );

CREATE POLICY "exams_admin_all"
    ON public.exams FOR ALL
    USING (school_id = public.current_user_school_id() AND public.is_school_admin())
    WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

CREATE POLICY "exam_marks_select_scoped"
    ON public.exam_marks FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR student_id = auth.uid()
            OR public.is_parent_of_student(student_id)
            OR EXISTS (
                SELECT 1
                FROM public.exams e
                WHERE e.id = exam_marks.exam_id
                  AND public.is_teacher_for_subject(e.class_id, exam_marks.subject_id)
            )
        )
    );

CREATE POLICY "exam_marks_teacher_admin_write"
    ON public.exam_marks FOR INSERT
    WITH CHECK (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR EXISTS (
                SELECT 1
                FROM public.exams e
                WHERE e.id = exam_marks.exam_id
                  AND public.is_teacher_for_subject(e.class_id, exam_marks.subject_id)
            )
        )
    );

CREATE POLICY "exam_marks_teacher_admin_update"
    ON public.exam_marks FOR UPDATE
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR EXISTS (
                SELECT 1
                FROM public.exams e
                WHERE e.id = exam_marks.exam_id
                  AND public.is_teacher_for_subject(e.class_id, exam_marks.subject_id)
            )
        )
    )
    WITH CHECK (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR EXISTS (
                SELECT 1
                FROM public.exams e
                WHERE e.id = exam_marks.exam_id
                  AND public.is_teacher_for_subject(e.class_id, exam_marks.subject_id)
            )
        )
    );

-- ----------------------------------------------------------------------------
-- 6. Policies: Scoped Study Notes & Vector Embeddings
-- ----------------------------------------------------------------------------
CREATE POLICY "study_notes_select_scoped"
    ON public.study_notes FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR public.is_teacher_for_class(class_id)
            OR public.is_student_in_class(class_id)
        )
    );

CREATE POLICY "study_notes_teacher_admin_insert"
    ON public.study_notes FOR INSERT
    WITH CHECK (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR public.is_teacher_for_subject(class_id, subject_id)
        )
    );

CREATE POLICY "study_notes_teacher_admin_delete"
    ON public.study_notes FOR DELETE
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR uploaded_by = auth.uid()
        )
    );

CREATE POLICY "note_embeddings_select_scoped"
    ON public.note_embeddings FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR public.is_teacher_for_class(class_id)
            OR public.is_student_in_class(class_id)
        )
    );

CREATE POLICY "note_embeddings_teacher_admin_insert"
    ON public.note_embeddings FOR INSERT
    WITH CHECK (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR public.is_teacher_for_subject(class_id, subject_id)
        )
    );

-- ----------------------------------------------------------------------------
-- 7. Policies: Immutable Fee Ledger
-- ----------------------------------------------------------------------------
CREATE POLICY "fee_structures_select_scoped"
    ON public.fee_structures FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR public.is_student_in_class(class_id)
            OR EXISTS (
                SELECT 1
                FROM public.parent_student_links psl
                JOIN public.student_enrollments se ON se.student_id = psl.student_id
                WHERE psl.parent_id = auth.uid() AND se.class_id = fee_structures.class_id
            )
        )
    );

CREATE POLICY "fee_structures_admin_all"
    ON public.fee_structures FOR ALL
    USING (school_id = public.current_user_school_id() AND public.is_school_admin())
    WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

-- Append-only: SELECT + INSERT only (no UPDATE/DELETE policies)
CREATE POLICY "fee_transactions_select_scoped"
    ON public.fee_transactions FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (
            public.is_school_admin()
            OR student_id = auth.uid()
            OR public.is_parent_of_student(student_id)
        )
    );

CREATE POLICY "fee_transactions_admin_insert"
    ON public.fee_transactions FOR INSERT
    WITH CHECK (
        school_id = public.current_user_school_id()
        AND public.is_school_admin()
    );

-- ----------------------------------------------------------------------------
-- 8. Policies: Payroll Ledger & Leave Requests
-- ----------------------------------------------------------------------------
CREATE POLICY "salary_structures_select_scoped"
    ON public.teacher_salary_structures FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (public.is_school_admin() OR teacher_id = auth.uid())
    );

CREATE POLICY "salary_structures_admin_all"
    ON public.teacher_salary_structures FOR ALL
    USING (school_id = public.current_user_school_id() AND public.is_school_admin())
    WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

-- Append-only payroll: SELECT + INSERT only
CREATE POLICY "payroll_records_select_scoped"
    ON public.payroll_records FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (public.is_school_admin() OR teacher_id = auth.uid())
    );

CREATE POLICY "payroll_records_admin_insert"
    ON public.payroll_records FOR INSERT
    WITH CHECK (
        school_id = public.current_user_school_id()
        AND public.is_school_admin()
    );

CREATE POLICY "leave_requests_select_scoped"
    ON public.leave_requests FOR SELECT
    USING (
        school_id = public.current_user_school_id()
        AND (public.is_school_admin() OR teacher_id = auth.uid())
    );

CREATE POLICY "leave_requests_teacher_insert"
    ON public.leave_requests FOR INSERT
    WITH CHECK (
        school_id = public.current_user_school_id()
        AND teacher_id = auth.uid()
        AND public.current_user_role() = 'teacher'
    );

CREATE POLICY "leave_requests_admin_update"
    ON public.leave_requests FOR UPDATE
    USING (school_id = public.current_user_school_id() AND public.is_school_admin())
    WITH CHECK (school_id = public.current_user_school_id() AND public.is_school_admin());

-- ----------------------------------------------------------------------------
-- 9. Supabase Storage Bucket Setup (study-notes)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('study-notes', 'study-notes', FALSE)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'study_notes_bucket_select'
    ) THEN
        CREATE POLICY "study_notes_bucket_select"
            ON storage.objects FOR SELECT
            TO authenticated
            USING (
                bucket_id = 'study-notes'
                AND (storage.foldername(name))[1] = public.current_user_school_id()::text
            );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'study_notes_bucket_insert'
    ) THEN
        CREATE POLICY "study_notes_bucket_insert"
            ON storage.objects FOR INSERT
            TO authenticated
            WITH CHECK (
                bucket_id = 'study-notes'
                AND (storage.foldername(name))[1] = public.current_user_school_id()::text
                AND public.current_user_role() IN ('admin', 'teacher')
            );
    END IF;
END $$;
