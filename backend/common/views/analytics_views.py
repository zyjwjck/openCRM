"""
通用图表数据查询端点 — ChatBI Tier A

GET /api/analytics/chart-data/

Tier A 边界 (见 design.md D2):
  - 单表聚合, 不支持 ManyToMany / 跨表 group_by
  - 白名单模型: opportunity / lead / account / task
  - 聚合: count / sum(field) / avg(field)
  - 时间截断: TruncDay / TruncMonth / TruncYear
"""

from datetime import timedelta

from django.db.models import Count, Sum, Avg, Q
from django.db.models.functions import TruncDay, TruncMonth, TruncYear
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Account
from leads.models import Lead
from opportunity.models import Opportunity
from tasks.models import Task

# ── Tier A 白名单 ───────────────────────────────────────────────

ALLOWED_MODELS = {
    "opportunity": Opportunity,
    "lead": Lead,
    "account": Account,
    "task": Task,
}

ALLOWED_GROUP_BY = {
    "opportunity": frozenset(
        {
            "stage",
            "opportunity_type",
            "currency",
            "lead_source",
            "date_trunc_day",
            "date_trunc_month",
            "date_trunc_year",
            "date_trunc_closed",
        }
    ),
    "lead": frozenset(
        {
            "status",
            "source",
            "industry",
            "rating",
            "currency",
            "country",
            "city",
            "date_trunc_day",
            "date_trunc_month",
            "date_trunc_year",
        }
    ),
    "account": frozenset(
        {
            "industry",
            "currency",
            "date_trunc_day",
            "date_trunc_month",
            "date_trunc_year",
        }
    ),
    "task": frozenset(
        {
            "status",
            "priority",
            "date_trunc_day",
            "date_trunc_month",
            "date_trunc_year",
        }
    ),
}

ALLOWED_AGGREGATES = {"count", "sum", "avg"}

ALLOWED_AGGREGATE_FIELDS = {
    "opportunity": frozenset({"amount", "probability"}),
    "lead": frozenset({"opportunity_amount", "probability"}),
    "account": frozenset({"employees"}),
    "task": frozenset({}),
}

# 后端预分配的 Chart.js 分类色板 (--cat-1 ~ --cat-6 的 hex 值)
CATEGORY_COLORS = [
    "#EA580C",  # --cat-1
    "#3B82F6",  # --cat-2
    "#22C55E",  # --cat-3
    "#8B5CF6",  # --cat-4
    "#EC4899",  # --cat-5
    "#14B8A6",  # --cat-6
]

# 枚举型 choice 字段 → 自动推断为 doughnut/pie 的 group_by
CHOICE_GROUP_FIELDS = {
    "opportunity": {"stage", "opportunity_type", "currency", "lead_source"},
    "lead": {"status", "source", "rating", "currency", "country"},
    "account": {"industry", "currency"},
    "task": {"status", "priority"},
}


