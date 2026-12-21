from datetime import date, datetime, timedelta, timezone
from functools import lru_cache
from threading import Lock
from typing import Any
from uuid import uuid4

from supabase import Client, create_client

from app.core.config import get_settings
from app.schemas.common import UserRole


# ---------------------------------------------------------------------------
# Deterministic Seed Data Mirroring /supabase/migrations/003_seed_data.sql
# Used only in development when SUPABASE_URL / keys are not yet configured.
# ---------------------------------------------------------------------------
SCHOOL_ID = "11111111-1111-1111-1111-111111111101"

ADMINISTRATOR_ID = "22222222-2222-2222-2222-222222222000"
ADMIN_ID = "22222222-2222-2222-2222-222222222001"
TEACHER_1_ID = "22222222-2222-2222-2222-222222222101"
TEACHER_2_ID = "22222222-2222-2222-2222-222222222102"
PARENT_1_ID = "22222222-2222-2222-2222-222222222201"
PARENT_2_ID = "22222222-2222-2222-2222-222222222202"
STUDENT_1_ID = "22222222-2222-2222-2222-222222222301"
STUDENT_2_ID = "22222222-2222-2222-2222-222222222302"
STUDENT_3_ID = "22222222-2222-2222-2222-222222222303"

CLASS_10A_ID = "33333333-3333-3333-3333-333333333010"
CLASS_9B_ID = "33333333-3333-3333-3333-333333333009"

SUB_10_MATH = "44444444-4444-4444-4444-444444444101"
SUB_10_PHY = "44444444-4444-4444-4444-444444444102"
SUB_10_CS = "44444444-4444-4444-4444-444444444103"
SUB_10_ENG = "44444444-4444-4444-4444-444444444104"
SUB_9_MATH = "44444444-4444-4444-4444-444444444201"
SUB_9_SCI = "44444444-4444-4444-4444-444444444202"

EXAM_10_UT1 = "55555555-5555-5555-5555-555555555101"
EXAM_10_MID = "55555555-5555-5555-5555-555555555102"
EXAM_9_UT1 = "55555555-5555-5555-5555-555555555201"
EXAM_9_MID = "55555555-5555-5555-5555-555555555202"

FEE_10_TUITION = "66666666-6666-6666-6666-666666666101"
FEE_10_LAB = "66666666-6666-6666-6666-666666666102"
FEE_9_TUITION = "66666666-6666-6666-6666-666666666201"

SAL_T1 = "77777777-7777-7777-7777-777777777101"
SAL_T2 = "77777777-7777-7777-7777-777777777102"

DEFAULT_DEMO_USER_BY_ROLE: dict[UserRole, str] = {
    "administrator": ADMINISTRATOR_ID,
    "school_admin": ADMIN_ID,
    "admin": ADMIN_ID,
    "teacher": TEACHER_1_ID,
    "parent": PARENT_1_ID,
    "student": STUDENT_1_ID,
}


