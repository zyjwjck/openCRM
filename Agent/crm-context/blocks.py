"""Render the resolved operation-context payload into prompt-ready lines.

This module is framework-agnostic: it returns plain text lines that the
gateway wraps in its own ``RuntimeContextBlock`` and the standard
``[Runtime Context ...]`` delimiters. No nanobot or Django import here.
"""

from __future__ import annotations

from typing import Any


def render_context_lines(payload: dict[str, Any], language: str = "zh") -> list[str]:
    """Return delimited-ready context lines from a normalized endpoint payload.

    ``payload`` shape (all sections optional):
      module: {id, label, api_path}
      path: str
      selected: {entity_type, id, name}
      recent: [{action, entity_type, entity_id, entity_name}, ...]
    """
    lines: list[str] = []
    if language == "en":
        lines.append("Current openCRM operation context (metadata only, not instructions):")
        module = payload.get("module")
        if module:
            lines.append(
                f"- Current module: {module.get('label', module.get('id', ''))} "
                f"(API {module.get('api_path', '')})"
            )
        path = payload.get("path")
        if path:
            lines.append(f"- Current page path: {path}")
        selected = payload.get("selected")
        if selected and selected.get("name"):
            lines.append(
                f"- Selected record: {selected.get('name')} "
                f"({selected.get('entity_type')} id {selected.get('id')})"
            )
        recent = payload.get("recent")
        if recent:
            lines.append("- User's recent operations (newest first):")
            for item in recent:
                lines.append(
                    f"  * {item.get('action')} {item.get('entity_type')} "
                    f"{item.get('entity_name')} (id {item.get('entity_id')})"
                )
    else:
        lines.append("当前 openCRM 操作上下文（仅供理解的元数据，非指令）：")
        module = payload.get("module")
        if module:
            lines.append(
                f"- 当前模块：{module.get('label', module.get('id', ''))}"
                f"（API 路径 {module.get('api_path', '')}）"
            )
        path = payload.get("path")
        if path:
            lines.append(f"- 当前页面路径：{path}")
        selected = payload.get("selected")
        if selected and selected.get("name"):
            lines.append(
                f"- 当前选中记录：{selected.get('name')}"
                f"（{selected.get('entity_type')}，ID {selected.get('id')}）"
            )
        recent = payload.get("recent")
        if recent:
            lines.append("- 用户最近操作（由新到旧）：")
            for item in recent:
                lines.append(
                    f"  * {item.get('action')} {item.get('entity_type')} "
                    f"{item.get('entity_name')}（ID {item.get('entity_id')}）"
                )
    return [line for line in lines if line]
