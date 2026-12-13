# Tasks

## 1. Config and shared crm-context writer/reader foundation

- [x] 1.1 Add config to `Agent/crm-context/` (and Django settings) for: master enable (default True), `store_root` (default `Agent/crm-context/store`), hot-region N (default 50), archive schedule; verify by loading config and asserting defaults plus invalid-N fallback in a unit test.
- [x] 1.2 Implement document path resolution `store/{uid}/{org}/operations.md` from a verified uid/oid, with path traversal protection; verify a unit test that a malicious uid/org with slashes or `..` is rejected.
- [x] 1.3 Implement document formatting (sections: recent active modules, recent operations newest-first with timestamp/action/entity type/name/ID, deduplicated entity quick-reference); verify a unit test renders a known Activity list into expected Markdown.

## 2. Real-time append via audit signals

- [x] 2.1 Implement an append writer in `Agent/crm-context/` that adds one operation line to a user/org document with a per-file lock and swallows/logs I/O errors; verify a unit test that two concurrent appends produce both lines and valid Markdown.
- [x] 2.2 Hook the append writer into the existing `Activity` signal path in `backend/common/signals.py` for CREATE/UPDATE/DELETE of core entities, gated by the master switch; verify a Django test that renaming a lead writes an UPDATE entry to the correct user/org document immediately.
- [x] 2.3 Verify failure isolation with a Django test that an unwritable store directory does not raise from the signal and the CRM operation still succeeds.

## 3. Bounded hot region and archival

- [x] 3.1 Implement consolidation that keeps the newest N operations in `operations.md` and moves older entries to `archive/{date}.md`, rebuilding the entity quick-reference; verify a unit test with 70 operations and N=50 that 50 remain and 20 are archived.
- [x] 3.2 Add a consolidation entry point (management command or Celery beat task) wired to the configured schedule; verify a test that running it twice is idempotent and creates no archive when under the limit.

## 4. Identity-bound MCP read tool

- [x] 4.1 Add MCP tool `operation_context_read` in `Agent/mcp/opencrm_server.py` that takes no identity/path arguments and returns the document for the credential-derived uid/oid via the shared reader; verify a unit test that it reads store/U/O for a valid credential.
- [x] 4.2 Verify isolation: a test that an agent call cannot supply another uid/org/path to read someone else's document, and that only the caller's document is returned.
- [x] 4.3 Verify fail-closed behavior: a test that a missing, tampered, or expired credential is rejected by the tool exactly as by other MCP tools, with no document content returned.
- [x] 4.4 Verify empty-history behavior: a test that a user/org with no document gets an empty/"no history" result and the agent turn continues normally.

## 5. Remove the earlier per-message injection implementation

- [x] 5.1 Remove `collectPageContext`/`pageContext` from `hosted.ts`, `NanobotFrame.svelte`, `nanobot-client.ts`, `types.ts`, and the `/leads` page identifiers; verify `npm run check` passes and no references to `collectPageContext`/`opContext` remain under `webui/src` and `frontend/src`.
- [x] 5.2 Remove WS `op_context` parsing and `RuntimeContextBlock` injection from `websocket/runtime.py`, and the `GET /api/agent/operation-context/` view + URL registration in `agent_views.py`/`urls.py`; verify `py_compile` passes and no `operation-context` route or `op_context` references remain.
- [x] 5.3 Remove or repurpose the obsolete `crm-context` gateway/HTTP helpers (gateway.py, schema normalize/should-build, blocks renderer for per-message use) while keeping config/catalog/writer helpers; verify unit tests for the retained helpers still pass.
- [x] 5.4 Rebuild hosted WebUI assets (`npm run build:hosted`) and bump the `agent.js` cache version in `NanobotFrame.svelte`; verify the built asset exists and the version query is incremented.

## 6. End-to-end verification and documentation

- [x] 6.1 Add an end-to-end test: a lead rename by user U/org O produces a document entry, and `operation_context_read` under U/O returns it while another user's credential cannot; verify the test passes with no cross-user data.
- [x] 6.2 Document the store layout, config switches, and how the agent invokes `operation_context_read` in the change's design notes; verify the documented path matches the implementation by reading a generated document from a test.
- [x] 6.3 Run the full relevant test suites (crm-context unit tests, backend agent/signal tests, WebUI op-context/hosted tests) and verify all pass with no stale per-message injection references.
