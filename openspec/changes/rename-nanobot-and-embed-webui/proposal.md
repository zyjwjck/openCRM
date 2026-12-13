# Proposal: Rename nanobot Directory and Replace iframe with Micro-Frontend Embedding

## Out of Scope

Summarized before the changes, per project rules:

- **Page/record context injection** is explicitly deferred to a later change. The agent will continue to receive only caller identity and organization (already carried by the signed credential). No `page`, `recordId`, filter, or selection context will be transmitted in this change.
- No changes to nanobot's Python agent logic, tools, session isolation, or WS/HTTP protocol shape.
- No rewrite of the nanobot WebUI in Svelte (the "Option B" rewrite path is not chosen).
- No redesign of the existing signed-credential authentication model; it is reused as-is.
- No work on making the agent proactive/ambient inside CRM pages; embedding only changes presentation and integration mechanics.

## Why

The AI agent directory is named `Agent/nanobot-main`, which is ambiguous ("main" suggests a source checkout rather than the deployed agent) and is hardcoded across launch scripts, editable-install metadata, config, and docs — making maintenance error-prone. Meanwhile, the agent UI is embedded via a cross-origin iframe (`http://127.0.0.1:8765`) that only exchanges a single one-way `postMessage` (route hash), cannot share the CRM's design system, and is a second browsing context — a poor foundation for any future deep CRM/agent interaction. Since the mid-term goal is closer CRM–agent coupling, unify the directory naming and replace the iframe with a proper micro-frontend mount now.

## What Changes

- **BREAKING — Directory rename**: move `Agent/nanobot-main` → `Agent/nanobot-agent` and update every reference: `start-all.bat`, the editable-install `.pth` and `direct_url.json` (reinstall `pip install -e .` from the new path), `pyproject.toml` build/hatch paths, `.nanobot/nanobot.config.json` workspace references, `README.md` / `README_zh.md`, deployment docs, and `openspec/config.yaml`.
- **BREAKING — Remove iframe embedding**: replace `<iframe src="http://127.0.0.1:8765/...">` in `NanobotFrame.svelte` with a SvelteKit-hosted mount point that dynamically loads the nanobot React WebUI as a micro-frontend. This affects both embedding sites: the `/agent` page and the leads AI-assistant drawer.
- **Micro-frontend build**: add a library/mountable build target to `Agent/nanobot-agent/webui` that exports a `mount(container, options)` / `unmount()` entry point (Vite library mode or module-federation style), instead of only producing a standalone SPA.
- **Integration contract**: define a typed host↔micro-frontend API carrying: signed CRM credential (replaces the URL `bootstrapSecret` injection), language, theme, and an optional initial session hash. The current one-way `postMessage` route-hash channel is replaced by direct callback props.
- **Gateway CORS**: enable configurable CORS on the nanobot gateway HTTP API so the SvelteKit origin can call `/webui/bootstrap` and `/api/*` directly once the iframe boundary is gone.
- Keep the existing identity behavior unchanged: caller `user_id` / `org_id` / `is_admin` still flow through the Django-signed credential and nanobot's `identity.py`; no new context fields are added.

## Capabilities

### New Capabilities

- `ai-agent-embed`: Governs how the AI agent WebUI is embedded in the CRM — mounting/unmounting lifecycle inside a SvelteKit page, host-to-agent initialization (credential, locale, theme, initial session), gateway reachability, and removal of the legacy iframe boundary. This is a durable system boundary that will own future context-injection requirements.

### Modified Capabilities

None. The project currently has no published specs (`openspec list --specs` is empty), so this change introduces the first spec rather than creating a delta against an existing capability.

## Impact

- **Directory / tooling**: `Agent/nanobot-main` → `Agent/nanobot-agent`; editable install must be redone; `start-all.bat` launch command, env vars, and echoed paths updated.
- **CRM frontend**: `frontend/src/lib/components/common/NanobotFrame.svelte` (component rewritten), `frontend/src/routes/(app)/agent/+page.svelte`, `frontend/src/routes/(app)/leads/+page.svelte`; possible `frontend/vite.config.js` for dev-time proxy/static asset handling; `frontend/src/lib/api.js` unchanged.
- **CRM backend**: `backend/common/views/agent_views.py` (credential endpoint reused, no behavior change); CORS settings already exist in `backend/crm/settings.py`.
- **nanobot**: `Agent/nanobot-agent/webui/*` (build config, new mount entry, App bootstrap parameterization), `nanobot/webui/ws_http.py` (CORS headers), `nanobot/webui/identity.py` (unchanged behavior), `nanobot/config/*` if a CORS option is added.
- **Config / docs**: `.nanobot/nanobot.config.json`, `README.md`, `README_zh.md`, deployment docs under `Agent/.../docs/`, `openspec/config.yaml` context line describing the integration.
- **Runtime**: both Svelte and React runtimes plus two Tailwind versions coexist in the browser; gateway must serve CORS-enabled HTTP while WebSocket stays token-authenticated on the same origin/host.
