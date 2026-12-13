# Proposal

## Why

用户希望智能体能高效了解"具体用户操作了 CRM 的什么数据、最近做了什么"，用于回答"我之前在处理什么线索"这类问题，避免反复询问用户。这本质是一份**平行于 nanobot 对话记忆（`memory/MEMORY.md` + `history.jsonl`）的操作行为记忆**：对话记忆记"用户与 agent 说了什么"，本能力记"用户/CRM 对数据做了什么"（由 `Activity` 审计流驱动）。上一版通过在每条用户消息里现算并注入运行时上下文实现，但需要前端上报页面/选中实体、每轮增加 prompt token，且上下文是临时品、关机即逝、无法被 agent 主动翻阅。用户决定改为持久化文件 + 自主翻阅方案。

## What Changes

- **持久化操作上下文文档**：按 `Agent/crm-context/store/{uid}/{org}/operations.md` 存放每个用户、每个组织独立的操作上下文文件。格式为结构化 Markdown：最近活跃模块、最近操作（最新在前、带时间戳/动作/实体类型/实体名/ID）、实体速查（去重）。
- **实时追加写入（主）**：通过 Django `Activity` signal 在实体 CREATE/UPDATE/DELETE 时实时 append 到对应用户/组织的文件，加文件锁串行化。
- **定期压缩归档（辅）**：后台周期性任务把热区（最近 N 条，默认 50）之外的旧操作归档到 `archive/{date}.md`，保持主文件稳定大小。
- **受控读取入口（MCP tool）**：新增 MCP tool `operation_context_read`，从 MCP 调用的 `_meta.nanobotCredential` 解析 caller 的 uid/oid，**只读取并返回该身份对应文件**；agent 在需要时自主调用，不随每条消息自动注入。
- **移除上一版的注入路径**：撤销前端 `collectPageContext`/`pageContext` 上报、`NanobotFrame` 透传、`/leads` 页面标识、网关 `op_context` 解析与 `RuntimeContextBlock` 注入、后端只读查询端点 `GET /api/agent/operation-context/`——操作的读取改为 agent 经 MCP tool 自主完成。
- **隔离保证**：文件路径由凭证解出的 uid/oid 拼接，agent 无法传他人路径；用户 A 无法读取用户 B 的上下文，切组织时上下文不串。
- **保留对话记忆机制不变**：本能力不修改 nanobot 现有 `MemoryStore` / `MEMORY.md` / `history.jsonl`，两者平行共存。

## Capabilities

### New Capabilities

- `agent-user-operation-context`: 以持久化文档形式为内嵌 agent 提供按用户/组织隔离的 CRM 操作行为记忆（最近操作与实体速查），由审计信号实时写入，agent 经身份化 MCP tool 按需自主翻阅，从而理解用户近期操作历史而无需用户复述。

### Modified Capabilities

（无已登记 specs）

## Impact

- **Agent 存储目录**：新增 `Agent/crm-context/store/{uid}/{org}/operations.md` 与 `archive/`；需 `.gitignore` 排除用户数据。
- **后端 Django**：`common/signals.py` 的 Activity 写入点挂接文件 append writer（`Agent/crm-context/` 内纯 Python 模块）；新增压缩归档 management command 或 celery 周期任务；新增配置项（总开关、热区条数、基础目录、归档周期）。
- **MCP server**：`Agent/mcp/opencrm_server.py` 新增 `operation_context_read` tool，复用现有 `_credential_from_request()` / `_decode_credential()` 身份链；无需访问 Django API。
- **清理上一版改动**：撤销 `hosted.ts` / `NanobotFrame.svelte` / `nanobot-client.ts` / `types.ts` / `websockets runtime.py` / `agent_views.py` 端点与 URL / 前端 `/leads` 页面标识；重建 WebUI 产物并 bump 版本。
- **安全**：仍依赖 `credential(uid/oid) → _decode_credential → 文件路径` 身份链；MCP identity enforcement 保证无凭证 fail closed；不引入新信任边界。
- **测试**：覆盖按身份读对应用户文件、跨用户/跨组织隔离、无凭证拒绝、signal 实时写入、压缩归档边界、配置开关、与对话记忆互不干扰。
