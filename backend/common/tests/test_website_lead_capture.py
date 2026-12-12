"""Tests for the website lead capture API (AI-first, backend fallback).

Run: python manage.py test common.tests.test_website_lead_capture -v 2
"""

import os
import time
from unittest.mock import patch

from django.conf import settings
from django.test import TestCase
from rest_framework.test import APIClient

from common.models import Org, Profile, User
from common.views.agent_views import _b64encode, _sign
from leads.models import Lead

URL = "/api/agent/website-lead/"
VALID = {
    "name": "Zhang San",
    "phone": "+86 138 0000 0000",
    "email": "zhang@example.com",
    "company": "Acme Inc.",
    "message": "I want a demo of your product.",
}


def make_credential(uid, oid, *, secret=None):
    secret = secret or os.environ.get("NANOBOT_IDENTITY_SECRET") or settings.SECRET_KEY
    now = int(time.time())
    payload = {
        "uid": str(uid),
        "oid": str(oid),
        "email": "caller@example.com",
        "adm": False,
        "iat": now,
        "exp": now + 300,
        "nonce": "test",
    }
    body = _b64encode(
        __import__("json").dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    )
    return f"{body}.{_sign(body, secret)}"


class WebsiteLeadCaptureTests(TestCase):
    def setUp(self):
        self.org = Org.objects.create(name="WLC Org")
        self.other_org = Org.objects.create(name="WLC Other Org")
        self.user = User.objects.create_user(email="wlc-user@test.com", password="pass12345")
        Profile.objects.create(user=self.user, org=self.org, role="USER", is_active=True)
        self.client = APIClient()
        self.credential = make_credential(self.user.id, self.org.id)

    def _post(self, data=None, credential=None, **headers):
        payload = dict(VALID if data is None else data)
        cred = self.credential if credential is None else credential
        return self.client.post(
            URL,
            {**payload, "credential": cred},
            format="json",
            **headers,
        )

    # 3.1 unauthorized
    def test_unauthorized_rejected_no_lead(self):
        response = self._post(credential="not-a-credential")
        self.assertIn(response.status_code, (401, 403), response.content)
        self.assertEqual(Lead.objects.count(), 0)

    # 3.2 validation
    def test_missing_malformed_fields_rejected(self):
        bad = dict(VALID)
        bad["email"] = "not-an-email"
        bad["phone"] = "x"
        response = self._post(bad)
        self.assertEqual(response.status_code, 400, response.content)
        self.assertIn("email", response.json()["errors"])
        self.assertIn("phone", response.json()["errors"])
        self.assertEqual(Lead.objects.count(), 0)

    def test_org_from_credential_not_body(self):
        forged = dict(VALID)
        forged["org"] = str(self.other_org.id)
        forged["org_id"] = str(self.other_org.id)
        with patch(
            "common.views.agent_views.call_mcp_lead_create",
            side_effect=RuntimeError("mcp down"),
        ):
            response = self._post(forged)
        self.assertEqual(response.status_code, 201, response.content)
        lead = Lead.objects.get(id=response.json()["lead_id"])
        self.assertEqual(str(lead.org.id), str(self.org.id))

    # 3.3 MCP success
    def test_mcp_success_path_ai(self):
        with patch(
            "common.views.agent_views.call_mcp_lead_create",
            return_value={"id": "11111111-1111-1111-1111-111111111111"},
        ) as mcp:
            response = self._post()
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()["path"], "ai")
        self.assertEqual(
            response.json()["lead_id"], "11111111-1111-1111-1111-111111111111"
        )
        mcp.assert_called_once()
        args = mcp.call_args.args[0]
        self.assertEqual(args["source"], "website form")
        self.assertEqual(args["email"], VALID["email"])
        # AI path creates the lead via MCP (mocked) -> no direct DB row here.
        self.assertEqual(Lead.objects.count(), 0)

    # 3.4 fallback
    def test_mcp_failure_fallback_creates_one_lead_as_agent(self):
        with patch(
            "common.views.agent_views.call_mcp_lead_create",
            side_effect=RuntimeError("connection refused"),
        ):
            response = self._post()
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(response.json()["path"], "fallback")
        leads = Lead.objects.all()
        self.assertEqual(leads.count(), 1)
        lead = leads.first()
        self.assertEqual(lead.source, "website form")
        self.assertEqual(lead.email, VALID["email"])
        self.assertEqual(lead.company_name, VALID["company"])
        self.assertTrue(lead.created_by.email.endswith("@system.local"))
        self.assertFalse(lead.created_by.has_usable_password())

    # 3.5 both fail
    def test_both_paths_fail_no_partial_lead(self):
        with patch(
            "common.views.agent_views.call_mcp_lead_create",
            side_effect=RuntimeError("mcp down"),
        ), patch(
            "common.views.agent_views._create_lead_directly",
            side_effect=RuntimeError("db down"),
        ):
            response = self._post()
        self.assertEqual(response.status_code, 500, response.content)
        self.assertIn("mcp_error", response.json())
        self.assertIn("backend_error", response.json())
        self.assertEqual(Lead.objects.count(), 0)
