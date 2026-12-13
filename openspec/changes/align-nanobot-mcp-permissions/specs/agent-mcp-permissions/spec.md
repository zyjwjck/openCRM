# Spec Delta: agent-mcp-permissions

## Purpose

Defines how an embedded CRM AI session's authenticated user identity is carried through the nanobot gateway and MCP server so that CRM data access is performed with that user's own permissions, and how unauthorized operations are rejected.

## ADDED Requirements

### Requirement: Caller identity is bound to every MCP tool invocation

For an embedded CRM AI session, the MCP tool call SHALL be executed under the identity of the CRM user whose signed credential bootstrapped that session, not under a single shared service account.

#### Scenario: A normal user's tool call runs as that user
- **GIVEN** a user `user1` (non-admin) is signed in to CRM and the AI assistant has bootstrapped with `user1`'s signed credential
- **WHEN** the assistant invokes an MCP tool that reads CRM records
- **THEN** the MCP server issues the underlying CRM API request with `user1`'s identity and org context
- **AND** the visible data is restricted to what `user1` is permitted to see

#### Scenario: An admin's tool call runs as that admin
- **GIVEN** an admin user's session has bootstrapped with a valid admin credential
- **WHEN** the assistant invokes an MCP tool that reads CRM records
- **THEN** the MCP server issues the CRM API request with the admin's identity and org context
- **AND** admin-level visibility applies

#### Scenario: Sessions of different users cannot share identity
- **GIVEN** two AI sessions bootstrapped by `user1` and `admin` respectively
- **WHEN** each invokes the same MCP tool
- **THEN** the two invocations are executed with distinct CRM identities
- **AND** neither session can use the other's permissions

### Requirement: Gateway-to-MCP calls require authentication

The MCP server SHALL reject tool calls that do not carry a valid, session-bound credential; unauthenticated direct access to its tools MUST be denied.

#### Scenario: Unauthenticated direct call is rejected
- **GIVEN** the MCP server is listening on its configured endpoint
- **WHEN** a caller sends a tool request without a credential
- **THEN** the MCP server rejects the request with an authentication error
- **AND** no CRM tool is executed

#### Scenario: Valid session-bound credential is accepted
- **GIVEN** a nanobot gateway holds a credential bound to the current session identity
- **WHEN** it calls the MCP server with that credential
- **THEN** the MCP server accepts the request and resolves the caller identity

#### Scenario: Tampered or expired credential is rejected
- **GIVEN** a caller presents a modified or expired credential to the MCP server
- **WHEN** the MCP server validates it
- **THEN** the request is rejected with an authentication error
- **AND** no CRM tool is executed

### Requirement: Unauthorized operations return an explicit, non-leaking error

When the resolved caller lacks permission for a requested operation, the MCP tool SHALL return an explicit authorization error and MUST NOT perform the operation or disclose out-of-scope data.

#### Scenario: Non-admin denied an admin-only operation
- **GIVEN** the resolved caller is a non-admin CRM user
- **WHEN** the assistant invokes a tool that requires admin privilege
- **THEN** the tool returns an explicit error stating the current user is not authorized
- **AND** the underlying CRM operation is not performed

#### Scenario: Backend permission result unavailable is not treated as success
- **GIVEN** the MCP server cannot resolve the caller's permission information
- **WHEN** a tool call is made
- **THEN** the call is denied rather than allowed
- **AND** an explicit authorization error is returned

#### Scenario: Cross-organization access is denied
- **GIVEN** the resolved caller belongs to organization A
- **WHEN** a tool call targets data belonging to organization B
- **THEN** the tool returns an authorization error
- **AND** no data from organization B is returned

### Requirement: Existing WebUI session isolation is preserved

The change SHALL NOT weaken the existing signed-credential bootstrap and per-user session ownership isolation of the nanobot WebUI.

#### Scenario: User isolation still holds
- **GIVEN** a normal user and an admin each have an AI session
- **WHEN** the normal user requests the session list
- **THEN** only sessions owned by that user are visible
- **AND** the admin can still see all sessions within the org

#### Scenario: Missing bootstrap credential still fails
- **GIVEN** identity enforcement is enabled
- **WHEN** a bootstrap request omits the signed credential
- **THEN** the request is rejected with 401
- **AND** no session token is issued

### Requirement: Prompt-level module scope remains non-enforcing

The `crm_modules` module selection SHALL remain a prompt-level hint only and MUST NOT be interpreted as an authorization boundary by the MCP server.

#### Scenario: Module hint does not grant permission
- **GIVEN** a session's prompt scope includes a module the caller is not permitted to access
- **WHEN** the assistant invokes a tool for that module
- **THEN** CRM user permissions apply and the operation is denied if unauthorized
- **AND** the prompt hint does not override the denial

#### Scenario: Empty module hint leaves permissions unchanged
- **GIVEN** a session has no `crm_modules` selection
- **WHEN** tools are invoked
- **THEN** the caller's CRM permissions are the only access control applied
