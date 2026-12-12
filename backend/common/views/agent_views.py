"""Endpoints supporting the embedded nanobot agent."""

import asyncio
import base64
import hashlib
import hmac
import json
import os
import secrets
import sys
import time
from datetime import timedelta
from pathlib import Path

# Make the shared crm-context package importable from the Agent directory.
_CRM_CONTEXT_DIR = Path(__file__).resolve().parents[3] / "Agent" / "crm-context"
if str(_CRM_CONTEXT_DIR) not in sys.path:
    sys.path.insert(0, str(_CRM_CONTEXT_DIR))

from django.conf import settings
from drf_spectacular.utils import extend_schema
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.authentication import JWTAuthentication

from common.agent_user import get_or_create_agent_user
from common.models import Org, Profile, User
from common.serializer import OrgAwareRefreshToken

# MCP server streamable-http endpoint (started with `--http` by start-all.bat).
MCP_URL = os.environ.get("OPENCRM_MCP_URL", "http://127.0.0.1:8101/mcp")
# Bound latency of the AI path so the demo falls back quickly when MCP is down.
MCP_LEAD_CREATE_TIMEOUT_S = 8

CREDENTIAL_TTL_S = 8 * 3600


def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")


def _b64decode(text: str) -> bytes:
    padding = "=" * (-len(text) % 4)
    return base64.urlsafe_b64decode(text + padding)


def _sign(body: str, secret: str) -> str:
    return hmac.new(secret.encode("utf-8"), body.encode("ascii"), hashlib.sha256).hexdigest()


def _decode_credential(credential, secret):
    """Verify a signed nanobot credential and return its payload, or None.

    Mirrors ``nanobot.webui.identity.decode_credential`` so credentials minted
    by either side are interchangeable. Only signature, expiry and required
    claims are checked here; authorization uses the referenced DB records.
    """
    if not isinstance(credential, str) or not secret or "." not in credential:
        return None
    body, _, supplied_sig = credential.rpartition(".")
    if not body or not supplied_sig or not hmac.compare_digest(supplied_sig, _sign(body, secret)):
        return None
    try:
        payload = json.loads(_b64decode(body))
    except (ValueError, TypeError):
        return None
    if not isinstance(payload, dict):
        return None
    now = time.time()
    exp = payload.get("exp")
    iat = payload.get("iat")
    if not isinstance(exp, (int, float)) or not isinstance(iat, (int, float)):
        return None
    if now >= exp or iat - now > 300:
        return None
    if not str(payload.get("uid") or "").strip() or not str(payload.get("oid") or "").strip():
        return None
    return payload


class NanobotCredentialView(APIView):
    """Issue a short-lived, signed credential for the nanobot WebUI.

    The CRM frontend embeds the returned credential in the nanobot iframe URL.
    nanobot verifies the signature with the shared secret so a browser cannot
    forge another user's identity or admin flag.
    """

    authentication_classes = [JWTAuthentication]
    permission_classes = [IsAuthenticated]

    @extend_schema(
        description="Signed identity credential for the embedded nanobot agent",
        responses={200: dict},
    )
    def get(self, request):
        profile = getattr(request, "profile", None)
        org = getattr(request, "org", None)
        if profile is None or org is None:
            user = request.user
            profile = Profile.objects.filter(user=user, is_active=True).order_by("created_at").first()
            if profile is None:
                return Response({"detail": "No active organization profile"}, status=403)
            org = profile.org

        # Fall back to the app secret so the endpoint works out of the box; set
        # NANOBOT_IDENTITY_SECRET in .env to isolate this credential from JWTs.
        secret = os.environ.get("NANOBOT_IDENTITY_SECRET") or settings.SECRET_KEY
        now = int(time.time())
        payload = {
            "uid": str(request.user.id),
            "oid": str(org.id),
            "email": request.user.email or "",
            "adm": bool(
                getattr(profile, "is_organization_admin", False)
                or getattr(profile, "role", "") == "ADMIN"
                or getattr(request.user, "is_superuser", False)
            ),
            "iat": now,
            "exp": now + CREDENTIAL_TTL_S,
            "nonce": secrets.token_urlsafe(8),
        }
        body = _b64encode(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        )
        credential = f"{body}.{_sign(body, secret)}"
        return Response({"credential": credential, "expires_in": CREDENTIAL_TTL_S})


