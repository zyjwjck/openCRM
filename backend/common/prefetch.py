"""Bulk relation loading for the CRM list endpoints.

The list serializers nest relations (assignees, teams, tags, contacts, the
related account, ...). Serializing them row by row issued one query per
relation per row: a ten-row task page ran 715 queries, and the Python side of
the ORM - not SQL - dominated the response time. The helpers below load the
same relations in bulk, so the response stays identical while the query count
collapses.
"""

from collections import defaultdict

from django.contrib.contenttypes.models import ContentType

from common.models import Comment


def _relations(prefix=""):
    """Relations read by the entity serializer and by its nested contacts.

    `ProfileSerializer` reads `profile.user_details`, which dereferences
    `profile.user`; `TeamsSerializer` embeds the members of a team and their
    users; `ContactSerializer` embeds the same relations as the entity.
    """
    p = f"{prefix}__" if prefix else ""
    return (
        f"{p}tags",
        f"{p}assigned_to__user",
        f"{p}teams__users__user",
        f"{p}teams__created_by",
        f"{p}contacts__created_by",
        f"{p}contacts__org",
        f"{p}contacts__assigned_to__user",
        f"{p}contacts__tags",
        f"{p}contacts__teams__users__user",
        f"{p}contacts__teams__created_by",
    )


def _account_relations(prefix="account"):
    """Relations read by `AccountSerializer`, including the linked records.

    An account lists the cases, tasks and opportunities attached to it, so the
    embedded account of a case or an opportunity needs those as well.
    """
    p = f"{prefix}__"
    return (
        f"{p}tags",
        f"{p}assigned_to__user",
        f"{p}teams__users__user",
        f"{p}teams__created_by",
        f"{p}contacts__created_by",
        f"{p}contacts__org",
        f"{p}contacts__assigned_to__user",
        f"{p}contacts__tags",
        f"{p}contacts__teams__users__user",
        f"{p}contacts__teams__created_by",
        f"{p}accounts_cases",
        f"{p}accounts_tasks",
        f"{p}opportunities",
    )


def accounts_queryset(queryset):
    """Load everything `AccountSerializer` reads, in bulk."""
    return queryset.select_related("created_by", "org").prefetch_related(
        *_relations(),
        "accounts_cases",
        "accounts_tasks",
        "opportunities",
    )


def contacts_queryset(queryset):
    """Load everything `ContactSerializer` reads, in bulk."""
    return queryset.select_related("created_by", "org").prefetch_related(
        "tags",
        "assigned_to__user",
        "teams__users__user",
        "teams__created_by",
    )


def tasks_queryset(queryset):
    """Load everything `TaskSerializer` reads, in bulk."""
    return queryset.select_related("created_by").prefetch_related(*_relations())


def cases_queryset(queryset):
    """Load everything `CaseSerializer` reads, in bulk."""
    return queryset.select_related(
        "created_by",
        "org",
        "account__created_by",
        "account__org",
    ).prefetch_related(*_relations(), *_account_relations())


def opportunities_queryset(queryset):
    """Load everything `OpportunitySerializer` reads, in bulk."""
    return queryset.select_related(
        "created_by",
        "org",
        "closed_by__user",
        "account__created_by",
        "account__org",
    ).prefetch_related(
        *_relations(),
        *_account_relations(),
        "line_items__product",
    )


def leads_queryset(queryset):
    """Load everything `LeadSerializer` reads, in bulk."""
    return queryset.select_related("created_by", "org").prefetch_related(*_relations())


def teams_queryset(queryset):
    """Load everything `TeamsSerializer` reads, in bulk."""
    return queryset.select_related("created_by").prefetch_related("users__user")


def comments_cache(objects):
    """Load the comment threads of `objects` with one query per model and org.

    The comment model is generic (content type + object id), so the thread of
    every serialized row used to cost one query. The returned cache is handed
    to the serializers through `context={"comments_cache": ...}`; rows that
    are not part of it simply fall back to their own query.
    """
    groups = defaultdict(list)
    for obj in objects:
        groups[(obj.__class__, obj.org_id)].append(obj)

    cache = {}
    for (model, org_id), group in groups.items():
        content_type = ContentType.objects.get_for_model(model)
        rows = (
            Comment.objects.filter(
                content_type=content_type,
                object_id__in=[obj.id for obj in group],
                org_id=org_id,
            )
            .select_related("commented_by__user")
            .order_by("-created_at")
        )
        by_object = defaultdict(list)
        for row in rows:
            by_object[row.object_id].append(row)
        for obj in group:
            cache[(model, obj.id)] = by_object.get(obj.id, [])
    return cache


def task_comment_cache(tasks):
    """Comment cache for a page of tasks and the contacts they embed."""
    objects = []
    for task in tasks:
        objects.append(task)
        objects.extend(task.contacts.all())
    return comments_cache(objects)


def case_comment_cache(cases):
    """Comment cache for a page of cases and the records they embed."""
    objects = []
    for case in cases:
        objects.append(case)
        objects.extend(case.contacts.all())
        account = case.account
        if account is not None:
            objects.append(account)
            objects.extend(account.contacts.all())
    return comments_cache(objects)


def opportunity_comment_cache(opportunities):
    """Comment cache for a page of opportunities and the records they embed."""
    objects = []
    for opportunity in opportunities:
        objects.append(opportunity)
        objects.extend(opportunity.contacts.all())
        account = opportunity.account
        if account is not None:
            objects.append(account)
            objects.extend(account.contacts.all())
    return comments_cache(objects)
