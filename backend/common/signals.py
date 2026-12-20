"""
Django signals for automatic activity tracking across CRM entities.

This module registers post_save and post_delete signals on all major CRM models
to automatically create Activity records when entities are created, updated, or deleted.
"""

import sys
from decimal import Decimal
from pathlib import Path

from crum import get_current_request
from django.db.models.signals import m2m_changed, post_delete, post_save, pre_save
from django.dispatch import receiver

from common.models import Activity

# Persistent operation-memory writer lives in the shared Agent/crm-context pkg.
_CRM_CONTEXT_DIR = Path(__file__).resolve().parents[2] / "Agent" / "crm-context"
if str(_CRM_CONTEXT_DIR) not in sys.path:
    sys.path.insert(0, str(_CRM_CONTEXT_DIR))


# Per-model field -> (zh label, en label) maps, derived from the actual model definitions.
# Only editable scalar fields are tracked; M2M and relation objects are skipped.
# NOTE: keep these in sync when model fields change.
# Multi-valued (M2M) relations that are commonly edited in the CRM drawer.
# Their values are only known after post_save, so they are tracked through
# m2m_changed and merged into the same UPDATE operation afterwards.
_OP_CONTEXT_M2M_LABELS: dict[str, dict[str, tuple[str, str]]] = {
    "Account": {
        "contacts": ("联系人", "Contacts"), "teams": ("团队", "Teams"),
        "assigned_to": ("负责人", "Assigned To"), "tags": ("标签", "Tags"),
    },
    "Lead": {
        "contacts": ("联系人", "Contacts"), "teams": ("团队", "Teams"),
        "assigned_to": ("负责人", "Assigned To"), "tags": ("标签", "Tags"),
    },
    "Contact": {
        "teams": ("团队", "Teams"), "tags": ("标签", "Tags"),
    },
    "Opportunity": {
        "contacts": ("联系人", "Contacts"), "teams": ("团队", "Teams"),
        "assigned_to": ("负责人", "Assigned To"), "tags": ("标签", "Tags"),
    },
    "Case": {
        "contacts": ("联系人", "Contacts"), "teams": ("团队", "Teams"),
        "assigned_to": ("负责人", "Assigned To"), "tags": ("标签", "Tags"),
    },
    "Task": {
        "contacts": ("联系人", "Contacts"), "teams": ("团队", "Teams"),
        "assigned_to": ("负责人", "Assigned To"), "tags": ("标签", "Tags"),
    },
    "Invoice": {
        "assigned_to": ("负责人", "Assigned To"), "teams": ("团队", "Teams"),
    },
    "Estimate": {
        "assigned_to": ("负责人", "Assigned To"), "teams": ("团队", "Teams"),
    },
    "RecurringInvoice": {
        "assigned_to": ("负责人", "Assigned To"), "teams": ("团队", "Teams"),
    },
}

