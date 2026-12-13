# Design: crm-mcp-operation-permission

## 架构概览

```
┌──────────────────────────────────────────────────────────────────────┐
│                        权限分层模型                                   │
├──────────────────────────────────────────────────────────────────────┤
│  层 1: nanobot 工作区访问模式 (restricted/full) — 前端隐藏，后端保留  │
│        ⚠ UI 不再展示，代码加 # HIDDEN 注释，沙箱逻辑仍生效           │
│  层 2: CRM 操作类型权限 (read/write/delete) — 本次新增，唯一可见 UI  │
│  层 3: CRM 角色权限 (admin/sales/marketing) — 不变，后端 RLS 兜底     │
└──────────────────────────────────────────────────────────────────────┘
```

`层 2` 是 `层 3` 的前置过滤器：MCP 层先检查"这次会话允许做 delete 吗"，通过后 Django 再检查"这个用户有权 delete 这个资源吗"。两者缺一不可。

**UI 变更**：原 `层 1` 的前端控件（`WorkspaceAccessMenu`）从聊天输入区移除，替换为 `层 2` 的 CRM 操作权限多选控件。后端沙箱逻辑不删除，仅加注释标注为隐藏。

## 数据流

### 1. 会话凭证签发（含操作权限）

```
用户在 WebUI 勾选 CRM 操作权限
        │
        ▼
  nanobot WebSocket runtime
        │  从 session metadata 读取 crmOperationPermissions
        │  默认: {read: true, write: true, delete: false}
        ▼
  Django POST /api/agent/nanobot-credential/
        │  payload 新增 allowed_ops 字段
        │  {uid, oid, email, adm, iat, exp, ..., allowed_ops: {read, write, delete}}
        ▼
  HMAC 签名凭证 → 返回给 nanobot gateway
```

### 2. MCP 工具调用（操作类型预检）

```
AI agent 调用 lead_delete(lead_id="...")
        │
        ▼
  @safe_call 装饰器
        │  _bind_call_identity()
        │    ├─ _credential_from_request() → 读 _meta.nanobotCredential
        │    ├─ _decode_credential() → 解 payload（含 allowed_ops）
        │    └─ _current_identity.set({uid, oid, allowed_ops, ...})
        ▼
  lead_delete 函数体
        │  _check_operation_permission("delete")
        │    ├─ allowed_ops.delete == false → 返回 403
        │    └─ allowed_ops.delete == true  → 通过
        ▼
  CRMClient.delete() → Django 后端（后端 RLS 最终鉴权）
```

## 组件设计

### A. MCP 工具操作类型表

在 `opencrm_server.py` 中新增：

```python
_TOOL_OPERATIONS: dict[str, str] = {
    # read
    "lead_list": "read", "lead_detail": "read", "lead_kanban": "read",
    "lead_pipeline_list": "read", "lead_pipeline_detail": "read",
    "contact_list": "read", "account_list": "read",
    "opportunity_list": "read", "case_list": "read", "task_list": "read",
    "auth_status": "read", "org_list": "read",
    "my_permissions": "read", "operation_context_read": "read",

    # write
    "lead_create": "write", "lead_update": "write", "lead_patch": "write",
    "lead_convert": "write", "lead_move": "write",
    "lead_pipeline_create": "write", "lead_pipeline_update": "write",
    "lead_stage_create": "write", "lead_stage_update": "write",
    "lead_stage_reorder": "write",

    # delete
    "lead_delete": "delete",
    "lead_pipeline_delete": "delete",
    "lead_stage_delete": "delete",
}

def _crm_api_operation(method: str) -> str:
    m = (method or "GET").upper()
    if m == "DELETE": return "delete"
    if m in ("POST", "PUT", "PATCH"): return "write"
    return "read"
```

### B. 操作权限预检函数

```python
def _check_operation_permission(operation: str) -> dict | None:
    """返回 None 表示通过；否则返回 403 错误 dict。"""
    identity = _current_identity.get()
    if not identity:
        return {"__error__": True, "status_code": 401,
                "message": "未检测到会话身份，已拒绝操作。"}

    # 向后兼容：旧凭证无 allowed_ops → 降级为只读
    allowed_ops = identity.get("allowed_ops")
    if allowed_ops is None:
        allowed_ops = {"read": True, "write": False, "delete": False}

    if not allowed_ops.get(operation, False):
        granted = [op for op, ok in allowed_ops.items() if ok]
        return {
            "__error__": True,
            "status_code": 403,
            "message": f"操作被拒绝：当前会话未授权「{operation}」类操作。"
                       f"已授权的操作：{granted}。"
        }
    return None
```

### C. 凭证扩展（后端）

`backend/common/views/agent_views.py`：

```python
# NanobotCredentialView.post() 中
allowed_ops = request.data.get("allowed_ops") or {
    "read": True, "write": True, "delete": False
}
payload["allowed_ops"] = allowed_ops
```

