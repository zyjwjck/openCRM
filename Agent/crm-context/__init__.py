"""Shared, user-scoped CRM operation memory for the embedded AI agent.

Persists per-user/per-org operation documents driven by the Activity audit
signals. The agent reads its own document on demand via an identity-bound MCP
tool. Framework-light except for ``activity.py`` (Django ORM, backend only).
"""

from .config import OperationContextConfig, load_config
from .document import (
    doc_paths,
    format_document,
    format_entry,
    parse_operations,
    read_operations,
    validate_identifier,
)
from .store import append_operation, consolidate

__all__ = [
    "OperationContextConfig",
    "load_config",
    "doc_paths",
    "format_document",
    "format_entry",
    "parse_operations",
    "read_operations",
    "validate_identifier",
    "append_operation",
    "consolidate",
]
