"""Lightweight option source for the CRM list pages.

The list pages used to request the complete account, contact, opportunity,
case and lead records just to fill their dropdowns. Those payloads cost
seconds and carried far more than the identifiers and labels that were read.
This endpoint returns the option fields only, with the same visibility rules
as the list endpoints it replaces.
"""

from django.db.models import Q
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Account
from cases.models import Case
from common.permissions import HasOrgContext
from contacts.models import Contact
from leads.models import Lead
from opportunity.models import Opportunity


ENTITIES = ("accounts", "contacts", "opportunities", "cases", "leads")


class OptionsView(APIView):
    """Dropdown options for the CRM list pages."""

    permission_classes = (IsAuthenticated, HasOrgContext)

    # -- names ------------------------------------------------------------

    @staticmethod
    def _contact_name(contact):
        if contact.first_name:
            return f"{contact.first_name} {contact.last_name or ''}".strip()
        return contact.email or "Unknown"

    @staticmethod
    def _lead_name(lead):
        if lead.first_name or lead.last_name:
            return f"{lead.first_name or ''} {lead.last_name or ''}".strip()
        return lead.title or "Lead"

    # -- entities ---------------------------------------------------------
    #
    # Each entity keeps the visibility rule of the list endpoint it replaces,
    # so the dropdowns offer exactly the records the member may work with.

    def _accounts(self, request):
        profile = request.profile
        queryset = Account.objects.filter(org=profile.org, is_active=True)
        is_admin = profile.role == "ADMIN" or profile.is_admin
        if not is_admin:
            queryset = queryset.filter(assigned_to=profile)
        return [
            {"id": str(account.id), "name": account.name}
            for account in queryset.order_by("-id")
        ]

    def _contacts(self, request):
        profile = request.profile
        queryset = Contact.objects.filter(org=profile.org)
        is_admin = profile.role == "ADMIN" or profile.is_admin
        if not is_admin:
            queryset = queryset.filter(
                Q(assigned_to__in=[profile]) | Q(created_by=profile.user)
            ).distinct()
        return [
            {
                "id": str(contact.id),
                "name": self._contact_name(contact),
                "first_name": contact.first_name,
                "last_name": contact.last_name,
                "email": contact.email,
            }
            for contact in queryset.order_by("-id")
        ]

    def _opportunities(self, request):
        profile = request.profile
        queryset = Opportunity.objects.filter(org=profile.org)
        is_admin = profile.role == "ADMIN" or request.user.is_superuser
        if not is_admin:
            queryset = queryset.filter(
                Q(created_by=profile.user) | Q(assigned_to=profile)
            ).distinct()
        return [
            {"id": str(opportunity.id), "name": opportunity.name}
            for opportunity in queryset.order_by("-id")
        ]

    def _cases(self, request):
        profile = request.profile
        queryset = Case.objects.filter(org=profile.org)
        is_admin = profile.role == "ADMIN" or profile.is_admin
        if not is_admin:
            queryset = queryset.filter(
                Q(created_by=profile.user) | Q(assigned_to=profile)
            ).distinct()
        return [
            {"id": str(case.id), "name": case.name} for case in queryset.order_by("-id")
        ]

    def _leads(self, request):
        profile = request.profile
        queryset = Lead.objects.filter(org=profile.org).exclude(status="converted")
        is_admin = profile.role == "ADMIN" or request.user.is_superuser
        if not is_admin:
            queryset = queryset.filter(assigned_to=profile)
        return [
            {
                "id": str(lead.id),
                "name": self._lead_name(lead),
                "first_name": lead.first_name,
                "last_name": lead.last_name,
                "title": lead.title,
            }
            for lead in queryset.order_by("-id")
        ]

    @extend_schema(
        tags=["Common"],
        operation_id="options_list",
        parameters=[
            OpenApiParameter(
                name="entities",
                type=str,
                description=(
                    "Comma separated list of entities to return. Supported: "
                    + ", ".join(ENTITIES)
                    + ". Defaults to all of them."
                ),
            )
        ],
        responses={
            200: inline_serializer(
                name="OptionsResponse",
                fields={
                    entity: serializers.ListField(child=serializers.DictField())
                    for entity in ENTITIES
                },
            )
        },
    )
    def get(self, request, *args, **kwargs):
        """Return the dropdown options of the requested entities."""
        requested = request.query_params.get("entities", "")
        wanted = {name.strip() for name in requested.split(",") if name.strip()}
        if not wanted:
            wanted = set(ENTITIES)

        builders = {
            "accounts": self._accounts,
            "contacts": self._contacts,
            "opportunities": self._opportunities,
            "cases": self._cases,
            "leads": self._leads,
        }

        payload = {}
        for entity in ENTITIES:
            if entity in wanted:
                payload[entity] = builders[entity](request)
        return Response(payload)
