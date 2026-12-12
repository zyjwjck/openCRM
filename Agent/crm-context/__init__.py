"""Shared, user-scoped CRM operation context for the embedded AI agent.

This package owns the pure logic for describing "where the current user is and
what they recently did" in openCRM. It is deliberately framework-agnostic
except for ``activity.py``, which uses Django ORM and is only imported by the
backend. Integration points (Django view, WS gateway parser, front-end) stay
in their existing files and make thin calls into this package.
"""

from .catalog import MODULE_CATALOG
from .config import ContextConfig, load_config
from .schema import OperationContextRef, normalize_op_context, should_build_op_context

__all__ = [
    "MODULE_CATALOG",
    "ContextConfig",
    "load_config",
    "OperationContextRef",
    "normalize_op_context",
    "should_build_op_context",
]