`_decode_credential` 不需要改动 — `allowed_ops` 是 payload 里的额外字段，解码时自然透传。

### D. MCP safe_call 增强

在 `safe_call` 装饰器中，对工具名查 `_TOOL_OPERATIONS` 表，在调用函数体前做预检。`crm_api` 特殊处理：根据 `method` 参数动态判定。

```python
def safe_call(fn):
    tool_name = fn.__name__
    def wrapper(*args, **kwargs):
        identity_token = None
        try:
            identity_token = _bind_call_identity()
            # 操作类型预检
            if tool_name == "crm_api":
                op = _crm_api_operation(kwargs.get("method", "GET"))
            else:
                op = _TOOL_OPERATIONS.get(tool_name, "read")
            denied = _check_operation_permission(op)
            if denied:
                return denied
            return fn(*args, **kwargs)
        except ...
    return wrapper
```

### E. WebUI 前端控件 — 隐藏工作区模式 + 新增 CRM 操作权限

**E.1 隐藏 `WorkspaceAccessMenu`**

在 `ThreadComposer.tsx` 中删除 `WorkspaceAccessMenu` 的渲染入口（约 2435-2442 行）：

```tsx
// 删除以下代码块
// ) : workspaceScope && !workspaceControlsHidden ? (
//   <WorkspaceAccessMenu ... />
// ) : null}
```

在 `WorkspaceControls.tsx` 的 `WorkspaceAccessMenu` 组件顶部加注释：

```tsx
// HIDDEN — superseded by CrmPermissionControls (crm-operation-permissions change).
// Backend sandbox logic remains active; this UI is no longer rendered.
export function WorkspaceAccessMenu(...) { ... }
```

**E.2 新增 `CrmPermissionControls` 组件**

新建 `Agent/nanobot-agent/webui/src/components/thread/CrmPermissionControls.tsx`，渲染三个 checkbox，替代原工作区访问模式的位置：

```
☑ 读取权限    （disabled，不可取消）
☑ 修改权限    （可取消）
☐ 删除权限    （可勾选）
```

在 `ThreadComposer.tsx` 中渲染 `CrmPermissionControls`（替换原 `WorkspaceAccessMenu` 的位置）：

```tsx
<CrmPermissionControls
  permissions={crmPermissions}
  disabled={interactionDisabled}
  onChange={onCrmPermissionsChange}
/>
```

选中状态通过 WebSocket metadata `crmOperationPermissions` 传递到后端。

类型定义（`types.ts`）：

```typescript
export interface CrmOperationPermissions {
  read: boolean;
  write: boolean;
  delete: boolean;
}
```

## 向后兼容矩阵

| 凭证版本 | allowed_ops 字段 | MCP 行为 |
|---------|-----------------|---------|
| 旧版 | 缺失 | 降级：read=true, write=false, delete=false |
| 新版-默认 | `{read:true, write:true, delete:false}` | 读+写允许，删除拒绝 |
| 新版-全开 | `{read:true, write:true, delete:true}` | 全部允许（后端仍兜底） |
| 新版-只读 | `{read:true, write:false, delete:false}` | 仅读允许 |

## 修改文件清单

| 文件 | 改动类型 |
|------|---------|
| `Agent/mcp/opencrm_server.py` | 新增 `_TOOL_OPERATIONS`、`_check_operation_permission`、`_crm_api_operation`；`safe_call` 加预检 |
| `Agent/mcp/test_opencrm_server_permissions.py` | 新增操作类型权限测试 |
| `backend/common/views/agent_views.py` | `NanobotCredentialView` payload 加 `allowed_ops` |
| `Agent/nanobot-agent/nanobot/webui/identity.py` | 凭证铸造支持 `allowed_ops` |
| `Agent/nanobot-agent/nanobot/agent/tools/mcp.py` | caller credential 注入携带 `allowed_ops` |
| `Agent/nanobot-agent/webui/src/components/thread/ThreadComposer.tsx` | 移除 `WorkspaceAccessMenu` 渲染，替换为 `CrmPermissionControls` |
| `Agent/nanobot-agent/webui/src/components/thread/WorkspaceControls.tsx` | `WorkspaceAccessMenu` 加 `# HIDDEN` 注释，组件保留但不引用 |
| `Agent/nanobot-agent/webui/src/components/thread/CrmPermissionControls.tsx` | 新增 CRM 操作权限多选 UI 组件 |
| `Agent/nanobot-agent/webui/src/lib/types.ts` | `CrmOperationPermissions` 类型 |
| `Agent/nanobot-agent/webui/src/i18n/locales/zh-CN/common.json` | i18n 键 |
| `Agent/nanobot-agent/webui/src/i18n/locales/en/common.json` | i18n 键 |