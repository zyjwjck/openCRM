# Design

## Context

See `proposal.md` for motivation and `specs/agent-user-operation-context/spec.md` for the behavior contract. This change replaces the earlier per-message runtime-injection design with a persistent, agent-pulled operation memory.

Current state observed in the codebase:

- **Conversation memory is file-based and separate**: `MemoryStore` (`nanobot/agent/memory.py`) writes `workspace/memory/MEMORY.md` + `history.jsonl`, loads into the system prompt via `build_system_prompt(include_memory=...)` (`agent/context.py:62-127`), and exposes file tools restricted to a single workspace (`memory.py:648-682`). This is the pattern to mirror for operations, but operations need per-user isolation which a single workspace does not provide.
- **nanobot has one workspace** (`config.workspace_path` ← `agents.defaults.workspace`, `config/schema.py:496-499`), shared by all WebUI users. The file tool's `allowed_dir` is that whole workspace. Therefore storing per-user documents inside the workspace and letting the agent `read_file` directly would let user A read user B's files — rejected.
- **MCP server already enforces caller identity**: `_mcp_request_ctx` carries `_meta.nanobotCredential`; `_credential_from_request()` (`opencrm_server.py:190-206`) + `_decode_credential()` (`:159-187`) resolve `uid/oid`, and identity enforcement fails closed when absent/invalid (`:525-548`). This is the natural, safe read gate.
- **Entity-level audit already exists**: `Activity` model (`common/models.py`) with `user(Profile)/action/entity_type/entity_id/entity_name/org`, written by signals (`common/signals.py`) on core-entity CREATE/UPDATE/DELETE. This is the sole source of operation events.
- **Earlier (to be removed) implementation**: frontend `collectPageContext`/`pageContext`, WS `op_context` parsing + `RuntimeContextBlock` injection, `GET /api/agent/operation-context/`, and the `Agent/crm-context/` helper package (catalog/config/schema/blocks/gateway/activity).

Constraints: multi-tenant isolation; no new trust boundary; operation memory must not touch conversation memory; the shared `Agent/crm-context/` package location is retained for the new writer/reader helpers.

## Goals / Non-Goals

**Goals:**
- Persist a durable, per-user/per-org operation document driven by real `Activity` events, not client-reported page state.
- Let the agent read its own operation history on demand via an identity-bound MCP tool — safe against cross-user reads, without per-message prompt injection.
- Keep the main document bounded (hot region + dated archives) so it does not grow without limit.
- Reuse the existing credential→identity chain and the shared `Agent/crm-context/` package; remove the earlier injection-based implementation.

**Non-Goals:**
- Button-level/network-level event capture; UI context panels; real-time push to the agent; changing permission enforcement; modifying nanobot's conversation memory (`MemoryStore`/`MEMORY.md`/`history.jsonl`).

## Decisions

### Decision 1: Operation events come from `Activity` signals, not the client
The writer is driven by the existing `Activity` audit records (entity CREATE/UPDATE/DELETE). No page-path or selected-entity reporting from the frontend is used. The document therefore describes what the user/CRM **did**, not what the user was looking at.

**Rationale:** Matches the user's definition ("用户操作 CRM 或 CRM 自己动作的记录和明细") and removes the earlier client-reported identifier surface entirely. **Alternative:** keep frontend reporting — rejected as redundant and a new trust boundary.

### Decision 2: File layout keyed by uid then org
Documents live at `Agent/crm-context/store/{uid}/{org}/operations.md`, with `archive/{date}.md` under the same directory. `uid` and `org` come from the signed credential, never from the model.

**Rationale:** Two-level keying prevents context bleed when one user switches organizations. **Alternative:** `{uid}/operations.md` only — rejected because org switching would mix contexts.

### Decision 3: Real-time append in the signal path, with a serialization lock
On each eligible `Activity` write, a writer appends one Markdown line to the target document. A per-file lock serializes concurrent appends so the file is never corrupted. Writer failures are logged and swallowed so the CRM operation is never affected.

**Rationale:** Freshness (user just renamed a lead → immediately visible) with negligible cost. **Alternative:** periodic rebuild only — rejected because of staleness and full-rewrite cost.

### Decision 4: Bounded hot region + dated archives
A periodic consolidation job keeps the newest N operations (default 50) in `operations.md` and moves older entries into `archive/{date}.md`. Config: master enable, hot-region N, store root, archive schedule. The entity quick-reference is rebuilt from the hot region plus recent archive entries.

**Rationale:** Stable file size; agent reads a compact, still-useful document. **Alternative:** unbounded append — rejected as the document grows forever.

### Decision 5: Single identity-bound MCP read tool, no file tools for operations
Add `operation_context_read` to `opencrm_server.py`. It resolves uid/oid from `_meta.nanobotCredential` via the existing `_credential_from_request()`/`_decode_credential()` chain and returns only `store/{uid}/{org}/operations.md`. It accepts no identity/path arguments from the model; missing/invalid credential fails closed. The agent invokes it when it needs history — it is not injected per message.

**Rationale:** A shared nanobot workspace makes direct `read_file` unsafe (cross-user leakage). The MCP tool is the existing, proven identity gate. **Alternative:** direct file read inside workspace — rejected (isolation break). **Alternative:** per-user nanobot workspaces — rejected as a large architecture change for this need.

