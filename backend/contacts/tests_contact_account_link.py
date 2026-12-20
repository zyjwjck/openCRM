"""Regression tests for the Contact.account FK ↔ Account.contacts M2M sync."""

from django.test import TestCase

from accounts.models import Account
from common.models import Org
from contacts.models import Contact
from contacts.utils import sync_contact_account_fks


class ContactAccountSyncTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = Org.objects.create(name="Contact Account Sync Org")
        cls.account_a = Account.objects.create(name="Account A", org=cls.org)
        cls.account_b = Account.objects.create(name="Account B", org=cls.org)

        cls.contact = Contact.objects.create(
            first_name="Sync", last_name="Contact", org=cls.org
        )
        cls.account_a.contacts.add(cls.contact)

    def test_new_contact_adopts_account(self):
        fresh = Contact.objects.create(first_name="Fresh", last_name="Contact", org=self.org)
        sync_contact_account_fks(self.account_a, [], [fresh.id])
        fresh.refresh_from_db()
        self.assertEqual(fresh.account_id, self.account_a.id)

    def test_removed_contact_clears_only_own_fk(self):
        self.contact.account = self.account_a
        self.contact.save(update_fields=["account"])

        sync_contact_account_fks(self.account_a, [self.contact.id], [])
        self.contact.refresh_from_db()
        self.assertIsNone(self.contact.account_id)

    def test_removed_contact_keeps_other_account_fk(self):
        self.contact.account = self.account_b
        self.contact.save(update_fields=["account"])

        sync_contact_account_fks(self.account_a, [self.contact.id], [])
        self.contact.refresh_from_db()
        self.assertEqual(self.contact.account_id, self.account_b.id)
