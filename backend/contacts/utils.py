"""Helpers shared between the contacts and accounts write paths."""


def sync_contact_account_fks(account, previous_ids, contact_ids):
    """Keep `Contact.account` in sync with an Account's M2M contact list.

    `previous_ids` must be captured *before* the M2M field is cleared, since
    the removed contacts are no longer discoverable afterwards.  For each id:

    - newly added contacts adopt this account as their FK;
    - removed contacts clear their FK, but only when the FK pointed to this
      account (a contact may still belong to another account through a
      different M2M association).

    This mirrors the read-time precedence (FK first, then M2M) so the contact
    list and drawer stay consistent after an Account edit.
    """
    before = {str(cid) for cid in (previous_ids or []) if cid}
    after = {str(cid) for cid in (contact_ids or []) if cid}

    from contacts.models import Contact

    for cid in after - before:
        Contact.objects.filter(id=cid).update(account=account)

    for cid in before - after:
        Contact.objects.filter(id=cid, account=account).update(account=None)