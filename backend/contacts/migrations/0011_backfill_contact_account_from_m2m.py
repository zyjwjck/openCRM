"""Backfill Contact.account from the historical Account<->Contact M2M links."""

from django.db import migrations
from django.db.models import Count


def backfill_contact_account_from_m2m(apps, schema_editor):
    """Give every contact a single FK account when history allows it.

    Contacts linked to an account only through the old M2M field
    (`account.contacts`) used to be invisible to the FK-aware UI.  Fill the FK
    only where it is unambiguous: the contact has no FK yet and belongs to
    exactly one account.  Contacts with several historical accounts stay
    untouched — guessing would silently misattribute them.
    """
    Contact = apps.get_model("contacts", "Contact")
    Account = apps.get_model("accounts", "Account")

    single_links = set(
        Account.objects.values("contacts")
        .annotate(account_count=Count("contacts"))
        .filter(account_count=1)
        .values_list("contacts", flat=True)
    )

    for contact_id in single_links:
        contact = Contact.objects.filter(account__isnull=True, id=contact_id).first()
        if contact:
            contact.account_id = (
                Account.objects.filter(contacts=contact).values_list("id", flat=True).first()
            )
            contact.save(update_fields=["account_id"])


def reverse_noop(apps, schema_editor):
    """Do not undo the backfill — data migration, not schema change."""
    pass


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0006_add_enterprise_constraints"),
        ("contacts", "0010_add_enterprise_constraints"),
    ]

    operations = [
        migrations.RunPython(
            backfill_contact_account_from_m2m,
            reverse_noop,
            elidable=True,
        ),
    ]