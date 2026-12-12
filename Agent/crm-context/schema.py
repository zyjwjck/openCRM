"""Bounded, validated schema for the client-supplied operation-context ref.

Clients report identifiers only. Names and activity text are resolved by the
backend under the caller identity. All strings are length-bounded and unknown
or malformed values are dropped rather than trusted.
"""

from __future__ import annotations

from dataclasses import dataclass

MAX_PATH_CHARS = 512
MAX_ENTITY_TYPE_CHARS = 64
MAX_ID_CHARS = 128


@dataclass(frozen=True)
class OperationContextRef:
    module: str | None = None
    path: str | None = None
    selected_type: str | None = None
    selected_id: str | None = None

    @property
    def has_selected(self) -> bool:
        return bool(self.selected_type and self.selected_id)


def _clean(value: object, max_chars: int) -> str | None:
    if not isinstance(value, str):
        return None
    text = value.strip()
    if not text or len(text) > max_chars:
        return None
    # Control characters are not useful in a page path/id.
    if any(ord(c) < 32 for c in text):
        return None
    return text


def normalize_op_context(raw: object, valid_modules: set[str]) -> OperationContextRef:
    """Normalize an untrusted op_context object into a bounded ref.

    ``valid_modules`` restricts module ids to the known catalog. Unknown module
    ids are dropped; page/selected identifiers survive only if bounded.
    """
    if not isinstance(raw, dict):
        return OperationContextRef()

    module = _clean(raw.get("module"), 64)
    if module not in valid_modules:
        module = None

    path = _clean(raw.get("path"), MAX_PATH_CHARS)

    selected = raw.get("selected")
    selected_type = selected_id = None
    if isinstance(selected, dict):
        selected_type = _clean(selected.get("entity_type"), MAX_ENTITY_TYPE_CHARS)
        selected_id = _clean(selected.get("id"), MAX_ID_CHARS)

    return OperationContextRef(
        module=module,
        path=path,
        selected_type=selected_type,
        selected_id=selected_id,
    )


def should_build_op_context(trusted: bool, ref: OperationContextRef) -> bool:
    """Whether the gateway should resolve/build a context block.

    Only a trusted WebUI turn with at least one usable identifier qualifies;
    a non-trusted client carrying op_context is always ignored.
    """
    return bool(trusted and (ref.module or ref.path or ref.has_selected))