class ChartDataQueryView(APIView):
    """通用图表数据查询端点 — 返回 Chart.js 可直接消费的 JSON"""

    permission_classes = (IsAuthenticated,)

    # ── 参数校验 ──────────────────────────────────────────────

    def _validate(self, model_name, group_by, aggregate_raw):
        errors = []
        model_ok = model_name in ALLOWED_MODELS

        if not model_ok:
            errors.append(
                f"Invalid model '{model_name or '(empty)'}'. "
                f"Allowed: {', '.join(sorted(ALLOWED_MODELS))}"
            )

        # C2 修复: 只有 model 合法时才校验 group_by, 避免 ALLOWED_GROUP_BY.get("", set()) 返回空集
        if model_ok:
            allowed_gb = ALLOWED_GROUP_BY[model_name]
            if group_by not in allowed_gb:
                errors.append(
                    f"Invalid group_by '{group_by}'. "
                    f"Allowed for {model_name}: {', '.join(sorted(allowed_gb))}"
                )

        agg_func, agg_field = self._parse_aggregate(aggregate_raw)
        if agg_func not in ALLOWED_AGGREGATES:
            errors.append(
                f"Invalid aggregate function '{agg_func}'. "
                f"Allowed: {', '.join(sorted(ALLOWED_AGGREGATES))}"
            )

        # 聚合字段校验也只在 model 合法时做
        if model_ok and agg_field:
            allowed_fields = ALLOWED_AGGREGATE_FIELDS.get(model_name, frozenset())
            if agg_field not in allowed_fields:
                errors.append(
                    f"Invalid aggregate field '{agg_field}' for model '{model_name}'. "
                    f"Allowed: {', '.join(sorted(allowed_fields)) or '(none)'}"
                )

        return errors, agg_func, agg_field

    @staticmethod
    def _parse_aggregate(raw):
        """'count' → ('count', None); 'sum:amount' → ('sum', 'amount')"""
        if ":" in raw:
            func, field = raw.split(":", 1)
            return func.strip(), field.strip()
        return raw.strip(), None

    # ── 时间范围 ──────────────────────────────────────────────

    @staticmethod
    def _apply_time_range(qs, time_range, gte=None, lte=None, date_field="created_at"):
        """
        时间范围过滤. date_field 默认 'created_at', 特殊场景 (date_trunc_closed)
        传入 'closed_on'. 避免了 C3: date_trunc_closed 时用 created_at 过滤的语义矛盾.
        """
        now = timezone.now()

        if time_range == "this_month":
            first = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
            qs = qs.filter(**{f"{date_field}__gte": first})
        elif time_range == "last_month":
            first = (now.replace(day=1) - timedelta(days=1)).replace(day=1)
            last = now.replace(day=1)
            qs = qs.filter(**{
                f"{date_field}__gte": first,
                f"{date_field}__lt": last,
            })
        elif time_range == "last_7d":
            qs = qs.filter(**{f"{date_field}__gte": now - timedelta(days=7)})
        elif time_range == "last_30d":
            qs = qs.filter(**{f"{date_field}__gte": now - timedelta(days=30)})
        elif time_range == "this_year":
            first = now.replace(month=1, day=1, hour=0, minute=0, second=0, microsecond=0)
            qs = qs.filter(**{f"{date_field}__gte": first})

        if gte:
            qs = qs.filter(**{f"{date_field}__date__gte": gte})
        if lte:
            qs = qs.filter(**{f"{date_field}__date__lte": lte})

        return qs

    # ── 图表类型推断 ──────────────────────────────────────────

    @staticmethod
    def _infer_chart_type(model_name, group_by):
        if group_by.startswith("date_trunc_"):
            return "line"
        if group_by in CHOICE_GROUP_FIELDS.get(model_name, set()):
            return "doughnut"
        return "bar"

    # ── 主查询 ────────────────────────────────────────────────

    def get(self, request):
        model_name = request.GET.get("model", "")
        group_by = request.GET.get("group_by", "")
        aggregate = request.GET.get("aggregate", "count")
        chart_type_req = request.GET.get("chart_type")
        time_range = request.GET.get("time_range", "")
        gte = request.GET.get("created_at__gte")
        lte = request.GET.get("created_at__lte")
        profile = request.profile
        owner_scope = request.GET.get("owner_scope", "all")

        # 权限强制：非管理员一律按"本人数据"执行，忽略客户端传入的 owner_scope。
        # 否则聚合接口（group_by=user 等）会暴露同机构其他成员的数据。
        is_admin = profile.role == "ADMIN" or profile.is_admin
        if not is_admin:
            owner_scope = "mine"

        errors, agg_func, agg_field = self._validate(model_name, group_by, aggregate)
        if errors:
            return Response(
                {"error": "Invalid parameters", "details": errors},
                status=400,
            )

        model = ALLOWED_MODELS[model_name]
        org = request.profile.org
        qs = model.objects.filter(org=org)

        # W2 修复: owner_scope='mine' 同时查 assigned_to OR created_by
        if owner_scope == "mine":
            profile = request.profile
            has_assigned_to = hasattr(model, "assigned_to")
            has_created_by = hasattr(model, "created_by")

            if has_assigned_to and has_created_by:
                qs = qs.filter(
                    Q(assigned_to__id__in=[profile.id]) | Q(created_by=profile.user)
                )
            elif has_assigned_to:
                qs = qs.filter(assigned_to=profile)

        # ── 时间范围 (按 date_field 区分 created_at / closed_on) ──

        # C3 + W1 修复: date_trunc_closed 时 time_range 应该过滤 closed_on
        # 而不是 created_at, 并且跳过 closed_on 为 null 的记录
        date_field = "created_at"
        if group_by == "date_trunc_closed":
            date_field = "closed_on"
            qs = qs.filter(closed_on__isnull=False)

        qs = self._apply_time_range(qs, time_range, gte, lte, date_field)

        # ── 构造 ORM 聚合 ──────────────────────────────────────

        if group_by.startswith("date_trunc_"):
            trunc_map = {
                "date_trunc_day": TruncDay,
                "date_trunc_month": TruncMonth,
                "date_trunc_year": TruncYear,
            }
            trunc_func = trunc_map[group_by]
            # date_trunc_closed 特殊处理: 用 closed_on 而非 created_at
            if group_by == "date_trunc_closed":
                qs = qs.annotate(period=TruncDay("closed_on")).values("period")
            else:
                qs = qs.annotate(period=trunc_func("created_at")).values("period")
            label_field = "period"
        else:
            qs = qs.values(group_by)
            label_field = group_by

        # 聚合
        agg_map = {"sum": Sum, "count": Count, "avg": Avg}
        agg_func_cls = agg_map[agg_func]
        if agg_field:
            qs = qs.annotate(value=agg_func_cls(agg_field))
        else:
            qs = qs.annotate(value=Count("id"))

        qs = qs.order_by(label_field)

        # ── 格式化 Chart.js ready 数据 ─────────────────────────

        rows = list(qs)
        labels = []
        values = []
        for row in rows:
            raw_label = row[label_field]
            # 日期截断返回的是 datetime 对象, 格式化成字符串
            if hasattr(raw_label, "strftime"):
                labels.append(raw_label.strftime("%Y-%m-%d") if hasattr(raw_label, "day") else str(raw_label))
            elif raw_label is None:
                labels.append("(未知)")
            else:
                labels.append(str(raw_label))
            values.append(float(row["value"] or 0))

        if agg_field and "amount" in agg_field:
            currency = "USD"  # Tier A 简化: 默认 USD, 不做模型级货币推断
        else:
            currency = None

        # 推断图表类型
        chart_type = chart_type_req or self._infer_chart_type(model_name, group_by)

        # 预分配颜色
        bg_colors = [
            CATEGORY_COLORS[i % len(CATEGORY_COLORS)] for i in range(len(labels))
        ]

        dataset_label_map = {
            ("count", None): "数量",
            ("sum", "amount"): "金额合计",
            ("sum", "opportunity_amount"): "潜在金额合计",
            ("avg", "probability"): "平均概率",
            ("avg", "amount"): "平均金额",
        }
        dataset_label = dataset_label_map.get(
            (agg_func, agg_field or None),
            f"{agg_func}({agg_field or 'id'})",
        )

        response = {
            "chart_type": chart_type,
            "data": {
                "labels": labels,
                "datasets": [
                    {
                        "label": dataset_label,
                        "data": values,
                        "backgroundColor": bg_colors,
                        "borderColor": "#FFFFFF",
                        "borderWidth": 2,
                    }
                ],
            },
            "meta": {
                "total": sum(values),
                "count": len(labels),
                "currency": currency,
                "time_range": time_range or None,
                "owner_scope": owner_scope,
            },
        }

        return Response(response)
