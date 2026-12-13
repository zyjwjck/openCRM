# Design: align-nanobot-mcp-permissions

## Context

See `proposal.md` for motivation. Current observed state:

- CRM issues an HMAC signed credential in `backend/common/views/agent_views.py` (`uid/oid/email/adm`, TTL 8h) via `agent/nanobot-credential/`. `NanobotFrame.svelte` passes it to WebUI `mountAgent`.
- `nanobot/webui/identity.py` verifies the credential and produces `CallerIdentity(user_id, org_id, email, is_admin)`. `gateway_tokens.py` binds this identity to short-lived WebUI/API tokens. `ws_http.py` enforces the credential at bootstrap; `channels/websocket/runtime.py` consumes the token at WS handshake and stores it as `connection.nanobot_identity`.
- Session ownership is `org_id:user_id` with `can_access()` (admin sees all, normal users only their own).
- MCP server (`Agent/mcp/opencrm_server.py`) logs in with a **single static account** from `Agent/mcp/config.json`, applies a best-effort `PERMISSION_RULES` precheck against that account, and fails open when permission resolution fails. Gateway→MCP config is `auth: null`, `headers: {}`, `enabledTools: ["*"]`.
- `crm_modules` is prompt-only (`runtime_context.py`) and must stay that way.

The identity already exists at the gateway; the gap is propagating it to the MCP call and enforcing it there.

## Goals / Non-Goals

**Goals:**
- Propagate the verified `CallerIdentity` from a session through the gateway into each MCP tool call.
- Make the MCP server authenticate gateway calls and resolve the caller identity from the presented credential.
- Make MCP CRM API calls execute as the resolved caller (identity + org), eliminating the shared service account for embedded sessions.
- Return explicit authorization errors and fail closed on permission-resolution failure.

**Non-Goals:**
- No changes to the CRM business permission model or view logic.
- No hardening of the OpenAI-compatible `/v1/chat/completions` entry.
- No rotation/management changes to `identitySecret`.
- No server-side enforcement of `crm_modules` (remains prompt-level).
- No change to WebUI session ownership/isolation semantics.

## Decisions

### Decision 1: Reuse the existing signed-credential format as the MCP call credential

The gateway passes a short-lived credential derived from the session's `CallerIdentity` to the MCP server on each tool call; the MCP server verifies it with the same shared secret scheme as `identity.py` (HMAC-SHA256, `uid/oid/adm`, `iat/exp/nonce`).

**Why**: It is already the trust root verified at bootstrap, requires no new login flow, and avoids storing the user's CRM password. **Alternatives**: (a) forward the user's JWT — rejected because it would expose a long-lived credential to the MCP process and complicate org resolution; (b) a separate MCP-account mapping table — rejected as a new data model with no benefit over the signed claim.

### Decision 2: Per-sessions CRM client in MCP, keyed by resolved identity, not the static config account

The MCP server's `CRMClient` for a tool call is constructed from the resolved caller's identity + org context (via a narrow Django endpoint that exchanges the verified signed credential for a short-lived scoped JWT), rather than reading `Agent/mcp/config.json`'s static account. The static account remains only as an explicit local-development fallback and is disabled when identity enforcement is on.

**Why**: Guarantees Django's existing permission checks and org/RLS filtering apply to the real caller. **Alternatives**: (a) keep static admin client + MCP-side precheck — rejected because query results would still be admin-scoped (the exact problem); (b) two static accounts by role — rejected because role is too coarse and identities are per-user.

### Decision 3: Fail closed on missing or unresolvable permission

Replace the current `_check_permission` fail-open behaviour: if the caller identity or permission data cannot be resolved, the tool returns an authorization error. The MCP-side `PERMISSION_RULES` remains as an early, cheap check but the authoritative decision is Django's response for that identity.

**Why**: The proposal requires no data leakage and explicit denial. Fail-open would silently reintroduce the shared-admin behaviour.

### Decision 4: Authenticate the gateway→MCP channel

MCP config changes from `auth: null` / `headers: {}` to a required signed credential header carrying the session identity. The MCP server rejects unauthenticated tool calls (including `crm_api`). `enabledTools` wildcard is kept, but authorization is enforced per call.

**Why**: Prevents any local process from calling all tools. **Alternatives**: tool allow-list per role — deferred because role is coarse and would duplicate Django permissions.

## Sequence Diagram

```mermaid
sequenceDiagram
    participant U as CRM User (browser)
    participant CRM as Django CRM
    participant W as nanobot WebUI
    participant G as nanobot Gateway
    participant M as MCP Server (8100)
    participant API as Django CRM API

    U->>CRM: Sign in (JWT + org)
    U->>CRM: Open AI assistant
    CRM->>W: Signed credential (uid/oid/adm, HMAC)
    W->>G: bootstrap + credential -> session token bound to identity
    Note over W,G: session owner = org_id:user_id
    U->>W: Send prompt
    W->>G: message (WS, token-bound session)
    G->>G: LLM decides to call an MCP tool
    G->>M: tool call + signed caller credential
    M->>M: verify credential -> CallerIdentity
    M->>CRM: exchange credential -> short-lived scoped JWT
    CRM-->>M: scoped JWT (uid/oid from caller)
    M->>API: tool request with scoped JWT
    API-->>M: result or 403 (Django permission check)
    alt Authorized
        M-->>G: tool result
        G-->>W: assistant reply
    else Unauthorized
        M-->>G: explicit authorization error (no data)
        G-->>W: assistant explains lack of permission
    end
```

## Risks / Trade-offs

- [Credential exchange endpoint added to Django] → Scope it narrowly (verified signature only, short TTL, no password), register under `common/urls.py`, and cover with permission/authorization tests.
- [MCP process holds caller-derived JWTs transiently] → Keep them short-lived, in-memory, never logged; clear per request.
- [Signature secret mismatch between Django and nanobot] → Add a startup self-check/clear failure message; do not change secret management in this change.
- [Static-account fallback could undermine identity mode] → Disable fallback whenever identity enforcement is enabled; document dev-only usage.
- [Existing local scripts relying on unauthenticated MCP 8100] → BREAKING; documented in proposal, migration requires adding the credential header.
- [Prompt-level `crm_modules` may point at unauthorized modules] → Specified: CRM permissions always win; prompt hint never grants access.

## Migration Plan

1. Deploy Django credential-exchange endpoint and WebUI/gateway identity propagation behind a config flag (`identity enforcement`).
2. Deploy MCP server with dual mode: legacy static account (flag on, dev only) and identity mode (flag on in production); wire gateway→MCP credential header.
3. Flip `nanobot.config.json` MCP client auth from `auth: null` to the signed-credential scheme; restart MCP and nanobot.
4. Verify with two users (user1 non-admin, admin) that tool results and denials align with CRM permissions; verify unauthenticated 8100 calls fail.
5. Rollback: set identity mode off and restore `auth: null` for the MCP client; legacy behaviour returns (with the known shared-account caveat).
