# Proposal: align-nanobot-mcp-permissions

## Out of Scope（先明确不做什么）

- **模块多选范围保持提示词约束**：`crm_modules` 仍只作为 RuntimeContext 提示词，不升级为服务端硬校验；本次只对齐"用户身份"。
- **不处理 OpenAI 兼容入口**：`/v1/chat/completions` 的 `apiKey=""` 与固定 session 问题不在本次范围。
- **不处理 identitySecret 密钥管理**：明文硬编码、与 Django 端密钥配对校验不在本次范围。
- **不改 CRM 后端权限模型**：`role` / `has_sales_access` / `has_marketing_access` 等既有权限定义与业务 view 逻辑不变。
- **不改 WebUI 模块选择器 UI**。
- **不实现 per-session 模块范围持久化**。

## Why

当前两条 AI 接入路径的权限模型不一致：nanobot WebUI 已通过 Django 签发的 HMAC 凭证实现用户/组织级会话隔离，但 AI 真正操作 CRM 数据时走的是 MCP server 使用 `Agent/mcp/config.json` 中**单一静态账号（默认 admin）**访问 Django。结果是：`user1` 与 `admin` 在 CRM 里登录使用 AI 助手时，AI 对数据的实际访问权限完全相同（都是配置账号的权限），且 gateway→MCP（8100）之间无鉴权（`auth: null`、`headers: {}`）。这构成实际的越权风险，也让"AI 助手代表当前用户操作"的语义不成立。

## What Changes

- **透传当前 CRM 用户身份到 MCP**：把 WebUI 会话已校验的 `CallerIdentity(uid/oid/email/is_admin)` 绑定到 MCP 工具调用，MCP 以该用户身份（而非单一配置账号）访问 CRM Django API。
- **MCP server 自身鉴权**：gateway→MCP 8100 之间增加鉴权（绑定调用方身份的短期凭证 + MCP 端校验），阻止本地任意进程无凭证调用全部工具。
- **权限不足的明确拒绝**：当当前用户无权执行某操作时，MCP 工具返回明确的 403 类错误（说明"当前用户无权执行"），LLM 据此告知用户，不泄露越权数据；不依赖 fail-open。
- **保留既有身份体系**：复用 Django 签名凭证与 WebUI 会话 owner 隔离机制，不重新设计身份模型。
- **BREAKING**：MCP server 不再支持无鉴权直连（8100 需携带有效凭证）；原有依赖 `auth: null` 直连的本地脚本需提供凭证。

## Capabilities

### New Capabilities

- `agent-mcp-permissions`: AI 代理经 MCP 访问 CRM 数据时的用户身份透传、MCP 服务端鉴权，以及权限不足时的拒绝行为。

### Modified Capabilities

- 无（项目当前无已归档 main specs；相关行为由新增 capability 承载）。

## Impact

- **后端 / 网关**：`Agent/nanobot-agent/nanobot/webui/identity.py`、`gateway_tokens.py`、`channels/websocket/runtime.py`（身份从会话绑定到工具调用出站上下文）、`nanobot/agent/tools/mcp.py`（MCP 客户端按会话注入身份凭证）。
- **MCP server**：`Agent/mcp/opencrm_server.py`（接收并校验调用方凭证、按调用方身份构造 CRM 客户端、拒绝 fail-open、返回明确错误）、`Agent/mcp/config.json`（鉴权配置）。
- **配置**：`.nanobot/nanobot.config.json` 的 MCP 客户端鉴权配置（替换 `auth: null` / `headers: {}`）。
- **CRM 后端**：复用 `backend/common/views/agent_views.py` 的签名凭证；如需为 MCP 委托签发短期凭证，可能新增 narrowly-scoped 端点（在 `common/urls.py` 正确命名空间注册）。
- **不影响的模块**：CRM 业务 API 与权限判定逻辑、WebUI 模块选择器 UI、OpenAI 兼容入口、identitySecret 管理。