def _build_seed_store() -> dict[str, list[dict[str, Any]]]:
    now = datetime.now(timezone.utc)
    today = date.today()

    schools = [
        {
            "id": SCHOOL_ID,
            "name": "Vidya Bharati Public School",
            "code": "VBPS-BLR-01",
            "board": "CBSE",
            "affiliation_number": "830492",
            "address": "100 Feet Road, Indiranagar",
            "city": "Bengaluru",
            "state": "Karnataka",
            "pincode": "560038",
            "phone": "+91-80-2528-4400",
            "email": "office@vbps.edu.in",
            "academic_year": "2025-26",
            "is_active": True,
        }
    ]

    profiles = [
        {
            "id": ADMINISTRATOR_ID,
            "school_id": SCHOOL_ID,
            "role": "administrator",
            "full_name": "Manish Ramlani",
            "email": "manish@kendralabs.in",
            "phone": "+91-98450-00001",
            "employee_code": "KL-DEV-001",
            "admission_number": None,
            "is_active": True,
        },
        {
            "id": ADMIN_ID,
            "school_id": SCHOOL_ID,
            "role": "school_admin",
            "full_name": "Rajeshwar Iyer",
            "email": "admin@vbps.edu.in",
            "phone": "+91-98450-11001",
            "employee_code": "EMP-ADM-001",
            "admission_number": None,
            "is_active": True,
        },
        {
            "id": TEACHER_1_ID,
            "school_id": SCHOOL_ID,
            "role": "teacher",
            "full_name": "Ananya Deshmukh",
            "email": "ananya.deshmukh@vbps.edu.in",
            "phone": "+91-98450-22001",
            "employee_code": "EMP-TCH-101",
            "admission_number": None,
            "is_active": True,
        },
        {
            "id": TEACHER_2_ID,
            "school_id": SCHOOL_ID,
            "role": "teacher",
            "full_name": "Vikram Malhotra",
            "email": "vikram.malhotra@vbps.edu.in",
            "phone": "+91-98450-22002",
            "employee_code": "EMP-TCH-102",
            "admission_number": None,
            "is_active": True,
        },
        {
            "id": PARENT_1_ID,
            "school_id": SCHOOL_ID,
            "role": "parent",
            "full_name": "Meera Nair",
            "email": "meera.nair@gmail.com",
            "phone": "+91-98860-33001",
            "employee_code": None,
            "admission_number": None,
            "is_active": True,
        },
        {
            "id": PARENT_2_ID,
            "school_id": SCHOOL_ID,
            "role": "parent",
            "full_name": "Suresh Reddy",
            "email": "suresh.reddy@gmail.com",
            "phone": "+91-98860-33002",
            "employee_code": None,
            "admission_number": None,
            "is_active": True,
        },
        {
            "id": STUDENT_1_ID,
            "school_id": SCHOOL_ID,
            "role": "student",
            "full_name": "Aarav Nair",
            "email": "aarav.nair@vbps.edu.in",
            "phone": "+91-98860-33001",
            "employee_code": None,
            "admission_number": "VBPS-2023-0412",
            "is_active": True,
        },
        {
            "id": STUDENT_2_ID,
            "school_id": SCHOOL_ID,
            "role": "student",
            "full_name": "Diya Nair",
            "email": "diya.nair@vbps.edu.in",
            "phone": "+91-98860-33001",
            "employee_code": None,
            "admission_number": "VBPS-2024-0819",
            "is_active": True,
        },
        {
            "id": STUDENT_3_ID,
            "school_id": SCHOOL_ID,
            "role": "student",
            "full_name": "Rohan Reddy",
            "email": "rohan.reddy@vbps.edu.in",
            "phone": "+91-98860-33002",
            "employee_code": None,
            "admission_number": "VBPS-2023-0438",
            "is_active": True,
        },
    ]

    classes = [
        {
            "id": CLASS_10A_ID,
            "school_id": SCHOOL_ID,
            "grade_level": 10,
            "section": "A",
            "name": "Grade 10 - A",
            "academic_year": "2025-26",
            "room_number": "Block B - 204",
            "class_teacher_id": TEACHER_1_ID,
        },
        {
            "id": CLASS_9B_ID,
            "school_id": SCHOOL_ID,
            "grade_level": 9,
            "section": "B",
            "name": "Grade 9 - B",
            "academic_year": "2025-26",
            "room_number": "Block A - 108",
            "class_teacher_id": TEACHER_2_ID,
        },
    ]

    subjects = [
        {"id": SUB_10_MATH, "school_id": SCHOOL_ID, "class_id": CLASS_10A_ID, "name": "Mathematics", "code": "MATH-10", "max_marks": 100.0},
        {"id": SUB_10_PHY, "school_id": SCHOOL_ID, "class_id": CLASS_10A_ID, "name": "Physics", "code": "PHY-10", "max_marks": 100.0},
        {"id": SUB_10_CS, "school_id": SCHOOL_ID, "class_id": CLASS_10A_ID, "name": "Computer Science", "code": "CS-10", "max_marks": 100.0},
        {"id": SUB_10_ENG, "school_id": SCHOOL_ID, "class_id": CLASS_10A_ID, "name": "English", "code": "ENG-10", "max_marks": 100.0},
        {"id": SUB_9_MATH, "school_id": SCHOOL_ID, "class_id": CLASS_9B_ID, "name": "Mathematics", "code": "MATH-09", "max_marks": 100.0},
        {"id": SUB_9_SCI, "school_id": SCHOOL_ID, "class_id": CLASS_9B_ID, "name": "Science", "code": "SCI-09", "max_marks": 100.0},
    ]

    student_enrollments = [
        {"id": "e1", "school_id": SCHOOL_ID, "student_id": STUDENT_1_ID, "class_id": CLASS_10A_ID, "academic_year": "2025-26", "roll_number": 101, "status": "active"},
        {"id": "e2", "school_id": SCHOOL_ID, "student_id": STUDENT_3_ID, "class_id": CLASS_10A_ID, "academic_year": "2025-26", "roll_number": 102, "status": "active"},
        {"id": "e3", "school_id": SCHOOL_ID, "student_id": STUDENT_2_ID, "class_id": CLASS_9B_ID, "academic_year": "2025-26", "roll_number": 201, "status": "active"},
    ]

    parent_student_links = [
        {"id": "psl1", "school_id": SCHOOL_ID, "parent_id": PARENT_1_ID, "student_id": STUDENT_1_ID, "relationship": "mother", "is_primary": True},
        {"id": "psl2", "school_id": SCHOOL_ID, "parent_id": PARENT_1_ID, "student_id": STUDENT_2_ID, "relationship": "mother", "is_primary": True},
        {"id": "psl3", "school_id": SCHOOL_ID, "parent_id": PARENT_2_ID, "student_id": STUDENT_3_ID, "relationship": "father", "is_primary": True},
    ]

    teacher_assignments = [
        {"id": "ta1", "school_id": SCHOOL_ID, "teacher_id": TEACHER_1_ID, "class_id": CLASS_10A_ID, "subject_id": SUB_10_MATH, "academic_year": "2025-26", "is_class_teacher": True},
        {"id": "ta2", "school_id": SCHOOL_ID, "teacher_id": TEACHER_1_ID, "class_id": CLASS_10A_ID, "subject_id": SUB_10_ENG, "academic_year": "2025-26", "is_class_teacher": True},
        {"id": "ta3", "school_id": SCHOOL_ID, "teacher_id": TEACHER_1_ID, "class_id": CLASS_9B_ID, "subject_id": SUB_9_MATH, "academic_year": "2025-26", "is_class_teacher": False},
        {"id": "ta4", "school_id": SCHOOL_ID, "teacher_id": TEACHER_2_ID, "class_id": CLASS_10A_ID, "subject_id": SUB_10_PHY, "academic_year": "2025-26", "is_class_teacher": False},
        {"id": "ta5", "school_id": SCHOOL_ID, "teacher_id": TEACHER_2_ID, "class_id": CLASS_10A_ID, "subject_id": SUB_10_CS, "academic_year": "2025-26", "is_class_teacher": False},
        {"id": "ta6", "school_id": SCHOOL_ID, "teacher_id": TEACHER_2_ID, "class_id": CLASS_9B_ID, "subject_id": SUB_9_SCI, "academic_year": "2025-26", "is_class_teacher": True},
    ]

    attendance_records = []
    aarav_statuses = ["present", "present", "present", "absent", "present", "present", "present", "late", "present", "present"]
    for idx, status in enumerate(aarav_statuses):
        attendance_records.append(
            {
                "id": f"att-s1-{idx}",
                "school_id": SCHOOL_ID,
                "class_id": CLASS_10A_ID,
                "student_id": STUDENT_1_ID,
                "attendance_date": (today - timedelta(days=9 - idx)).isoformat(),
                "status": status,
                "marked_by": TEACHER_1_ID,
            }
        )
    for idx in range(5):
        attendance_records.append(
            {
                "id": f"att-s2-{idx}",
                "school_id": SCHOOL_ID,
                "class_id": CLASS_9B_ID,
                "student_id": STUDENT_2_ID,
                "attendance_date": (today - timedelta(days=4 - idx)).isoformat(),
                "status": "present",
                "marked_by": TEACHER_2_ID,
            }
        )
    rohan_statuses = ["present", "absent", "present", "present", "present"]
    for idx, status in enumerate(rohan_statuses):
        attendance_records.append(
            {
                "id": f"att-s3-{idx}",
                "school_id": SCHOOL_ID,
                "class_id": CLASS_10A_ID,
                "student_id": STUDENT_3_ID,
                "attendance_date": (today - timedelta(days=4 - idx)).isoformat(),
                "status": status,
                "marked_by": TEACHER_1_ID,
            }
        )

    exams = [
        {"id": EXAM_10_UT1, "school_id": SCHOOL_ID, "class_id": CLASS_10A_ID, "name": "Unit Test 1", "term": "Term 1", "academic_year": "2025-26", "is_published": True},
        {"id": EXAM_10_MID, "school_id": SCHOOL_ID, "class_id": CLASS_10A_ID, "name": "Mid-Term Examination", "term": "Term 1", "academic_year": "2025-26", "is_published": True},
        {"id": EXAM_9_UT1, "school_id": SCHOOL_ID, "class_id": CLASS_9B_ID, "name": "Unit Test 1", "term": "Term 1", "academic_year": "2025-26", "is_published": True},
        {"id": EXAM_9_MID, "school_id": SCHOOL_ID, "class_id": CLASS_9B_ID, "name": "Mid-Term Examination", "term": "Term 1", "academic_year": "2025-26", "is_published": True},
    ]

    exam_marks = [
        {"id": "em1", "school_id": SCHOOL_ID, "exam_id": EXAM_10_UT1, "subject_id": SUB_10_MATH, "student_id": STUDENT_1_ID, "marks_obtained": 84.0, "max_marks": 100.0, "grade": "A", "teacher_remarks": "Strong algebra fundamentals"},
        {"id": "em2", "school_id": SCHOOL_ID, "exam_id": EXAM_10_UT1, "subject_id": SUB_10_PHY, "student_id": STUDENT_1_ID, "marks_obtained": 79.0, "max_marks": 100.0, "grade": "B+", "teacher_remarks": "Good numerical accuracy"},
        {"id": "em3", "school_id": SCHOOL_ID, "exam_id": EXAM_10_UT1, "subject_id": SUB_10_CS, "student_id": STUDENT_1_ID, "marks_obtained": 92.0, "max_marks": 100.0, "grade": "A+", "teacher_remarks": "Excellent Python logic"},
        {"id": "em4", "school_id": SCHOOL_ID, "exam_id": EXAM_10_UT1, "subject_id": SUB_10_ENG, "student_id": STUDENT_1_ID, "marks_obtained": 81.0, "max_marks": 100.0, "grade": "A", "teacher_remarks": "Clear comprehension"},
        {"id": "em5", "school_id": SCHOOL_ID, "exam_id": EXAM_10_MID, "subject_id": SUB_10_MATH, "student_id": STUDENT_1_ID, "marks_obtained": 91.0, "max_marks": 100.0, "grade": "A+", "teacher_remarks": "Significant jump in geometry"},
        {"id": "em6", "school_id": SCHOOL_ID, "exam_id": EXAM_10_MID, "subject_id": SUB_10_PHY, "student_id": STUDENT_1_ID, "marks_obtained": 87.0, "max_marks": 100.0, "grade": "A", "teacher_remarks": "Improved ray optics diagrams"},
        {"id": "em7", "school_id": SCHOOL_ID, "exam_id": EXAM_10_MID, "subject_id": SUB_10_CS, "student_id": STUDENT_1_ID, "marks_obtained": 95.0, "max_marks": 100.0, "grade": "A+", "teacher_remarks": "Top of class in SQL queries"},
        {"id": "em8", "school_id": SCHOOL_ID, "exam_id": EXAM_10_MID, "subject_id": SUB_10_ENG, "student_id": STUDENT_1_ID, "marks_obtained": 85.0, "max_marks": 100.0, "grade": "A", "teacher_remarks": "Well-structured essays"},
        {"id": "em9", "school_id": SCHOOL_ID, "exam_id": EXAM_10_MID, "subject_id": SUB_10_MATH, "student_id": STUDENT_3_ID, "marks_obtained": 74.0, "max_marks": 100.0, "grade": "B", "teacher_remarks": "Practice trigonometry proofs"},
        {"id": "em10", "school_id": SCHOOL_ID, "exam_id": EXAM_10_MID, "subject_id": SUB_10_PHY, "student_id": STUDENT_3_ID, "marks_obtained": 71.0, "max_marks": 100.0, "grade": "B", "teacher_remarks": "Revise circuit diagrams"},
        {"id": "em11", "school_id": SCHOOL_ID, "exam_id": EXAM_10_MID, "subject_id": SUB_10_CS, "student_id": STUDENT_3_ID, "marks_obtained": 88.0, "max_marks": 100.0, "grade": "A", "teacher_remarks": "Clean code structure"},
        {"id": "em12", "school_id": SCHOOL_ID, "exam_id": EXAM_9_UT1, "subject_id": SUB_9_MATH, "student_id": STUDENT_2_ID, "marks_obtained": 88.0, "max_marks": 100.0, "grade": "A", "teacher_remarks": "Consistent problem solver"},
        {"id": "em13", "school_id": SCHOOL_ID, "exam_id": EXAM_9_UT1, "subject_id": SUB_9_SCI, "student_id": STUDENT_2_ID, "marks_obtained": 85.0, "max_marks": 100.0, "grade": "A", "teacher_remarks": "Curious in lab sessions"},
        {"id": "em14", "school_id": SCHOOL_ID, "exam_id": EXAM_9_MID, "subject_id": SUB_9_MATH, "student_id": STUDENT_2_ID, "marks_obtained": 93.0, "max_marks": 100.0, "grade": "A+", "teacher_remarks": "Outstanding improvement"},
        {"id": "em15", "school_id": SCHOOL_ID, "exam_id": EXAM_9_MID, "subject_id": SUB_9_SCI, "student_id": STUDENT_2_ID, "marks_obtained": 90.0, "max_marks": 100.0, "grade": "A+", "teacher_remarks": "Detailed biology diagrams"},
    ]

    study_notes = [
        {
            "id": "sn1",
            "school_id": SCHOOL_ID,
            "class_id": CLASS_10A_ID,
            "subject_id": SUB_10_MATH,
            "uploaded_by": TEACHER_1_ID,
            "title": "Quadratic Equations - Formula Sheet & Proofs",
            "chapter": "Chapter 4: Quadratic Equations",
            "description": "Discriminant nature of roots, completing the square, and CBSE board PYQs.",
            "file_path": f"{SCHOOL_ID}/10A/math-ch4-quadratic.pdf",
            "file_size_bytes": 1482040,
            "is_indexed": True,
            "created_at": (now - timedelta(days=3)).isoformat(),
        },
        {
            "id": "sn2",
            "school_id": SCHOOL_ID,
            "class_id": CLASS_10A_ID,
            "subject_id": SUB_10_PHY,
            "uploaded_by": TEACHER_2_ID,
            "title": "Light: Reflection & Refraction Ray Diagrams",
            "chapter": "Chapter 9: Optics",
            "description": "Sign convention, mirror formula, and lens numericals with solved examples.",
            "file_path": f"{SCHOOL_ID}/10A/phy-ch9-optics.pdf",
            "file_size_bytes": 2145920,
            "is_indexed": True,
            "created_at": (now - timedelta(days=2)).isoformat(),
        },
        {
            "id": "sn3",
            "school_id": SCHOOL_ID,
            "class_id": CLASS_10A_ID,
            "subject_id": SUB_10_CS,
            "uploaded_by": TEACHER_2_ID,
            "title": "SQL Joins & Python Connectivity Guide",
            "chapter": "Unit 3: Database Management",
            "description": "Relational keys, GROUP BY queries, and parameterized SQL examples.",
            "file_path": f"{SCHOOL_ID}/10A/cs-sql-guide.pdf",
            "file_size_bytes": 984100,
            "is_indexed": True,
            "created_at": (now - timedelta(days=1)).isoformat(),
        },
        {
            "id": "sn4",
            "school_id": SCHOOL_ID,
            "class_id": CLASS_9B_ID,
            "subject_id": SUB_9_MATH,
            "uploaded_by": TEACHER_1_ID,
            "title": "Polynomials & Remainder Theorem Notes",
            "chapter": "Chapter 2: Polynomials",
            "description": "Algebraic identities and factorization step-by-step exercises.",
            "file_path": f"{SCHOOL_ID}/9B/math-ch2-polynomials.pdf",
            "file_size_bytes": 1120300,
            "is_indexed": True,
            "created_at": (now - timedelta(days=4)).isoformat(),
        },
    ]

    fee_structures = [
        {"id": FEE_10_TUITION, "school_id": SCHOOL_ID, "class_id": CLASS_10A_ID, "academic_year": "2025-26", "fee_head": "Quarterly Tuition Fee", "amount_inr": 18500.0, "frequency": "quarterly", "due_day": 10},
        {"id": FEE_10_LAB, "school_id": SCHOOL_ID, "class_id": CLASS_10A_ID, "academic_year": "2025-26", "fee_head": "Science & Computer Lab Fee", "amount_inr": 3500.0, "frequency": "quarterly", "due_day": 10},
        {"id": FEE_9_TUITION, "school_id": SCHOOL_ID, "class_id": CLASS_9B_ID, "academic_year": "2025-26", "fee_head": "Quarterly Tuition Fee", "amount_inr": 16500.0, "frequency": "quarterly", "due_day": 10},
    ]

    fee_transactions = [
        {"id": "ft1", "school_id": SCHOOL_ID, "student_id": STUDENT_1_ID, "transaction_type": "charge", "amount_inr": 18500.0, "payment_mode": None, "receipt_number": None, "reference_id": None, "fee_head": "Quarterly Tuition Fee", "billing_period": "Q1 (Apr-Jun 2025)", "transaction_at": (now - timedelta(days=120)).isoformat(), "notes": "Q1 tuition demand"},
        {"id": "ft2", "school_id": SCHOOL_ID, "student_id": STUDENT_1_ID, "transaction_type": "charge", "amount_inr": 3500.0, "payment_mode": None, "receipt_number": None, "reference_id": None, "fee_head": "Science & Computer Lab Fee", "billing_period": "Q1 (Apr-Jun 2025)", "transaction_at": (now - timedelta(days=120)).isoformat(), "notes": "Q1 lab demand"},
        {"id": "ft3", "school_id": SCHOOL_ID, "student_id": STUDENT_1_ID, "transaction_type": "payment", "amount_inr": 22000.0, "payment_mode": "upi", "receipt_number": "VBPS-REC-250101", "reference_id": "UPI/5102938471", "fee_head": "Q1 Consolidated Fee", "billing_period": "Q1 (Apr-Jun 2025)", "transaction_at": (now - timedelta(days=112)).isoformat(), "notes": "Paid via GPay UPI"},
        {"id": "ft4", "school_id": SCHOOL_ID, "student_id": STUDENT_1_ID, "transaction_type": "charge", "amount_inr": 18500.0, "payment_mode": None, "receipt_number": None, "reference_id": None, "fee_head": "Quarterly Tuition Fee", "billing_period": "Q2 (Jul-Sep 2025)", "transaction_at": (now - timedelta(days=45)).isoformat(), "notes": "Q2 tuition demand"},
        {"id": "ft5", "school_id": SCHOOL_ID, "student_id": STUDENT_1_ID, "transaction_type": "charge", "amount_inr": 3500.0, "payment_mode": None, "receipt_number": None, "reference_id": None, "fee_head": "Science & Computer Lab Fee", "billing_period": "Q2 (Jul-Sep 2025)", "transaction_at": (now - timedelta(days=45)).isoformat(), "notes": "Q2 lab demand"},
        {"id": "ft6", "school_id": SCHOOL_ID, "student_id": STUDENT_1_ID, "transaction_type": "payment", "amount_inr": 22000.0, "payment_mode": "neft", "receipt_number": "VBPS-REC-250418", "reference_id": "HDFCN2524901182", "fee_head": "Q2 Consolidated Fee", "billing_period": "Q2 (Jul-Sep 2025)", "transaction_at": (now - timedelta(days=32)).isoformat(), "notes": "Paid via NEFT"},

        {"id": "ft7", "school_id": SCHOOL_ID, "student_id": STUDENT_2_ID, "transaction_type": "charge", "amount_inr": 16500.0, "payment_mode": None, "receipt_number": None, "reference_id": None, "fee_head": "Quarterly Tuition Fee", "billing_period": "Q1 (Apr-Jun 2025)", "transaction_at": (now - timedelta(days=120)).isoformat(), "notes": "Q1 tuition demand"},
        {"id": "ft8", "school_id": SCHOOL_ID, "student_id": STUDENT_2_ID, "transaction_type": "payment", "amount_inr": 16500.0, "payment_mode": "upi", "receipt_number": "VBPS-REC-250109", "reference_id": "UPI/5102994120", "fee_head": "Quarterly Tuition Fee", "billing_period": "Q1 (Apr-Jun 2025)", "transaction_at": (now - timedelta(days=110)).isoformat(), "notes": "Paid via PhonePe"},
        {"id": "ft9", "school_id": SCHOOL_ID, "student_id": STUDENT_2_ID, "transaction_type": "charge", "amount_inr": 16500.0, "payment_mode": None, "receipt_number": None, "reference_id": None, "fee_head": "Quarterly Tuition Fee", "billing_period": "Q2 (Jul-Sep 2025)", "transaction_at": (now - timedelta(days=20)).isoformat(), "notes": "Q2 tuition demand"},

        {"id": "ft10", "school_id": SCHOOL_ID, "student_id": STUDENT_3_ID, "transaction_type": "charge", "amount_inr": 22000.0, "payment_mode": None, "receipt_number": None, "reference_id": None, "fee_head": "Q1 Consolidated Fee", "billing_period": "Q1 (Apr-Jun 2025)", "transaction_at": (now - timedelta(days=120)).isoformat(), "notes": "Q1 demand"},
        {"id": "ft11", "school_id": SCHOOL_ID, "student_id": STUDENT_3_ID, "transaction_type": "payment", "amount_inr": 22000.0, "payment_mode": "card", "receipt_number": "VBPS-REC-250115", "reference_id": "TXN-ICICI-88219", "fee_head": "Q1 Consolidated Fee", "billing_period": "Q1 (Apr-Jun 2025)", "transaction_at": (now - timedelta(days=108)).isoformat(), "notes": "Paid online"},
        {"id": "ft12", "school_id": SCHOOL_ID, "student_id": STUDENT_3_ID, "transaction_type": "charge", "amount_inr": 22000.0, "payment_mode": None, "receipt_number": None, "reference_id": None, "fee_head": "Q2 Consolidated Fee", "billing_period": "Q2 (Jul-Sep 2025)", "transaction_at": (now - timedelta(days=30)).isoformat(), "notes": "Q2 demand"},
        {"id": "ft13", "school_id": SCHOOL_ID, "student_id": STUDENT_3_ID, "transaction_type": "payment", "amount_inr": 11000.0, "payment_mode": "upi", "receipt_number": "VBPS-REC-250502", "reference_id": "UPI/5290184722", "fee_head": "Q2 Partial Payment", "billing_period": "Q2 (Jul-Sep 2025)", "transaction_at": (now - timedelta(days=10)).isoformat(), "notes": "Partial payment"},
    ]

    teacher_salary_structures = [
        {"id": SAL_T1, "school_id": SCHOOL_ID, "teacher_id": TEACHER_1_ID, "effective_from": "2025-04-01", "basic_pay_inr": 42000.0, "hra_inr": 16800.0, "da_inr": 6300.0, "special_allowance_inr": 4900.0, "pf_employee_pct": 12.0, "professional_tax_inr": 200.0, "tds_monthly_inr": 2200.0, "casual_leave_quota": 12, "is_active": True},
        {"id": SAL_T2, "school_id": SCHOOL_ID, "teacher_id": TEACHER_2_ID, "effective_from": "2025-04-01", "basic_pay_inr": 38000.0, "hra_inr": 15200.0, "da_inr": 5700.0, "special_allowance_inr": 4100.0, "pf_employee_pct": 12.0, "professional_tax_inr": 200.0, "tds_monthly_inr": 1500.0, "casual_leave_quota": 12, "is_active": True},
    ]

    payroll_records = [
        {"id": "pr1", "school_id": SCHOOL_ID, "teacher_id": TEACHER_1_ID, "salary_structure_id": SAL_T1, "pay_month": 8, "pay_year": 2025, "working_days": 26, "unpaid_leave_days": 0.0, "gross_pay_inr": 70000.0, "pf_deduction_inr": 5040.0, "tds_deduction_inr": 2200.0, "professional_tax_inr": 200.0, "leave_deduction_inr": 0.0, "net_pay_inr": 62560.0, "status": "paid", "payslip_number": "VBPS-PAY-202508-101", "paid_at": (now - timedelta(days=35)).isoformat()},
        {"id": "pr2", "school_id": SCHOOL_ID, "teacher_id": TEACHER_1_ID, "salary_structure_id": SAL_T1, "pay_month": 9, "pay_year": 2025, "working_days": 26, "unpaid_leave_days": 0.0, "gross_pay_inr": 70000.0, "pf_deduction_inr": 5040.0, "tds_deduction_inr": 2200.0, "professional_tax_inr": 200.0, "leave_deduction_inr": 0.0, "net_pay_inr": 62560.0, "status": "paid", "payslip_number": "VBPS-PAY-202509-101", "paid_at": (now - timedelta(days=5)).isoformat()},
        {"id": "pr3", "school_id": SCHOOL_ID, "teacher_id": TEACHER_2_ID, "salary_structure_id": SAL_T2, "pay_month": 8, "pay_year": 2025, "working_days": 26, "unpaid_leave_days": 1.0, "gross_pay_inr": 63000.0, "pf_deduction_inr": 4560.0, "tds_deduction_inr": 1500.0, "professional_tax_inr": 200.0, "leave_deduction_inr": 2423.0, "net_pay_inr": 54317.0, "status": "paid", "payslip_number": "VBPS-PAY-202508-102", "paid_at": (now - timedelta(days=35)).isoformat()},
        {"id": "pr4", "school_id": SCHOOL_ID, "teacher_id": TEACHER_2_ID, "salary_structure_id": SAL_T2, "pay_month": 9, "pay_year": 2025, "working_days": 26, "unpaid_leave_days": 0.0, "gross_pay_inr": 63000.0, "pf_deduction_inr": 4560.0, "tds_deduction_inr": 1500.0, "professional_tax_inr": 200.0, "leave_deduction_inr": 0.0, "net_pay_inr": 56740.0, "status": "paid", "payslip_number": "VBPS-PAY-202509-102", "paid_at": (now - timedelta(days=5)).isoformat()},
    ]

    leave_requests = [
        {"id": "lr1", "school_id": SCHOOL_ID, "teacher_id": TEACHER_1_ID, "leave_type": "casual", "start_date": (today + timedelta(days=5)).isoformat(), "end_date": (today + timedelta(days=6)).isoformat(), "total_days": 2.0, "reason": "Attending CBSE Regional Mathematics Teachers Workshop in Mysuru", "status": "pending"},
        {"id": "lr2", "school_id": SCHOOL_ID, "teacher_id": TEACHER_2_ID, "leave_type": "sick", "start_date": (today - timedelta(days=18)).isoformat(), "end_date": (today - timedelta(days=18)).isoformat(), "total_days": 1.0, "reason": "Viral fever and medical rest", "status": "approved"},
    ]

    assignments = [
        {
            "id": "asg1",
            "school_id": SCHOOL_ID,
            "class_id": CLASS_10A_ID,
            "subject_id": SUB_10_MATH,
            "teacher_id": TEACHER_1_ID,
            "title": "Quadratic Equations Practice Set",
            "instructions": "Solve NCERT Exercise 4.3 Q1 to Q8 showing discriminant checks.",
            "due_date": (today + timedelta(days=4)).isoformat(),
            "max_marks": 20.0,
            "created_at": (now - timedelta(days=2)).isoformat(),
        },
        {
            "id": "asg2",
            "school_id": SCHOOL_ID,
            "class_id": CLASS_10A_ID,
            "subject_id": SUB_10_CS,
            "teacher_id": TEACHER_2_ID,
            "title": "SQL Joins & GROUP BY Lab",
            "instructions": "Write parameterized Python + SQL queries for Student-Marks join.",
            "due_date": (today + timedelta(days=6)).isoformat(),
            "max_marks": 25.0,
            "created_at": (now - timedelta(days=1)).isoformat(),
        },
    ]

    assignment_submissions = [
        {
            "id": "sub1",
            "school_id": SCHOOL_ID,
            "assignment_id": "asg1",
            "student_id": STUDENT_1_ID,
            "submission_text": "Completed Q1-Q8 with D = b^2 - 4ac root classification verified.",
            "submitted_at": (now - timedelta(hours=10)).isoformat(),
            "status": "submitted",
            "marks_awarded": None,
            "teacher_feedback": None,
        }
    ]

    parent_teacher_messages = [
        {
            "id": "ptm1",
            "school_id": SCHOOL_ID,
            "student_id": STUDENT_1_ID,
            "sender_id": PARENT_1_ID,
            "recipient_id": TEACHER_1_ID,
            "subject": "Mid-Term Math Progress",
            "body": "Thank you Ms. Deshmukh! Aarav enjoyed the geometry revision worksheet.",
            "is_read": True,
            "sent_at": (now - timedelta(days=2)).isoformat(),
        },
        {
            "id": "ptm2",
            "school_id": SCHOOL_ID,
            "student_id": STUDENT_1_ID,
            "sender_id": TEACHER_1_ID,
            "recipient_id": PARENT_1_ID,
            "subject": "Re: Mid-Term Math Progress",
            "body": "You are welcome! Aarav scored 91/100 in Mid-Term Mathematics and is doing great.",
            "is_read": False,
            "sent_at": (now - timedelta(days=1)).isoformat(),
        },
    ]

    notifications = [
        {
            "id": "notif1",
            "school_id": SCHOOL_ID,
            "user_id": PARENT_1_ID,
            "category": "fee_reminder",
            "title": "Q2 Fee Due — Diya Nair",
            "message": "Quarterly Tuition Fee of Rs. 16,500 for Grade 9 - B is due. Please clear via UPI/NEFT.",
            "is_read": False,
            "created_at": (now - timedelta(days=3)).isoformat(),
        },
        {
            "id": "notif2",
            "school_id": SCHOOL_ID,
            "user_id": TEACHER_1_ID,
            "category": "payroll",
            "title": "September 2025 Payslip Credited",
            "message": "Your salary of Rs. 62,560 (VBPS-PAY-202509-101) has been processed.",
            "is_read": True,
            "created_at": (now - timedelta(days=5)).isoformat(),
        },
    ]

    return {
        "schools": schools,
        "profiles": profiles,
        "classes": classes,
        "subjects": subjects,
        "student_enrollments": student_enrollments,
        "parent_student_links": parent_student_links,
        "teacher_assignments": teacher_assignments,
        "attendance_records": attendance_records,
        "exams": exams,
        "exam_marks": exam_marks,
        "study_notes": study_notes,
        "fee_structures": fee_structures,
        "fee_transactions": fee_transactions,
        "teacher_salary_structures": teacher_salary_structures,
        "payroll_records": payroll_records,
        "leave_requests": leave_requests,
        "timetable_slots": [],
        "assignments": assignments,
        "assignment_submissions": assignment_submissions,
        "parent_teacher_messages": parent_teacher_messages,
        "notifications": notifications,
        "audit_logs": [
            {
                "id": "aud-seed-1",
                "school_id": SCHOOL_ID,
                "actor_user_id": ADMIN_ID,
                "actor_name": "Rajeshwar Iyer",
                "actor_role": "admin",
                "action": "PAYROLL_PROCESSED",
                "entity_type": "payroll",
                "entity_id": "VBPS-PAY-SEED",
                "details": "Processed monthly payroll for active faculty with PF, TDS, and LOP rules.",
                "created_at": (now - timedelta(days=2)).isoformat(),
            },
            {
                "id": "aud-seed-2",
                "school_id": SCHOOL_ID,
                "actor_user_id": TEACHER_1_ID,
                "actor_name": "Ananya Deshmukh",
                "actor_role": "teacher",
                "action": "NOTE_INDEXED",
                "entity_type": "academics",
                "entity_id": "sn1",
                "details": "Indexed Quadratic Equations Formula Sheet into scoped pgvector RAG.",
                "created_at": (now - timedelta(days=1)).isoformat(),
            },
        ],
        "quiz_attempts": [
            {
                "id": "qa-seed-1",
                "school_id": SCHOOL_ID,
                "student_id": STUDENT_1_ID,
                "class_id": CLASS_10A_ID,
                "subject_id": SUB_10_MATH,
                "topic": "Quadratic Equations & Discriminant",
                "score": 4,
                "total_questions": 5,
                "percentage": 80.0,
                "created_at": (now - timedelta(days=1)).isoformat(),
            },
            {
                "id": "qa-seed-2",
                "school_id": SCHOOL_ID,
                "student_id": STUDENT_1_ID,
                "class_id": CLASS_10A_ID,
                "subject_id": SUB_10_PHY,
                "topic": "Reflection & Refraction Optics",
                "score": 5,
                "total_questions": 5,
                "percentage": 100.0,
                "created_at": (now - timedelta(hours=10)).isoformat(),
            },
        ],
        "trust_campuses": [
            {
                "id": "tc-seed-2",
                "school_id": SCHOOL_ID,
                "branch_name": "Vidya Bharati Public School — Whitefield",
                "branch_code": "VBPS-BLR-02",
                "city": "Bengaluru",
                "board": "CBSE",
                "student_count": 640,
                "teacher_count": 42,
                "attendance_rate_pct": 94.2,
                "fee_collection_pct": 91.5,
                "avg_exam_pct": 84.6,
                "is_primary": False,
            },
            {
                "id": "tc-seed-3",
                "school_id": SCHOOL_ID,
                "branch_name": "Vidya Bharati International — Pune",
                "branch_code": "VBPS-PUN-01",
                "city": "Pune",
                "board": "CBSE",
                "student_count": 510,
                "teacher_count": 35,
                "attendance_rate_pct": 91.8,
                "fee_collection_pct": 87.0,
                "avg_exam_pct": 81.4,
                "is_primary": False,
            },
        ],
    }