### Decision 6: Remove the earlier injection implementation
Delete/neutralize: frontend `collectPageContext`/`pageContext` in `hosted.ts`, `NanobotFrame.svelte`, `nanobot-client.ts`, `types.ts`, `/leads` page identifiers; WS `op_context` parsing and `RuntimeContextBlock` injection in `runtime.py`; backend `GET /api/agent/operation-context/` view + URL. Rebuild hosted WebUI assets and bump `agent.js` cache version.

**Rationale:** The two mechanisms would duplicate data and confuse the agent; the user chose replacement.

### Decision 7: Shared logic stays in `Agent/crm-context/`
The writer (document formatting, append/lock, consolidation), config, and identity-to-path resolution live as framework-light Python in `Agent/crm-context/`. Django signals and the MCP tool call into it; URL/frame/component files remain in their owning projects only for removal.

**Rationale:** Keeps the new capability maintainable in one place, consistent with the earlier decision to centralize here.

Sequence diagram:

```mermaid
sequenceDiagram
    participant CRM as CRM user action
    participant SIG as Django Activity signal
    participant W as crm-context writer
    participant FS as store/{uid}/{org}/operations.md
    participant AG as Agent LLM
    participant MCP as operation_context_read tool
    CRM->>SIG: UPDATE Lead 3456互娱
    SIG->>W: on_activity(uid, org, action, entity...)
    W->>FS: append line (file lock)
    Note over W,FS: periodic consolidation -> archive/{date}.md
    AG->>MCP: "what did I work on recently?"
    MCP->>MCP: decode credential from _meta -> uid/oid
    MCP->>FS: read only store/{uid}/{org}/operations.md
    FS-->>MCP: document text
    MCP-->>AG: operation history (caller-scoped)
```

### Document format (verified against generated output)

The writer renders the following stable structure at `store/{uid}/{org}/operations.md`. Example produced by the implementation (uid/org truncated):

```
# 用户操作上下文 (Operation Context)
- 用户 uid: b032c4a5-ca40 | 组织 org: f6f0cd6e-cfdb
- 更新于: 2026-12-12 05:28

## 最近操作（最新在前）
  * [2026-12-12 02:20] 更新 线索 3456互娱（ID 941b3c09-f91d） — 名字：Alice→3456互娱；邮箱：old@x.com→new@x.com
  * [2026-12-12 02:19] 更新 工单 Expedite Bleeding Issue（ID a6906456）
  * [2026-12-12 02:18] 创建 线索 ACME 新客户（ID 8f2c）

## 活跃模块（最近操作涉及类型）
  * 线索

## 实体速查（去重）
  * [2026-12-12 02:20] 更新 线索 3456互娱（ID 941b3c09-f91d）
  * [2026-12-12 02:19] 更新 工单 Expedite Bleeding Issue（ID a6906456）
  * [2026-12-12 02:18] 创建 线索 ACME 新客户（ID 8f2c）
```

Operations are ordered newest-first by their `created_at` timestamp. The hot region is bounded by `AGENT_OP_CONTEXT_HOT_N`; overflow goes to `archive/{date}.md`. UPDATE entries carry field-level changes (old→new) captured by the pre_save/post_save signal pair and persisted in the `Activity.changes` JSON field, so the document shows what actually changed, not just that an update happened.

Agent invocation: the agent calls the `operation_context_read` MCP tool with **no arguments**. The tool resolves uid/org from the signed call credential and returns exactly this document for that identity (or "（暂无操作上下文记录）" if none). The agent cannot pass a user/org/path, so it cannot read another user's document.

## Risks / Trade-offs

- [File I/O in signal path adds latency to CRM writes] → Mitigation: async/best-effort append, swallow errors, keep writer tiny; signal only appends one line.
- [Concurrent multi-process writers could race] → Mitigation: per-file advisory lock; document that single-host deployment is assumed (SQLite-era local setup).
- [File store is local disk, not backed up like DB] → Mitigation: documents are derivable from the `activity` table; consolidation can rebuild from audit data; document recovery path in migration.
- [Agent may not know to call the tool] → Mitigation: clear tool description; optional one-line tool hint in system prompt (no per-message context injection).
- [Archive growth over very long time] → Mitigation: dated archives plus retention config; later change if needed.
- [Removing earlier injection changes agent behavior] → Mitigation: single change removes all pieces together; verify no residual `op_context`/`collectPageContext` references.

## Migration Plan

1. Add config and `Agent/crm-context/` writer/reader helpers; enabled by default (opt-out via `AGENT_OP_CONTEXT_ENABLED=false`); verify unit tests pass.
2. Wire `Activity` signals to append; verify a rename writes a document entry immediately (same as the verified "3456互娱" case).
3. Add `operation_context_read` MCP tool with identity resolution; verify same-identity read and cross-user/cross-org rejection with tests.
4. Add consolidation command/schedule; verify hot-region limit and archive creation.
5. Remove the earlier injection pieces (frontend/WS/backend endpoint) and rebuild WebUI; verify no per-message block is generated and no stale references remain.
6. Rollback: disable config to stop writes; the earlier injection is not restored automatically — reverting requires re-applying the removed pieces from version control.

## Open Questions

None that block specs, design, or task breakdown. Exact config key names and consolidation trigger (management command vs Celery beat) are implementation details resolved during coding without changing behavior.
