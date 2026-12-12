"""Tests for GET /api/agent/operation-context/ and crm-context backend integration.

Run: python manage.py test common.tests.test_operation_context -v 2
"""

import os
import time
from unittest.mock import patch

from django.conf import settings
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from common.models import Activity, Org, Profile, User
from leads.models import Lead
from common.views.agent_views import _b64encode, _sign

URL = "/api/agent/operation-context/"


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


@override_settings(
    AGENT_OP_CONTEXT_ENABLED=True,
    AGENT_OP_CONTEXT_RECENT_N=3,
    AGENT_OP_CONTEXT_FIELDS=["module", "path", "selected", "recent"],
)
class OperationContextTests(TestCase):
    def setUp(self):
        self.org = Org.objects.create(name="OC Org")
        self.other_org = Org.objects.create(name="OC Other Org")
        self.user = User.objects.create_user(email="oc-user@test.com", password="pass12345")
        self.profile = Profile.objects.create(user=self.user, org=self.org, role="USER", is_active=True)
        self.other_user = User.objects.create_user(email="oc-other@test.com", password="pass12345")
        self.other_profile = Profile.objects.create(user=self.other_user, org=self.org, role="USER", is_active=True)
        self.credential = make_credential(self.user.id, self.org.id)
        self.client = APIClient()

    def _get(self, params=None, credential=None):
        p = dict(params or {})
        if credential is not None:
            p["credential"] = credential
        else:
            p["credential"] = self.credential
        return self.client.get(URL, p)

    def test_unauthorized(self):
        r = self._get(credential="garbage")
        self.assertIn(r.status_code, (401, 403), r.content)

    def test_module_and_path(self):
        r = self._get({"module": "leads", "path": "/leads/abc"})
        self.assertEqual(r.status_code, 200, r.content)
        sections = r.json()["sections"]
        self.assertEqual(sections["module"]["id"], "leads")
        self.assertEqual(sections["module"]["api_path"], "/api/leads/")
        self.assertEqual(sections["path"], "/leads/abc")

    def test_unknown_module_dropped(self):
        r = self._get({"module": "evil"})
        self.assertNotIn("module", r.json()["sections"])

    def test_selected_resolves_name_from_backend_not_client(self):
        lead = Lead.objects.create(
            first_name="张三", company_name="Acme", org=self.org, created_by=self.user
        )
        r = self._get(
            {
                "module": "leads",
                "selected_type": "lead",
                "selected_id": str(lead.id),
                "selected_name": "FORGED",
            }
        )
        sel = r.json()["sections"]["selected"]
        self.assertNotEqual(sel["name"], "FORGED")
        self.assertIn("张三", sel["name"])

    def test_cross_org_selected_not_resolved(self):
        other_org_lead = Lead.objects.create(
            first_name="外部", org=self.other_org, created_by=self.other_user
        )
        r = self._get({"selected_type": "lead", "selected_id": str(other_org_lead.id)})
        sel = r.json()["sections"]["selected"]
        self.assertEqual(sel["name"], "")

    def test_recent_activities_user_and_org_scoped_bounded_ordered(self):
        for i in range(5):
            Activity.objects.create(
                user=self.profile, org=self.org, action="UPDATE", entity_type="Lead",
                entity_id=__import__("uuid").uuid4(), entity_name=f"mine-{i}",
            )
        Activity.objects.create(
            user=self.other_profile, org=self.org, action="CREATE", entity_type="Lead",
            entity_id=__import__("uuid").uuid4(), entity_name="other-user",
        )
        Activity.objects.create(
            user=self.profile, org=self.other_org, action="CREATE", entity_type="Lead",
            entity_id=__import__("uuid").uuid4(), entity_name="other-org",
        )
        r = self._get()
        recent = r.json()["sections"]["recent"]
        self.assertEqual(len(recent), 3)
        names = {a["entity_name"] for a in recent}
        self.assertIn("mine-4", names)
        self.assertNotIn("other-user", names)
        self.assertNotIn("other-org", names)

    @override_settings(AGENT_OP_CONTEXT_FIELDS=["module"])
    def test_field_limiting(self):
        r = self._get({"module": "leads", "path": "/leads/abc"})
        sections = r.json()["sections"]
        self.assertIn("module", sections)
        self.assertNotIn("path", sections)
        self.assertNotIn("selected", sections)
        self.assertNotIn("recent", sections)

    @override_settings(AGENT_OP_CONTEXT_ENABLED=False)
    def test_disabled(self):
        r = self._get({"module": "leads"})
        self.assertEqual(r.status_code, 200, r.content)
        body = r.json()
        self.assertFalse(body["enabled"])
        self.assertEqual(body["sections"], {})

    @override_settings(AGENT_OP_CONTEXT_RECENT_N=0)
    def test_invalid_n_uses_default(self):
        from config import _coerce_n
        self.assertEqual(_coerce_n(settings.AGENT_OP_CONTEXT_RECENT_N), 5)

    def test_activity_lookup_failure_degrades(self):
        with patch(
            "activity.recent_activities", side_effect=RuntimeError("db down")
        ):
            r = self._get()
        self.assertEqual(r.status_code, 200, r.content)
        self.assertEqual(r.json()["sections"]["recent"], [])
