# Design: Rename nanobot Directory and Replace iframe with Micro-Frontend Embedding

## Context

See `proposal.md` for motivation. Current observable state (verified in codebase):

- `Agent/nanobot-main` is an editable install; `site-packages/_editable_impl_nanobot_ai.pth` points at it and `start-all.bat` launches `nanobot.exe gateway -c .nanobot/nanobot.config.json` from that directory. The directory name is hardcoded in the `.pth`, `direct_url.json`, hatch build config, scripts, and docs.
- The CRM embeds the agent with `<iframe src="http://127.0.0.1:8765/?lang&theme#hash">` in `NanobotFrame.svelte`, used by `/agent` and the leads drawer. The only cross-boundary message is one-way WebUI→host `{source:"nanobot-webui", type:"nanobot-webui:route", hash}`.
- The signed-credential identity flow (Django `NanobotCredentialView` → `X-Nanobot-Auth` → nanobot `identity.py` → `gateway_tokens.py`) is already implemented and working; `user_id`/`org_id`/`is_admin` are carried in the credential. This design reuses it unchanged.
- nanobot WebUI is a standalone React 18 + Vite 5 SPA (`webui/`) with App/bootstrap/client modules; the gateway serves it as static files and exposes `/webui/bootstrap` + ~25 `/api/*` endpoints. Its HTTP server is `websockets` 16.1.1, which is **GET-only** at the parser level — a hard constraint that shaped the integration approach (see Decision 3).
- Tech stacks differ: CRM = SvelteKit 2 / Svelte 5 / Vite 7 / Tailwind 4; agent WebUI = React 18 / Vite 5 / Tailwind 3 / Radix. There is no shared component layer.

## Goals / Non-Goals

**Goals:**
- Rename the agent directory to `Agent/nanobot-agent` with zero stale references and a working editable install / startup.
- Replace the iframe with a host-mounted micro-frontend: the React agent UI boots inside the SvelteKit document, receives identity/locale/theme/initial-session programmatically, and tears down cleanly.
- Allow the CRM host to reach the gateway HTTP/WS API via a same-origin reverse proxy, without weakening token/identity enforcement.
- Preserve existing session-isolation semantics and the session-continuity behavior users have today.

**Non-Goals:**
- No page/record context injection (deferred by decision).
- No Svelte rewrite of the agent UI; no redesign of the WS/HTTP protocol or the credential format.
- No removal of the standalone WebUI at `http://127.0.0.1:8765` (it remains for direct/debug use) — only the CRM stops using an iframe.
- No upgrade of React/Tailwind versions in the agent WebUI unless required by the mount build.

## Decisions

### Decision 1: Micro-frontend via Vite library build + explicit mount API (not Module Federation)

Add a second Vite build target to `Agent/nanobot-agent/webui` that builds the existing React app as a library exporting:
```ts
export function mountAgent(container: HTMLElement, options: AgentMountOptions): AgentHandle
export interface AgentMountOptions {
  credential: string;        // Django-signed credential
  language: string;
  theme: 'light' | 'dark';
  initialSessionHash?: string;
  onRouteChange?: (hash: string) => void;
  onError?: (error: AgentError) => void;
}
export interface AgentHandle { unmount(): void }
```
The host (`NanobotFrame.svelte`) dynamically imports this ES module and calls `mountAgent` on a container div.

**Why:** Module Federation adds runtime complexity and version-negotiation concerns for a single consumer. A library build with a hand-written mount/unmount contract is smaller, easier to test, and keeps the host in control of lifecycle. Vite library mode is already available (no new dependency). Alternatives: Module Federation (rejected — overkill), Web Components wrapper (rejected — still needs a React root and adds shadow-DOM/theme complications), iframe (being removed).

The React app keeps its standalone `main.tsx` entry for direct use; `App.tsx` gains a "hosted" mode that reads options from props/exported function instead of URL `bootstrapSecret`/`lang`/`theme`.

### Decision 2: Replace URL-hash credential injection with host-to-agent initialization

The CRM no longer appends `bootstrapSecret` to the iframe URL. It calls the existing `/api/agent/nanobot-credential/` endpoint via its own `apiRequest` (same-origin to Django, auth via JWT) and passes the returned credential string directly to `mountAgent`. The agent's bootstrap module is changed to accept an explicit credential parameter instead of only reading `consumeUrlBootstrapSecret()`.

**Why:** Removes credential-bearing URLs, removes hash scraping/replaceState hacks, and gives a typed error channel when credential fetch fails. The gateway-side credential verification is unchanged.

### Decision 3 (REVISED during implementation): Same-origin reverse proxy via Vite, not gateway CORS

