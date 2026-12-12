"""Stable CRM module catalog shared by the backend and the agent gateway.

Maps a module id to its human label and REST API path prefix. This mirrors the
catalog used by the nanobot runtime context; keeping one copy here lets both
the context endpoint and the gateway validate module identifiers identically.
"""

MODULE_CATALOG: dict[str, dict[str, str]] = {
    "dashboard": {"label": "仪表盘", "label_en": "Dashboard", "api_path": "/api/dashboard/"},
    "leads": {"label": "线索", "label_en": "Leads", "api_path": "/api/leads/"},
    "contacts": {"label": "联系人", "label_en": "Contacts", "api_path": "/api/contacts/"},
    "accounts": {"label": "客户", "label_en": "Accounts", "api_path": "/api/accounts/"},
    "opportunities": {"label": "商机", "label_en": "Opportunities", "api_path": "/api/opportunities/"},
    "cases": {"label": "工单", "label_en": "Cases", "api_path": "/api/cases/"},
    "tasks": {"label": "任务", "label_en": "Tasks", "api_path": "/api/tasks/"},
    "invoices": {"label": "所有发票", "label_en": "All Invoices", "api_path": "/api/invoices/"},
    "estimates": {"label": "报价单", "label_en": "Estimates", "api_path": "/api/invoices/estimates/"},
    "products": {"label": "产品", "label_en": "Products", "api_path": "/api/invoices/products/"},
    "recurring": {"label": "循环发票", "label_en": "Recurring", "api_path": "/api/invoices/recurring/"},
    "templates": {"label": "模板", "label_en": "Templates", "api_path": "/api/invoices/templates/"},
    "reports": {"label": "报表", "label_en": "Reports", "api_path": "/api/invoices/reports/"},
    "commission": {"label": "提成", "label_en": "Commission", "api_path": "/api/commission/"},
}


def get_module(module_id: str, language: str = "zh") -> dict[str, str] | None:
    """Return a normalized module descriptor or None for unknown ids."""
    entry = MODULE_CATALOG.get(module_id)
    if entry is None:
        return None
    label = entry["label_en"] if language == "en" else entry["label"]
    return {"id": module_id, "label": label, "api_path": entry["api_path"]}
