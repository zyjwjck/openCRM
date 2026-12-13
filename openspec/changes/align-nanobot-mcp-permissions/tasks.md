# Tasks: align-nanobot-mcp-permissions

## 1. Django credential-exchange endpoint

- [x] 1.1 Add a narrow endpoint in `backend/common/views/agent_views.py` that verifies the existing signed credential (HMAC, `uid/oid/adm`, `iat/exp/nonce`) and returns a short-lived, scoped JWT carrying the caller's `uid/oid`; register it under `backend/common/urls.py` (`agent/...`). Verify with a Django test that a valid credential returns a scoped token and a tampered/expired credential is rejected.
- [x] 1.2 Add authorization tests for the endpoint: caller org is taken from the signed credential (not a client header), and no password/long-lived JWT is returned. Verify via `manage.py test` that spoofed org headers are ignored.

## 2. Gateway identity propagation into MCP calls

- [x] 2.1 Extend `nanobot/webui/identity.py` / `gateway_tokens.py` to expose a helper that mints a short-lived MCP call credential bound to the current `CallerIdentity` (reusing the HMAC scheme). Verify with a unit test that the credential round-trips to the same `uid/oid/adm` and expires.
- [x] 2.2 In `nanobot/agent/tools/mcp.py`, inject the session-bound call credential into each MCP tool request's header (from `current_request_context()` / `connection.nanobot_identity`), without exposing it to the LLM. Verify with a unit test that two sessions produce two distinct credentials and that no tool argument contains the credential.
- [x] 2.3 Ensure identity is unavailable outside an embedded session (e.g. API/CLI channels) and is handled explicitly. Verify with a test that a tool call without a session identity is rejected or falls back only when explicitly configured.

## 3. MCP server authentication and caller resolution

- [x] 3.1 In `Agent/mcp/opencrm_server.py`, add credential verification middleware for the streamableHttp endpoint: reject requests without a valid signed credential with an authentication error before any tool runs. Verify with an integration test that unauthenticated and tampered-credential calls are rejected and no tool executes.
- [x] 3.2 Replace `_get_client()`'s use of the static config account in identity mode: exchange the verified call credential via the Django endpoint from task 1 and construct `CRMClient` from the resulting scoped JWT/org. Verify with a test that user1 and admin tool calls resolve to different CRM identities.
- [x] 3.3 Change `_check_permission()` to fail closed when identity or permission resolution fails, and standardize an explicit authorization error response (current user not authorized, no data). Verify with tests covering unresolvable permissions, non-admin vs admin-only tool, and cross-org target.

## 4. Configuration and migration

- [x] 4.1 Wire the session-bound credential through MCP protocol-level `_meta` (already implemented in 2.2 via `call_tool(meta=...)`; the server reads it from `request_ctx.meta`), so no static HTTP header or `nanobot.config.json` client change is needed — the credential never enters tool arguments or static config. Add the identity-enforcement flag (`identity_enforcement` in `Agent/mcp/config.json`, `NANOBOT_MCP_IDENTITY` env override) and inject `NANOBOT_IDENTITY_SECRET` from `backend\.env` in `start-all.bat`. Verify the config loads and `start-all.bat` still starts all four services.
- [x] 4.2 Add a dev-only legacy fallback mode in MCP config for the static account, disabled whenever identity enforcement is on. Verify a test that legacy mode cannot be active together with identity enforcement.
- [x] 4.3 Confirm the static account in `Agent/mcp/config.json` is no longer used for embedded sessions in production mode. Verify by inspecting resolved client identity during a tool call.

## 5. End-to-end verification

- [x] 5.1 Verify with real user1 and admin (CRM login → AI assistant → MCP tool) that read results match each user's CRM permissions (e.g. records visible to admin but not user1 are not returned to user1). Capture before/after evidence.
- [x] 5.2 Verify unauthenticated direct calls to MCP 8100 fail, and that an admin-only tool invoked from user1's session returns the explicit authorization error with no data leakage.
- [x] 5.3 Verify existing WebUI session isolation still holds: user1 sees only own sessions, admin sees all; bootstrap without signed credential still returns 401.
- [x] 5.4 Verify prompt-level `crm_modules` does not grant access: a selected module that the caller cannot access is still denied by CRM permissions.
