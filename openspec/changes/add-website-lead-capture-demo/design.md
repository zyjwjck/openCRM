# Design

## Context

See `proposal.md` for motivation and `specs/website-lead-capture/spec.md` for the behavior contract. Current state observed in the codebase:

- Lead creation already exists end-to-end: `lead_create` MCP tool (`Agent/mcp/opencrm_server.py`) POSTs to `POST /api/leads/`; backend `LeadCreateSerializer` + `LeadListView.post` create the `Lead` with `created_by=request.profile.user` and `org=request.profile.org`.
- `LEAD_SOURCE` in `backend/common/utils.py` currently has no website-form option.
- `Profile` is `(user, org)` unique; `Lead.created_by` is a `User` FK. There is no existing virtual/bot user concept and no `is_agent` field.
- MCP identity enforcement already exists: `NanobotCredentialView` issues an HMAC credential, `McpTokenExchangeView` exchanges it for a scoped token; the MCP server verifies identity via shared `NANOBOT_IDENTITY_SECRET`.
- The nanobot engine owns its system prompt and MCP tool allowlist; these are outside this repository and are not modified here.

Constraints: multi-tenant org isolation must hold; all mutating endpoints need server-side checks; i18n keys must exist in both en and zh with no duplicates.

## Goals / Non-Goals

**Goals:**
- Provide a self-contained demo page that exercises the full "visitor submits → AI creates lead" flow.
- Ensure the created lead is attributed to a per-org virtual Agent user and marked with a website-form source.
- Keep the AI path real (MCP `lead_create`) while guaranteeing the demo never fails outright due to MCP downtime, via a backend fallback.
- Make the submission endpoint safe for a semi-public demo context (authenticated integration credential, not anonymous).

**Non-Goals:**
- Production anti-spam, CAPTCHA, deduplication, rate limiting beyond a basic safeguard, or notification workflows.
- Embeddable SDK/iframe for arbitrary third-party sites; the demo runs as a local route.
- Changing nanobot engine prompt/tool allowlist, or adding new MCP tools beyond reusing `lead_create`.
- Building CRM UI screens to manage the virtual Agent user beyond what existing user/profile admin provides.

## Decisions

### Decision 1: Route placement and form implementation
Put the demo at a dedicated SvelteKit route under `frontend/src/routes/(app)/website-lead-demo/` (reusing existing Svelte 5 runes + shadcn-svelte + Tailwind). The form collects name/phone/email/company/message with client-side validation, and posts JSON to a new backend endpoint.

**Rationale:** Keeps the demo inside the running CRM app so it shares auth/session and styling; a standalone route avoids coupling to the leads page. **Alternative:** a component embedded in `/leads` — rejected because it would blur the demo boundary and complicate reset/state.

### Decision 2: AI-first creation with backend fallback
Create a backend endpoint (`POST /api/agent/website-lead/`) that:
1. Normalizes and validates the payload.
2. Attempts `lead_create` through nanobot MCP using the existing credential/token identity flow.
3. On MCP failure (unreachable, error response, timeout), falls back to direct creation via `LeadCreateSerializer` with an explicit `created_by` override to the Agent user.
4. Returns a result indicating which path succeeded and the created lead id.

**Rationale:** Demonstrates genuine AI tool invocation when available while keeping the demo reliable. **Alternative:** MCP-only — rejected because MCP availability is external to this repo; backend-only — rejected because it would not exercise the AI path the demo is meant to showcase.

Sequence diagram:

```mermaid
sequenceDiagram
    participant V as Visitor (demo page)
    participant FE as SvelteKit demo route
    participant API as POST /api/agent/website-lead/
    participant MCP as nanobot MCP lead_create
    participant DB as CRM Lead
    V->>FE: Fill form + submit
    FE->>API: JSON inquiry + integration credential
    API->>API: Validate payload + resolve org from credential
    API->>MCP: lead_create (AI path)
    alt MCP success
        MCP->>DB: POST /api/leads/ (creates lead)
        DB-->>MCP: lead id
        MCP-->>API: success + lead id
        API-->>FE: created (path=ai)
    else MCP unavailable / error
        MCP-->>API: error
        API->>API: ensure Agent virtual user for org
        API->>DB: LeadCreateSerializer(created_by=Agent)
        DB-->>API: lead id
        API-->>FE: created (path=fallback)
    end
    FE-->>V: Success message
```

### Decision 3: Virtual Agent user per organization
Add a small service `get_or_create_agent_user(org)` that ensures one dedicated `User` (e.g. `agent+<org_short_uuid>@system.local`, unusable password) and its `Profile` for the given org, created with `get_or_create` for idempotency, and returns the `User`. Leads created via this capability set `created_by` to this user.

**Rationale:** `created_by` is a `User` FK and `Profile` is `(user, org)` unique, so a per-org virtual user is the cleanest way to attribute AI-created leads without reusing a real person. **Alternative:** adding an `is_agent` boolean to `User` — rejected as a wider schema change with migration impact; a naming convention plus a service constant is sufficient for demo scope. **Alternative:** reusing the admin user — rejected because it would misrepresent the creator.

### Decision 4: New lead source option
Add `("website form", "Website Form")` to `LEAD_SOURCE` with a migration for any model field `choices` change, and add en/zh display labels. Existing sources are untouched.

**Rationale:** Keeps website-form leads filterable and distinguishable without introducing a parallel field. **Alternative:** stuffing it into `description` — rejected because it is not queryable.

### Decision 5: Authentication for the demo endpoint
Require the same HMAC integration credential used by the embedded nanobot (or a dedicated demo API key) on `POST /api/agent/website-lead/`; determine the target org from the credential, never from the request body. Reject missing/invalid credentials.

**Rationale:** Prevents anonymous lead spam and preserves tenant isolation. **Alternative:** fully anonymous endpoint — rejected because the project requires server-side permission checks on mutating endpoints.

### Decision 6: Duplicate prevention on fallback
The fallback path creates the lead only after MCP definitively fails; no lead is created before the MCP attempt resolves, so a successful MCP call cannot be followed by a fallback duplicate. A short timeout on the MCP call bounds latency.

**Rationale:** Satisfies the "no duplicate lead" scenario without adding idempotency keys to a demo.

## Risks / Trade-offs

- [MCP path may depend on nanobot tool allowlist / prompt outside this repo] → Mitigation: the backend fallback guarantees lead creation regardless; document that the AI path is exercised only when `lead_create` is enabled in the nanobot runtime.
- [Lead attribution via naming-convention virtual user is weaker than a typed flag] → Mitigation: centralize creation in one service + constant; a future change can add `is_agent` without touching leads.
- [Demo endpoint credential handling could expose a shared secret] → Mitigation: reuse the existing signed-credential flow; do not hardcode long-lived secrets in the frontend; scope the credential to the demo org.
- [Adding a `choices` value requires a migration] → Mitigation: include a minimal migration and verify existing data still validates.
- [i18n duplicate/missing keys] → Mitigation: add keys to both en and zh dictionaries and run a duplicate-key check.

## Migration Plan

1. Add `website form` to `LEAD_SOURCE` and generate the Django migration for affected `choices` fields.
2. Deploy backend with the new endpoint, virtual-Agent service, and migration.
3. Verify virtual Agent user creation idempotently in a staging org.
4. Deploy the new demo route in the frontend.
5. Rollback: remove the endpoint route and demo route; the migration is additive (only a new choice value) and can remain without data loss.

## Open Questions

None that block specs or task breakdown. Exact UI copy/layout details for the demo form are intentionally left to implementation, as they do not change observable behavior defined in the spec.
