"""Tests for the idempotent virtual Agent user service.

Run: python manage.py test common.tests.test_agent_user -v 2
"""

from django.test import TestCase

from common.agent_user import agent_email_for_org, get_or_create_agent_user
from common.models import Org, Profile, User


class GetOrCreateAgentUserTests(TestCase):
    def setUp(self):
        self.org = Org.objects.create(name="Agent User Test Org")
        self.other_org = Org.objects.create(name="Agent User Other Org")

    def test_creates_user_and_profile(self):
        user = get_or_create_agent_user(self.org)
        self.assertIsNotNone(user.pk)
        self.assertTrue(user.email.endswith("@system.local"))
        self.assertFalse(user.has_usable_password())
        profile = Profile.objects.get(user=user, org=self.org)
        self.assertTrue(profile.is_active)
        self.assertEqual(profile.role, "ADMIN")

    def test_idempotent_same_org(self):
        first = get_or_create_agent_user(self.org)
        second = get_or_create_agent_user(self.org)
        self.assertEqual(first.id, second.id)
        self.assertEqual(User.objects.filter(email=first.email).count(), 1)
        self.assertEqual(Profile.objects.filter(user=first, org=self.org).count(), 1)

    def test_distinct_users_per_org(self):
        first = get_or_create_agent_user(self.org)
        other = get_or_create_agent_user(self.other_org)
        self.assertNotEqual(first.id, other.id)
        self.assertNotEqual(first.email, other.email)
        self.assertEqual(User.objects.filter(email__endswith="@system.local").count(), 2)

    def test_email_is_stable_for_org(self):
        self.assertEqual(agent_email_for_org(self.org), agent_email_for_org(self.org))
        self.assertNotEqual(agent_email_for_org(self.org), agent_email_for_org(self.other_org))
