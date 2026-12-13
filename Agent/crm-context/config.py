"""Configuration for the persistent per-user operation context.

Source of truth is Django settings when available; the MCP server and CLI tools
fall back to safe defaults when Django is not configured. All values are
environment-overridable in ``crm/settings.py``.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

DEFAULT_HOT_N = 50
MAX_HOT_N = 500


@dataclass(frozen=True)
class OperationContextConfig:
    enabled: bool = True
    store_root: Path = Path(__file__).resolve().parent / "store"
    hot_n: int = DEFAULT_HOT_N
    archive_schedule: str = "daily"


def _coerce_n(value: object) -> int:
    try:
        n = int(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return DEFAULT_HOT_N
    return n if 1 <= n <= MAX_HOT_N else DEFAULT_HOT_N


def load_config(settings_obj: object | None = None) -> OperationContextConfig:
    """Load config from Django settings (or an injected object) with safe defaults."""
    if settings_obj is None:
        try:
            from django.conf import settings as django_settings

            django_settings.SECRET_KEY  # noqa: B018
            settings_obj = django_settings
        except Exception:
            settings_obj = None

    def get(name: str, default: object) -> object:
        return getattr(settings_obj, name, default) if settings_obj is not None else default

    root = get("AGENT_OP_CONTEXT_STORE_ROOT", "")
    store_root = Path(str(root)).expanduser() if root else Path(__file__).resolve().parent / "store"

    return OperationContextConfig(
        enabled=bool(get("AGENT_OP_CONTEXT_ENABLED", False)),
        store_root=store_root,
        hot_n=_coerce_n(get("AGENT_OP_CONTEXT_HOT_N", DEFAULT_HOT_N)),
        archive_schedule=str(get("AGENT_OP_CONTEXT_ARCHIVE_SCHEDULE", "daily")),
    )
