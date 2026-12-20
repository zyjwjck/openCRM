# openCRM API 接口文档

> 自动生成。最后更新时间：2026-11-19 22:35；2026-12-14 审计补全。
> PROBE 后端探测: **33** 端点；代码直读补全: **16** 端点

## 数据来源

- **OpenAPI JSON**: 256 schema + 121 path + 232 端点，来自 Django drf-spectacular `/schema/`（2026-11-19 快照，不含 commission / agent / 产品附件 / password 端点）
- **后端实测**: 对每个 GET list 端点发真实请求，探测真实返回结构（DRF 分页 vs 自定义 dict vs 数组）
- **推断补全**: OpenAPI 未标注的响应体用路径模式 + 命名推断；每个推断端点都带 ✅/⚠ 标注
- **代码直读补全**（2026-12-14 审计）: commission / agent / 产品附件 / password 等 16 个端点依据后端代码整理（⚠ 未经后端实测），详见对应模块文档。当前共 **248** 个端点，覆盖率 100%。

## 响应体形状总览（后端实测）

### DRF 标准分页 `{count, next, previous, results:[X]}`
- `/api/contacts/`
- `/api/invoices/`
- `/api/invoices/estimates/`
- `/api/invoices/products/`
- `/api/invoices/recurring/`
- `/api/invoices/templates/`
- `/api/boards/`

### 自定义聚合 dict（主数据 + 下拉选项一起返回）
- `/api/accounts/` → open_accounts + closed_accounts + contacts + countries + industries + users
- `/api/leads/` → open_leads + close_leads + countries + industries + users
- `/api/cases/` → cases + accounts_list + contacts_list + priority/status/type_of_case
- `/api/opportunities/` → opportunities + accounts_list + contacts_list + currency/lead_source/stage/tags
- `/api/tasks/` → tasks + accounts_list + contacts_list + priority/status
- `/api/users/` → active_users + inactive_users + roles + status
- `/api/documents/` → documents_active + documents_inactive + users + status_choices
- `/api/tags/`, `/api/teams/`, `/api/activities/`, `/api/dashboard/`

### 其他
- `/api/cases/kanban/`, `/api/leads/kanban/`, `/api/tasks/kanban/` → kanban 结构 dict
- `/api/cases/solutions/` → **后端 HTTP 500**（可能是 bug，接口暂不可用）
- `/api/auth/me/`, `/api/auth/profile/`, `/api/org/`, `/api/org/settings/`, `/api/profile/` → 用户/组织详情 dict

## 文档列表

### 客户关系管理

- [客户关系管理 — 仪表盘](dashboard.md) — **2** 个端点
- [客户关系管理 — 线索](leads.md) — **25** 个端点
- [客户关系管理 — 联系人](contacts.md) — **11** 个端点
- [客户关系管理 — 账户](accounts.md) — **12** 个端点
- [客户关系管理 — 交易（商机）](opportunities.md) — **16** 个端点
- [客户关系管理 — 工单](cases.md) — **30** 个端点
- [客户关系管理 — 任务 & 看板](tasks.md) — **34** 个端点

### 销售

- [销售 — 发票](sales_invoices.md) — **22** 个端点
- [销售 — 报价单](sales_estimates.md) — **8** 个端点
- [销售 — 产品](sales_products.md) — **9** 个端点
- [销售 — 循环发票](sales_recurring.md) — **6** 个端点
- [销售 — 模板](sales_templates.md) — **5** 个端点
- [销售 — 报表](sales_reports.md) — **3** 个端点
- [销售 — 佣金](commission.md) — **8** 个端点

### 系统集成

- [系统集成 — AI Agent](agent.md) — **3** 个端点

### 公共门户

- [公共门户（无鉴权）](public_portal.md) — **6** 个端点

### 系统与设置

- [系统与设置](system.md) — **48** 个端点

**总计：248 个 HTTP 端点**

## HTTP 方法分布

- **GET**: 76
- **POST**: 69
- **DELETE**: 43
- **PUT**: 36
- **PATCH**: 24

## 鉴权说明

- **🔒 需要登录**：请求头带 `Authorization: Bearer <JWT>`，JWT 由 `POST /api/auth/login/` 获取（路径 `/api/auth/*` 内的 refresh 端点和注册端点除外）。
- **🟢 无需鉴权**：公共门户 `/api/public/*`（通过 token 鉴权，非 JWT）、注册、刷新 token、健康检查等。

## 多租户隔离

所有业务端点通过 JWT 中的 `org_id` claim 实现行级隔离（RLS），不同租户数据严格隔离。部分 tasks/boards 端点将 `org` 作为 **query 必填参数**。

## 符号说明

- ✅  = OpenAPI 原始标注 或 后端实测
- ⚠  = OpenAPI 未标注，文档为推断结果（可能不完整或有偏差）
- 🟢 = 无需鉴权；🔒 = 需要 JWT
- 所有字段表均展开到最深 10 层 `$ref` 递归，并标注 enum / nullable / 约束（maxLength / pattern / readOnly）

## 分析/整理规范

本文档集合遵循以下规范维护，任何新增或修订都应对照执行。

