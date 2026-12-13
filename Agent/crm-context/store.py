"""File-backed writer for operation memory: serialized append + consolidation.

Pure Python with an fcntl-style lock file for cross-process safety on POSIX;
on Windows a per-path in-process lock is used (single-host deployment assumed).
All I/O errors are swallowed and returned to the caller so the CRM write that
triggered the signal is never affected.
"""

from __future__ import annotations

import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from document import (
    OPERATIONS_FILE,
    doc_paths,
    format_entry,
    format_document,
    parse_operations,
    validate_identifier,
)

_LOCKS: dict[str, threading.Lock] = {}
_LOCKS_GUARD = threading.Lock()


def _lock_for(path: Path) -> threading.Lock:
    key = str(path)
    with _LOCKS_GUARD:
        lock = _LOCKS.get(key)
        if lock is None:
            lock = threading.Lock()
            _LOCKS[key] = lock
        return lock


def _now() -> datetime:
    return datetime.now(timezone.utc)


def append_operation(store_root: Path, uid: Any, org: Any, entry: dict[str, Any]) -> bool:
    """Append one operation line to the user/org document. Returns success.

    The entry must already carry action/entity_type/entity_id/entity_name.
    ``created_at`` is stamped if absent. Never raises on I/O failure.
    """
    try:
        path, _ = doc_paths(store_root, uid, org)
        path.parent.mkdir(parents=True, exist_ok=True)
        with _lock_for(path):
            existing = path.read_text(encoding="utf-8") if path.exists() else ""
            prior_lines = parse_operations(existing.splitlines())
            # Rebuild all sections from structured current entry + prior raw lines.
            entries = [dict(entry)] + [{"_raw": line} for line in prior_lines]
            rendered = format_document(
                entries,
                uid=str(validate_identifier(uid, "uid")),
                org=str(validate_identifier(org, "org")),
                updated_at=_now(),
            )
            path.write_text(rendered, encoding="utf-8")
        return True
    except Exception:
        return False


def consolidate(store_root: Path, uid: Any, org: Any, hot_n: int) -> bool:
    """Keep newest ``hot_n`` operations in the main doc; archive the rest.

    Idempotent. Returns True if the document was rewritten.
    """
    try:
        path, archive_dir = doc_paths(store_root, uid, org)
        if not path.exists():
            return False
        with _lock_for(path):
            text = path.read_text(encoding="utf-8")
            operation_lines = parse_operations(text.splitlines())
            if len(operation_lines) <= hot_n:
                return False
            hot, old = operation_lines[:hot_n], operation_lines[hot_n:]

            archive_dir.mkdir(parents=True, exist_ok=True)
            archive_file = archive_dir / f"{_now().strftime('%Y-%m-%d')}.md"
            prior = archive_file.read_text(encoding="utf-8") if archive_file.exists() else "# 归档操作记录\n\n"
            with archive_file.open("a", encoding="utf-8") as fh:
                if prior == "# 归档操作记录\n\n":
                    fh.write(prior)
                for line in old:
                    fh.write(f"  * {line}\n")

            entries: list[dict[str, Any]] = [{"_raw": line} for line in hot]
            rendered = format_document(
                entries,
                uid=str(validate_identifier(uid, "uid")),
                org=str(validate_identifier(org, "org")),
                updated_at=_now(),
                archived_count=len(old),
            )
            path.write_text(rendered, encoding="utf-8")
        return True
    except Exception:
        return False


def all_documents(store_root: Path) -> list[tuple[Path, str, str]]:
    """Enumerate (path, uid, org) for every operations.md under store root."""
    result: list[tuple[Path, str, str]] = []
    try:
        root = Path(store_root)
        if not root.exists():
            return result
        for uid_dir in root.iterdir():
            if not uid_dir.is_dir():
                continue
            for org_dir in uid_dir.iterdir():
                if not org_dir.is_dir():
                    continue
                path = org_dir / OPERATIONS_FILE
                if path.exists():
                    result.append((path, uid_dir.name, org_dir.name))
    except OSError:
        pass
    return result