SEED_STORE = _build_seed_store()


@lru_cache
def get_supabase_admin_client() -> Client | None:
    """Return a service-role Supabase client if configured, else None."""
    settings = get_settings()
    if not settings.SUPABASE_URL:
        return None
    key = settings.SUPABASE_SERVICE_ROLE_KEY or settings.SUPABASE_ANON_KEY
    if not key:
        return None
    return create_client(settings.SUPABASE_URL, key)


def fetch_table_rows(
    table: str,
    filters: dict[str, Any] | None = None,
    in_filters: dict[str, list[Any]] | None = None,
) -> list[dict[str, Any]]:
    """
    Unified table reader: queries Supabase PostgreSQL when configured,
    or falls back to the deterministic seed store in development mode.
    """
    client = get_supabase_admin_client()
    filters = filters or {}
    in_filters = in_filters or {}

    if client is not None:
        query = client.table(table).select("*")
        for col, val in filters.items():
            query = query.eq(col, val)
        for col, vals in in_filters.items():
            if not vals:
                return []
            query = query.in_(col, vals)
        response = query.execute()
        return list(response.data or [])

    rows = SEED_STORE.get(table, [])
    result: list[dict[str, Any]] = []
    for row in rows:
        if any(row.get(k) != v for k, v in filters.items()):
            continue
        if any(row.get(k) not in vals for k, vals in in_filters.items()):
            continue
        result.append(dict(row))
    return result