### 数据来源优先级

```
后端实测 (_probe_data.json)  >  OpenAPI 原始标注 (api_openapi.json)  >  路径/命名推断
     可信度最高                      可信                        可信度最低（须标记）
```

- 权威基准：以 `backend/` 下的 `urls.py` / `app_urls` / `api_urls` / `public_urls` 实际路由为准，而非带时间戳的 OpenAPI 快照。
- 当 OpenAPI 标注与后端实测冲突时（例如 drf-spectacular 把 `/api/accounts/` 标成单个 `Account`，实测却是聚合 dict），以后端实测为准。
- 后端无法实测（需鉴权 / 仅写操作）且 OpenAPI 无标注时，才用路径模式 + 命名推断补全，并显式标记。

### 三层可信度标记

| 标记 | 含义 |
|------|------|
| ✅ | OpenAPI 原始标注，或后端实测确认 |
| ⚠ | OpenAPI 未标注，内容为路径/命名推断，可能不完整或有偏差 |
| 后端实测 | 由探测脚本真实请求得出；若返回错误也如实记录（如 `/api/cases/solutions/` 的 HTTP 500） |

鉴权标记：🔒 = 需要 JWT（`Authorization: Bearer <token>`）；🟢 = 无需鉴权（但仍可能依赖其他凭证，如 public token、nanobot credential）。

### 端点信息 7 项要素

每个端点的详情段落必须包含以下 7 项（缺一不可）：

1. **路径 + HTTP 方法 + 鉴权标记**
2. **中文功能描述**（无未翻译的英文残留；专有名词如 JWT/CSV/token 除外）
3. **参数表**（name / 位置 query|path|header / 类型 / 必填 / 说明，含 enum 取值）
4. **请求体 schema 与字段约束**（若存在）
5. **成功响应**：状态码 + 结构 + 字段展开（含 enum / nullable / 长度等约束）
6. **可能的错误响应**（401 / 403 / 404 / 400 / 422 等）
7. **数据来源标记**（✅ / ⚠ / 后端实测说明，以及 admin-only、`confirm=true` 等特殊约束）

### 覆盖率审计方法

采用「代码路由清单 vs 文档速览表」双向 diff，路径参数归一化后比对：

1. 从 `backend/common/app_urls/__init__.py` 递归展开所有 `include`，列出「路径前缀 + 子路由 + HTTP 方法」的权威集合。
2. 从每个 `api-docs/*.md` 的「端点速览」表抽取「METHOD + 路径」集合。
3. 双向 diff：代码有而文档无 = 遗漏；文档有而代码无 = 失效条目。
4. 参数归一化：`<str:pk>` / `<uuid:pk>` / `{id}` / `{token}` 统一视为路径参数，避免误报。

可复用的审计脚本见 change 目录 `openspec/changes/api-docs-completeness/audit_coverage.py`，基线结论见 `audit-baseline.md`。目标：覆盖率 100%，缺失集合为空。

### 信息深度标准（第二轮优化）

端点覆盖只是第一步，文档还须达到「可契约化消费」的信息深度：

1. **请求体字段表**：非 action 写操作（POST/PUT/PATCH）必须有请求体字段表，字段以代码中的 Serializer 为准（如 `InvoiceCreateSerializer`），不得留空或仅写"推断"。
2. **action 端点**：publish/cancel/send/toggle 等无 body 的动作端点，必须显式标注"无需请求体"及参数来源（如 `confirm=true` 可从 query 传）。
3. **响应结构**：每个端点的响应必须有明确结构（字段表 / 分页包裹 / 文件流 / 204 无 body 之一），不得为"application/json 未标注"。认证端点（login/register）须列出令牌与用户字段。
4. **语义化描述**：描述须体现端点语义（如"列出账户，返回 open/closed 分组 + 下拉选项"），不得为"列表查询/新建/删除"等通用占位词。

信息深度审计脚本：`openspec/changes/api-docs-completeness/audit_quality.py`，基线 `quality-baseline.md`、最终结果 `quality-final.md`。优化后：需补请求体 0、action 无标注 0、通用描述 0、响应未知 0。

## 重新生成

```bash
# 1) 确保后端在跑 (python manage.py runserver)
# 2) 拉最新 schema
curl http://127.0.0.1:8099/schema/ -o api_openapi.json
# 3) 探测后端 + 生成 Markdown（推荐）
python generate_api_docs.py --probe
# 4) 跳过探测（用 _probe_data.json 缓存）
python generate_api_docs.py
# 覆盖后端地址 / 令牌
# OPENCRM_BACKEND=http://192.168.1.100:8099 python generate_api_docs.py --probe
```

## 原始 OpenAPI

- [`api_openapi.json`](api_openapi.json) — 完整 OpenAPI 3.0 schema（256 schema, 121 path, ~713 KB），可直接喂给 OpenAPI-to-MCP 转换器。
- [`_probe_data.json`](_probe_data.json) — 后端探测缓存（可删，下次生成会重新探测）。
- Django Swagger UI: http://127.0.0.1:8099/swagger-ui/
- Django ReDoc: http://127.0.0.1:8099/api/schema/redoc/