**Original plan** was to add allowlisted CORS headers to the gateway so the SvelteKit origin could call it cross-origin, including answering preflight `OPTIONS`.

**Implementation finding:** the gateway serves HTTP through `websockets` 16.1.1, whose `Request.parse` hard-rejects every non-GET method (`if method != b"GET": raise ValueError`) *before* the `process_request` hook runs. Consequently the gateway cannot answer CORS preflight `OPTIONS` (or any `POST`) — the connection is closed before application code executes. GET responses can carry CORS headers (verified), but that alone is insufficient because requests carrying `Authorization` / `X-Nanobot-Auth` always trigger preflight.

**Revised decision — same-origin reverse proxy:** add two proxies to `frontend/vite.config.js` (the same mechanism already used for `/api` → Django):
- `/nanobot-api` → `http://127.0.0.1:8765`, rewritten by stripping the `/nanobot-api` prefix before forwarding.
- `/nanobot-ws` → `ws://127.0.0.1:8765` with `ws: true`, rewritten by stripping `/nanobot-ws` (falling back to `/`) so the gateway's literal `ws_path` handshake dispatch still matches.

On the agent WebUI side, hosted mode routes all gateway traffic through these same-origin prefixes via three centralized points: `http.ts` `resolveGatewayUrl()` (`fetchWithTimeout` prefixes `/api/`, `/webui/`, `/auth/`), `bootstrap.ts` `deriveWsUrl()` (hosted branch uses `/nanobot-ws`), and `media.ts` `toMediaAttachment()` uses `resolveMediaUrl()`. Standalone mode is unaffected (getters return plain paths).

**Why:** Same-origin requests trigger no CORS preflight, sidestepping the websockets GET-only limitation entirely; the proxy mirrors the project's existing `/api` pattern, so it is consistent and low-risk. It also keeps token/identity enforcement intact — the gateway still rejects unauthenticated requests; the proxy only forwards bytes. The gateway's own CORS headers (added for GET) are retained as a harmless complement but are no longer required by the CRM. Alternatives: "simple requests only" (rejected — cannot carry auth headers or POST mutations), replacing the gateway HTTP server (rejected — high risk of breaking WebSocket behavior), wildcard CORS (rejected — unsafe).

**Consequence:** browser access to the agent API is now via `http://localhost:5173/nanobot-api/*`, not directly to `:8765`; production deployments must provide the equivalent reverse-proxy rule. Direct `:8765` access remains available for standalone/debug use.

### Decision 4: Session continuity via an opaque initial-session token, not a URL hash

The host remembers the last active session id (previously in `localStorage['nanobot.webui.lastHash']`) and passes it as `initialSessionHash` to `mountAgent`. The agent UI uses it to attach to the same session on mount. The value is a plain session identifier (e.g. `websocket:<uuid>`), never a credential. The host still receives route changes via `onRouteChange` to update its memory.

**Why:** Preserves the "same conversation across `/agent` and leads drawer" behavior without a credential in the URL. The callback replaces the old `postMessage` hash channel.

### Decision 5: Rename is a single atomic change with reinstall

Rename the directory, then in one pass update: `.pth` file contents, `direct_url.json`, `pyproject.toml` project/build paths, `start-all.bat`, `.nanobot/nanobot.config.json` references, README/README_zh/docs, `openspec/config.yaml`. Reinstall the editable package from the new path (`pip install -e .`) and verify `nanobot.exe gateway` resolves to the new directory.

**Why:** A partial rename silently breaks the editable install and startup. Atomic replacement + immediate verification avoids a broken intermediate state.

## Risks / Trade-offs

- **[Dual runtimes & duplicate Tailwind]** Both Svelte and React runtimes, plus Tailwind 3 and 4 stylesheets, load in one page → larger bundle and possible CSS class collisions. → Mitigation: mount the React root in a scoped container; review generated CSS for global selectors; keep Tailwind 3 output prefixed/scoped if needed; measure bundle before/after.
  - **Resolved during implementation (root cause confirmed by browser experiment):** injecting the WebUI's Tailwind 3 CSS globally into the CRM document let its `.hidden{display:none}` override the CRM's Tailwind 4 `md:block`, so the `(app)` left sidebar became `display:none` (and stayed hidden after navigating back). Removing the injected `<link>` restored the sidebar to `display:block`, confirming the cause. Fix: the hosted CSS is now **scoped to the mount container** — `webui/scripts/scope-hosted-css.cjs` (run by `build:hosted`) rewrites every CSS rule with `:where(.nanobot-hosted)` (`:root` → the container, `.dark` → `.dark` ancestor), skips keyframes/font-face, and deletes stale `.gz` files; `mountAgent` adds/removes the `nanobot-hosted` class on the container and sizes it inline. `NanobotFrame` loads the CSS with a `?v=3` cache-buster. The earlier hypothesis (global `html/body` sizing rules) was disproven and is superseded by this scope fix.
