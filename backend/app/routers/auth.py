from fastapi import APIRouter, Depends, HTTPException, status

from app.core.config import get_settings
from app.core.security import get_current_user
from app.db.queries import get_school_info
from app.db.supabase_client import SCHOOL_ID, fetch_table_rows
from app.schemas.common import AuthMeResponse, DemoAccountInfo, UserContext

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.get("/me", response_model=AuthMeResponse)
async def get_me(current_user: UserContext = Depends(get_current_user)) -> AuthMeResponse:
    """Return the authenticated user context and tenant school metadata."""
    settings = get_settings()
    school = get_school_info(current_user.school_id)
    data_source = "supabase" if settings.is_supabase_configured else "seed_fallback"
    return AuthMeResponse(user=current_user, school=school, data_source=data_source)


@router.get("/demo-accounts", response_model=list[DemoAccountInfo])
async def list_demo_accounts() -> list[DemoAccountInfo]:
    """List seeded demo profiles for the DEV-only Quick-Switch bar."""
    settings = get_settings()
    if not settings.dev_switch_enabled:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Demo Quick-Switch is disabled outside development.",
        )

    profiles = fetch_table_rows("profiles", filters={"school_id": SCHOOL_ID})
    subtitles = {
        "administrator": "Platform Developer Super-Admin (Kendra Labs)",
        "school_admin": "School Admin (Trained Campus Operator)",
        "teacher": "Mathematics & Class 10-A Teacher",
        "student": "Grade 10-A Student (Roll #101)",
    }

    role_order = {"administrator": 0, "school_admin": 1, "teacher": 2, "student": 3}
    allowed_demo_roles = {"administrator", "school_admin", "teacher", "student"}
    seen_roles: set[str] = set()
    accounts: list[DemoAccountInfo] = []
    for p in sorted(profiles, key=lambda x: (role_order.get(x["role"], 9), x["full_name"])):
        role = p["role"]
        if role not in allowed_demo_roles or role in seen_roles:
            continue
        seen_roles.add(role)
        accounts.append(
            DemoAccountInfo(
                user_id=str(p["id"]),
                role=role,
                full_name=p["full_name"],
                email=p["email"],
                subtitle=subtitles.get(role, role.title()),
            )
        )
    return accounts
