"""Integration tests for persistent operation-context memory (signals -> file)."""

import shutil
import tempfile
from pathlib import Path
from unittest.mock import patch

from django.conf import settings
from django.test import TestCase, override_settings

from common.models import Org, Profile, User
from leads.models import Lead

CRM_CONTEXT = Path(settings.BASE_DIR).parent / "Agent" / "crm-context"


class OperationMemoryTests(TestCase):
    def setUp(self):
        import sys

        if str(CRM_CONTEXT) not in sys.path:
            sys.path.insert(0, str(CRM_CONTEXT))
        self.root = Path(tempfile.mkdtemp())
        self.org = Org.objects.create(name="OpMem Org")
        self.user = User.objects.create_user(email="opmem@example.com", password="p")
        self.profile = Profile.objects.create(
            user=self.user, org=self.org, role="USER", is_active=True
        )

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def _with_store(self):
        return override_settings(
            AGENT_OP_CONTEXT_ENABLED=True,
            AGENT_OP_CONTEXT_STORE_ROOT=str(self.root),
            AGENT_OP_CONTEXT_HOT_N=50,
        )

    def _act(self, instance, action="UPDATE", etype="Lead"):
        from common.signals import _append_operation_context

        class A:
            pass

        a = A()
        a.action, a.entity_type = action, etype
        a.entity_id, a.entity_name = instance.id, getattr(instance, "first_name", "")
        from django.utils import timezone

        a.created_at = timezone.now()
        _append_operation_context(self.profile, self.org, a)

    def test_rename_writes_document_immediately(self):
        lead = Lead.objects.create(
            first_name="before", company_name="C", org=self.org, created_by=self.user
        )
        with self._with_store():
            lead.first_name = "3456互娱"
            self._act(lead, "UPDATE", "Lead")
            from document import read_operations

            text = read_operations(self.root, str(self.user.id), str(self.org.id))
        self.assertIn("3456互娱", text)
        self.assertIn("更新", text)
        self.assertIn("线索", text)

    def test_update_records_field_level_changes(self):
        """UPDATE entries must show WHAT changed: 名：Alice→3456互娱."""
        from common.signals import _append_operation_context, _diff_changes

        lead = Lead.objects.create(
            first_name="Alice", email="old@x.com", company_name="C", org=self.org, created_by=self.user
        )
        # Mimic what pre_save stashed before the update save.
        lead._op_context_old = {"first_name": "Alice", "email": "old@x.com", "company_name": "C"}

        with self._with_store():
            lead.first_name = "3456互娱"
            lead.email = "new@x.com"
            changes = _diff_changes(lead, lead._op_context_old)

            class A:
                pass

            a = A()
            a.action, a.entity_type = "UPDATE", "Lead"
            a.entity_id, a.entity_name = lead.id, "3456互娱"
            a.changes = changes
            from django.utils import timezone

            a.created_at = timezone.now()
            _append_operation_context(self.profile, self.org, a)
            from document import read_operations

            text = read_operations(self.root, str(self.user.id), str(self.org.id))
        self.assertIn("名/First Name：Alice→3456互娱", text)
        self.assertIn("邮箱/Email：old@x.com→new@x.com", text)

    def test_account_rename_records_name_change(self):
        """Account uses `name`, not first_name: 123公司→12306公司 must show."""
        from common.signals import _append_operation_context, _diff_changes
        from accounts.models import Account

        account = Account.objects.create(
            name="123公司", email="old@x.com", org=self.org, created_by=self.user
        )
        account._op_context_old = {
            "name": "123公司", "email": "old@x.com", "description": "", "is_active": True
        }

        with self._with_store():
            account.name = "12306公司"
            account.email = "new@x.com"
            changes = _diff_changes(account, account._op_context_old)

            class A:
                pass

            a = A()
            a.action, a.entity_type = "UPDATE", "Account"
            a.entity_id, a.entity_name = account.id, "12306公司"
            a.changes = changes
            from django.utils import timezone

            a.created_at = timezone.now()
            _append_operation_context(self.profile, self.org, a)
            from document import read_operations

            text = read_operations(self.root, str(self.user.id), str(self.org.id))
        self.assertIn("名称/Name：123公司→12306公司", text)
        self.assertIn("邮箱/Email：old@x.com→new@x.com", text)

    def test_boolean_and_name_fields(self):
        """Opportunity.name and Contact.title (职位) use model-specific labels."""
        from common.signals import _diff_changes
        from opportunity.models import Opportunity
        from contacts.models import Contact

        opp = Opportunity(name="Old Deal", stage="PROSPECTING", probability=10)
        opp._op_context_old = {"name": "Old Deal", "stage": "PROSPECTING", "probability": 10}
        opp.name = "New Deal"
        opp.probability = 30
        changes = _diff_changes(opp, opp._op_context_old)
        self.assertIn({"field": ("名称", "Name"), "old": "Old Deal", "new": "New Deal"}, changes)
        self.assertIn({"field": ("赢率", "Probability"), "old": "10", "new": "30"}, changes)

        contact = Contact(first_name="A", title="Engineer")
        contact._op_context_old = {"title": "Engineer"}
        contact.title = "Manager"
        contact.is_active = False
        contact._op_context_old["is_active"] = True
        changes = _diff_changes(contact, contact._op_context_old)
        self.assertIn({"field": ("职位", "Title"), "old": "Engineer", "new": "Manager"}, changes)
        self.assertIn({"field": ("启用", "Active"), "old": "是", "new": "否"}, changes)

    def test_equal_decimals_are_not_false_changes(self):
        """Decimal scale differences (0.00 vs 0.0000) must not be logged."""
        from decimal import Decimal
        from common.signals import _diff_changes
        from invoices.models import Estimate

        est = Estimate(title="E", tax_amount=Decimal("0.0000"), total_amount=Decimal("12186.0000"))
        est._op_context_old = {
            "title": "E",
            "tax_amount": Decimal("0.00"),
            "total_amount": Decimal("12186.00"),
        }
        changes = _diff_changes(est, est._op_context_old)
        self.assertEqual(changes, [], f"unexpected false changes: {changes}")

        # A genuine numeric change is still recorded.
        est.total_amount = Decimal("13000.00")
        changes = _diff_changes(est, est._op_context_old)
        self.assertIn(
            {"field": ("总额", "Total"), "old": "12186", "new": "13000"}, changes
        )

    def test_new_entities_are_tracked(self):
        """Estimate/Product/InvoiceTemplate/RecurringInvoice must be diffed."""
        from common.signals import _diff_changes, _TRACKED_MODELS
        from invoices.models import Estimate, Product, InvoiceTemplate, RecurringInvoice

        for model in (Estimate, Product, InvoiceTemplate, RecurringInvoice):
            self.assertIn(model.__name__, _TRACKED_MODELS)

        prod = Product(name="Widget")
        prod._op_context_old = {"name": "Gadget", "sku": ""}
        prod.name = "Widget"
        prod.sku = "W-1"
        changes = _diff_changes(prod, prod._op_context_old)
        self.assertIn({"field": ("名称", "Name"), "old": "Gadget", "new": "Widget"}, changes)

    def test_write_failure_does_not_raise(self):
        lead = Lead.objects.create(
            first_name="x", company_name="C", org=self.org, created_by=self.user
        )
        with self._with_store():
            with patch("store.append_operation", side_effect=OSError("disk full")):
                # signal helper swallows all exceptions
                self._act(lead, "UPDATE", "Lead")
        # no exception propagated
        self.assertTrue(True)

    def test_end_to_end_rename_then_tool_read_isolated(self):
        """A rename writes the document; the MCP tool reads only the caller's doc."""
        lead = Lead.objects.create(
            first_name="before", company_name="C", org=self.org, created_by=self.user
        )
        from document import read_operations

        with self._with_store():
            lead.first_name = "3456互娱"
            self._act(lead, "UPDATE", "Lead")

            document = read_operations(self.root, str(self.user.id), str(self.org.id))
        self.assertIn("3456互娱", document)

        # Simulate the MCP tool path: credential-derived uid/org reads the same doc.
        own = read_operations(self.root, str(self.user.id), str(self.org.id))
        other = read_operations(self.root, "some-other-user", str(self.org.id))
        self.assertIn("3456互娱", own)
        self.assertEqual(other, "")

    def test_disabled_writes_nothing(self):
        lead = Lead.objects.create(
            first_name="y", company_name="C", org=self.org, created_by=self.user
        )
        with override_settings(
            AGENT_OP_CONTEXT_ENABLED=False,
            AGENT_OP_CONTEXT_STORE_ROOT=str(self.root),
        ):
            self._act(lead, "UPDATE", "Lead")
        from document import read_operations

        self.assertEqual(read_operations(self.root, str(self.user.id), str(self.org.id)), "")
