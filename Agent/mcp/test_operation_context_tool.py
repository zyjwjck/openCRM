"""Tests for the operation_context_read MCP tool (identity-bound reading)."""

import json
import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import opencrm_server as srv

SECRET = "opctx-test-secret"


def _b64(raw: bytes) -> str:
    import base64

    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _credential(uid="user-A", oid="org-1", **overrides):
    now = int(time.time())
    payload = {"uid": uid, "oid": oid, "email": "u@example.com", "adm": False,
               "iat": now, "exp": now + 120, "nonce": "n"}
    payload.update(overrides)
    body = _b64(json.dumps(payload, separators=(",", ":")).encode())
    return f"{body}.{srv._sign_credential(body, SECRET)}"


class OperationContextToolTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.root = Path(self.tmp)
        ctx = Path(srv.__file__).resolve().parents[1] / "crm-context"
        import sys

        if str(ctx) not in sys.path:
            sys.path.insert(0, str(ctx))
        from document import doc_paths, read_operations

        p, _ = doc_paths(self.root, "user-A", "org-1")
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text("# 用户操作上下文\n\n## 最近操作（最新在前）\n  * [2026-12-12 02:20] 更新 线索 3456互娱（ID abc）\n", encoding="utf-8")

        def fake_paths():
            class Cfg:
                store_root = self.root
                enabled = True

            return (lambda: Cfg(), doc_paths, read_operations)

        self.fake_paths = fake_paths

    def tearDown(self):
        import shutil

        shutil.rmtree(self.tmp, ignore_errors=True)

    def _call(self, credential):
        env = dict(os.environ)
        env["NANOBOT_IDENTITY_SECRET"] = SECRET
        with patch.dict(os.environ, env, clear=True), \
             patch.object(srv, "_credential_from_request", return_value=credential), \
             patch.object(srv, "_operation_context_paths", side_effect=self.fake_paths):
            return srv.operation_context_read()

    def test_reads_own_document(self):
        result = self._call(_credential("user-A", "org-1"))
        self.assertFalse(result.get("__error__"))
        self.assertIn("3456互娱", result["context"])
        self.assertEqual(result["uid"], "user-A")
        self.assertEqual(result["org"], "org-1")

    def test_cannot_read_other_user(self):
        result = self._call(_credential("user-B", "org-1"))
        self.assertFalse(result.get("__error__"))
        self.assertIn("暂无", result["context"])

    def test_no_argument_can_select_other_user(self):
        # tool takes no arguments at all
        import inspect

        sig = inspect.signature(srv.operation_context_read)
        self.assertEqual(len(sig.parameters), 0)

    def test_missing_credential_fails_closed(self):
        env = {k: v for k, v in os.environ.items() if k != "NANOBOT_IDENTITY_SECRET"}
        env["NANOBOT_IDENTITY_SECRET"] = SECRET
        with patch.dict(os.environ, env, clear=True), \
             patch.object(srv, "_credential_from_request", return_value=None):
            result = srv.operation_context_read()
        self.assertTrue(result.get("__error__"))

    def test_tampered_credential_fails_closed(self):
        bad = _credential() + "tampered"
        env = dict(os.environ)
        env["NANOBOT_IDENTITY_SECRET"] = SECRET
        with patch.dict(os.environ, env, clear=True), \
             patch.object(srv, "_credential_from_request", return_value=bad):
            result = srv.operation_context_read()
        self.assertTrue(result.get("__error__"))


if __name__ == "__main__":
    unittest.main()
