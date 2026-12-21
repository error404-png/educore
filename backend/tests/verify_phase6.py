"""Phase 6 verification: Administrator & School Admin role hierarchy, school onboarding, credentials, and RBAC."""

from app.db.supabase_client import CLASS_10A_ID, SCHOOL_ID
from tests.verify_phase3 import call_asgi


def main() -> None:
    # 1. Demo accounts expose the 4 exact roles: administrator, school_admin, teacher, student
    code, _, demo = call_asgi("GET", "/api/v1/auth/demo-accounts")
    assert code == 200
    roles = [d["role"] for d in demo]
    assert roles == ["administrator", "school_admin", "teacher", "student"], roles
    print("1. DEMO ROLES ->", roles)

    # 2. Platform endpoints are strictly locked to 'administrator'
    for blocked_role in ("school_admin", "teacher", "student"):
        code, _, _ = call_asgi("GET", "/api/v1/schools/platform/overview", {"X-Dev-Role": blocked_role})
        assert code == 403, f"Expected 403 for {blocked_role} on platform/overview, got {code}"

    code, _, plat = call_asgi("GET", "/api/v1/schools/platform/overview", {"X-Dev-Role": "administrator"})
    assert code == 200 and plat["total_schools"] >= 1, (code, plat)
    print("2. ADMINISTRATOR PLATFORM OVERVIEW + RBAC ->", plat["total_schools"], "school(s)")

    # 3. Administrator creates a new school + initial School Admin credentials
    code, _, created = call_asgi(
        "POST",
        "/api/v1/schools/platform/schools",
        {"X-Dev-Role": "administrator"},
        {
            "name": "National Public School",
            "code": "NPS-BLR-01",
            "board": "CBSE",
            "city": "Bengaluru",
            "state": "Karnataka",
            "academic_year": "2025-26",
            "admin_full_name": "Kavita Menon",
            "admin_email": "kavita@nps.edu.in",
            "admin_password": "Nps@2026Login",
        },
    )
    assert code == 201 and created["school"]["code"] == "NPS-BLR-01", (code, created)
    new_school_id = created["school"]["id"]
    assert created["school_admin_credentials"]["email"] == "kavita@nps.edu.in"
    print("3. ADMINISTRATOR CREATE SCHOOL + SCHOOL ADMIN ->", created["school"]["code"])

    # 4. Administrator provisions an extra School Admin + accesses that new school's ERP via X-Target-School-Id
    code, _, sa_cred = call_asgi(
        "POST",
        f"/api/v1/schools/platform/schools/{new_school_id}/school-admins",
        {"X-Dev-Role": "administrator"},
        {"full_name": "Arjun Verma", "email": "arjun@nps.edu.in", "password": "Arjun@Login1"},
    )
    assert code == 201 and sa_cred["role"] == "school_admin", (code, sa_cred)

    code, _, target_dash = call_asgi(
        "GET",
        "/api/v1/schools/admin-dashboard",
        {"X-Dev-Role": "administrator", "X-Target-School-Id": new_school_id},
    )
    assert code == 200 and target_dash["school"]["id"] == new_school_id, (code, target_dash)
    print("4. ADMINISTRATOR SCHOOL CONTEXT SWITCH ->", target_dash["school"]["name"])

    # 5. School Admin onboards a Teacher and a Student in their own school (and Teacher/Student are blocked 403)
    code, _, _ = call_asgi(
        "POST",
        "/api/v1/schools/members/teacher",
        {"X-Dev-Role": "teacher"},
        {"full_name": "Blocked Teacher", "email": "blocked@vbps.edu.in"},
    )
    assert code == 403

    code, _, t_cred = call_asgi(
        "POST",
        "/api/v1/schools/members/teacher",
        {"X-Dev-Role": "school_admin"},
        {
            "full_name": "Neha Kapoor",
            "email": "neha.kapoor@vbps.edu.in",
            "basic_pay_inr": 45000,
        },
    )
    assert code == 201 and t_cred["role"] == "teacher" and t_cred["school_id"] == SCHOOL_ID, (code, t_cred)

    code, _, s_cred = call_asgi(
        "POST",
        "/api/v1/schools/members/student",
        {"X-Dev-Role": "school_admin"},
        {
            "full_name": "Kabir Verma",
            "email": "kabir.verma@vbps.edu.in",
            "class_id": CLASS_10A_ID,
            "roll_number": 109,
            "initial_fee_inr": 15000,
        },
    )
    assert code == 201 and s_cred["role"] == "student" and s_cred["school_id"] == SCHOOL_ID, (code, s_cred)
    print("5. SCHOOL ADMIN ONBOARD TEACHER & STUDENT ->", t_cred["code_or_admission"], s_cred["code_or_admission"])
    print("ALL PHASE 6 ROLE HIERARCHY CHECKS PASSED!")


if __name__ == "__main__":
    main()
