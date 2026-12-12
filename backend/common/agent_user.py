"""Virtual Agent user used to attribute AI-created CRM records.

The nanobot agent creates leads on behalf of an organization. Those records
must not be attributed to a real person, so every org gets one reserved,
login-disabled User + Profile. Creation is idempotent and keyed off a stable
email derived from the org id.
"""

from django.db import IntegrityError

from common.models import Profile, User

AGENT_EMAIL_DOMAIN = "system.local"
AGENT_EMAIL_PREFIX = "agent"


def agent_email_for_org(org) -> str:
    """Stable, reserved email for the virtual Agent user of an org."""
    return f"{AGENT_EMAIL_PREFIX}+{str(org.id).replace('-', '')[:12]}@{AGENT_EMAIL_DOMAIN}"


def get_or_create_agent_user(org) -> User:
    """Return the virtual Agent User for ``org``, creating it if needed.

    The User has an unusable password (cannot log in) and its Profile is an
    active org admin so MCP scoped tokens minted for it pass CRM permission
    checks. Safe to call repeatedly and from concurrent requests.
    """
    email = agent_email_for_org(org)
    try:
        user = User.objects.filter(email=email).first()
        if user is None:
            user = User.objects.create_user(
                email=email,
                password=None,  # unusable password
                username=f"agent-{str(org.id)[:8]}",
                is_active=True,
            )
    except IntegrityError:
        # Another request created it between filter() and create_user().
        user = User.objects.get(email=email)

    Profile.objects.get_or_create(
        user=user,
        org=org,
        defaults={
            "role": "ADMIN",
            "is_active": True,
            "is_organization_admin": True,
        },
    )
    return user
