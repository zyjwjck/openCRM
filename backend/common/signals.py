"""
Django signals for automatic activity tracking across CRM entities.

This module registers post_save and post_delete signals on all major CRM models
to automatically create Activity records when entities are created, updated, or deleted.
"""

import sys
from pathlib import Path

from crum import get_current_request
from django.db.models.signals import post_delete, post_save, pre_save
from django.dispatch import receiver

from common.models import Activity

# Persistent operation-memory writer lives in the shared Agent/crm-context pkg.
_CRM_CONTEXT_DIR = Path(__file__).resolve().parents[2] / "Agent" / "crm-context"
if str(_CRM_CONTEXT_DIR) not in sys.path:
    sys.path.insert(0, str(_CRM_CONTEXT_DIR))


# Per-model field -> zh label maps, derived from the actual model definitions.
# Only editable scalar fields are tracked; M2M and relation objects are skipped.
# NOTE: keep these in sync when model fields change.
_OP_CONTEXT_FIELD_LABELS: dict[str, dict[str, str]] = {
    "Account": {
        "name": "名称", "email": "邮箱", "phone": "电话", "website": "网站",
        "industry": "行业", "number_of_employees": "员工数", "annual_revenue": "年营收",
        "currency": "币种", "address_line": "地址", "city": "城市", "state": "省/州",
        "postcode": "邮编", "country": "国家", "description": "备注", "is_active": "启用",
    },
    "Lead": {
        "title": "标题", "salutation": "称谓", "first_name": "名", "last_name": "姓",
        "email": "邮箱", "phone": "电话", "job_title": "职位", "website": "网站",
        "linkedin_url": "LinkedIn", "status": "状态", "source": "来源", "industry": "行业",
        "rating": "评级", "opportunity_amount": "预计金额", "currency": "币种",
        "probability": "赢率", "close_date": "预计成交日", "address_line": "地址",
        "city": "城市", "state": "省/州", "postcode": "邮编", "country": "国家",
        "last_contacted": "最近联系", "next_follow_up": "下次跟进", "description": "备注",
        "company_name": "公司", "is_active": "启用", "kanban_order": "看板顺序",
    },
    "Contact": {
        "first_name": "名", "last_name": "姓", "email": "邮箱", "phone": "电话",
        "organization": "公司", "title": "职位", "department": "部门",
        "do_not_call": "禁止致电", "linkedin_url": "LinkedIn", "address_line": "地址",
        "city": "城市", "state": "省/州", "postcode": "邮编", "country": "国家",
        "description": "备注", "is_active": "启用",
    },
    "Opportunity": {
        "name": "名称", "stage": "阶段", "opportunity_type": "类型", "currency": "币种",
        "amount": "金额", "amount_source": "金额来源", "probability": "赢率",
        "closed_on": "预计成交日", "lead_source": "线索来源", "description": "备注",
        "is_active": "启用",
    },
    "Case": {
        "name": "名称", "status": "状态", "priority": "优先级", "case_type": "类型",
        "closed_on": "关闭日期", "description": "备注", "is_active": "启用",
        "first_response_at": "首次响应", "resolved_at": "解决时间",
        "sla_first_response_hours": "首次响应SLA(小时)", "sla_resolution_hours": "解决SLA(小时)",
        "kanban_order": "看板顺序",
    },
    "Task": {
        "title": "标题", "status": "状态", "priority": "优先级", "due_date": "截止日期",
        "description": "备注", "kanban_order": "看板顺序",
    },
    "Invoice": {
        "invoice_title": "标题", "invoice_number": "发票号", "status": "状态",
        "client_name": "客户名称", "client_email": "客户邮箱", "client_phone": "客户电话",
        "billing_address_line": "开票地址", "billing_city": "开票城市", "billing_state": "开票省/州",
        "billing_postcode": "开票邮编", "billing_country": "开票国家",
        "client_address_line": "客户地址", "client_city": "客户城市", "client_state": "客户省/州",
        "client_postcode": "客户邮编", "client_country": "客户国家",
        "subtotal": "小计", "discount_type": "折扣类型", "discount_value": "折扣值",
        "discount_amount": "折扣额", "tax_rate": "税率", "tax_amount": "税额",
        "shipping_amount": "运费", "total_amount": "总额", "currency": "币种",
        "amount_paid": "已付金额", "amount_due": "待付金额", "issue_date": "开票日期",
        "due_date": "到期日", "payment_terms": "付款条件", "sent_at": "发送时间",
        "viewed_at": "查看时间", "paid_at": "支付时间", "cancelled_at": "取消时间",
        "reminder_enabled": "提醒开关", "reminder_days_before": "提前提醒天数",
        "reminder_days_after": "逾期提醒天数", "reminder_frequency": "提醒频率",
        "last_reminder_sent": "上次提醒时间", "reminder_count": "提醒次数",
        "public_link_enabled": "客户门户链接",
    },
}
_TRACKED_MODELS = set(_OP_CONTEXT_FIELD_LABELS)


def _norm(value) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "是" if value else "否"
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _field_labels(instance) -> dict[str, str]:
    return _OP_CONTEXT_FIELD_LABELS.get(type(instance).__name__, {})


def _diff_changes(instance, old: dict) -> list[dict]:
    """Compare the stashed old values against the saved instance.

    Returns a list of {"field": label, "old": ..., "new": ...} for tracked
    fields whose normalized value actually changed.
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
    instance._op_context_old = stash


def _append_operation_context(profile, org, activity):
    """Mirror an Activity into the user/org document (best effort, never raises)."""
    try:
        from config import load_config
        from store import append_operation

        cfg = load_config()
        if not cfg.enabled:
            return
        # Use User.id (not Profile.id): the signed WebUI credential's `uid`
        # is User.id, so the agent reads store/{user_id}/{org_id}/operations.md.
        uid = str(getattr(getattr(profile, "user", None), "id", None) or getattr(profile, "user_id", "") or "")
        oid = str(getattr(org, "id", "") or "")
        if not uid or not oid:
            return
        append_operation(
            cfg.store_root,
            uid,
            oid,
            {
                "action": activity.action,
                "entity_type": activity.entity_type,
                "entity_id": str(activity.entity_id),
                "entity_name": activity.entity_name or "",
                "changes": list(getattr(activity, "changes", None) or []),
                "created_at": activity.created_at,
            },
        )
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
