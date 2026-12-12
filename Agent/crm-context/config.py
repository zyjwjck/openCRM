"""Configuration for agent operation context.

Ownership split (see design.md Decision 4):
- Backend settings are the source of truth for enablement, activity count, and
  which sections are included.
- The WebUI mount option controls whether page/entity identifiers are reported.

This module reads Django settings when available and falls back to safe
defaults, so the gateway can import it without a Django environment.
"""

from __future__ import annotations

from dataclasses import dataclass, field

DEFAULT_RECENT_N = 5
DEFAULT_FIELDS = ("module", "path", "selected", "recent")
VALID_FIELDS = frozenset(DEFAULT_FIELDS)


@dataclass(frozen=True)
class ContextConfig:
    enabled: bool = False
    recent_n: int = DEFAULT_RECENT_N
    fields: frozenset[str] = field(default_factory=lambda: frozenset(DEFAULT_FIELDS))

    def includes(self, section: str) -> bool:
        return section in self.fields


def _coerce_n(value: object) -> int:
    try:
        n = int(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return DEFAULT_RECENT_N
    return n if 1 <= n <= 50 else DEFAULT_RECENT_N


def _coerce_fields(value: object) -> frozenset[str]:
    if not isinstance(value, (list, tuple, set, frozenset)):
        return frozenset(DEFAULT_FIELDS)
    valid = {str(v) for v in value if str(v) in VALID_FIELDS}
    return frozenset(valid) if valid else frozenset(DEFAULT_FIELDS)


def load_config(settings_obj: object | None = None) -> ContextConfig:
    """Load config from Django settings (or an injected object) with safe defaults."""
    if settings_obj is None:
        try:
            from django.conf import settings as django_settings

            # Accessing an attribute triggers setup; ensure it is configured.
            django_settings.SECRET_KEY  # noqa: B018
            settings_obj = django_settings
        except Exception:
            settings_obj = None

    def get(name: str, default: object) -> object:
        return getattr(settings_obj, name, default) if settings_obj is not None else default

    return ContextConfig(
        enabled=bool(get("AGENT_OP_CONTEXT_ENABLED", False)),
        recent_n=_coerce_n(get("AGENT_OP_CONTEXT_RECENT_N", DEFAULT_RECENT_N)),
        fields=_coerce_fields(get("AGENT_OP_CONTEXT_FIELDS", DEFAULT_FIELDS)),
    )
