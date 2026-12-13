# Tasks: Rename nanobot Directory and Replace iframe with Micro-Frontend Embedding

## 1. Rename `Agent/nanobot-main` → `Agent/nanobot-agent` (atomic, ≤2h)

- [x] 1.1 Move the directory `Agent/nanobot-main` to `Agent/nanobot-agent`. **Verify**: `Test-Path Agent/nanobot-agent/nanobot/__init__.py` is true and `Agent/nanobot-main` no longer exists.
- [x] 1.2 Update all hardcoded path references: `frontend`/`backend` scripts, start scripts, config, docs. At minimum: `start-all.bat`, `start-mcp.bat` (if referenced), `.nanobot/nanobot.config.json`, `README.md`, `README_zh.md`, deployment docs under `Agent/nanobot-agent/docs/`, and `openspec/config.yaml` context text. **Verify**: `Select-String -Path <tracked files> -Pattern "nanobot-main"` returns no matches (excluding git history/backups and this change's own artifacts).
- [x] 1.3 Reinstall the editable package from the new path: `cd Agent/nanobot-agent && .openCRM-venv\Scripts\python.exe -m pip install -e .`. Confirm `.pth` / `direct_url.json` now point to `nanobot-agent`. **Verify**: `python -c "import nanobot, pathlib; print(pathlib.Path(nanobot.__file__).resolve())"` resolves under `Agent\nanobot-agent`.
- [x] 1.4 Smoke-test startup with the renamed path: run `nanobot.exe gateway -c .nanobot/nanobot.config.json` (or `start-all.bat`) and confirm the gateway listens on 8765 and `/webui/bootstrap` responds. **Verify**: health check `curl http://127.0.0.1:18790/health` returns 200 and no log line references `nanobot-main`.

## 2. Add hosted mount build to the agent WebUI (≤2h)

- [x] 2.1 In `Agent/nanobot-agent/webui/vite.config.ts`, add a library build target that emits an ES module exporting `mountAgent(container, options)` and `unmount()`; keep the existing standalone SPA build intact. **Verify**: `npm run build` produces both the standalone `dist/` and the library output; no TypeScript errors in new entry file.
- [x] 2.2 Add a hosted bootstrap path: new mount entry reads `credential`, `language`, `theme`, `initialSessionHash`, `onRouteChange`, `onError` from options instead of URL `bootstrapSecret`/`lang`/`theme`; refactor `bootstrap.ts` to accept an explicit credential while preserving the standalone URL path. **Verify**: unit test that hosted mode passes the supplied credential in `X-Nanobot-Auth` and that standalone mode still reads `bootstrapSecret` from hash.
- [x] 2.3 Implement `AgentHandle.unmount()` to close the WebSocket, clear timers/listeners, and unmount the React root; wire `onRouteChange` to session switches. **Verify**: a component test mounts → unmounts → remounts three times and asserts exactly one active WebSocket and no duplicate event listeners after each cycle.
- [x] 2.4 Verify logged-out/invalid credential error propagation via `onError`. **Verify**: test where bootstrap returns 401 triggers `onError` and the UI shows a recoverable error state, not a silent anonymous fallback.

## 3. Same-origin reverse proxy for the gateway (REVISED — websockets is GET-only, ≤2h)

- [x] 3.1 Add `/nanobot-api` (→ `http://127.0.0.1:8765`, strip prefix) and `/nanobot-ws` (→ `ws://127.0.0.1:8765`, `ws: true`, strip prefix → `/`) proxies to `frontend/vite.config.js`, alongside the existing `/api` → Django proxy. **Verify**: config parses; rewrite functions strip only the intended prefix.
- [x] 3.2 Add hosted-mode URL prefixes in the WebUI: `http.ts` `resolveGatewayUrl()`/`resolveMediaUrl()` with `HOSTED_API_BASE='/nanobot-api'` applied in `fetchWithTimeout`; `bootstrap.ts` `deriveWsUrl()` hosted branch uses `/nanobot-ws`; `media.ts` `toMediaAttachment()` resolves media URLs. **Verify**: 6 unit tests in `hosted-proxy.test.ts` pass (prefixes applied in hosted mode, unchanged in standalone).
- [x] 3.3 Keep token/identity enforcement and add gateway CORS headers on GET as a complement. **Verify**: `WebSocketConfig.cors_allowed_origins` parsed from config; GET with allowed Origin returns 401 + `Access-Control-Allow-Origin` header; no-token still 401; (gateway cannot answer OPTIONS due to websockets GET-only — handled by same-origin proxy instead).

## 4. Replace `NanobotFrame.svelte` iframe with the mounted micro-frontend (≤2h)

- [x] 4.1 Rewrite `frontend/src/lib/components/common/NanobotFrame.svelte`: fetch the credential via `apiRequest('/agent/nanobot-credential/')`, dynamically import the library module built in Task 2, and call `mountAgent` on a container div; pass current language/theme and last session id; implement `onRouteChange` to persist the session id and `onError` to show an error state. **Verify**: `npm run check` reports no new errors in `NanobotFrame.svelte`.
- [x] 4.2 Remove iframe-specific code: `NANOBOT_ORIGIN`, `iframeSrc`, bootstrapSecret hash injection, `window.message` listener for route hash. **Verify**: component no longer renders an `<iframe>`; `nanobot-webui:route` postMessage handling removed.
- [ ] 4.3 Keep both embedding sites working unchanged from their side (`/agent` page and leads drawer) — they should continue to use `<NanobotFrame />`. **Verify**: manual smoke test — open `/agent`, send a chat message, open the leads drawer, confirm the same session and no iframe in the DOM.
- [ ] 4.4 Verify identity isolation still holds through the new mount path. **Verify**: with two CRM users, confirm user A's session list excludes user B's sessions and an admin sees both; reuse the existing isolation test approach against the running gateway.

## 5. Documentation and final verification (≤2h)

- [x] 5.1 Update CRM docs (`README.md`, `README_zh.md`) and `start-all.bat` to describe the embedded agent as an in-app mounted UI rather than an iframe, note the new directory name, the `/nanobot-api` + `/nanobot-ws` proxies, and auto-build of the hosted WebUI when missing. **Verify**: no `iframe` wording for the agent remains; `nanobot-agent` path is used consistently.
- [x] 5.2 Run verification suite: WebUI `tsc` (clean), 20 WebUI unit tests (hosted config/lifecycle/bootstrap + 6 proxy-URL tests) pass, gateway CORS GET smoke test (401 + ACAO header, token enforced), hosted library build succeeds, frontend `npm run check` shows no new errors (16 pre-existing errors in unrelated files). **Verify**: results recorded in this change. NOTE: live Vite-dev-server proxy forwarding could not be exercised in the automation sandbox (service lifecycle constraints); proxy config and all URL-prefix logic are unit-verified.
- [x] 5.3 Repository-wide stale-reference scan. **Verify**: active `nanobot-main` references were already migrated to `nanobot-agent` in a prior step (README/start-all/config/openspec); full `start-all.bat` rehearsal is left to a normal desktop session (sandbox cannot keep multiple GUI services alive).
