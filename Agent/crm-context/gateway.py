"""Gateway-side client for the read-only operation-context endpoint.

Pure Python (httpx). The caller credential is sent in a header; the backend
derives user/org from it, so no user identity is trusted from the gateway
payload. Any failure returns an empty payload so the agent turn continues.
"""

from __future__ import annotations

import os
from typing import Any

API_BASE = os.environ.get("OPENCRM_API_BASE", "http://127.0.0.1:8099").rstrip("/")
ENDPOINT = f"{API_BASE}/api/agent/operation-context/"
TIMEOUT_S = float(os.environ.get("OPENCRM_OP_CONTEXT_TIMEOUT", "3"))


def fetch_operation_context(
    credential: str,
    ref: Any,
    language: str = "zh",
) -> dict[str, Any]:
    """Fetch a normalized context payload for ``ref`` using ``credential``.

    ``ref`` is an ``OperationContextRef``. Returns a dict with keys
    ``enabled`` and ``sections``; on any error returns an empty result.
    """
    if not credential:
        return {"enabled": False, "sections": {}}
    params: dict[str, str] = {"language": language}
    if ref.module:
        params["module"] = ref.module
    if ref.path:
        params["path"] = ref.path
    if ref.selected_type and ref.selected_id:
        params["selected_type"] = ref.selected_type
        params["selected_id"] = ref.selected_id
    try:
        import httpx

        response = httpx.get(
            ENDPOINT,
            params=params,
            headers={"X-Nanobot-Credential": credential},
            timeout=TIMEOUT_S,
        )
        if response.status_code != 200:
            return {"enabled": False, "sections": {}}
        data = response.json()
        if not isinstance(data, dict):
            return {"enabled": False, "sections": {}}
        return {"enabled": bool(data.get("enabled")), "sections": data.get("sections") or {}}
    except Exception:
        return {"enabled": False, "sections": {}}