_OP_CONTEXT_FIELD_LABELS: dict[str, dict[str, tuple[str, str]]] = {
    "Account": {
        "name": ("名称", "Name"), "email": ("邮箱", "Email"), "phone": ("电话", "Phone"),
        "website": ("网站", "Website"), "industry": ("行业", "Industry"),
        "number_of_employees": ("员工数", "Employees"), "annual_revenue": ("年营收", "Revenue"),
        "currency": ("币种", "Currency"), "address_line": ("地址", "Address"),
        "city": ("城市", "City"), "state": ("省/州", "State"), "postcode": ("邮编", "Postal Code"),
        "country": ("国家", "Country"), "description": ("备注", "Description"), "is_active": ("启用", "Active"),
    },
    "Lead": {
        "title": ("标题", "Title"), "salutation": ("称谓", "Salutation"),
        "first_name": ("名", "First Name"), "last_name": ("姓", "Last Name"),
        "email": ("邮箱", "Email"), "phone": ("电话", "Phone"), "job_title": ("职位", "Job Title"),
        "website": ("网站", "Website"), "linkedin_url": ("LinkedIn", "LinkedIn"),
        "status": ("状态", "Status"), "source": ("来源", "Source"), "industry": ("行业", "Industry"),
        "rating": ("评级", "Rating"), "opportunity_amount": ("预计金额", "Opportunity Amount"),
        "currency": ("币种", "Currency"), "probability": ("赢率", "Probability"),
        "close_date": ("预计成交日", "Expected Close"), "address_line": ("地址", "Address"),
        "city": ("城市", "City"), "state": ("省/州", "State"), "postcode": ("邮编", "Postal Code"),
        "country": ("国家", "Country"), "last_contacted": ("最近联系", "Last Contacted"),
        "next_follow_up": ("下次跟进", "Next Follow-up"), "description": ("备注", "Description"),
        "company_name": ("公司", "Company"), "is_active": ("启用", "Active"),
        "kanban_order": ("看板顺序", "Kanban Order"),
    },
    "Contact": {
        "first_name": ("名", "First Name"), "last_name": ("姓", "Last Name"),
        "email": ("邮箱", "Email"), "phone": ("电话", "Phone"),
        "organization": ("公司", "Organization"), "title": ("职位", "Title"),
        "department": ("部门", "Department"), "do_not_call": ("禁止致电", "Do Not Call"),
        "linkedin_url": ("LinkedIn", "LinkedIn"), "address_line": ("地址", "Address"),
        "city": ("城市", "City"), "state": ("省/州", "State"), "postcode": ("邮编", "Postal Code"),
        "country": ("国家", "Country"), "description": ("备注", "Description"), "is_active": ("启用", "Active"),
    },
    "Opportunity": {
        "name": ("名称", "Name"), "stage": ("阶段", "Stage"), "opportunity_type": ("类型", "Type"),
        "currency": ("币种", "Currency"), "amount": ("金额", "Amount"),
        "amount_source": ("金额来源", "Amount Source"), "probability": ("赢率", "Probability"),
        "closed_on": ("预计成交日", "Expected Close"), "lead_source": ("线索来源", "Lead Source"),
        "description": ("备注", "Description"), "is_active": ("启用", "Active"),
    },
    "Case": {
        "name": ("名称", "Name"), "status": ("状态", "Status"), "priority": ("优先级", "Priority"),
        "case_type": ("类型", "Type"), "closed_on": ("关闭日期", "Closed On"),
        "description": ("备注", "Description"), "is_active": ("启用", "Active"),
        "first_response_at": ("首次响应", "First Response"), "resolved_at": ("解决时间", "Resolved At"),
        "sla_first_response_hours": ("首次响应SLA(小时)", "First Response SLA (hrs)"),
        "sla_resolution_hours": ("解决SLA(小时)", "Resolution SLA (hrs)"),
        "kanban_order": ("看板顺序", "Kanban Order"),
    },
    "Task": {
        "title": ("标题", "Title"), "status": ("状态", "Status"), "priority": ("优先级", "Priority"),
        "due_date": ("截止日期", "Due Date"), "description": ("备注", "Description"),
        "kanban_order": ("看板顺序", "Kanban Order"),
    },
    "Invoice": {
        "invoice_title": ("标题", "Title"), "invoice_number": ("发票号", "Invoice No."),
        "status": ("状态", "Status"), "client_name": ("客户名称", "Client Name"),
        "notes": ("备注", "Notes"), "terms": ("条款", "Terms"), "details": ("明细", "Details"),
        "billing_period": ("账单周期", "Billing Period"), "po_number": ("PO号", "PO Number"),
        "is_email_sent": ("邮件已发送", "Email Sent"),
        "public_token": ("门户令牌", "Portal Token"),
        "client_email": ("客户邮箱", "Client Email"), "client_phone": ("客户电话", "Client Phone"),
        "billing_address_line": ("开票地址", "Billing Address"), "billing_city": ("开票城市", "Billing City"),
        "billing_state": ("开票省/州", "Billing State"), "billing_postcode": ("开票邮编", "Billing Postal Code"),
        "billing_country": ("开票国家", "Billing Country"),
        "client_address_line": ("客户地址", "Client Address"), "client_city": ("客户城市", "Client City"),
        "client_state": ("客户省/州", "Client State"), "client_postcode": ("客户邮编", "Client Postal Code"),
        "client_country": ("客户国家", "Client Country"),
        "subtotal": ("小计", "Subtotal"), "discount_type": ("折扣类型", "Discount Type"),
        "discount_value": ("折扣值", "Discount Value"), "discount_amount": ("折扣额", "Discount Amount"),
        "tax_rate": ("税率", "Tax Rate"), "tax_amount": ("税额", "Tax Amount"),
        "shipping_amount": ("运费", "Shipping"), "total_amount": ("总额", "Total"),
        "currency": ("币种", "Currency"), "amount_paid": ("已付金额", "Amount Paid"),
        "amount_due": ("待付金额", "Amount Due"), "issue_date": ("开票日期", "Issue Date"),
        "due_date": ("到期日", "Due Date"), "payment_terms": ("付款条件", "Payment Terms"),
        "sent_at": ("发送时间", "Sent At"), "viewed_at": ("查看时间", "Viewed At"),
        "paid_at": ("支付时间", "Paid At"), "cancelled_at": ("取消时间", "Cancelled At"),
        "reminder_enabled": ("提醒开关", "Reminder Enabled"),
        "reminder_days_before": ("提前提醒天数", "Reminder Days Before"),
        "reminder_days_after": ("逾期提醒天数", "Reminder Days After"),
        "reminder_frequency": ("提醒频率", "Reminder Frequency"),
        "last_reminder_sent": ("上次提醒时间", "Last Reminder Sent"),
        "reminder_count": ("提醒次数", "Reminder Count"),
        "public_link_enabled": ("客户门户链接", "Portal Link"),
    },
    "Estimate": {
        # NOTE: Estimate has client_address_* fields (not billing_*, which belong
        # to Invoice). Keep in sync with invoices.models.Estimate field names.
        "estimate_number": ("报价单号", "Estimate No."), "title": ("标题", "Title"),
        "status": ("状态", "Status"), "client_name": ("客户名称", "Client Name"),
        "client_email": ("客户邮箱", "Client Email"), "client_phone": ("客户电话", "Client Phone"),
        "client_address_line": ("客户地址", "Client Address"), "client_city": ("客户城市", "Client City"),
        "client_state": ("客户省/州", "Client State"), "client_postcode": ("客户邮编", "Client Postal Code"),
        "client_country": ("客户国家", "Client Country"),
        "subtotal": ("小计", "Subtotal"), "discount_type": ("折扣类型", "Discount Type"),
        "discount_value": ("折扣值", "Discount Value"), "discount_amount": ("折扣额", "Discount Amount"),
        "tax_rate": ("税率", "Tax Rate"), "tax_amount": ("税额", "Tax Amount"),
        "total_amount": ("总额", "Total"), "currency": ("币种", "Currency"),
        "issue_date": ("开票日期", "Issue Date"), "expiry_date": ("有效期至", "Expiry Date"),
        "sent_at": ("发送时间", "Sent At"), "viewed_at": ("查看时间", "Viewed At"),
        "accepted_at": ("接受时间", "Accepted At"), "declined_at": ("拒绝时间", "Declined At"),
        "public_link_enabled": ("客户门户链接", "Portal Link"),
        "notes": ("备注", "Notes"), "terms": ("条款", "Terms"),
    },
    "RecurringInvoice": {
        "title": ("标题", "Title"), "is_active": ("启用", "Active"),
        "client_name": ("客户名称", "Client Name"), "client_email": ("客户邮箱", "Client Email"),
        "frequency": ("频率", "Frequency"), "custom_days": ("自定义天数", "Custom Days"),
        "start_date": ("开始日期", "Start Date"), "end_date": ("结束日期", "End Date"),
        "next_generation_date": ("下次生成日期", "Next Generation Date"),
        "payment_terms": ("付款条件", "Payment Terms"), "auto_send": ("自动发送", "Auto Send"),
        "currency": ("币种", "Currency"), "subtotal": ("小计", "Subtotal"),
        "discount_type": ("折扣类型", "Discount Type"), "discount_value": ("折扣值", "Discount Value"),
        "tax_rate": ("税率", "Tax Rate"), "total_amount": ("总额", "Total"),
        "notes": ("备注", "Notes"), "terms": ("条款", "Terms"),
    },
    "Product": {
        "name": ("名称", "Name"), "description": ("描述", "Description"), "sku": ("SKU", "SKU"),
        "price": ("价格", "Price"), "standard_cost": ("标准成本", "Standard Cost"),
        "currency": ("币种", "Currency"), "cost_currency": ("成本币种", "Cost Currency"),
        "category": ("分类", "Category"), "is_active": ("启用", "Active"),
    },
    "InvoiceTemplate": {
        "name": ("模板名称", "Template Name"), "primary_color": ("主色", "Primary Color"),
        "secondary_color": ("辅色", "Secondary Color"), "template_html": ("自定义HTML", "Custom HTML"),
        "template_css": ("自定义CSS", "Custom CSS"), "default_notes": ("默认备注", "Default Notes"),
        "default_terms": ("默认条款", "Default Terms"), "footer_text": ("页脚", "Footer Text"),
        "is_default": ("默认模板", "Default Template"),
    },
}
_TRACKED_MODELS = set(_OP_CONTEXT_FIELD_LABELS)