class McpTokenExchangeView(APIView):
    """Exchange a verified nanobot caller credential for a short-lived, scoped JWT.

    Used by the MCP server to act as the actual CRM caller behind an embedded AI
    session instead of a shared service account. The org is taken from the
    signed credential only (never from a client header), and the caller's active
    membership in that org is verified before a token is issued.
    """

    authentication_classes = []
    permission_classes = []

    @extend_schema(
        description="Exchange a signed nanobot caller credential for a scoped CRM access token",
        request={"credential": "string"},
        responses={200: dict, 400: dict, 401: dict, 403: dict},
    )
    def post(self, request):
        credential = request.data.get("credential")
        secret = os.environ.get("NANOBOT_IDENTITY_SECRET") or settings.SECRET_KEY
        payload = _decode_credential(credential, secret)
        if payload is None:
            return Response({"detail": "Invalid or expired credential"}, status=401)

        user_id = str(payload["uid"])
        org_id = str(payload["oid"])
        try:
            user = User.objects.get(id=user_id, is_active=True)
        except (User.DoesNotExist, ValueError):
            return Response({"detail": "Caller user not found"}, status=403)
        try:
            org = Org.objects.get(id=org_id, is_active=True)
        except (Org.DoesNotExist, ValueError):
            return Response({"detail": "Caller organization not found"}, status=403)
        profile = Profile.objects.filter(user=user, org=org, is_active=True).first()
        if profile is None:
            return Response({"detail": "Caller is not an active member of the organization"}, status=403)

        token = OrgAwareRefreshToken.for_user_and_org(user, org, profile)
        # Only the short-lived access token is returned — no refresh token and
        # no password material ever leaves this endpoint.
        return Response(
            {
                "access_token": str(token.access_token),
                "user_id": str(user.id),
                "org_id": str(org.id),
            }
        )


def mint_agent_credential(user, org) -> str:
    """Mint a short-lived signed credential identifying ``user`` in ``org``.

    Uses the same secret/signature scheme as NanobotCredentialView so the MCP
    server's McpTokenExchangeView accepts it. The Agent user is an org admin,
    so the scoped token passes CRM permission checks for lead creation.
    """
    secret = os.environ.get("NANOBOT_IDENTITY_SECRET") or settings.SECRET_KEY
    now = int(time.time())
    payload = {
        "uid": str(user.id),
        "oid": str(org.id),
        "email": user.email or "",
        "adm": True,
        "iat": now,
        "exp": now + CREDENTIAL_TTL_S,
        "nonce": secrets.token_urlsafe(8),
    }
    body = _b64encode(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    )
    return f"{body}.{_sign(body, secret)}"


async def _mcp_lead_create_async(arguments: dict, credential: str) -> dict:
    """Create a lead through the MCP ``lead_create`` tool as the Agent user.

    Returns the created lead dict on success, or raises on any failure so the
    caller can fall back to direct backend creation.
    """
    from mcp import ClientSession
    from mcp.client.streamable_http import streamablehttp_client

    async with streamablehttp_client(MCP_URL) as (read, write, _):
        async with ClientSession(read, write) as session:
            await session.initialize()
            result = await session.call_tool(
                "lead_create",
                arguments=arguments,
                meta={"nanobotCredential": credential},
                read_timeout_seconds=timedelta(seconds=MCP_LEAD_CREATE_TIMEOUT_S),
            )
    if getattr(result, "isError", False):
        raise RuntimeError("MCP lead_create reported an error")
    content = result.content or []
    if not content:
        raise RuntimeError("MCP lead_create returned no content")
    text = getattr(content[0], "text", "") or ""
    data = json.loads(text)
    if not isinstance(data, dict) or data.get("__error__"):
        raise RuntimeError("MCP lead_create returned an error payload")
    if not data.get("id"):
        raise RuntimeError("MCP lead_create did not return a lead id")
    return data


