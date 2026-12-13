# Design

## Context

线索列表 `LeadListView.get_context_data` 与客户列表 `AccountsListView.get_context_data` 目前都在组织范围内构建查询集，并对非 ADMIN 叠加 `assigned_to`/`created_by` 的可见性限制。前端 `+page.server.js` 从 URL 解析过滤参数并透传给 Django；`+page.svelte` 已有 PageHeader + FilterBar + CrmTable 结构，顶部标题区下方有可放置 Tab 的空白区域。

归属范围的完整语义见 `proposal.md`；可验证的行为契约见 `specs/record-pool-scope/spec.md`。

## Goals / Non-Goals

**Goals:**

- 用单一 `pool` 参数（private/public/all）统一表达归属范围，后端两个视图采用一致的过滤实现。
- 复用现有 URL 参数 → server load → API 的链路，使 Tab 状态可分享、可刷新保持。
- 在不改变组织隔离的前提下，按角色正确控制私海/公海/全部的可见性。

**Non-Goals:**

- 不引入 `pool_type` 等持久化字段；归属为运行时按 `assigned_to` 是否为空推导。
- 不改动详情、新建、编辑、删除接口的权限逻辑。
- 不以 `created_by` 判断私海；仅 `assigned_to` 决定归属（用户确认：只有直接 assigned_to 才算私海）。
- 看板视图不在本次范围内（其接口不支持 pool 参数）。

## Decisions

### 1. 归属由 `assigned_to` 是否为空决定，不新增数据库字段

- 私海：`assigned_to__isnull=False`
- 公海：`assigned_to__isnull=True`（含仅分配团队的记录）

把"其他人的私海"与"公海"区分开，符合用户确认的业务定义。仅 `assigned_to` 决定，团队分配不改变归属。

### 2. 后端按角色应用可见性

```
pool = param if param in (private/public/all) else (all if admin else private)

if pool == public:
    queryset = queryset.filter(assigned_to__isnull=True)        # 全员可见的公海
elif pool == private:
    queryset = queryset.filter(assigned_to__isnull=False)
    if not admin:
        queryset = queryset.filter(assigned_to=current_profile) # 普通用户仅自己
else:  # all
    if not admin:
        queryset = queryset.filter(Q(assigned_to=profile) | Q(assigned_to__isnull=True))
```

组织隔离在最外层 `filter(org=...)` 始终保留。accounts 视图额外保留 `.distinct()` 消除 M2M 连接重复行。

### 3. ADMIN 默认 all，普通用户默认 private

无 `pool` 参数或参数非法时按角色回退默认，保证直接访问 URL 的用户得到符合其角色的默认视图。前端 server load 返回 `isAdmin`（来自 `locals.profile.role`），供 Tab 在无 URL 参数时渲染正确的默认选中态。

### 4. 前端 Tab 为多选开关，至少选一个

状态单一来源为 URL 的 `pool` 参数：仅私海→private，仅公海→public，都选→all。无参数时按 `isAdmin` 派生的默认态显示。切换规则：

- 点击未选中的 Tab → 都选（all）
- 都选时点击某个 → 仅保留另一个
- 仅选一个时点击自己 → 不变（不允许取消到零个）

点击后通过 `goto` 更新 URL 并 `invalidateAll` 重新加载数据，重置页码为 1。

### 5. i18n key

en / zh 各新增 `publicPool`（Public Pool / 公海）与 `privatePool`（My Pool / 私海），无重复 key。

## Risks / Trade-offs

- [可见性放宽] 普通用户在 public/all 下可看到组织内全部无主记录 → 这是公海业务的预期行为；测试中用普通用户账号验证组织隔离仍生效、且不泄露他人私海。
- [默认态前后端一致性] 无 pool 参数时，前端 Tab 显示态与后端返回数据都按角色默认 → 前端通过 server load 返回的 `isAdmin` 派生，避免不一致。
- [看板视图] 看板接口不支持 pool → 本次 Tab 仅影响列表数据；看板视图的 pool 支持留待后续。

## Migration Plan

无数据库迁移，无需数据回填。部署即为前后端代码更新；回滚即恢复旧代码。

## Open Questions

无。归属范围语义、角色可见性、Tab 交互均已与用户确认。