def _norm(value) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "是" if value else "否"
    # Decimal values that are numerically equal but differ in scale
    # (e.g. 0.00 vs 0.0000, 12186.00 vs 12186.0000) must not appear as a
    # change. Serializers re-quantize monetary fields on save, so the stashed
    # old value and the freshly saved instance can carry different scales.
    if isinstance(value, Decimal):
        normalized = value.normalize()
        # Avoid scientific notation (e.g. 1E+2) for readable log output.
        return format(normalized, "f")
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _field_labels(instance) -> dict[str, tuple[str, str]]:
    return _OP_CONTEXT_FIELD_LABELS.get(type(instance).__name__, {})


def _diff_changes(instance, old: dict) -> list[dict]:
    """Compare the stashed old values against the saved instance.

    Returns a list of {"field": (zh_label, en_label), "old": ..., "new": ...}
    for tracked fields whose normalized value actually changed.
    """
    changes: list[dict] = []
    for field, label in _field_labels(instance).items():
        if field not in old:
            continue
        if not hasattr(instance, field):
            continue
        try:
            new_v = getattr(instance, field, None)
        except Exception:
            continue
        old_v = old.get(field)
        n0, n1 = _norm(old_v), _norm(new_v)
        if n0 != n1 and (n0 or n1):
            changes.append({"field": label, "old": n0, "new": n1})
    return changes


