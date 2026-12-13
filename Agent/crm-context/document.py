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
}

ACTION_LABELS: dict[str, str] = {
    "CREATE": "创建",
    "UPDATE": "更新",
    "DELETE": "删除",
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
    action_label = ACTION_LABELS.get(action, action)
    key = _entity_type_key(entry.get("entity_type"))
    zh, en = ENTITY_LABELS.get(key, (str(entry.get("entity_type") or ""), str(entry.get("entity_type") or "")))
    type_label = zh if language == "zh" else en
    name = str(entry.get("entity_name") or "").strip() or str(entry.get("entity_id") or "")
    eid = str(entry.get("entity_id") or "")
    base = f"[{ts}] {action_label} {type_label} {name}（ID {eid}）"
    changes = entry.get("changes") or []
    if action == "UPDATE" and changes:
        parts = []
        for change in changes:
            field = str(change.get("field") or "")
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
    language: str = "zh",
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
    lines = [
        "# 用户操作上下文 (Operation Context)",
        f"- 用户 uid: {uid} | 组织 org: {org}",
        f"- 更新于: {_fmt_time(updated_at)}",
        "",
        "## 最近操作（最新在前）",
    ]
    if items:
        for entry in items:
            lines.append(f"  * {format_entry(entry, language)}")
    else:
        lines.append("  * （暂无操作记录）")

    lines += ["", "## 活跃模块（最近操作涉及类型）"]
    modules: list[str] = []
    for entry in items:
        key = _entity_type_key(entry.get("entity_type"))
        zh, en = ENTITY_LABELS.get(key, (key, key))
        label = zh if language == "zh" else en
        if label and label not in modules:
            modules.append(label)
    if modules:
        for m in modules:
            lines.append(f"  * {m}")
    else:
        lines.append("  * （无）")

    lines += ["", "## 实体速查（去重）"]
    seen: set[str] = set()
    quick: list[str] = []
    for entry in items:
        rendered = format_entry(entry, language)
        # De-duplicate by entity id when available, otherwise by the full line.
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
        lines.append("  * （无）")

    if archived_count:
        lines += ["", f"> 另有 {archived_count} 条更早操作已归档至 archive/ 。"]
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
            in_section = line.startswith("## 最近操作（")
            continue
        if in_section and line.strip().startswith("* "):
            result.append(line.strip()[2:])
    return result
