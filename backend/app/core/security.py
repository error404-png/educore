from typing import Callable

import jwt
from fastapi import Depends, Header, HTTPException, status

from app.core.config import get_settings
from app.db.supabase_client import (
    DEFAULT_DEMO_USER_BY_ROLE,
    fetch_table_rows,
    get_supabase_admin_client,
)
from app.schemas.common import UserContext, UserRole


def _profile_to_user_context(profile: dict, auth_mode: str) -> UserContext:
    if not profile.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User profile is deactivated.",
        )
    return UserContext(
        user_id=str(profile["id"]),
        school_id=str(profile["school_id"]),
        role=profile["role"],
        full_name=profile["full_name"],
        email=profile["email"],
        phone=profile.get("phone"),
        employee_code=profile.get("employee_code"),
        admission_number=profile.get("admission_number"),
        auth_mode=auth_mode,  # type: ignore[arg-type]
    )


def _decode_supabase_jwt(token: str) -> str:
    """Validate a Supabase JWT and return the authenticated user UUID (`sub`)."""
    settings = get_settings()

    if settings.SUPABASE_JWT_SECRET:
        try:
            payload = jwt.decode(
                token,
                settings.SUPABASE_JWT_SECRET,
                algorithms=["HS256"],
                audience="authenticated",
            )
            sub = payload.get("sub")
            if not sub:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Token missing subject claim.",
                )
            return str(sub)
        except jwt.ExpiredSignatureError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session expired. Please sign in again.",
            ) from exc
        except jwt.InvalidTokenError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authentication token.",
            ) from exc

    # Fallback: verify token via Supabase Auth API when JWT secret is not set locally
    client = get_supabase_admin_client()
    if client is not None:
        try:
            user_resp = client.auth.get_user(token)
            if user_resp and user_resp.user:
                return str(user_resp.user.id)
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired Supabase session token.",
            ) from exc

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="JWT verification is not configured.",
    )


async def get_current_user(
    authorization: str | None = Header(default=None),
    x_dev_role: str | None = Header(default=None),
    x_dev_user_id: str | None = Header(default=None),
    x_target_school_id: str | None = Header(default=None),
) -> UserContext:
    """
    Resolve the authenticated user and authoritative school_id/role from profiles.
    Supports X-Target-School-Id override for platform 'administrator' users so
    they can inspect and manage any provisioned school's ERP.
    """
    settings = get_settings()

    if authorization and authorization.lower().startswith("bearer "):
        token = authorization.split(" ", 1)[1].strip()
        user_id = _decode_supabase_jwt(token)
        profiles = fetch_table_rows("profiles", filters={"id": user_id})
        if not profiles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Authenticated user has no provisioned school profile.",
            )
        ctx = _profile_to_user_context(profiles[0], auth_mode="jwt")
        if ctx.role == "administrator" and x_target_school_id:
            if fetch_table_rows("schools", filters={"id": x_target_school_id}):
                ctx.school_id = x_target_school_id
        return ctx

    if settings.dev_switch_enabled and (x_dev_role or x_dev_user_id):
        target_user_id = x_dev_user_id
        if not target_user_id and x_dev_role:
            role_key = x_dev_role.lower().strip()
            if role_key not in DEFAULT_DEMO_USER_BY_ROLE:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Unsupported demo role: {x_dev_role}",
                )
            target_user_id = DEFAULT_DEMO_USER_BY_ROLE[role_key]  # type: ignore[index]

        profiles = fetch_table_rows("profiles", filters={"id": target_user_id})
        if not profiles:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Demo profile not found.",
            )
        ctx = _profile_to_user_context(profiles[0], auth_mode="dev_switch")
        if ctx.role == "administrator" and x_target_school_id:
            if fetch_table_rows("schools", filters={"id": x_target_school_id}):
                ctx.school_id = x_target_school_id
        return ctx

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required. Provide a valid Bearer token.",
    )


def require_role(*allowed_roles: UserRole) -> Callable[[UserContext], UserContext]:
    """
    Dependency factory enforcing RBAC on FastAPI endpoints.
    - 'administrator' has full super-admin access across everything.
    - 'school_admin' and legacy 'admin' satisfy school administration endpoints.
    """
    expanded_roles: set[str] = set(allowed_roles)
    if "admin" in expanded_roles or "school_admin" in expanded_roles:
        expanded_roles.update({"admin", "school_admin", "administrator"})

    async def _role_guard(current_user: UserContext = Depends(get_current_user)) -> UserContext:
        if current_user.role == "administrator" or current_user.role in expanded_roles:
            return current_user
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Role '{current_user.role}' is not permitted to access this resource.",
        )

    return _role_guard
