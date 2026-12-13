# Proposal: 线索与客户公海/私海筛选

## Out of Scope

- 不扩展到 opportunities、cases、contacts 或任何其它实体；仅覆盖 `/leads` 与 `/accounts` 两个列表页。
- 不新增数据库字段（不引入 `is_public` / `pool_type` 列）。公海/私海完全由现有 `assigned_to` 与 `created_by` 关系推导。
- 不新增"领取""分配""移入公海"等写操作；本次只做只读的筛选视图。
- 不改变记录新建/编辑/删除的权限与流程。
- 不改变 ADMIN 默认可见全量记录的基线；Tab 只是叠加的筛选维度。
- 无关联 issue 编号（需求由用户直接提出）。

## Why

线索与客户列表目前缺少按归属范围区分的视图：非管理员默认只能看到自己负责或自己创建的记录，管理员只能看到全部。销售团队需要在同一页面快速切换"我负责的（私海）"和"公共的（公海）"记录，以便跟进无人跟进的线索、统一管理分配情况。当前没有任何参数或 UI 支持这种区分。

## What Changes

- 在 `/leads` 与 `/accounts` 列表页顶部空白区域新增「公海 / 私海」两个 Tab 按钮。
  - 点击选中、再点取消；两者可同时选中（多选开关语义，非单选 radio）。
  - ADMIN 同样显示这两个 Tab。
- 列表接口新增 `pool` 查询参数，取值 `public`（公海）、`private`（私海），或不传。
- 筛选可与现有 search / status / source / rating / assigned_to / tags / 日期范围 / 分页等条件叠加。
- 新增中英文 i18n key，并保证 en / zh 字典无重复键。

**归属范围语义（已与用户确认）**：

- 私海 `private`：`assigned_to` 非空的记录（有直接负责人，不论负责人是谁）。仅分配了团队但无直接负责人的记录不算私海。
- 公海 `public`：`assigned_to` 为空的记录（包括仅分配了团队的记录）。其他人的私海不属于公海。
- Tab 为多选开关，但至少保持一个选中：只剩一个选中时再次点击不取消。
  - 仅私海 `pool=private`；仅公海 `pool=public`；两者都选 `pool=all`。
- 默认选择：普通用户默认仅私海；ADMIN 默认私海+公海都选（`pool=all`）。
- 可见性规则（在组织隔离之上）：
  - 普通用户：私海仅看自己被分配的记录；公海看全部未分配记录；都选=自己负责的记录 + 全部公海（不含他人私海）。
  - ADMIN：私海看全部已分配记录；公海看全部未分配记录；都选看组织内全部记录。

## Capabilities

### New Capabilities

- `record-pool-scope`: 线索与客户按归属范围（公海/私海）筛选的查询契约、权限可见性规则与顶部多选 Tab 视图行为。

### Modified Capabilities

- 无。当前项目 `openspec list --specs` 为空，没有可修改的既有 capability。

## Impact

- 后端：
  - `backend/leads/views/lead_views.py` — `LeadListView.get_context_data` 增加 `pool` 参数解析与查询集过滤。
  - `backend/accounts/views.py` — `AccountsListView.get_context_data` 增加同样的参数解析与过滤。
- 前端：
  - `frontend/src/routes/(app)/leads/+page.server.js`、`frontend/src/routes/(app)/accounts/+page.server.js` — 解析 URL 中的 `pool` 并透传给 Django API。
  - `frontend/src/routes/(app)/leads/+page.svelte`、`frontend/src/routes/(app)/accounts/+page.svelte` — 顶部 Tab UI、多选状态、URL 同步、列表刷新。
  - `frontend/src/lib/utils/i18n.svelte.js` — en / zh 各新增「公海」「私海」文案。
- 数据库：无迁移。
- 依赖：无新增依赖。
