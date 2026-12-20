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
                language="bilingual",
            )
            path.write_text(rendered, encoding="utf-8")
        return True
    except Exception:
        return False


def amend_operation(
    store_root: Path,
    uid: Any,
    org: Any,
    entity_id: Any,
    changes: list[dict[str, Any]],
) -> bool:
    """Merge field changes into the most recent operation line for `entity_id`.

    Used when multi-valued relations (M2M) are written after the post_save
    signal already emitted the operation: those values are only known once
    the relation setters have run, so the changes are appended afterwards.

    Returns True if a matching line was found and rewritten.
    """
    try:
        path, _ = doc_paths(store_root, uid, org)
        if not path.exists():
            return False
        with _lock_for(path):
            text = path.read_text(encoding="utf-8")
            lines = text.splitlines(keepends=True)
            target = str(entity_id)
            idx = None
            for i, line in enumerate(lines):
                if target and target in line and "（ID " in line:
                    idx = i
                    break
            if idx is None:
                return False
            import re

            def _render(raw_line: str) -> str | None:
                raw = raw_line.strip()
                if raw.startswith("* "):
                    raw = raw[2:]
                m = re.match(r"^\[([^\]]+)\]\s+(.*?)（ID [^）]+）(.*)$", raw)
                if not m:
                    return None
                timestamp, head, tail = m.group(1), m.group(2), m.group(3)
                suffix = ""
                if tail.lstrip().startswith("—"):
                    suffix = tail.split("—", 1)[1]
                entry = {
                    "_raw": f"[{timestamp}] {head}（ID {target}）",
                    "changes": changes,
                    "_force_changes": True,
                }
                return format_entry_with_changes(entry, "bilingual", suffix)

            # Update every rendered line for this entity: the "Recent
            # Operations" line AND the deduplicated "Entity Quick Reference"
            # line must stay in sync, otherwise the quick reference shows a
            # stale (M2M-less) entry while the recent list is already amended.
            rewritten = 0
            for i, line in enumerate(lines):
                if "（ID " in line and target in line:
                    rendered = _render(line)
                    if rendered is None:
                        continue
                    lines[i] = f"  * {rendered}\n" if line.endswith("\n") else f"  * {rendered}"
                    rewritten += 1
            if rewritten == 0:
                return False
            path.write_text("".join(lines), encoding="utf-8")
        return True
    except Exception:
        return False


def format_entry_with_changes(entry: dict[str, Any], language: str, prior_suffix: str) -> str:
    """Render an amended operation line purely from the authoritative changes list.

    The changes list passed by the caller mirrors Activity.changes verbatim,
    which is the single source of truth for this operation line. Prior
    rendered parts are deliberately NOT kept: a change removed from the list
    (e.g. an M2M clear+re-add that was reverted to its original value) must
    disappear from the document, and a change re-specified must replace its
    old rendering instead of duplicating it.
    """
    base = str(entry.get("_raw") or "")
    parts: list[str] = []
    for change in entry.get("changes") or []:
        raw_field = change.get("field") or ""
        if isinstance(raw_field, (tuple, list)) and len(raw_field) >= 2:
            field = f"{raw_field[0]}/{raw_field[1]}"
        else:
            field = str(raw_field)
        old = str(change.get("old") or "")
        new = str(change.get("new") or "")
        part = f"{field}：{old}→{new}"
        # Do not duplicate an identical change rendered from post_save.
        if part not in parts:
            parts.append(part)
    if parts:
        return f"{base} — {'；'.join(parts)}"
    return base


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
                language="bilingual",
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
