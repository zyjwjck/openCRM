# Tasks: crm-mcp-operation-permission

## Phase 1: MCP Server 工具分类与预检

- [x] 1.1 在 `Agent/mcp/opencrm_server.py` 新增 `_TOOL_OPERATIONS` 字典和 `_crm_api_operation` 函数，覆盖全部 23 个具名工具。验证：`python -c "from opencrm_server import _TOOL_OPERATIONS; assert len(_TOOL_OPERATIONS) >= 23"`

- [x] 1.2 实现 `_check_operation_permission(operation)` 函数：从 `_current_identity` 读取 `allowed_ops`，缺失时降级为只读（read=true, write=false, delete=false）。验证：`test_opencrm_server_permissions.py` 新增 `OperationPermissionTests` 类。

- [x] 1.3 增强 `safe_call` 装饰器：按工具名查 `_TOOL_OPERATIONS`，`crm_api` 按 HTTP 方法动态判定，在调用 `fn()` 前执行 `_check_operation_permission`。验证：单元测试 — 无 delete 权限时返回 403 且函数体不执行。

- [x] 1.4 确认 `_decode_credential` 能透传 `allowed_ops` 字段（payload 额外 dict 字段，无需改动）。验证：`test_decode_credential_with_allowed_ops`。

## Phase 2: 后端凭证签发扩展

- [x] 2.1 `backend/common/views/agent_views.py` 的 `NanobotCredentialView.get()` 中，从 `request.query_params` 读取 `allowed_ops`（JSON 字符串），缺省 `{read:true, write:true, delete:false}`，写入 payload。验证：`test_agent_mcp_permissions.py` 新增 `CredentialAllowedOpsTests`。

- [x] 2.2 确认 MCP 端 `_bind_call_identity()` 将 `allowed_ops` 从凭证 payload 提取到 `_current_identity`。验证：集成测试 — 签含 `allowed_ops` 的凭证 → `_bind_call_identity` → identity 中 `allowed_ops` 正确。

## Phase 3: nanobot 身份链传递

- [x] 3.1 `Agent/nanobot-agent/nanobot/webui/identity.py` `mint_mcp_call_credential` 接受 `allowed_ops` 参数并写入 payload，缺省时降级为只读。

- [x] 3.2 `Agent/nanobot-agent/nanobot/channels/websocket/runtime.py` 创建 MCP caller credential 时，从 session metadata 读取 `crmOperationPermissions` 并传入凭证铸造。

- [x] 3.3 `Agent/nanobot-agent/nanobot/agent/tools/mcp.py` caller meta 注入确保 `allowed_ops` 随凭证传递到 MCP server `_meta`（credential payload 已含 allowed_ops，MCP 端 `_bind_call_identity` 已提取）。

## Phase 4: WebUI 前端 — 隐藏工作区模式 + 新增 CRM 操作权限

- [x] 4.1 `Agent/nanobot-agent/webui/src/lib/types.ts` 新增 `CrmOperationPermissions` 接口。验证：`tsc -p tsconfig.build.json --noEmit` 通过。

- [x] 4.2 从 `Agent/nanobot-agent/webui/src/components/thread/ThreadComposer.tsx` 中移除 `WorkspaceAccessMenu` 的渲染入口，替换为 `CrmPermissionControls`。

- [x] 4.3 在 `Agent/nanobot-agent/webui/src/components/thread/WorkspaceControls.tsx` 的 `WorkspaceAccessMenu` 组件顶部加 HIDDEN 注释，组件保留但不被引用。

- [x] 4.4 新建 `Agent/nanobot-agent/webui/src/components/thread/CrmPermissionControls.tsx`，渲染三个可勾选项（读取 disabled 不可取消、修改可取消、删除可勾选），通过 `onChange` 回调传出 `CrmOperationPermissions`。

- [x] 4.5 在 `ThreadComposer.tsx` / `ThreadShell.tsx` / `App.tsx` 中串联 `crmPermissions` 状态，经 `SendOptions.crmOperationPermissions` → WebSocket `crm_operation_permissions` → nanobot runtime `normalize_allowed_ops` → `mint_mcp_call_credential(allowed_ops=...)` 全链路传递。

- [x] 4.6 `Agent/nanobot-agent/webui/src/i18n/locales/zh-CN/common.json` 和 `en/common.json` 添加 `crm.permission.title/read/write/delete` i18n 键。

## Phase 5: 集成验证

- [x] 5.1 端到端测试：凭证 → bind identity → safe_call → 预检结果。`test_opencrm_server_permissions.py` 新增 `EndToEndOperationPermissionTests`（6 个测试），覆盖只读凭证放行 read / 拦截 write+delete、全开凭证放行 delete、crm_api 动态判定。

- [x] 5.2 回归验证：
  - `test_opencrm_server_permissions.py`：32 passed（含新增 12 个操作权限测试）。
  - `py_compile`：6 个改动 Python 文件全部通过。
  - 前端 `tsc -p tsconfig.build.json --noEmit`（生产配置）：通过。
  - 说明：后端 Django 全量测试因系统 Python 缺 celery 依赖无法运行；前端 vitest 因 Node 22 全局 localStorage 未初始化导致 setup.ts 抛错（既存基础设施问题，非本次改动引入）。