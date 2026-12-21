-- ============================================================================
-- EduCore Multi-Tenant School ERP & AI-Native LMS
-- Migration 003: Realistic Indian School Seed Data
-- ============================================================================
-- Seeded Demo Password for all accounts: EduCore@123
-- Deterministic UUIDs are used so re-running is idempotent and testable.
-- ============================================================================

DO $$
DECLARE
    v_school_id         UUID := '11111111-1111-1111-1111-111111111101';

    -- Users / Profiles
    v_admin_id          UUID := '22222222-2222-2222-2222-222222222001';
    v_teacher1_id       UUID := '22222222-2222-2222-2222-222222222101';
    v_teacher2_id       UUID := '22222222-2222-2222-2222-222222222102';
    v_parent1_id        UUID := '22222222-2222-2222-2222-222222222201';
    v_parent2_id        UUID := '22222222-2222-2222-2222-222222222202';
    v_student1_id       UUID := '22222222-2222-2222-2222-222222222301'; -- Aarav Nair (10-A)
    v_student2_id       UUID := '22222222-2222-2222-2222-222222222302'; -- Diya Nair (9-B)
    v_student3_id       UUID := '22222222-2222-2222-2222-222222222303'; -- Rohan Reddy (10-A)

    -- Classes
    v_class_10a_id      UUID := '33333333-3333-3333-3333-333333333010';
    v_class_9b_id       UUID := '33333333-3333-3333-3333-333333333009';

    -- Subjects (10-A)
    v_sub_10_math       UUID := '44444444-4444-4444-4444-444444444101';
    v_sub_10_phy        UUID := '44444444-4444-4444-4444-444444444102';
    v_sub_10_cs         UUID := '44444444-4444-4444-4444-444444444103';
    v_sub_10_eng        UUID := '44444444-4444-4444-4444-444444444104';

    -- Subjects (9-B)
    v_sub_9_math        UUID := '44444444-4444-4444-4444-444444444201';
    v_sub_9_sci         UUID := '44444444-4444-4444-4444-444444444202';

    -- Exams
    v_exam_10_ut1       UUID := '55555555-5555-5555-5555-555555555101';
    v_exam_10_mid       UUID := '55555555-5555-5555-5555-555555555102';
    v_exam_9_ut1        UUID := '55555555-5555-5555-5555-555555555201';
    v_exam_9_mid        UUID := '55555555-5555-5555-5555-555555555202';

    -- Fee Structures
    v_fee_10_tuition    UUID := '66666666-6666-6666-6666-666666666101';
    v_fee_10_lab        UUID := '66666666-6666-6666-6666-666666666102';
    v_fee_9_tuition     UUID := '66666666-6666-6666-6666-666666666201';

    -- Salary Structures
    v_sal_t1            UUID := '77777777-7777-7777-7777-777777777101';
    v_sal_t2            UUID := '77777777-7777-7777-7777-777777777102';

    v_pwd_hash          TEXT := crypt('EduCore@123', gen_salt('bf'));
