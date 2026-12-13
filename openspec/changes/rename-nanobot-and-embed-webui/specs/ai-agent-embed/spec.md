# Spec Delta: ai-agent-embed

## Purpose

Defines how the CRM hosts the nanobot AI agent interface as an integrated part of its own frontend, including identity-aware initialization, lifecycle control, and the removal of the legacy iframe boundary, so the agent UI behaves like a first-class in-app surface.

## ADDED Requirements

### Requirement: Agent UI is hosted inside the CRM frontend without an iframe

The system SHALL render the nanobot agent WebUI as a component mounted within the CRM's SvelteKit application, and SHALL NOT use a cross-origin `<iframe>` pointing at the nanobot gateway for the `/agent` page or the leads AI-assistant drawer.

#### Scenario: Agent page renders embedded UI
- **WHEN** an authenticated user navigates to `/agent`
- **THEN** the CRM page renders the agent UI inside the page's own document (no nested browsing context / iframe), and the agent UI is interactive (can send messages and receive responses)

#### Scenario: Leads drawer renders embedded UI
- **WHEN** an authenticated user opens the AI-assistant drawer on the leads page
- **THEN** the same embedded agent UI is mounted inside the drawer without an iframe, reusing the active agent session
- **AND** unmounting the drawer cleanly tears down the agent UI without leaving background timers, sockets, or duplicate listeners

### Requirement: Host initializes the agent with a signed identity credential

The embedded agent UI SHALL obtain the caller's signed credential from the CRM and initialize the gateway session with it; the credential SHALL be passed programmatically through the host-to-agent integration API rather than being injected into a URL hash.

#### Scenario: Successful identity-aware initialization
- **GIVEN** an authenticated CRM user with an organization profile
- **WHEN** the CRM mounts the agent UI
- **THEN** the CRM requests a signed credential from the CRM backend and passes it to the agent UI as an initialization parameter
- **AND** the agent UI calls the gateway bootstrap with that credential and receives a WebSocket token and API token
- **AND** subsequent agent operations are scoped to that user and organization (user A cannot see user B's sessions; admins can see all), identical to the pre-change behavior

#### Scenario: Credential request fails
- **GIVEN** the CRM cannot obtain a signed credential (e.g. API error / expired login)
- **WHEN** the CRM attempts to mount the agent UI
- **THEN** the agent UI SHALL NOT be initialized with an unauthenticated or forged session
- **AND** the user is shown a recoverable error state (e.g. re-authentication prompt), not a partially initialized agent

#### Scenario: Invalid or expired credential
- **GIVEN** a credential that is forged, tampered with, or expired
- **WHEN** the agent UI presents it to the gateway bootstrap
- **THEN** the gateway rejects it with an authorization error (HTTP 401/403)
- **AND** the embedded UI surfaces the failure instead of silently falling back to anonymous access

### Requirement: Host passes locale and theme to the agent UI

The CRM SHALL pass the active language and theme to the embedded agent UI through the integration API, so the agent UI renders consistently with the host application without reading them from URL query parameters.

#### Scenario: Locale and theme propagation
- **GIVEN** the CRM user has selected a non-default language (e.g. Chinese) and a theme (light/dark)
- **WHEN** the agent UI is mounted and when the user changes language/theme while it is mounted
- **THEN** the agent UI uses the language and theme values supplied by the host
- **AND** it does not depend on `lang` / `theme` URL query parameters that were used by the iframe implementation

#### Scenario: Session continuity across mount points
- **GIVEN** the user has an active agent session on `/agent`
- **WHEN** the user closes the leads drawer or navigates away and later re-opens the agent
- **THEN** the agent resumes the same active session as before (consistent with the prior iframe hash-restoration behavior)
- **AND** the session identifier is not exposed as a credential-bearing URL parameter

### Requirement: Gateway HTTP/WS API is reachable from the CRM through a same-origin proxy

The gateway SHALL be reachable through same-origin proxy prefixes on the CRM origin, not cross-origin (the gateway's `websockets` server is GET-only and cannot answer CORS preflight). Details are in the scenarios below.

#### Scenario: Embedded UI calls the gateway API through the proxy
- **GIVEN** the CRM frontend proxy maps `/nanobot-api` to the gateway (stripping the prefix) and `/nanobot-ws` to the gateway WebSocket
- **WHEN** the embedded agent UI calls a gateway HTTP endpoint (e.g. `GET /api/sessions`) or opens its WebSocket via the `/nanobot-ws` path
- **THEN** the request is same-origin (no CORS preflight) and is forwarded to the gateway, which returns the expected response
- **AND** the WebSocket handshake still dispatches on the gateway's literal `ws_path` after the proxy rewrites the prefix

#### Scenario: Proxy exposes only the two gateway prefixes
- **GIVEN** the CRM frontend's other proxies (e.g. `/api` to Django) remain unchanged
- **WHEN** a request is made to a path that is not `/nanobot-api` or `/nanobot-ws`
- **THEN** it is handled by the existing CRM routing and is not forwarded to the gateway

#### Scenario: Credential/token requirements remain enforced behind the proxy
- **GIVEN** a request forwarded by the proxy with no or invalid API/WS token
- **WHEN** it targets a protected gateway endpoint or WebSocket handshake
- **THEN** the gateway rejects it (HTTP 401/403 or handshake failure); the proxy only forwards bytes and does not grant access

### Requirement: Agent directory name is consistent across tooling and documentation

The agent source directory SHALL be named `Agent/nanobot-agent`, and all启动时/构建/配置/脚本/文档 references to the old `nanobot-main` path SHALL be updated so that a clean checkout can start, build, and import the agent without referencing the old name.

#### Scenario: Clean start after rename
- **GIVEN** a checkout where the directory is `Agent/nanobot-agent` and all references have been updated
- **WHEN** the operator runs the standard startup script (`start-all.bat`)
- **THEN** the agent gateway starts, the editable install resolves to `Agent/nanobot-agent`, and the agent UI is reachable
- **AND** no runtime step references a non-existent `nano-bot-main` / `nanobot-main` path

#### Scenario: No stale old-path references
- **GIVEN** the rename change is applied
- **WHEN** a repository-wide search for `nanobot-main` is performed (excluding git history and archived backups)
- **THEN** no active code, script, config, or documentation reference to `nanobot-main` remains
