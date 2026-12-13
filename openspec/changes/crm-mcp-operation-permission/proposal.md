# Proposal: crm-mcp-operation-permission

## Out of Scope（先明确不做什么）

- **不改 CRM 后端角色 / RLS 权限模型**：`role=ADMIN/USER`、`has_sales_access`、`has_marketing_access` 及后端 Postgres RLS 策略不变。操作类型权限是 MCP 层的额外约束，不是后端鉴权替代品。
- **隐藏 nanobot 工作区访问模式 UI**：`restricted` / `full` 的前端控件（`WorkspaceAccessMenu`）从前端彻底移除，不再对用户展示。后端沙箱逻辑代码保留，但加 `# HIDDEN` 注释标注为已废弃/隐藏。本 change 只对 MCP 工具的操作类型做分级，不涉及 Shell/Filesystem 工具。
- **不引入新的权限存储系统**：操作许可与现有会话凭证（HMAC 签名凭证）合并传递，不单独建 DB 表或 Redis 键。
- **不改 `crm_api` 工具的 HTTP 方法→操作类型映射规则之外的行为**：`crm_api` 仍可调用全部 230+ 端点，只是调用前多一道操作类型预检。
- **不改 MCP 工具函数签名或返回结构**：工具入参、出参、错误格式（`{"__error__": True, ...}`）保持一致，仅在工具函数体首行加操作类型守卫。

## Why

当前 MCP 层的权限模型是**角色驱动**的（`admin` / `sales` / `marketing`），粒度粗：一个有 `has_sales_access=True` 的用户，读、写、删除全部放行，只要路径正则匹配规则表。这意味着：

1. **无法区分「读取」和「删除」的敏感度差异** — 一个只应读数据的销售角色，误触发删除操作不会被 MCP 层拦截（只能靠后端兜底）。
2. **AI agent 的操作风险不可控** — 用户开启对话后，AI 可以自动执行删除类操作（如 `lead_delete`、`lead_pipeline_delete`），没有「本次会话允许删除」的显式授权。
3. **多 CRM 系统操作需要细粒度许可** — 未来接入多个 CRM 实例时，不同实例、不同操作类型应有独立的权限开关，而不是全局一刀切。

用户提出：改成**操作类型多选**（默认读、修改可选、删除默认不勾选），让 AI 的操作权限在会话级别可控。

## What Changes

- **MCP 工具操作类型分类**：给 `opencrm_server.py` 中每个工具标注 `read` / `write` / `delete`；`crm_api` 按 HTTP 方法动态判定。
- **操作类型权限守卫**：MCP 层增加 `_check_operation_permission(operation)` 预检，读/写/删三级独立开关，操作未被授权时返回明确 403 错误（不泄露数据）。
- **凭证扩展**：在现有 HMAC 签名凭证 payload 中新增 `allowed_ops` 字段（`{"read": true, "write": bool, "delete": bool}`），由 Django 签发端按用户选择写入，MCP 端解析后做预检。
- **向后兼容**：旧凭证无 `allowed_ops` → 降级为「只读」模式（read=True, write=False, delete=False）。
- **隐藏工作区访问模式 UI**：从前端移除 `WorkspaceAccessMenu` 组件的渲染入口（`ThreadComposer.tsx` 中删除引用），后端沙箱代码保留但加 `# HIDDEN — superseded by crm-operation-permissions` 注释。
- **WebUI CRM 操作权限多选 UI**：在 nanobot WebUI 聊天输入区新增 CRM 操作权限多选控件（读取默认勾选且不可取消、修改默认勾选可取消、删除默认不勾选可勾选），替代原工作区访问模式的位置，选择随 WebSocket 会话元数据传给后端。
- **后端凭证签发扩展**：Django `agent_views.py` 的凭证签发增加 `allowed_ops` 参数来源（从 nanobot 会话 metadata 读取或默认值）。

## Capabilities

### New Capabilities

- `crm-operation-permissions`: AI 代理经 MCP 访问 CRM 数据时的操作类型分级许可（读/写/删），含凭证扩展、MCP 预检、WebUI 多选 UI。

### Modified Capabilities

- 无（项目当前无已归档 main specs；`agent-mcp-permissions` 行为由新 capability 扩展覆盖）。

## Impact

- **MCP server**：`Agent/mcp/opencrm_server.py` — 工具操作类型表、操作权限预检函数、`crm_api` 动态判定。
- **凭证链（后端）**：`backend/common/views/agent_views.py` — `NanobotCredentialView` / `McpTokenExchangeView` 的 payload 新增 `allowed_ops` 字段；`_decode_credential` 兼容旧凭证。
- **凭证链（nanobot）**：`Agent/nanobot-agent/nanobot/webui/identity.py` — 凭证签发逻辑；`Agent/nanobot-agent/nanobot/channels/websocket/runtime.py` — 会话 metadata 传递 `crmOperationPermissions`。
- **MCP 工具客户端**：`Agent/nanobot-agent/nanobot/agent/tools/mcp.py` — caller credential 注入时携带 `allowed_ops`。
- **WebUI 前端**：`Agent/nanobot-agent/webui/src/components/thread/ThreadComposer.tsx` — 移除 `WorkspaceAccessMenu` 渲染入口；新增 `CrmPermissionControls.tsx` — CRM 操作权限多选 UI；`WorkspaceControls.tsx` — `WorkspaceAccessMenu` 组件加 `# HIDDEN` 注释保留但不再引用；`Agent/nanobot-agent/webui/src/lib/types.ts` — 类型扩展。
- **测试**：`Agent/mcp/test_opencrm_server_permissions.py` — 新增操作类型权限测试用例。