- **[Feature parity during build change]** Converting the WebUI to a library build could break its standalone mode. → Mitigation: keep `main.tsx` standalone entry intact; add the library entry alongside it; verify both build outputs.
- **[Bootstrap API change]** Changing how the credential reaches bootstrap could regress session isolation. → Mitigation: keep `decode_credential`/`GatewayTokenStore` behavior unchanged; add tests for hosted-mode bootstrap with valid/invalid credentials.
- **[Proxy misconfiguration]** An overly broad proxy rule could expose the gateway to unintended origins/paths. → Mitigation: restrict proxy to two narrow prefixes (`/nanobot-api`, `/nanobot-ws`), keep token/identity enforcement on every gateway route, document the production reverse-proxy requirement.
- **[Rename breakage]** Missed references break startup or docs. → Mitigation: repository-wide search for `nanobot-main` as an explicit verification task; run `start-all.bat` end-to-end after reinstall.
- **[Lifecycle leaks]** Repeated mount/unmount (drawer open/close) could leave WebSocket connections or listeners. → Mitigation: `AgentHandle.unmount()` must close the WS and React root; add a test that mounts/unmounts repeatedly and checks no duplicate sockets.

## Migration Plan

1. Apply the rename first (directory move + all reference updates + editable reinstall + smoke test), so subsequent work happens under the final path.
2. Add the WebUI library/mount build and hosted-mode bootstrap path; keep standalone build working.
3. Add same-origin reverse-proxy rules (`/nanobot-api`, `/nanobot-ws`) to `frontend/vite.config.js` and hosted-mode URL prefixes in the WebUI (`http.ts`, `bootstrap.ts`, `media.ts`).
4. Rewrite `NanobotFrame.svelte` to fetch the credential and dynamically import/mount the agent module; remove the iframe.
5. Verify both embedding sites (`/agent`, leads drawer) and the isolation invariants.
6. Rollback: revert the iframe component and keep the gateway/generic build changes (they are additive); rename can be reverted by moving the directory back and restoring the `.pth`/scripts.

Sequence diagram for the embedded bootstrap flow:

```mermaid
sequenceDiagram
    participant U as CRM User
    participant S as SvelteKit Host (NanobotFrame)
    participant D as Django CRM API
    participant R as Mounted React Agent UI
    participant G as nanobot Gateway

    U->>S: open /agent or leads drawer
    S->>D: GET /api/agent/nanobot-credential/ (JWT cookie/header)
    D-->>S: {credential}
    S->>R: mountAgent(container, {credential, language, theme, initialSessionHash, onRouteChange, onError})
    R->>G: GET /webui/bootstrap (X-Nanobot-Auth: credential)
    G->>G: verify credential signature/expiry → identity(user_id, org_id, is_admin)
    G-->>R: {token, api_token, ws_path, ...}
    R->>G: WebSocket connect ?token=... & attach initialSessionHash
    R-->>S: onRouteChange(hash) on session switch
    Note over R,G: HTTP/WS go through same-origin proxy /nanobot-api and /nanobot-ws; gateway enforces token/identity
    U->>S: close drawer / navigate away
    S->>R: unmount()
    R->>G: close WebSocket, clear timers
```

### Implementation note: responsive layout inside the narrow leads drawer

The WebUI's compact/"phone" layout was driven by viewport media queries (`(max-width:767px)` via `useMediaQuery`, and Tailwind width breakpoints in CSS). In an iframe this worked because the iframe had its own narrow viewport; mounted in the CRM document the viewport stayed ~1440px while the leads AI drawer is only 360px, so the desktop layout was shown and crushed. Fix: `mountAgent` makes the mount container a named query container (`container-type: inline-size; container-name: nanobot`); `scope-hosted-css.cjs` converts width-based `@media` rules to `@container nanobot (...)` (non-width queries like prefers-reduced-motion are left as media queries); and `useMediaQuery.ts` resolves width queries against the `.nanobot-hosted` container width via `ResizeObserver` in hosted mode. The leads drawer is `w-[360px]` at `lg`, so the compact layout now activates as before.

## Open Questions

None that affect specs, approach, or task breakdown. Deferred items (page/record context, Svelte rewrite) are explicitly out of scope per the decision recorded in the proposal.
