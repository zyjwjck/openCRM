# Spec Delta: crm-operation-permissions

## Purpose

AI 代理经 MCP 访问 CRM 数据时，对操作按读/写/删三级分级许可。未授权的操作类型在 MCP 层被明确拒绝并告知，不泄露越权数据。

## ADDED Requirements

### Requirement: MCP 工具操作类型分类

系统 SHALL 将 `opencrm_server.py` 中所有具名工具标注为 `read`、`write` 或 `delete` 三种操作类型之一。

`crm_api` 通用工具 SHALL 在运行时根据 HTTP 方法动态判定操作类型：GET → read，POST/PUT/PATCH → write，DELETE → delete。

#### Scenario: 具名工具操作类型正确标注

- **WHEN** AI agent 调用 `lead_list` 或 `contact_list`
- **THEN** 系统判定操作类型为 `read`

#### Scenario: crm_api 动态判定

- **WHEN** AI agent 调用 `crm_api(method="DELETE", path="/api/leads/<id>/")`
- **THEN** 系统判定操作类型为 `delete`

### Requirement: 操作类型权限预检

MCP server SHALL 在执行任何工具调用前检查当前会话是否授权了该操作类型。未授权时 SHALL 返回 `{"__error__": True, "status_code": 403, "message": ...}` 格式的明确错误，且不执行实际操作。

#### Scenario: 读取操作始终允许

- **WHEN** 当前会话 `allowed_ops` 中 `read` 为 `true`（或旧凭证降级模式）
- **AND** AI agent 调用任一 `read` 类型工具
- **THEN** 操作正常执行，返回数据

#### Scenario: 写操作未授权时拒绝

- **WHEN** 当前会话 `allowed_ops` 中 `write` 为 `false`
- **AND** AI agent 调用 `lead_create` 或 `lead_patch`
- **THEN** MCP 返回 403 错误，消息包含"未授权 write 操作"，且 CRM 后端不收到请求

#### Scenario: 删除操作未授权时拒绝

- **WHEN** 当前会话 `allowed_ops` 中 `delete` 为 `false`（默认值）
- **AND** AI agent 调用 `lead_delete` 或通过 `crm_api` 发 DELETE 请求
- **THEN** MCP 返回 403 错误，消息包含"未授权 delete 操作"，且 CRM 后端不收到请求

### Requirement: 凭证扩展 allowed_ops

系统 SHALL 在 HMAC 签名凭证的 payload 中新增 `allowed_ops` 字段，值为 `{"read": true, "write": bool, "delete": bool}`。

凭证签发端（Django `agent_views.py`）SHALL 从 nanobot 会话 metadata 中读取用户选择的操作许可，未提供时使用默认值（`read=true, write=true, delete=false`）。

MCP server `_bind_call_identity()` SHALL 将 `allowed_ops` 从凭证 payload 提取到 `_current_identity` 上下文中。

#### Scenario: 凭证携带 allowed_ops

- **WHEN** Django 签发凭证时 nanobot 会话 metadata 指定 `crmOperationPermissions={"read": true, "write": true, "delete": false}`
- **THEN** 凭证 payload 中 `allowed_ops` 为 `{"read": true, "write": true, "delete": false}`

#### Scenario: 凭证缺少 allowed_ops 时降级

- **WHEN** 旧版凭证 payload 中无 `allowed_ops` 字段
- **THEN** MCP 降级为只读模式：`read=true, write=false, delete=false`

### Requirement: 隐藏 nanobot 工作区访问模式 UI

nanobot WebUI 聊天输入区 SHALL NOT 展示原工作区访问模式（`restricted` / `full`）控件。`ThreadComposer.tsx` 中 `WorkspaceAccessMenu` 的渲染入口 SHALL 被移除。

后端沙箱逻辑代码 SHALL 保留，但组件和关键函数 SHALL 加 `# HIDDEN` 注释标注为已废弃/隐藏。

#### Scenario: 工作区访问模式不再展示

- **WHEN** 用户打开任意聊天页面
- **THEN** 聊天输入区不出现「默认权限」/「完全访问权限」下拉菜单
- **AND** 聊天输入区仅展示 CRM 操作权限多选控件

#### Scenario: 后端沙箱代码保留

- **WHEN** 开发者查看 `WorkspaceControls.tsx` 和 `workspace_access.py`
- **THEN** 代码仍然存在且可运行
- **AND** 关键组件顶部有 `# HIDDEN` 注释

### Requirement: WebUI CRM 操作权限多选 UI

nanobot WebUI 聊天输入区 SHALL 展示 CRM 操作权限多选控件，包含三个选项：读取（默认勾选、不可取消）、修改（默认勾选、可取消）、删除（默认不勾选、可勾选）。该控件 SHALL 占据原工作区访问模式的位置。

用户修改选择后，SHALL 通过 WebSocket 元数据将 `crmOperationPermissions` 传递给后端，用于凭证签发。

#### Scenario: 默认权限展示

- **WHEN** 用户打开一个新的聊天
- **THEN** CRM 操作权限控件显示：读取☑（不可取消）、修改☑、删除☐

#### Scenario: 用户取消修改权限

- **WHEN** 用户取消勾选「修改」
- **AND** 随后 AI agent 尝试创建线索
- **THEN** MCP 返回 403 错误，AI 告知用户"当前会话未授权修改操作"

### Requirement: 后端 RLS 兜底不变

操作类型权限预检 SHALL NOT 替代后端 Django 的 JWT + RLS 鉴权。即使 MCP 层放行了某操作，Django 后端仍 SHALL 按原有角色模型和 RLS 策略做最终鉴权。

#### Scenario: MCP 放行但后端拒绝

- **WHEN** 用户有 `write` 权限但尝试删除其他用户创建的线索
- **AND** MCP 层放行（delete=true）
- **THEN** Django 后端按 RLS 规则拒绝，返回 403 或 404