def call_mcp_lead_create(arguments: dict, credential: str) -> dict:
    """Synchronous wrapper around the MCP call (Django views are sync)."""
    return asyncio.run(_mcp_lead_create_async(arguments, credential))


def _create_lead_directly(org, agent_user, fields: dict):
    """Fallback: create the lead via the existing serializer, attributed to Agent."""
    from leads.serializer import LeadCreateSerializer

    # LeadCreateSerializer reads request_obj.profile.org in __init__.
    class _Profile:
        def __init__(self, org, user):
            self.org = org
            self.user = user

    class _Request:
        def __init__(self, profile):
            self.profile = profile

    import crum

    request_obj = _Request(_Profile(org, agent_user))
    serializer = LeadCreateSerializer(data=fields, request_obj=request_obj)
    serializer.is_valid(raise_exception=True)
    # BaseModel.save() derives created_by from crum's current user; set the
    # Agent as current user so the fallback lead is attributed correctly.
    with crum.impersonate(agent_user):
        lead = serializer.save(created_by=agent_user, org=org)
    return lead


def _extract_credential(request):
    """Read the signed credential from header, body, or query params."""
    header = request.META.get("HTTP_X_NANOBOT_CREDENTIAL")
    if header:
        return header
    data = request.data if isinstance(request.data, dict) else {}
    value = data.get("credential")
    if isinstance(value, str) and value:
        return value
    query = getattr(request, "query_params", None)
    if query is not None:
        value = query.get("credential")
        if isinstance(value, str) and value:
            return value
    return None


class WebsiteLeadCaptureView(APIView):
    """Create a CRM lead from a website inquiry form.

    AI-first: tries the nanobot MCP ``lead_create`` tool with a minted Agent
    credential; on any MCP failure falls back to direct backend creation. Both
    paths attribute the lead to the virtual Agent user of the org.
    """

    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(
        description="Create a lead from a website inquiry (AI-first, backend fallback)",
        request={
            "name": "string",
            "phone": "string",
            "email": "string",
            "company": "string",
            "message": "string",
        },
        responses={201: dict, 400: dict, 401: dict, 403: dict, 500: dict},
    )
    def post(self, request):
        credential = _extract_credential(request)
        payload = _decode_credential(credential, os.environ.get("NANOBOT_IDENTITY_SECRET") or settings.SECRET_KEY)
        if payload is None:
            return Response({"detail": "Invalid or expired credential"}, status=401)

        user_id = str(payload["uid"])
        org_id = str(payload["oid"])
        try:
            user = User.objects.get(id=user_id, is_active=True)
        except (User.DoesNotExist, ValueError):
            return Response({"detail": "Caller user not found"}, status=403)
        try:
            org = Org.objects.get(id=org_id, is_active=True)
        except (Org.DoesNotExist, ValueError):
            return Response({"detail": "Caller organization not found"}, status=403)
        if not Profile.objects.filter(user=user, org=org, is_active=True).exists():
            return Response({"detail": "Caller is not an active member of the organization"}, status=403)

        data = request.data if isinstance(request.data, dict) else {}
        name = str(data.get("name") or "").strip()
        phone = str(data.get("phone") or "").strip()
        email = str(data.get("email") or "").strip()
        company = str(data.get("company") or "").strip()
        message = str(data.get("message") or "").strip()

        errors = {}
        if not name:
            errors["name"] = "This field is required"
        if not phone:
            errors["phone"] = "This field is required"
        elif not (7 <= len(phone) <= 25):
            errors["phone"] = "Enter a valid phone number (7-25 characters)"
        if not email:
            errors["email"] = "This field is required"
        elif "@" not in email or "." not in email.split("@")[-1]:
            errors["email"] = "Enter a valid email address"
        if not company:
            errors["company"] = "This field is required"
        if not message:
            errors["message"] = "This field is required"
        if errors:
            return Response({"detail": "Validation failed", "errors": errors}, status=400)

        agent_user = get_or_create_agent_user(org)
        title = f"Website form inquiry - {name}"
        lead_fields = {
            "first_name": name,
            "email": email,
            "phone": phone,
            "company_name": company,
            "title": title,
            "description": message,
            "source": "website form",
        }
        mcp_arguments = {
            "first_name": name,
            "email": email,
            "phone": phone,
            "company_name": company,
            "title": title,
            "description": message,
            "source": "website form",
        }

        # 1) AI path: MCP lead_create as the Agent user.
        try:
            created = call_mcp_lead_create(
                mcp_arguments, mint_agent_credential(agent_user, org)
            )
            return Response(
                {"status": "created", "path": "ai", "lead_id": str(created.get("id"))},
                status=201,
            )
        except Exception as mcp_error:
            # 2) Backend fallback: create directly, still attributed to Agent.
            try:
                lead = _create_lead_directly(org, agent_user, lead_fields)
            except Exception as backend_error:
                return Response(
                    {
                        "detail": "Lead creation failed",
                        "mcp_error": str(mcp_error),
                        "backend_error": str(backend_error),
                    },
                    status=500,
                )
            return Response(
                {"status": "created", "path": "fallback", "lead_id": str(lead.id)},
                status=201,
            )

