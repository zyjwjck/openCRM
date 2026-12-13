# Spec Delta

## Purpose

Persists a per-user, per-organization document of CRM operation history (what the user or CRM did to which entities) and lets the embedded agent read only its own caller-scoped document on demand, parallel to nanobot's conversation memory and strictly isolated by authenticated identity.

## ADDED Requirements

### Requirement: Operation context is persisted as a per-user per-org document

The system SHALL maintain a durable Markdown document at `Agent/crm-context/store/{uid}/{org}/operations.md` for each user and organization, containing structured sections: most-recent-active modules, recent operations (newest first, each with timestamp/action/entity type/entity name/ID), and a deduplicated entity quick-reference.

#### Scenario: Document reflects a recent rename
- **GIVEN** user U in org O renamed a lead to "3456互娱"
- **WHEN** the operations document for U/O is inspected
- **THEN** it contains an entry for that UPDATE of the lead with its timestamp, action, entity type, display name, and ID

#### Scenario: Documents separated by user and org
- **GIVEN** user A and user B, and user A belongs to two orgs O1 and O2
- **WHEN** operations from each context are written
- **THEN** three separate documents exist at store/A/O1, store/A/O2, store/B/O... and none contains another context's operations

### Requirement: Operation entries are appended in real time by the audit signal path

The system SHALL append an operation entry to the caller's document synchronously when an entity-level CREATE/UPDATE/DELETE activity is recorded by the existing audit signals, serializing writes so concurrent operations do not corrupt the document.

#### Scenario: Rename writes immediately
- **GIVEN** an entity-level UPDATE is committed for user U/org O
- **WHEN** the audit signal for that UPDATE fires
- **THEN** the document for U/O gains a new entry for the operation without waiting for a periodic job

#### Scenario: Concurrent appends do not corrupt the file
- **GIVEN** two operations for the same user/org complete near-simultaneously
- **WHEN** both append to the document
- **THEN** both entries are present and the document remains valid Markdown

### Requirement: Hot region is bounded and older operations are archived

The system SHALL keep at most a configured number of recent operations (default 50) in the main document and SHALL move older operations to an `archive/{date}.md` file under the same user/org directory, keeping the main document size stable.

#### Scenario: Exceeding the hot-region limit
- **GIVEN** the hot-region limit is 50 and the user has 70 operations
- **WHEN** consolidation runs
- **THEN** the main document keeps the 50 most recent operations and the 20 older ones are preserved in an archive file

#### Scenario: No operations to archive
- **GIVEN** the user has fewer operations than the hot-region limit
- **WHEN** consolidation runs
- **THEN** no archive file is created and the document is unchanged

### Requirement: Agent reads operation context only through an identity-bound MCP tool

The system SHALL expose a single MCP tool that, when invoked by the agent, derives the caller's user and organization from the signed credential in the MCP call metadata and returns only the document for that identity; the tool SHALL NOT accept a user id, org id, or file path from the model.

#### Scenario: Agent asks for its own operation context
- **GIVEN** an authenticated WebUI session for user U in org O and the agent decides it needs operation history
- **WHEN** the agent calls the operation-context tool with no identity arguments
- **THEN** the tool returns the content of store/U/O/operations.md (or an empty result if none exists)

#### Scenario: Cross-user access is impossible
- **GIVEN** the agent for user A attempts to read user B's context by supplying B's user id or a path in the tool arguments
- **WHEN** the tool processes the call
- **THEN** no such arguments are honored and only A's own document is ever readable

#### Scenario: Missing or invalid credential fails closed
- **GIVEN** an MCP call without a valid signed credential in metadata
- **WHEN** the operation-context tool is invoked
- **THEN** the call is rejected and no document content is returned

### Requirement: Operation identity resolution is consistent with existing MCP identity enforcement

The operation-context tool SHALL use the same credential decoding and identity-enforcement path as other CRM MCP tools, so a credential rejected elsewhere is rejected here too.

#### Scenario: Same credential accepted across tools
- **GIVEN** a valid session-bound credential that other CRM MCP tools accept
- **WHEN** the operation-context tool is called with that credential
- **THEN** the tool resolves the same uid/oid and returns the matching document

#### Scenario: Tampered credential rejected
- **GIVEN** a credential whose signature or expiry is invalid
- **WHEN** the operation-context tool is called
- **THEN** it is rejected identically to other MCP tools

### Requirement: Graceful degradation

The system SHALL continue normal operation when writing or reading the document fails, or when no document exists yet, without exposing errors to the user or breaking the agent turn.

#### Scenario: No document yet
- **GIVEN** user U/org O has never had an operation written
- **WHEN** the agent calls the operation-context tool
- **THEN** an empty or "no history" result is returned and the turn continues normally

#### Scenario: Write failure
- **GIVEN** the store directory is temporarily unwritable
- **WHEN** an audit signal tries to append an operation
- **THEN** the error is logged and the CRM operation itself is not affected

### Requirement: Operation memory is independent from conversation memory

The system SHALL keep the operation-context documents separate from nanobot's conversation memory files (`MEMORY.md`, `history.jsonl`, `SOUL.md`, `USER.md`), so neither mechanism reads or modifies the other's data.

#### Scenario: Both memories coexist
- **GIVEN** a user has both conversation memory and operation history
- **WHEN** the agent reads each
- **THEN** conversation memory contains only dialogue-derived content and the operation document contains only CRM action records

## REMOVED Requirements

### Requirement: Context is generated per user message and scoped to the caller

**Reason**: Replaced by persistent documents read on demand by the agent through an identity-bound MCP tool; per-message runtime injection is no longer the delivery mechanism.

**Migration**: Disable and remove the per-message `op_context` parsing, `RuntimeContextBlock` generation, and `GET /api/agent/operation-context/` endpoint; previously transient context was never persisted, so no user data migration is required.

### Requirement: Context is injected implicitly and hidden from the user transcript

**Reason**: Context is no longer injected into every message; the agent reads a persistent document via a tool only when needed, so there is no per-message hidden block to strip.

**Migration**: Remove the gateway `RuntimeContextBlock` generation for operation context; the existing runtime-context mechanism remains for other providers.