@receiver(pre_save)
def _stash_op_context_old(sender, instance, **kwargs):
    """Before an UPDATE save, stash the current DB values for tracked fields."""
    if sender.__name__ not in _TRACKED_MODELS:
        return
    pk = getattr(instance, "pk", None)
    if not pk:
        return
    try:
        old = sender.objects.filter(pk=pk).first()
    except Exception:
        return
    if old is None:
        return
    stash: dict = {}
    for field in _OP_CONTEXT_FIELD_LABELS.get(sender.__name__, {}):
        if hasattr(instance, field) and hasattr(old, field):
            stash[field] = getattr(old, field, None)
    # Snapshot tracked M2M relations as display names. post_save runs before
    # the views' clear()/add() calls, so the NEW values are captured later by
    # the m2m_changed receiver; here we keep the OLD values for the diff.
    m2m_stash: dict = {}
    for field in _OP_CONTEXT_M2M_LABELS.get(sender.__name__, {}):
        manager = getattr(old, field, None)
        if manager is not None and hasattr(manager, "all"):
            m2m_stash[field] = [_m2m_display_name(x) for x in manager.all()]
    instance._op_context_old_m2m = m2m_stash
    instance._op_context_old = stash


def _m2m_display_name(obj) -> str:
    """Human-readable label for a related object shown in the operation log."""
    for attr in ("name", "title", "email"):
        value = getattr(obj, attr, None)
        if value:
            return str(value)
    first = getattr(obj, "first_name", None)
    last = getattr(obj, "last_name", None)
    if first or last:
        return f"{first or ''} {last or ''}".strip()
    user = getattr(obj, "user", None)
    if user is not None:
        email = getattr(user, "email", None)
        if email:
            return str(email)
    return str(getattr(obj, "pk", obj))


def _append_operation_context(profile, org, activity, *, amend: bool = False):
    """Mirror an Activity into the user/org document (best effort, never raises).

    ``amend=True`` merges changes into the existing operation line (used by
    m2m_changed, which runs after post_save already emitted the line).
    """
    try:
        from config import load_config
        from store import amend_operation, append_operation

        cfg = load_config()
        if not cfg.enabled:
            return
        # Use User.id (not Profile.id): the signed WebUI credential's `uid`
        # is User.id, so the agent reads store/{user_id}/{org_id}/operations.md.
        uid = str(getattr(getattr(profile, "user", None), "id", None) or getattr(profile, "user_id", "") or "")
        oid = str(getattr(org, "id", "") or "")
        if not uid or not oid:
            return
        entry = {
            "action": activity.action,
            "entity_type": activity.entity_type,
            "entity_id": str(activity.entity_id),
            "entity_name": activity.entity_name or "",
            "changes": list(getattr(activity, "changes", None) or []),
            "created_at": activity.created_at,
        }
        # M2M changes are merged into the already-emitted post_save line, so
        # amend it in place instead of writing a duplicate operation.
        if amend and amend_operation(
            cfg.store_root, uid, oid, str(activity.entity_id), entry["changes"]
        ):
            return
        append_operation(cfg.store_root, uid, oid, entry)
    except Exception:
        # Operation memory is an enhancement; never affect the CRM write.
        pass