IMMUTABLE_LEDGER_TABLES = frozenset({"fee_transactions", "payroll_records", "audit_logs"})
_SEED_LOCK = Lock()


def insert_table_row(table: str, payload: dict[str, Any]) -> dict[str, Any]:
    """Insert a single row into Supabase or the local development seed store."""
    client = get_supabase_admin_client()
    if client is not None:
        response = client.table(table).insert(payload).execute()
        data = list(response.data or [])
        return dict(data[0]) if data else dict(payload)

    record = dict(payload)
    record.setdefault("id", str(uuid4()))
    record.setdefault("created_at", datetime.now(timezone.utc).isoformat())
    with _SEED_LOCK:
        SEED_STORE.setdefault(table, []).append(record)
    return dict(record)


def upsert_table_rows(
    table: str,
    rows: list[dict[str, Any]],
    conflict_keys: list[str],
) -> list[dict[str, Any]]:
    """
    Upsert rows by conflict_keys. Blocked on immutable ledger tables
    to preserve append-only financial history.
    """
    if table in IMMUTABLE_LEDGER_TABLES:
        raise ValueError(f"Table '{table}' is an immutable ledger; upsert is not permitted.")
    if not rows:
        return []

    client = get_supabase_admin_client()
    if client is not None:
        response = client.table(table).upsert(rows, on_conflict=",".join(conflict_keys)).execute()
        return [dict(r) for r in (response.data or rows)]

    now_iso = datetime.now(timezone.utc).isoformat()
    saved: list[dict[str, Any]] = []
    with _SEED_LOCK:
        store_rows = SEED_STORE.setdefault(table, [])
        for incoming in rows:
            match_idx = next(
                (
                    idx
                    for idx, existing in enumerate(store_rows)
                    if all(existing.get(k) == incoming.get(k) for k in conflict_keys)
                ),
                None,
            )
            if match_idx is not None:
                updated = {**store_rows[match_idx], **incoming, "updated_at": now_iso}
                store_rows[match_idx] = updated
                saved.append(dict(updated))
            else:
                created = dict(incoming)
                created.setdefault("id", str(uuid4()))
                created.setdefault("created_at", now_iso)
                store_rows.append(created)
                saved.append(dict(created))
    return saved