# --- Agent operation context (crm-context package) -----------------------

@extend_schema(
    description="Resolve the caller's current CRM operation context (read-only)",
    responses={200: dict, 401: dict, 403: dict},
)
class OperationContextView(APIView):
    """Return a user-scoped operation-context payload for the agent gateway.

    Clients send only identifiers as query params. All names and activity text
    are resolved from the backend under the caller's identity. The feature can
    be disabled or section-limited via Django settings.
    """

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        from activity import recent_activities, resolve_entity_name
        from config import load_config
        from schema import normalize_op_context

        cfg = load_config(settings)
        if not cfg.enabled:
            return Response({"enabled": False, "sections": {}})

        credential = _extract_credential(request)
        payload = _decode_credential(
            credential, os.environ.get("NANOBOT_IDENTITY_SECRET") or settings.SECRET_KEY
        )
        if payload is None:
            return Response({"detail": "Invalid or expired credential"}, status=401)

        try:
            user = User.objects.get(id=str(payload["uid"]), is_active=True)
            org = Org.objects.get(id=str(payload["oid"]), is_active=True)
        except (User.DoesNotExist, Org.DoesNotExist, ValueError):
            return Response({"detail": "Caller not found"}, status=403)
        profile = Profile.objects.filter(user=user, org=org, is_active=True).first()
        if profile is None:
            return Response({"detail": "Caller is not an active org member"}, status=403)

        from catalog import MODULE_CATALOG, get_module

        qp = request.query_params
        ref = normalize_op_context(
            {
                "module": qp.get("module"),
                "path": qp.get("path"),
                "selected": {
                    "entity_type": qp.get("selected_type"),
                    "id": qp.get("selected_id"),
                },
            },
            set(MODULE_CATALOG),
        )

        sections: dict = {}
        language = str(qp.get("language") or "zh")
        if cfg.includes("module") and ref.module:
            module = get_module(ref.module, "en" if language == "en" else "zh")
            if module:
                sections["module"] = module
        if cfg.includes("path") and ref.path:
            sections["path"] = ref.path
        if cfg.includes("selected") and ref.has_selected:
            name = resolve_entity_name(org, ref.selected_type, ref.selected_id)
            sections["selected"] = {
                "entity_type": ref.selected_type,
                "id": ref.selected_id,
                "name": name or "",
            }
        if cfg.includes("recent"):
            try:
                sections["recent"] = recent_activities(profile, org, cfg.recent_n)
            except Exception:
                sections["recent"] = []

        return Response({"enabled": True, "sections": sections})