def get_entity_name(instance):
    """Get a display name for an entity instance"""
    # Try common name attributes
    if hasattr(instance, "name") and instance.name:
        return str(instance.name)
    if hasattr(instance, "title") and instance.title:
        return str(instance.title)
    if hasattr(instance, "first_name"):
        name = f"{instance.first_name or ''} {instance.last_name or ''}".strip()
        if name:
            return name
    if hasattr(instance, "email") and instance.email:
        return str(instance.email)
    if hasattr(instance, "subject") and instance.subject:
        return str(instance.subject)
    # Fallback to string representation
    return str(instance)[:100]


def create_activity(instance, action, entity_type):
    """Create an activity record for a model instance"""
    request = get_current_request()

    # Skip if no request context (e.g., management commands)
    if not request:
        return

    # Get profile from request
    profile = getattr(request, "profile", None)
    if not profile:
        return

    # Get org from instance or profile
    org = getattr(instance, "org", None)
    if not org:
        org = getattr(profile, "org", None)
    if not org:
        return

    # Field-level changes for updates (old values were stashed by pre_save).
    changes: list[dict] = []
    if action == "UPDATE":
        changes = _diff_changes(instance, getattr(instance, "_op_context_old", {}) or {})

    # Create activity record
    activity = Activity.objects.create(
        user=profile,
        action=action,
        entity_type=entity_type,
        entity_id=instance.id,
        entity_name=get_entity_name(instance),
        org=org,
        changes=changes,
    )
    _append_operation_context(profile, org, activity)


@receiver(m2m_changed)
def _track_m2m_op_context(sender, instance, action, reverse, model, pk_set, **kwargs):
    """Record M2M relation changes into the UPDATE operation of `instance`.

    The views write M2M relations with clear()/add() *after* post_save already
    emitted the operation, so scalar diffs (post_save) cannot see them. This
    receiver recomputes the full tracked M2M state on every post event and
    merges the diff into the activity created earlier in the same request.
    """
    if action not in ("post_add", "post_remove", "post_clear") or reverse:
        return
    labels = _OP_CONTEXT_M2M_LABELS.get(type(instance).__name__, {})
    if not labels:
        return
    # Resolve which field of `instance` this through-model belongs to.
    field_name = None
    for fname in labels:
        descriptor = getattr(type(instance), fname, None)
        if descriptor is not None and getattr(descriptor, "through", None) is sender:
            field_name = fname
            break
    if field_name is None:
        return
    old_map = getattr(instance, "_op_context_old_m2m", None)
    if old_map is None or field_name not in old_map:
        return
    request = get_current_request()
    if not request or not getattr(request, "profile", None):
        return
    profile = request.profile
    old_names = old_map[field_name] or []
    new_names = [_m2m_display_name(x) for x in getattr(instance, field_name).all()]
    label = labels[field_name]
    # Views often write M2M as clear() followed by add(): each step emits its
    # own m2m_changed event. Always evaluate the FINAL state against the stashed
    # old values: when the relation ends up unchanged (e.g. clear() then
    # re-add of the same members), a transient "X → (empty)" change recorded by
    # the post_clear event must be reverted, not kept.
    if old_names == new_names:
        activity = (
            Activity.objects.filter(
                user=profile,
                entity_type=type(instance).__name__,
                entity_id=instance.id,
                action="UPDATE",
            )
            .order_by("-created_at")
            .first()
        )
        if activity is not None:
            changes = list(activity.changes or [])
            cleaned = [c for c in changes if c.get("field") != label]
            if len(cleaned) != len(changes):
                activity.changes = cleaned
                activity.save(update_fields=["changes"])
                _append_operation_context(
                    profile,
                    getattr(activity, "org", None) or getattr(profile, "org", None),
                    activity,
                    amend=True,
                )
        return
    change = {"field": label, "old": ", ".join(old_names), "new": ", ".join(new_names)}
    # Merge into the Activity created by post_save for this request/instance.
    activity = (
        Activity.objects.filter(
            user=profile,
            entity_type=type(instance).__name__,
            entity_id=instance.id,
            action="UPDATE",
        )
        .order_by("-created_at")
        .first()
    )
    if activity is None:
        return
    changes = list(activity.changes or [])
    changes = [c for c in changes if c.get("field") != label]
    changes.append(change)
    activity.changes = changes
    activity.save(update_fields=["changes"])
    _append_operation_context(
        profile, getattr(activity, "org", None) or getattr(profile, "org", None), activity, amend=True
    )