def update_table_row(
    table: str,
    filters: dict[str, Any],
    updates: dict[str, Any],
) -> dict[str, Any] | None:
    """
    Update matching row(s) in mutable tables. Strictly refuses updates
    on append-only financial ledgers (`fee_transactions`, `payroll_records`).
    """
    if table in IMMUTABLE_LEDGER_TABLES:
        raise ValueError(f"Table '{table}' is an immutable ledger; update is not permitted.")

    client = get_supabase_admin_client()
    if client is not None:
        query = client.table(table).update(updates)
        for col, val in filters.items():
            query = query.eq(col, val)
        response = query.execute()
        data = list(response.data or [])
        return dict(data[0]) if data else None

    now_iso = datetime.now(timezone.utc).isoformat()
    with _SEED_LOCK:
        for idx, existing in enumerate(SEED_STORE.get(table, [])):
            if all(existing.get(k) == v for k, v in filters.items()):
                updated = {**existing, **updates, "updated_at": now_iso}
                SEED_STORE[table][idx] = updated
                return dict(updated)
    return None


def replace_table_rows(
    table: str,
    filters: dict[str, Any],
    new_rows: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Replace rows matching `filters` with `new_rows` (blocked on immutable ledgers)."""
    if table in IMMUTABLE_LEDGER_TABLES:
        raise ValueError(f"Table '{table}' is an immutable ledger; replace is not permitted.")

    client = get_supabase_admin_client()
    if client is not None:
        del_query = client.table(table).delete()
        for col, val in filters.items():
            del_query = del_query.eq(col, val)
        del_query.execute()
        if not new_rows:
            return []
        resp = client.table(table).insert(new_rows).execute()
        return [dict(r) for r in (resp.data or new_rows)]

    now_iso = datetime.now(timezone.utc).isoformat()
    created_rows: list[dict[str, Any]] = []
    with _SEED_LOCK:
        kept = [
            row
            for row in SEED_STORE.get(table, [])
            if not all(row.get(k) == v for k, v in filters.items())
        ]
        for row in new_rows:
            rec = dict(row)
            rec.setdefault("id", str(uuid4()))
            rec.setdefault("created_at", now_iso)
            kept.append(rec)
            created_rows.append(dict(rec))
        SEED_STORE[table] = kept
    return created_rows
