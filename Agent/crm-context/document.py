"""Document paths, formatting, and consolidation for operation memory.

Pure Python, framework-light. Paths are keyed by verified uid/org; a strict
identifier guard prevents path traversal. The document is a human-readable
Markdown file the agent reads via an identity-bound MCP tool.
"""

from __future__ import annotations

import re
from datetime import datetime
from pathlib import Path
from typing import Any, Iterable

_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$")
OPERATIONS_FILE = "operations.md"
ARCHIVE_DIR = "archive"

# Entity type -> (zh label, en label)
ENTITY_LABELS: dict[str, tuple[str, str]] = {
    "lead": ("线索", "Lead"),
    "account": ("客户", "Account"),
    "contact": ("联系人", "Contact"),
    "opportunity": ("商机", "Opportunity"),
    "case": ("工单", "Case"),
    "task": ("任务", "Task"),
    "invoice": ("发票", "Invoice"),
    "estimate": ("报价单", "Estimate"),
    "product": ("产品", "Product"),
    "invoicetemplate": ("发票模板", "Invoice Template"),
    "recurringinvoice": ("周期发票", "Recurring Invoice"),
}

ACTION_LABELS: dict[str, tuple[str, str]] = {
    "CREATE": ("创建", "Created"),
    "UPDATE": ("更新", "Updated"),
    "DELETE": ("删除", "Deleted"),
}


def validate_identifier(value: Any, label: str = "identifier") -> str:
    """Return a safe identifier or raise ValueError (path traversal guard)."""
    text = str(value or "").strip()
    if not _ID_RE.fullmatch(text):
        raise ValueError(f"invalid {label}: {text!r}")
    return text


def doc_paths(store_root: Path, uid: Any, org: Any) -> tuple[Path, Path]:
    """Return (operations_path, archive_dir) for a verified uid/org."""
    safe_uid = validate_identifier(uid, "uid")
    safe_org = validate_identifier(org, "org")
    base = Path(store_root).expanduser() / safe_uid / safe_org
    return base / OPERATIONS_FILE, base / ARCHIVE_DIR


def read_operations(store_root: Path, uid: Any, org: Any) -> str:
    """Return the document text, or empty string if none exists."""
    path, _ = doc_paths(store_root, uid, org)
    try:
        return path.read_text(encoding="utf-8") if path.exists() else ""
    except OSError:
        return ""


def _fmt_time(value: Any) -> str:
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M")
    text = str(value or "").strip()
    return text[:16] if text else ""


def _entity_type_key(value: Any) -> str:
    return str(value or "").strip().lower()


def format_entry(entry: dict[str, Any], language: str = "zh") -> str:
    """Format one operation as a single Markdown list line."""
    if entry.get("_raw"):
        return str(entry["_raw"])
    ts = _fmt_time(entry.get("created_at") or entry.get("timestamp"))
    action = str(entry.get("action") or "").upper()
    action_zh, action_en = ACTION_LABELS.get(action, (action, action))
    key = _entity_type_key(entry.get("entity_type"))
    zh, en = ENTITY_LABELS.get(key, (str(entry.get("entity_type") or ""), str(entry.get("entity_type") or "")))
    type_label = f"{zh}/{en}" if language == "bilingual" else (zh if language == "zh" else en)
    action_label = action_zh if language == "zh" else action_en
    if language == "bilingual":
        action_label = f"{action_zh}/{action_en}"
    name = str(entry.get("entity_name") or "").strip() or str(entry.get("entity_id") or "")
    eid = str(entry.get("entity_id") or "")
    base = f"[{ts}] {action_label} {type_label} {name}（ID {eid}）"
    changes = entry.get("changes") or []
    if action == "UPDATE" and changes:
        parts = []
        for change in changes:
            raw_field = change.get("field") or ""
            if isinstance(raw_field, (tuple, list)) and len(raw_field) >= 2:
                field = f"{raw_field[0]}/{raw_field[1]}"
            else:
                field = str(raw_field)
            old = str(change.get("old") or "")
            new = str(change.get("new") or "")
            parts.append(f"{field}：{old}→{new}")
        if parts:
            sep = "；" if language == "zh" else "; "
            return f"{base} — {sep.join(parts)}"
    return base


