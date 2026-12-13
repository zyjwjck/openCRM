# Tasks

## 1. 后端过滤逻辑

- [x] 1.1 在 `backend/leads/views/lead_views.py` 的 `LeadListView.get_context_data` 实现 pool 过滤：private=assigned_to 非空（普通用户仅自己）、public=assigned_to 为空、all=普通用户自己+公海 / ADMIN 全部；缺省/非法按角色默认；验证：py_compile 通过，逻辑与设计一致
- [x] 1.2 在 `backend/accounts/views.py` 的 `AccountsListView.get_context_data` 实现同样的 pool 逻辑，保留组织隔离与 `.distinct()`；验证：py_compile 通过，两个视图逻辑一致
- [x] 1.3 编写 `backend/leads/tests_pool.py` 与 `backend/accounts/tests_pool.py`，覆盖：私海定义、公海含仅团队分配、普通用户/ADMIN 三种 pool 可见性、缺省按角色默认、非法值、组织隔离、与其他过滤叠加；验证：语法检查通过；当前环境缺 pytest/celery 无法运行，已记录

## 2. i18n 文案

- [x] 2.1 在 `frontend/src/lib/utils/i18n.svelte.js` 的 en / zh 字典各新增 `publicPool`、`privatePool`；验证：各出现 2 次（en/zh 各一次），无重复

## 3. 前端 Server Load

- [x] 3.1 `frontend/src/routes/(app)/leads/+page.server.js` 解析 `pool`（public/private/all）透传 API，并返回 `isAdmin`；验证：已确认透传与 isAdmin 返回
- [x] 3.2 `frontend/src/routes/(app)/accounts/+page.server.js` 同样解析 `pool` 透传 API 并返回 `isAdmin`；验证：已确认

## 4. 前端 Tab UI

- [x] 4.1 `frontend/src/routes/(app)/leads/+page.svelte` 顶部新增公海/私海多选 Tab：至少选一个、三态 URL 映射、按角色默认态、ADMIN 可见；验证：svelte-check 无新增错误
- [x] 4.2 `frontend/src/routes/(app)/accounts/+page.svelte` 实现一致 Tab UI；验证：svelte-check 无新增错误

## 5. 集成验证

- [x] 5.1 前端 `npm run check` 总数与基线一致（16 errors / 11 warnings，无新增；i18n 报告行号非本次改动位置）；后端 4 个改动文件 py_compile 通过

## Workflow follow-up

- 审阅通过后归档该变更。
- 归档后核对归档结果。
