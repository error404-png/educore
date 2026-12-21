from datetime import datetime, timezone
from typing import Any
from uuid import uuid4

from app.db.supabase_client import fetch_table_rows, insert_table_row
from app.schemas.common import UserContext


def record_audit_event(
    *,
    school_id: str,
    actor: UserContext,
    action: str,
    entity_type: str,
    entity_id: str | None,
    details: str,
) -> None:
    """Append an immutable compliance event to audit_logs."""
    try:
        insert_table_row(
            "audit_logs",
            {
                "id": str(uuid4()),
                "school_id": school_id,
                "actor_user_id": actor.user_id,
                "actor_name": actor.full_name,
                "actor_role": actor.role,
                "action": action,
                "entity_type": entity_type,
                "entity_id": entity_id,
                "details": details,
                "created_at": datetime.now(timezone.utc).isoformat(),
            },
        )
    except Exception:
        # Audit logging must never crash primary workflows in seed/partial DB mode
        pass


def notify_user(
    *,
    school_id: str,
    user_id: str,
    category: str,
    title: str,
    message: str,
) -> dict[str, Any] | None:
    """Insert an automated in-app alert notification for a specific user."""
    try:
        return insert_table_row(
            "notifications",
            {
                "id": str(uuid4()),
                "school_id": school_id,
                "user_id": user_id,
                "category": category,
                "title": title,
                "message": message,
                "is_read": False,
                "created_at": datetime.now(timezone.utc).isoformat(),
            },
        )
    except Exception:
        return None


def notify_student_and_parents(
    *,
    school_id: str,
    student_id: str,
    category: str,
    title: str,
    message: str,
) -> None:
    """Send an automated notification to both the student and all linked parents."""
    notify_user(
        school_id=school_id,
        user_id=student_id,
        category=category,
        title=title,
        message=message,
    )
    links = fetch_table_rows(
        "parent_student_links",
        filters={"school_id": school_id, "student_id": student_id},
    )
    for link in links:
        notify_user(
            school_id=school_id,
            user_id=str(link["parent_id"]),
            category=category,
            title=title,
            message=message,
        )
