# Proposal

## Out of scope

- 真实官网的嵌入集成（本 change 只提供独立 demo 路由，供演示与联调，不是可嵌入第三方官网的 SDK/iframe 组件）
- nanobot 引擎侧系统提示词与 MCP 工具白名单的运行时配置（这些在 nanobot 引擎侧，不在本仓库；本 change 只约定 demo 与后端/API 的契约）
- 留资数据的去重、反垃圾、验证码、邮件通知等生产级治理（demo 阶段不实现，但设计需留出扩展点）
- 把线索转成客户/商机的后续流程（现有 `lead_convert` 能力已覆盖）

## Why

当前 openCRM 的线索只能由登录用户在 CRM 内手工创建，官网留资、在线客服咨询、邮件咨询等外部来源无法自动进入 CRM。业务上需要一个可演示的端到端链路：访客在类似官网留资弹窗的表单里填写信息，系统即通过 AI（nanobot MCP）在 CRM 中创建一条线索，创建人标记为虚拟 Agent 用户，来源标记为"官网留资"，从而展示"AI 自动捕获线索"的核心价值并验证技术可行性。

## What Changes

- **新增独立 demo 路由**（SvelteKit，位于 `(app)` 之外或独立路径），展示一个参考 jsj.top/f/UFPJsq 风格的官网留资弹窗/页面，包含姓名、电话、邮箱、公司、咨询内容等字段与前端校验
- **新增后端“官网留资建线索”API**，接收表单数据，校验后**优先调用 nanobot MCP 的 `lead_create` 工具**创建线索；若 MCP 不可用/失败，则 **fallback 到后端直接创建**（使用现有 `LeadCreateSerializer` + 显式指定 `created_by` 为 Agent 用户）
- **新增虚拟 Agent 用户机制**：为每个组织创建一个专用虚拟 User + Profile（如 `agent-<org>` / `agent@system.local`），作为 AI 创建线索的 `created_by`，与真实用户区隔；提供幂等的获取/初始化逻辑
- **扩展线索来源枚举**：在 `LEAD_SOURCE` 增加 `website form`（官网留资），使 demo 创建的线索来源可识别、可筛选
- **新增 i18n 词条**：demo 页面文案与来源显示名在 en / zh 双语字典中补齐（无重复 key）
- **新增测试**：覆盖 MCP 成功、MCP 失败 fallback、Agent 用户创建幂等性、来源枚举、权限与参数校验

## Capabilities

### New Capabilities

- `website-lead-capture`: 从官网留资表单接收访客信息，经 AI 优先 + 后端兜底在 CRM 中创建线索，并以虚拟 Agent 用户为创建人、标记官网留资来源的端到端能力。

### Modified Capabilities

（无；当前项目没有已登记的 specs）

## Impact

- **前端**：新增 SvelteKit 路由与组件（留资表单、提交状态/结果视图）；新增对应 en/zh i18n keys
- **后端**：新增 API 端点（注册到 `common/urls.py` 的 `/api/agent/` 命名空间）；扩展 `LEAD_SOURCE` 枚举（含 migration）；新增虚拟 Agent 用户/Profile 的获取或初始化逻辑（可能含 data migration 或运行时幂等创建）
- **集成**：依赖 nanobot MCP 服务的 `lead_create` 工具可用；MCP 不可达时走后端 fallback，保证 demo 链路可用
- **权限**：新 API 为 demo/集成入口，需明确鉴权策略（建议：使用与 embedded nanobot 相同的 HMAC credential 机制或专用 API key，禁止匿名滥用；设计阶段确定）
- **数据**：新线索 `created_by` 指向虚拟 Agent 用户（`User` FK），`source='website form'`，归属 org 由鉴权上下文确定
