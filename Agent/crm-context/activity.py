"""Django-ORM-backed queries for the caller's recent entity-level activity.

Imported only by the backend. Uses the caller's Profile and Org so RLS and
application filters apply; never accepts a user/org supplied by the client.
"""

from __future__ import annotations

from typing import Any


def recent_activities(profile: Any, org: Any, limit: int) -> list[dict[str, str]]:
    """Return the caller's most recent activities, newest first.

    Each item is a plain dict safe to serialize across the gateway boundary.
    """
    from common.models import Activity

    qs = Activity.objects.filter(user=profile, org=org).order_by("-created_at")[:limit]
    return [
        {
            "action": a.action,
            "entity_type": a.entity_type,
            "entity_id": str(a.entity_id),
            "entity_name": a.entity_name or "",
        }
        for a in qs
    ]


def resolve_entity_name(org: Any, entity_type: str, entity_id: str) -> str | None:
    """Resolve an entity's display name within ``org`` (RLS-scoped).

    Returns None for unknown types, malformed ids, or entities not visible in
    the org. The caller must not treat client text as authoritative.
    """
    from django.core.exceptions import ValidationError
    from django.db.models import Q

    model_map = {
        "lead": ("leads.models", "Lead"),
        "contact": ("contacts.models", "Contact"),
        "account": ("accounts.models", "Account"),
        "opportunity": ("opportunities.models", "Opportunity"),
        "case": ("cases.models", "Case"),
        "task": ("tasks.models", "Task"),
    }
    import importlib

    key = entity_type.strip().lower()
    mapping = model_map.get(key)
    if mapping is None:
        return None
    try:
        module = importlib.import_module(mapping[0])
        model = getattr(module, mapping[1])
        obj = model.objects.filter(org=org, id=entity_id).first()
    except (ImportError, AttributeError, ValidationError, ValueError):
        return None
    if obj is None:
        return None
    for attr in ("name", "title", "first_name", "subject"):
        value = getattr(obj, attr, None)
        if isinstance(value, str) and value.strip():
            return value.strip()
    if key == "lead" and getattr(obj, "last_name", None):
        return f"{getattr(obj, 'first_name', '') or ''} {obj.last_name}".strip()
    return str(obj.pk)