BEGIN
    -- ------------------------------------------------------------------------
    -- 1. School
    -- ------------------------------------------------------------------------
    INSERT INTO public.schools (
        id, name, code, board, affiliation_number, address, city, state, pincode, phone, email, academic_year
    ) VALUES (
        v_school_id,
        'Vidya Bharati Public School',
        'VBPS-BLR-01',
        'CBSE',
        '830492',
        '100 Feet Road, Indiranagar',
        'Bengaluru',
        'Karnataka',
        '560038',
        '+91-80-2528-4400',
        'office@vbps.edu.in',
        '2025-26'
    ) ON CONFLICT (id) DO NOTHING;

    -- ------------------------------------------------------------------------
    -- 2. Auth Users (Supabase Auth) + Identities
    -- ------------------------------------------------------------------------
    INSERT INTO auth.users (
        id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token
    ) VALUES
        (v_admin_id,    '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@vbps.edu.in',            v_pwd_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Rajeshwar Iyer","role":"admin"}'::jsonb, NOW(), NOW(), ''),
        (v_teacher1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ananya.deshmukh@vbps.edu.in',  v_pwd_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Ananya Deshmukh","role":"teacher"}'::jsonb, NOW(), NOW(), ''),
        (v_teacher2_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'vikram.malhotra@vbps.edu.in',  v_pwd_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Vikram Malhotra","role":"teacher"}'::jsonb, NOW(), NOW(), ''),
        (v_parent1_id,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'meera.nair@gmail.com',         v_pwd_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Meera Nair","role":"parent"}'::jsonb, NOW(), NOW(), ''),
        (v_parent2_id,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'suresh.reddy@gmail.com',       v_pwd_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Suresh Reddy","role":"parent"}'::jsonb, NOW(), NOW(), ''),
        (v_student1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'aarav.nair@vbps.edu.in',       v_pwd_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Aarav Nair","role":"student"}'::jsonb, NOW(), NOW(), ''),
        (v_student2_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'diya.nair@vbps.edu.in',        v_pwd_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Diya Nair","role":"student"}'::jsonb, NOW(), NOW(), ''),
        (v_student3_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rohan.reddy@vbps.edu.in',      v_pwd_hash, NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{"full_name":"Rohan Reddy","role":"student"}'::jsonb, NOW(), NOW(), '')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO auth.identities (
        id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
    ) VALUES
        (gen_random_uuid(), v_admin_id,    jsonb_build_object('sub', v_admin_id::text, 'email', 'admin@vbps.edu.in'),           'email', v_admin_id::text,    NOW(), NOW(), NOW()),
        (gen_random_uuid(), v_teacher1_id, jsonb_build_object('sub', v_teacher1_id::text, 'email', 'ananya.deshmukh@vbps.edu.in'), 'email', v_teacher1_id::text, NOW(), NOW(), NOW()),
        (gen_random_uuid(), v_teacher2_id, jsonb_build_object('sub', v_teacher2_id::text, 'email', 'vikram.malhotra@vbps.edu.in'), 'email', v_teacher2_id::text, NOW(), NOW(), NOW()),
        (gen_random_uuid(), v_parent1_id,  jsonb_build_object('sub', v_parent1_id::text, 'email', 'meera.nair@gmail.com'),        'email', v_parent1_id::text,  NOW(), NOW(), NOW()),
        (gen_random_uuid(), v_parent2_id,  jsonb_build_object('sub', v_parent2_id::text, 'email', 'suresh.reddy@gmail.com'),      'email', v_parent2_id::text,  NOW(), NOW(), NOW()),
        (gen_random_uuid(), v_student1_id, jsonb_build_object('sub', v_student1_id::text, 'email', 'aarav.nair@vbps.edu.in'),     'email', v_student1_id::text, NOW(), NOW(), NOW()),
        (gen_random_uuid(), v_student2_id, jsonb_build_object('sub', v_student2_id::text, 'email', 'diya.nair@vbps.edu.in'),      'email', v_student2_id::text, NOW(), NOW(), NOW()),
        (gen_random_uuid(), v_student3_id, jsonb_build_object('sub', v_student3_id::text, 'email', 'rohan.reddy@vbps.edu.in'),    'email', v_student3_id::text, NOW(), NOW(), NOW())
    ON CONFLICT DO NOTHING;

    -- ------------------------------------------------------------------------
    -- 3. Profiles
    -- ------------------------------------------------------------------------
    INSERT INTO public.profiles (id, school_id, role, full_name, email, phone, employee_code, admission_number) VALUES
        (v_admin_id,    v_school_id, 'admin',   'Rajeshwar Iyer',  'admin@vbps.edu.in',           '+91-98450-11001', 'EMP-ADM-001', NULL),
        (v_teacher1_id, v_school_id, 'teacher', 'Ananya Deshmukh', 'ananya.deshmukh@vbps.edu.in', '+91-98450-22001', 'EMP-TCH-101', NULL),
        (v_teacher2_id, v_school_id, 'teacher', 'Vikram Malhotra', 'vikram.malhotra@vbps.edu.in', '+91-98450-22002', 'EMP-TCH-102', NULL),
        (v_parent1_id,  v_school_id, 'parent',  'Meera Nair',      'meera.nair@gmail.com',        '+91-98860-33001', NULL, NULL),
        (v_parent2_id,  v_school_id, 'parent',  'Suresh Reddy',    'suresh.reddy@gmail.com',      '+91-98860-33002', NULL, NULL),
        (v_student1_id, v_school_id, 'student', 'Aarav Nair',      'aarav.nair@vbps.edu.in',      '+91-98860-33001', NULL, 'VBPS-2023-0412'),
        (v_student2_id, v_school_id, 'student', 'Diya Nair',       'diya.nair@vbps.edu.in',       '+91-98860-33001', NULL, 'VBPS-2024-0819'),
        (v_student3_id, v_school_id, 'student', 'Rohan Reddy',     'rohan.reddy@vbps.edu.in',     '+91-98860-33002', NULL, 'VBPS-2023-0438')
    ON CONFLICT (id) DO NOTHING;

    -- ------------------------------------------------------------------------
    -- 4. Classes & Subjects
    -- ------------------------------------------------------------------------
    INSERT INTO public.classes (id, school_id, grade_level, section, name, academic_year, room_number, class_teacher_id) VALUES
        (v_class_10a_id, v_school_id, 10, 'A', 'Grade 10 - A', '2025-26', 'Block B - 204', v_teacher1_id),
        (v_class_9b_id,  v_school_id, 9,  'B', 'Grade 9 - B',  '2025-26', 'Block A - 108', v_teacher2_id)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.subjects (id, school_id, class_id, name, code, max_marks) VALUES
        (v_sub_10_math, v_school_id, v_class_10a_id, 'Mathematics',      'MATH-10', 100),
        (v_sub_10_phy,  v_school_id, v_class_10a_id, 'Physics',          'PHY-10',  100),
        (v_sub_10_cs,   v_school_id, v_class_10a_id, 'Computer Science', 'CS-10',   100),
        (v_sub_10_eng,  v_school_id, v_class_10a_id, 'English',          'ENG-10',  100),
        (v_sub_9_math,  v_school_id, v_class_9b_id,  'Mathematics',      'MATH-09', 100),
        (v_sub_9_sci,   v_school_id, v_class_9b_id,  'Science',          'SCI-09',  100)
    ON CONFLICT (id) DO NOTHING;

    -- ------------------------------------------------------------------------
    -- 5. Enrollments, Parent Links & Teacher Assignments
    -- ------------------------------------------------------------------------
    INSERT INTO public.student_enrollments (school_id, student_id, class_id, academic_year, roll_number) VALUES
        (v_school_id, v_student1_id, v_class_10a_id, '2025-26', 101),
        (v_school_id, v_student3_id, v_class_10a_id, '2025-26', 102),
        (v_school_id, v_student2_id, v_class_9b_id,  '2025-26', 201)
    ON CONFLICT DO NOTHING;

    INSERT INTO public.parent_student_links (school_id, parent_id, student_id, relationship, is_primary) VALUES
        (v_school_id, v_parent1_id, v_student1_id, 'mother', TRUE),
        (v_school_id, v_parent1_id, v_student2_id, 'mother', TRUE),
        (v_school_id, v_parent2_id, v_student3_id, 'father', TRUE)
    ON CONFLICT DO NOTHING;

    INSERT INTO public.teacher_assignments (school_id, teacher_id, class_id, subject_id, academic_year, is_class_teacher) VALUES
        (v_school_id, v_teacher1_id, v_class_10a_id, v_sub_10_math, '2025-26', TRUE),
        (v_school_id, v_teacher1_id, v_class_10a_id, v_sub_10_eng,  '2025-26', TRUE),
        (v_school_id, v_teacher1_id, v_class_9b_id,  v_sub_9_math,  '2025-26', FALSE),
        (v_school_id, v_teacher2_id, v_class_10a_id, v_sub_10_phy,  '2025-26', FALSE),
        (v_school_id, v_teacher2_id, v_class_10a_id, v_sub_10_cs,   '2025-26', FALSE),
        (v_school_id, v_teacher2_id, v_class_9b_id,  v_sub_9_sci,   '2025-26', TRUE)
    ON CONFLICT DO NOTHING;

    -- ------------------------------------------------------------------------
    -- 6. Attendance Records (Sample 10 school days)
    -- ------------------------------------------------------------------------
    INSERT INTO public.attendance_records (school_id, class_id, student_id, attendance_date, status, marked_by) VALUES
        -- Aarav Nair (9/10 = 90%)
        (v_school_id, v_class_10a_id, v_student1_id, CURRENT_DATE - 9, 'present', v_teacher1_id),
        (v_school_id, v_class_10a_id, v_student1_id, CURRENT_DATE - 8, 'present', v_teacher1_id),
        (v_school_id, v_class_10a_id, v_student1_id, CURRENT_DATE - 7, 'present', v_teacher1_id),
        (v_school_id, v_class_10a_id, v_student1_id, CURRENT_DATE - 6, 'absent',  v_teacher1_id),
        (v_school_id, v_class_10a_id, v_student1_id, CURRENT_DATE - 5, 'present', v_teacher1_id),
        (v_school_id, v_class_10a_id, v_student1_id, CURRENT_DATE - 4, 'present', v_teacher1_id),
        (v_school_id, v_class_10a_id, v_student1_id, CURRENT_DATE - 3, 'present', v_teacher1_id),
        (v_school_id, v_class_10a_id, v_student1_id, CURRENT_DATE - 2, 'late',    v_teacher1_id),
        (v_school_id, v_class_10a_id, v_student1_id, CURRENT_DATE - 1, 'present', v_teacher1_id),
        (v_school_id, v_class_10a_id, v_student1_id, CURRENT_DATE,     'present', v_teacher1_id),
        -- Diya Nair (10/10 = 100%)
        (v_school_id, v_class_9b_id, v_student2_id, CURRENT_DATE - 4, 'present', v_teacher2_id),
        (v_school_id, v_class_9b_id, v_student2_id, CURRENT_DATE - 3, 'present', v_teacher2_id),
        (v_school_id, v_class_9b_id, v_student2_id, CURRENT_DATE - 2, 'present', v_teacher2_id),
        (v_school_id, v_class_9b_id, v_student2_id, CURRENT_DATE - 1, 'present', v_teacher2_id),
        (v_school_id, v_class_9b_id, v_student2_id, CURRENT_DATE,     'present', v_teacher2_id),
        -- Rohan Reddy (4/5 = 80%)
        (v_school_id, v_class_10a_id, v_student3_id, CURRENT_DATE - 4, 'present', v_teacher1_id),
        (v_school_id, v_class_10a_id, v_student3_id, CURRENT_DATE - 3, 'absent',  v_teacher1_id),
        (v_school_id, v_class_10a_id, v_student3_id, CURRENT_DATE - 2, 'present', v_teacher1_id),
        (v_school_id, v_class_10a_id, v_student3_id, CURRENT_DATE - 1, 'present', v_teacher1_id),
        (v_school_id, v_class_10a_id, v_student3_id, CURRENT_DATE,     'present', v_teacher1_id)
    ON CONFLICT DO NOTHING;

    -- ------------------------------------------------------------------------
    -- 7. Exams & Exam Marks
    -- ------------------------------------------------------------------------
    INSERT INTO public.exams (id, school_id, class_id, name, term, academic_year, start_date, end_date, is_published) VALUES
        (v_exam_10_ut1, v_school_id, v_class_10a_id, 'Unit Test 1',          'Term 1', '2025-26', '2025-07-15', '2025-07-20', TRUE),
        (v_exam_10_mid, v_school_id, v_class_10a_id, 'Mid-Term Examination', 'Term 1', '2025-26', '2025-09-18', '2025-09-28', TRUE),
        (v_exam_9_ut1,  v_school_id, v_class_9b_id,  'Unit Test 1',          'Term 1', '2025-26', '2025-07-15', '2025-07-20', TRUE),
        (v_exam_9_mid,  v_school_id, v_class_9b_id,  'Mid-Term Examination', 'Term 1', '2025-26', '2025-09-18', '2025-09-28', TRUE)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.exam_marks (school_id, exam_id, subject_id, student_id, marks_obtained, max_marks, grade, teacher_remarks, entered_by) VALUES
        -- Aarav Nair (10-A)
        (v_school_id, v_exam_10_ut1, v_sub_10_math, v_student1_id, 84, 100, 'A',  'Strong algebra fundamentals', v_teacher1_id),
        (v_school_id, v_exam_10_ut1, v_sub_10_phy,  v_student1_id, 79, 100, 'B+', 'Good numerical accuracy',     v_teacher2_id),
        (v_school_id, v_exam_10_ut1, v_sub_10_cs,   v_student1_id, 92, 100, 'A+', 'Excellent Python logic',      v_teacher2_id),
        (v_school_id, v_exam_10_ut1, v_sub_10_eng,  v_student1_id, 81, 100, 'A',  'Clear comprehension',         v_teacher1_id),
        (v_school_id, v_exam_10_mid, v_sub_10_math, v_student1_id, 91, 100, 'A+', 'Significant jump in geometry',v_teacher1_id),
        (v_school_id, v_exam_10_mid, v_sub_10_phy,  v_student1_id, 87, 100, 'A',  'Improved ray optics diagrams',v_teacher2_id),
        (v_school_id, v_exam_10_mid, v_sub_10_cs,   v_student1_id, 95, 100, 'A+', 'Top of class in SQL queries', v_teacher2_id),
        (v_school_id, v_exam_10_mid, v_sub_10_eng,  v_student1_id, 85, 100, 'A',  'Well-structured essays',      v_teacher1_id),
        -- Rohan Reddy (10-A)
        (v_school_id, v_exam_10_mid, v_sub_10_math, v_student3_id, 74, 100, 'B',  'Practice trigonometry proofs',v_teacher1_id),
        (v_school_id, v_exam_10_mid, v_sub_10_phy,  v_student3_id, 71, 100, 'B',  'Revise circuit diagrams',     v_teacher2_id),
        (v_school_id, v_exam_10_mid, v_sub_10_cs,   v_student3_id, 88, 100, 'A',  'Clean code structure',        v_teacher2_id),
        -- Diya Nair (9-B)
        (v_school_id, v_exam_9_ut1,  v_sub_9_math,  v_student2_id, 88, 100, 'A',  'Consistent problem solver',   v_teacher1_id),
        (v_school_id, v_exam_9_ut1,  v_sub_9_sci,   v_student2_id, 85, 100, 'A',  'Curious in lab sessions',     v_teacher2_id),
        (v_school_id, v_exam_9_mid,  v_sub_9_math,  v_student2_id, 93, 100, 'A+', 'Outstanding improvement',     v_teacher1_id),
        (v_school_id, v_exam_9_mid,  v_sub_9_sci,   v_student2_id, 90, 100, 'A+', 'Detailed biology diagrams',   v_teacher2_id)
    ON CONFLICT DO NOTHING;

    -- ------------------------------------------------------------------------
    -- 8. Scoped Study Notes
    -- ------------------------------------------------------------------------
    INSERT INTO public.study_notes (school_id, class_id, subject_id, uploaded_by, title, chapter, description, file_path, file_size_bytes, is_indexed) VALUES
        (v_school_id, v_class_10a_id, v_sub_10_math, v_teacher1_id, 'Quadratic Equations - Formula Sheet & Proofs', 'Chapter 4: Quadratic Equations', 'Discriminant nature of roots, completing the square, and CBSE board PYQs.', v_school_id::text || '/10A/math-ch4-quadratic.pdf', 1482040, TRUE),
        (v_school_id, v_class_10a_id, v_sub_10_phy,  v_teacher2_id, 'Light: Reflection & Refraction Ray Diagrams',   'Chapter 9: Optics',              'Sign convention, mirror formula, and lens numericals with solved examples.', v_school_id::text || '/10A/phy-ch9-optics.pdf', 2145920, TRUE),
        (v_school_id, v_class_10a_id, v_sub_10_cs,   v_teacher2_id, 'SQL Joins & Python Connectivity Guide',        'Unit 3: Database Management',    'Relational keys, GROUP BY queries, and parameterized SQL examples.', v_school_id::text || '/10A/cs-sql-guide.pdf', 984100, TRUE),
        (v_school_id, v_class_9b_id,  v_sub_9_math,  v_teacher1_id, 'Polynomials & Remainder Theorem Notes',        'Chapter 2: Polynomials',         'Algebraic identities and factorization step-by-step exercises.', v_school_id::text || '/9B/math-ch2-polynomials.pdf', 1120300, TRUE)
    ON CONFLICT DO NOTHING;

    -- ------------------------------------------------------------------------
    -- 9. Fee Structures & Immutable Fee Ledger
    -- ------------------------------------------------------------------------
    INSERT INTO public.fee_structures (id, school_id, class_id, academic_year, fee_head, amount_inr, frequency, due_day) VALUES
        (v_fee_10_tuition, v_school_id, v_class_10a_id, '2025-26', 'Quarterly Tuition Fee',     18500.00, 'quarterly', 10),
        (v_fee_10_lab,     v_school_id, v_class_10a_id, '2025-26', 'Science & Computer Lab Fee', 3500.00, 'quarterly', 10),
        (v_fee_9_tuition,  v_school_id, v_class_9b_id,  '2025-26', 'Quarterly Tuition Fee',     16500.00, 'quarterly', 10)
    ON CONFLICT (id) DO NOTHING;

    -- Append-only ledger entries (charges and payments)
    INSERT INTO public.fee_transactions (
        school_id, student_id, fee_structure_id, academic_year, transaction_type, amount_inr,
        payment_mode, receipt_number, reference_id, fee_head, billing_period, recorded_by, notes, transaction_at
    ) VALUES
        -- Aarav Nair: Q1 & Q2 charged = 44,000; paid = 44,000 (Paid in full)
        (v_school_id, v_student1_id, v_fee_10_tuition, '2025-26', 'charge',  18500.00, NULL,  NULL,              NULL,                 'Quarterly Tuition Fee',      'Q1 (Apr-Jun 2025)', v_admin_id, 'Q1 tuition demand', NOW() - INTERVAL '120 days'),
        (v_school_id, v_student1_id, v_fee_10_lab,     '2025-26', 'charge',   3500.00, NULL,  NULL,              NULL,                 'Science & Computer Lab Fee', 'Q1 (Apr-Jun 2025)', v_admin_id, 'Q1 lab demand',     NOW() - INTERVAL '120 days'),
        (v_school_id, v_student1_id, v_fee_10_tuition, '2025-26', 'payment', 22000.00, 'upi', 'VBPS-REC-250101', 'UPI/5102938471',     'Q1 Consolidated Fee',        'Q1 (Apr-Jun 2025)', v_admin_id, 'Paid via GPay UPI', NOW() - INTERVAL '112 days'),
        (v_school_id, v_student1_id, v_fee_10_tuition, '2025-26', 'charge',  18500.00, NULL,  NULL,              NULL,                 'Quarterly Tuition Fee',      'Q2 (Jul-Sep 2025)', v_admin_id, 'Q2 tuition demand', NOW() - INTERVAL '45 days'),
        (v_school_id, v_student1_id, v_fee_10_lab,     '2025-26', 'charge',   3500.00, NULL,  NULL,              NULL,                 'Science & Computer Lab Fee', 'Q2 (Jul-Sep 2025)', v_admin_id, 'Q2 lab demand',     NOW() - INTERVAL '45 days'),
        (v_school_id, v_student1_id, v_fee_10_tuition, '2025-26', 'payment', 22000.00, 'neft','VBPS-REC-250418', 'HDFCN2524901182',    'Q2 Consolidated Fee',        'Q2 (Jul-Sep 2025)', v_admin_id, 'Paid via NEFT',     NOW() - INTERVAL '32 days'),

        -- Diya Nair: Q1 & Q2 charged = 33,000; paid Q1 = 16,500; pending = 16,500
        (v_school_id, v_student2_id, v_fee_9_tuition,  '2025-26', 'charge',  16500.00, NULL,  NULL,              NULL,                 'Quarterly Tuition Fee',      'Q1 (Apr-Jun 2025)', v_admin_id, 'Q1 tuition demand', NOW() - INTERVAL '120 days'),
        (v_school_id, v_student2_id, v_fee_9_tuition,  '2025-26', 'payment', 16500.00, 'upi', 'VBPS-REC-250109', 'UPI/5102994120',     'Quarterly Tuition Fee',      'Q1 (Apr-Jun 2025)', v_admin_id, 'Paid via PhonePe',  NOW() - INTERVAL '110 days'),
        (v_school_id, v_student2_id, v_fee_9_tuition,  '2025-26', 'charge',  16500.00, NULL,  NULL,              NULL,                 'Quarterly Tuition Fee',      'Q2 (Jul-Sep 2025)', v_admin_id, 'Q2 tuition demand', NOW() - INTERVAL '20 days'),

        -- Rohan Reddy: Q1 & Q2 charged = 44,000; paid = 33,000; pending = 11,000
        (v_school_id, v_student3_id, v_fee_10_tuition, '2025-26', 'charge',  22000.00, NULL,  NULL,              NULL,                 'Q1 Consolidated Fee',        'Q1 (Apr-Jun 2025)', v_admin_id, 'Q1 demand',         NOW() - INTERVAL '120 days'),
        (v_school_id, v_student3_id, v_fee_10_tuition, '2025-26', 'payment', 22000.00, 'card','VBPS-REC-250115', 'TXN-ICICI-88219',    'Q1 Consolidated Fee',        'Q1 (Apr-Jun 2025)', v_admin_id, 'Paid online',       NOW() - INTERVAL '108 days'),
        (v_school_id, v_student3_id, v_fee_10_tuition, '2025-26', 'charge',  22000.00, NULL,  NULL,              NULL,                 'Q2 Consolidated Fee',        'Q2 (Jul-Sep 2025)', v_admin_id, 'Q2 demand',         NOW() - INTERVAL '30 days'),
        (v_school_id, v_student3_id, v_fee_10_tuition, '2025-26', 'payment', 11000.00, 'upi', 'VBPS-REC-250502', 'UPI/5290184722',     'Q2 Partial Payment',         'Q2 (Jul-Sep 2025)', v_admin_id, 'Partial payment',   NOW() - INTERVAL '10 days')
    ON CONFLICT DO NOTHING;

    -- ------------------------------------------------------------------------
    -- 10. Teacher Salary Structures, Immutable Payroll Ledger & Leave Requests
    -- ------------------------------------------------------------------------
    INSERT INTO public.teacher_salary_structures (
        id, school_id, teacher_id, effective_from, basic_pay_inr, hra_inr, da_inr, special_allowance_inr,
        pf_employee_pct, professional_tax_inr, tds_monthly_inr, casual_leave_quota
    ) VALUES
        (v_sal_t1, v_school_id, v_teacher1_id, '2025-04-01', 42000.00, 16800.00, 6300.00, 4900.00, 12.00, 200.00, 2200.00, 12),
        (v_sal_t2, v_school_id, v_teacher2_id, '2025-04-01', 38000.00, 15200.00, 5700.00, 4100.00, 12.00, 200.00, 1500.00, 12)
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.payroll_records (
        school_id, teacher_id, salary_structure_id, pay_month, pay_year, working_days, unpaid_leave_days,
        gross_pay_inr, pf_deduction_inr, tds_deduction_inr, professional_tax_inr, leave_deduction_inr,
        net_pay_inr, status, payslip_number, paid_at, generated_by
    ) VALUES
        -- Ananya Deshmukh: Gross 70,000 | PF 5,040 | TDS 2,200 | PT 200 | Net 62,560
        (v_school_id, v_teacher1_id, v_sal_t1, 8, 2025, 26, 0.0, 70000.00, 5040.00, 2200.00, 200.00, 0.00, 62560.00, 'paid', 'VBPS-PAY-202508-101', NOW() - INTERVAL '35 days', v_admin_id),
        (v_school_id, v_teacher1_id, v_sal_t1, 9, 2025, 26, 0.0, 70000.00, 5040.00, 2200.00, 200.00, 0.00, 62560.00, 'paid', 'VBPS-PAY-202509-101', NOW() - INTERVAL '5 days',  v_admin_id),
        -- Vikram Malhotra: Gross 63,000 | PF 4,560 | TDS 1,500 | PT 200 | Net 56,740 (1 unpaid leave in Aug -> -2423)
        (v_school_id, v_teacher2_id, v_sal_t2, 8, 2025, 26, 1.0, 63000.00, 4560.00, 1500.00, 200.00, 2423.00, 54317.00, 'paid', 'VBPS-PAY-202508-102', NOW() - INTERVAL '35 days', v_admin_id),
        (v_school_id, v_teacher2_id, v_sal_t2, 9, 2025, 26, 0.0, 63000.00, 4560.00, 1500.00, 200.00, 0.00,    56740.00, 'paid', 'VBPS-PAY-202509-102', NOW() - INTERVAL '5 days',  v_admin_id)
    ON CONFLICT DO NOTHING;

    INSERT INTO public.leave_requests (
        school_id, teacher_id, leave_type, start_date, end_date, total_days, reason, status, reviewed_by, reviewed_at
    ) VALUES
        (v_school_id, v_teacher1_id, 'casual', CURRENT_DATE + 5, CURRENT_DATE + 6, 2.0, 'Attending CBSE Regional Mathematics Teachers Workshop in Mysuru', 'pending',  NULL, NULL),
        (v_school_id, v_teacher2_id, 'sick',   CURRENT_DATE - 18, CURRENT_DATE - 18, 1.0, 'Viral fever and medical rest',                                      'approved', v_admin_id, NOW() - INTERVAL '17 days')
    ON CONFLICT DO NOTHING;
END $$;