def format_document(
    entries: Iterable[dict[str, Any]],
    *,
    uid: str,
    org: str,
    updated_at: Any,
    language: str = "bilingual",
    archived_count: int = 0,
) -> str:
    """Render a full operations document from the hot-region entries."""
    items = list(entries)
    # Ensure newest-first by operation timestamp (entries may arrive out of order).
    def _sort_key(e: dict[str, Any]) -> str:
        raw = str(e.get("_raw") or "")
        if raw.startswith("[") and "]" in raw:
            return raw[1:raw.index("]")]
        return _fmt_time(e.get("created_at") or e.get("timestamp"))
    items.sort(key=_sort_key, reverse=True)

    # Bilingual section headers
    if language == "en":
        title = "# Operation Context"
        meta_user = f"- User uid: {uid} | Org: {org}"
        meta_time = f"- Updated: {_fmt_time(updated_at)}"
        h_recent = "## Recent Operations (newest first)"
        h_modules = "## Active Modules"
        h_quick = "## Entity Quick Reference (deduplicated)"
        empty_recent = "  * (no operations yet)"
        empty_mod = "  * (none)"
        empty_quick = "  * (none)"
        archive_note = f"> {archived_count} earlier operations archived to archive/."
    elif language == "zh":
        title = "# 用户操作上下文 (Operation Context)"
        meta_user = f"- 用户 uid: {uid} | 组织 org: {org}"
        meta_time = f"- 更新于: {_fmt_time(updated_at)}"
        h_recent = "## 最近操作（最新在前）"
        h_modules = "## 活跃模块（最近操作涉及类型）"
        h_quick = "## 实体速查（去重）"
        empty_recent = "  * （暂无操作记录）"
        empty_mod = "  * （无）"
        empty_quick = "  * （无）"
        archive_note = f"> 另有 {archived_count} 条更早操作已归档至 archive/ 。"
    else:  # bilingual
        title = "# 用户操作上下文 / Operation Context"
        meta_user = f"- 用户 uid: {uid} | 组织 org: {org}"
        meta_time = f"- 更新于 / Updated: {_fmt_time(updated_at)}"
        h_recent = "## 最近操作 / Recent Operations (newest first)"
        h_modules = "## 活跃模块 / Active Modules"
        h_quick = "## 实体速查 / Entity Quick Reference (deduplicated)"
        empty_recent = "  * （暂无操作记录 / no operations yet）"
        empty_mod = "  * （无 / none）"
        empty_quick = "  * （无 / none）"
        archive_note = f"> 另有 / {archived_count} earlier operations archived to archive/."

    lines = [title, meta_user, meta_time, "", h_recent]
    if items:
        for entry in items:
            lines.append(f"  * {format_entry(entry, language)}")
    else:
        lines.append(empty_recent)

    lines += ["", h_modules]
    modules: list[str] = []
    for entry in items:
        key = _entity_type_key(entry.get("entity_type"))
        zh, en = ENTITY_LABELS.get(key, (key, key))
        if language == "bilingual":
            label = f"{zh} / {en}"
        elif language == "zh":
            label = zh
        else:
            label = en
        if label and label not in modules:
            modules.append(label)
    if modules:
        for m in modules:
            lines.append(f"  * {m}")
    else:
        lines.append(empty_mod)

    lines += ["", h_quick]
    seen: set[str] = set()
    quick: list[str] = []
    for entry in items:
        rendered = format_entry(entry, language)
        eid = str(entry.get("entity_id") or "")
        key = eid if eid else rendered
        if not key or key in seen:
            continue
        seen.add(key)
        quick.append(rendered)
    if quick:
        for q in quick:
            lines.append(f"  * {q}")
    else:
        lines.append(empty_quick)

    if archived_count:
        lines += ["", archive_note]
    lines.append("")
    return "\n".join(lines)


def parse_operations(lines: Iterable[str]) -> list[str]:
    """Extract operation lines from a document for consolidation.

    Returns the raw bullet strings under the '最近操作' section, newest first.
    """
    result: list[str] = []
    in_section = False
    for raw in lines:
        line = raw.rstrip("\n")
        if line.startswith("## "):
            in_section = line.startswith("## 最近操作") or line.startswith("## Recent Operations")
            continue
        if in_section and line.strip().startswith("* "):
            result.append(line.strip()[2:])
    return result