# Account signals
@receiver(post_save, sender="accounts.Account")
def account_post_save(sender, instance, created, **kwargs):
    action = "CREATE" if created else "UPDATE"
    create_activity(instance, action, "Account")


@receiver(post_delete, sender="accounts.Account")
def account_post_delete(sender, instance, **kwargs):
    create_activity(instance, "DELETE", "Account")


# Lead signals
@receiver(post_save, sender="leads.Lead")
def lead_post_save(sender, instance, created, **kwargs):
    action = "CREATE" if created else "UPDATE"
    create_activity(instance, action, "Lead")


@receiver(post_delete, sender="leads.Lead")
def lead_post_delete(sender, instance, **kwargs):
    create_activity(instance, "DELETE", "Lead")


# Contact signals
@receiver(post_save, sender="contacts.Contact")
def contact_post_save(sender, instance, created, **kwargs):
    action = "CREATE" if created else "UPDATE"
    create_activity(instance, action, "Contact")


@receiver(post_delete, sender="contacts.Contact")
def contact_post_delete(sender, instance, **kwargs):
    create_activity(instance, "DELETE", "Contact")


# Opportunity signals
@receiver(post_save, sender="opportunity.Opportunity")
def opportunity_post_save(sender, instance, created, **kwargs):
    action = "CREATE" if created else "UPDATE"
    create_activity(instance, action, "Opportunity")


@receiver(post_delete, sender="opportunity.Opportunity")
def opportunity_post_delete(sender, instance, **kwargs):
    create_activity(instance, "DELETE", "Opportunity")


# Case signals
@receiver(post_save, sender="cases.Case")
def case_post_save(sender, instance, created, **kwargs):
    action = "CREATE" if created else "UPDATE"
    create_activity(instance, action, "Case")


@receiver(post_delete, sender="cases.Case")
def case_post_delete(sender, instance, **kwargs):
    create_activity(instance, "DELETE", "Case")


# Task signals
@receiver(post_save, sender="tasks.Task")
def task_post_save(sender, instance, created, **kwargs):
    action = "CREATE" if created else "UPDATE"
    create_activity(instance, action, "Task")


@receiver(post_delete, sender="tasks.Task")
def task_post_delete(sender, instance, **kwargs):
    create_activity(instance, "DELETE", "Task")


# Invoice signals
@receiver(post_save, sender="invoices.Invoice")
def invoice_post_save(sender, instance, created, **kwargs):
    action = "CREATE" if created else "UPDATE"
    create_activity(instance, action, "Invoice")


@receiver(post_delete, sender="invoices.Invoice")
def invoice_post_delete(sender, instance, **kwargs):
    create_activity(instance, "DELETE", "Invoice")


# Estimate signals
@receiver(post_save, sender="invoices.Estimate")
def estimate_post_save(sender, instance, created, **kwargs):
    action = "CREATE" if created else "UPDATE"
    create_activity(instance, action, "Estimate")


@receiver(post_delete, sender="invoices.Estimate")
def estimate_post_delete(sender, instance, **kwargs):
    create_activity(instance, "DELETE", "Estimate")


# Product signals
@receiver(post_save, sender="invoices.Product")
def product_post_save(sender, instance, created, **kwargs):
    action = "CREATE" if created else "UPDATE"
    create_activity(instance, action, "Product")


@receiver(post_delete, sender="invoices.Product")
def product_post_delete(sender, instance, **kwargs):
    create_activity(instance, "DELETE", "Product")


# Invoice Template signals
@receiver(post_save, sender="invoices.InvoiceTemplate")
def invoice_template_post_save(sender, instance, created, **kwargs):
    action = "CREATE" if created else "UPDATE"
    create_activity(instance, action, "InvoiceTemplate")


@receiver(post_delete, sender="invoices.InvoiceTemplate")
def invoice_template_post_delete(sender, instance, **kwargs):
    create_activity(instance, "DELETE", "InvoiceTemplate")


# Recurring Invoice signals
@receiver(post_save, sender="invoices.RecurringInvoice")
def recurring_invoice_post_save(sender, instance, created, **kwargs):
    action = "CREATE" if created else "UPDATE"
    create_activity(instance, action, "RecurringInvoice")


@receiver(post_delete, sender="invoices.RecurringInvoice")
def recurring_invoice_post_delete(sender, instance, **kwargs):
    create_activity(instance, "DELETE", "RecurringInvoice")
