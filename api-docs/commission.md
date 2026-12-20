# 销售 — 佣金（Commission）

> 共 8 个端点。🔒 = 需要登录（JWT），🟢 = 无需鉴权。
> 佣金策略（policy）CRUD + 佣金条目（entry）查询 + 汇总 + 发票重算。佣金账本为只追加（append-only）设计：重算插入新行并用 `supersedes` 指向旧行，冲销插入负金额行，历史数据不可变。所有端点通过 `request.profile.org` 做组织隔离；写操作仅管理员可用，危险操作（删除/重算）需二次确认。

## 数据来源说明

本模块在生成文档的 OpenAPI 快照（2026-11-19）之后加入，未进入该快照，因此本文档**直接依据后端代码整理**（`backend/commission/api_urls.py`、`api_views.py`、`serializers.py`、`constants.py`、`models.py`），并以 `@extend_schema` 注解与视图实现为准。响应结构为代码直读，标记 ⚠（未经后端实测，字段以 Serializer 定义为准）。

## 端点速览

| 方法 | 路径 | 鉴权 | 说明 |
|------|------|------|------|
| GET | `/api/commission/policies/` | 🔒 | 列出佣金策略（分页，支持 is_active/search 筛选） |
| POST | `/api/commission/policies/` | 🔒 | 新建佣金策略（admin only） |
| GET | `/api/commission/policies/{id}/` | 🔒 | 获取策略详情（含 tiers 与 credit_rules） |
| PUT | `/api/commission/policies/{id}/` | 🔒 | 更新佣金策略（admin only） |
| DELETE | `/api/commission/policies/{id}/` | 🔒 | 删除佣金策略（admin only，需 confirm=true） |
| GET | `/api/commission/entries/` | 🔒 | 列出佣金条目（分页，支持多条件筛选） |
| GET | `/api/commission/summary/` | 🔒 | 佣金汇总（provisional / earned / total） |
| POST | `/api/commission/invoices/{id}/recalculate/` | 🔒 | 重算发票佣金（admin only，需 confirm=true） |

## 端点详情

### GET `/api/commission/policies/` 🔒

列出当前组织的佣金策略，DRF LimitOffset 分页。返回的每条策略含嵌套的 tiers（阶梯）与 credit_rules（归属角色分成）。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `is_active` | query | string | — | 按启用状态筛选，`true`/`false`（大小写不敏感） |
| `search` | query | string | — | 按策略名称或 code 模糊匹配（`icontains`） |
| `limit` / `offset` | query | integer | — | DRF 标准分页参数（默认页大小 10） |

**200** → `{count, next, previous, results:[CommissionPolicy]}`

> ⚠ 代码直读（OpenAPI 快照未收录）；分页包裹由 `LimitOffsetPagination` 实现。

**Schema: `CommissionPolicy`（Serializer 字段）**

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `count` | integer | ✅ | 总记录数 | — |
| `next` | string(uri) | ✅ | 下一页 URL | 可空 |
| `previous` | string(uri) | ✅ | 上一页 URL | 可空 |
| `results` | [CommissionPolicy] | ✅ | 当前页策略列表 | — |
| `results[].id` | string(uuid) | ✅ | 策略 ID | 只读 |
| `results[].name` | string | ✅ | 策略名称 | ≤255字符 |
| `results[].code` | string | — | 策略编码 | 可空; ≤50字符 |
| `results[].scope` | enum | — | 适用范围 | ALL / CATEGORY / PRODUCT |
| `results[].product` | string(uuid) | — | 关联产品 ID | 可空；scope=PRODUCT 时必填 |
| `results[].product_name` | string | ✅ | 产品名称（只读计算字段） | — |
| `results[].category` | string | — | 产品类别 | 可空; ≤100字符 |
| `results[].base_type` | enum | — | 计提基数口径 | NET / GROSS / GROSS_PROFIT / MARGIN_RATE / CASH |
| `results[].customer_scope` | enum | — | 客户口径 | ALL / NEW / EXISTING |
| `results[].rate` | string(decimal) | — | 费率（百分比，如 5.00 = 5%） | 0–100 |
| `results[].use_tiers` | boolean | — | 是否启用阶梯费率 | — |
| `results[].min_base_amount` | string(decimal) | — | 最低计提基数 | — |
| `results[].cap_amount` | string(decimal) | — | 封顶金额（0 = 不封顶） | — |
| `results[].floor_amount` | string(decimal) | — | 保底金额（0 = 无保底） | — |
| `results[].exclude_negative_margin` | boolean | — | 毛利润为负时跳过计提 | — |
| `results[].priority` | integer | — | 优先级（越大越优先） | — |
| `results[].is_active` | boolean | — | 是否启用 | — |
| `results[].effective_from` | string(date) | — | 生效日期 | 可空 |
| `results[].effective_to` | string(date) | — | 失效日期 | 可空 |
| `results[].notes` | string | — | 备注 | — |
| `results[].tiers` | [CommissionTier] | ✅ | 阶梯费率列表 | 只读嵌套 |
| `results[].tiers[].id` | string(uuid) | ✅ | 阶梯 ID | 只读 |
| `results[].tiers[].min_amount` | string(decimal) | — | 阶梯下限 | — |
| `results[].tiers[].max_amount` | string(decimal) | — | 阶梯上限 | 可空（无上限） |
| `results[].tiers[].rate` | string(decimal) | — | 该阶梯费率 | 0–100 |
| `results[].credit_rules` | [CommissionCreditRule] | ✅ | 归属角色分成列表 | 只读嵌套；各角色占比合计应为 100 |
| `results[].credit_rules[].id` | string(uuid) | ✅ | 规则 ID | 只读 |
| `results[].credit_rules[].role` | enum | — | 归属角色 | ACCOUNT_OWNER / LEAD_SOURCE |
| `results[].credit_rules[].share_percent` | string(decimal) | — | 分成占比 | 0–100 |
| `results[].created_at` | string(date-time) | ✅ | 创建时间 | 只读 |
| `results[].updated_at` | string(date-time) | ✅ | 更新时间 | 只读 |

**可能的错误响应（DRF 标准）**

- **401**: 未登录或 JWT 过期（`Authorization: Bearer <token>`）
- **403**: 无权限访问该资源（org 不匹配或无角色）
- **400**: 请求参数校验失败（query/header/body 不合法）

---
### POST `/api/commission/policies/` 🔒

新建佣金策略。仅组织管理员（profile.role = ADMIN 或 superuser）可调用，非管理员返回 403。

请求体中的 `tiers`（阶梯）与 `credit_rules`（分成规则）会随策略一并创建；`credit_rules` 的各角色占比必须在 0–100 之间且合计为 100%，否则返回 400。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `org` | header | string(uuid) | — | 组织 ID（多租户上下文，一般从 JWT 获取） |

**请求体** `application/json`

**Schema: `CommissionPolicyWriteSerializer` + 嵌套 tiers / credit_rules**

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `name` | string | ✅ | 策略名称 | ≤255字符 |
| `code` | string | — | 策略编码 | 可空; ≤50字符 |
| `scope` | enum | — | 适用范围（默认 ALL） | ALL / CATEGORY / PRODUCT |
| `product` | string(uuid) | — | 关联产品 ID（scope=PRODUCT 时必填） | 可空 |
| `category` | string | — | 产品类别（scope=CATEGORY 时必填） | 可空; ≤100字符 |
| `base_type` | enum | — | 计提基数口径（默认 NET） | NET / GROSS / GROSS_PROFIT / MARGIN_RATE / CASH |
| `customer_scope` | enum | — | 客户口径（默认 ALL） | ALL / NEW / EXISTING |
| `rate` | string(decimal) | — | 费率百分比（默认 0） | 0–100 |
| `use_tiers` | boolean | — | 是否启用阶梯（默认 false） | — |
| `min_base_amount` | string(decimal) | — | 最低计提基数（默认 0） | — |
| `cap_amount` | string(decimal) | — | 封顶金额（默认 0） | — |
| `floor_amount` | string(decimal) | — | 保底金额（默认 0） | — |
| `exclude_negative_margin` | boolean | — | 负毛利跳过（默认 true） | — |
| `priority` | integer | — | 优先级（默认 0） | — |
| `is_active` | boolean | — | 是否启用（默认 true） | — |
| `effective_from` | string(date) | — | 生效日期 | 可空 |
| `effective_to` | string(date) | — | 失效日期 | 可空 |
| `notes` | string | — | 备注 | — |
| `tiers` | [object] | — | 阶梯列表：`{min_amount, max_amount, rate}` | 可选 |
| `credit_rules` | [object] | — | 分成列表：`{role, share_percent}` | 占比合计须为 100 |

**201** → `{error: false, message: "Policy created", policy: CommissionPolicy}`

> ⚠ 代码直读（OpenAPI 快照未收录）；`policy` 结构与上方 `CommissionPolicy` 一致。

**可能的错误响应**

- **400**: 字段校验失败，或分成占比不在 0–100 / 合计不为 100
- **403**: 非管理员（`Only administrators can modify commission policies`）
- **401**: 未登录或 JWT 过期
- **422**: 请求体反序列化失败

---
### GET `/api/commission/policies/{id}/` 🔒

获取单个佣金策略详情，含嵌套的 tiers 与 credit_rules。仅返回当前组织内的策略。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `id` | path | string(uuid) | ✅ | 策略 ID |
| `org` | header | string(uuid) | — | 组织 ID |

**200** → `CommissionPolicy`

> ⚠ 代码直读（OpenAPI 快照未收录）；字段结构同列表 `results[]` 项。

**可能的错误响应**

- **404**: 策略不存在（`Policy not found`）
- **401**: 未登录或 JWT 过期
- **403**: 无权限访问该资源（org 不匹配或无角色）

---
### PUT `/api/commission/policies/{id}/` 🔒

更新佣金策略（部分字段更新亦可，`partial=True`）。仅管理员可调用。请求体字段与创建接口相同（均可选）；提交 `tiers` / `credit_rules` 时会**先删除旧子项再重建**，需一并提供完整列表。分成占比合计须为 100%。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `id` | path | string(uuid) | ✅ | 策略 ID |
| `org` | header | string(uuid) | — | 组织 ID |

**请求体** `application/json`

字段同「POST /api/commission/policies/」（全部可选）。

**200** → `{error: false, message: "Policy updated", policy: CommissionPolicy}`

> ⚠ 代码直读（OpenAPI 快照未收录）。

**可能的错误响应**

- **400**: 字段校验失败或分成占比不合法
- **403**: 非管理员
- **404**: 策略不存在
- **401**: 未登录或 JWT 过期

---
### DELETE `/api/commission/policies/{id}/` 🔒

删除佣金策略。仅管理员可调用，**必须在 query 或 body 中带 `confirm=true`**（或 `1` / `yes`），否则返回 400。删除时在同一事务中先删除其 tiers 与 credit_rules。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `id` | path | string(uuid) | ✅ | 策略 ID |
| `confirm` | query / body | string | ✅ | 二次确认，须为 `true`/`1`/`yes`（大小写不敏感） |
| `org` | header | string(uuid) | — | 组织 ID |

**200** → `{error: false, message: "Policy deleted"}`

> ⚠ 代码直读（OpenAPI 快照未收录）；返回 200 而非 204。

**可能的错误响应**

- **400**: 缺少 confirm 确认（`Deletion requires confirmation (confirm=true)`）
- **403**: 非管理员
- **404**: 策略不存在
- **401**: 未登录或 JWT 过期

---
### GET `/api/commission/entries/` 🔒

列出当前组织可见的佣金条目（DRF LimitOffset 分页）。可见性规则：管理员可见全部，普通销售人员仅可见归属自己 Profile 的条目（`visible_entries`）。账本为只追加，重算条目通过 `supersedes` 指向旧行，冲销为负金额行。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `stage` | query | string | — | 阶段筛选：PROVISIONAL（开票时预计）/ EARNED（收款后确认） |
| `profile` | query | string(uuid) | — | 按归属人 Profile ID 筛选 |
| `invoice` | query | string(uuid) | — | 按发票 ID 筛选 |
| `start_date` | query | string(date) | — | 创建日期下界（≥，格式 YYYY-MM-DD） |
| `end_date` | query | string(date) | — | 创建日期上界（≤，格式 YYYY-MM-DD） |
| `limit` / `offset` | query | integer | — | DRF 标准分页参数 |

**200** → `{count, next, previous, results:[CommissionEntry]}`

> ⚠ 代码直读（OpenAPI 快照未收录）。

**Schema: `CommissionEntry`（Serializer 字段，全部只读）**

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `count` | integer | ✅ | 总记录数 | — |
| `next` | string(uri) | ✅ | 下一页 URL | 可空 |
| `previous` | string(uri) | ✅ | 上一页 URL | 可空 |
| `results` | [CommissionEntry] | ✅ | 当前页条目列表 | — |
| `results[].id` | string(uuid) | ✅ | 条目 ID | 只读 |
| `results[].invoice` | string(uuid) | ✅ | 关联发票 ID | — |
| `results[].invoice_number` | string | ✅ | 发票号（只读计算字段） | — |
| `results[].invoice_item` | string(uuid) | — | 关联发票行项目 ID | 可空 |
| `results[].payment` | string(uuid) | — | 关联收款 ID | 可空 |
| `results[].profile` | string(uuid) | — | 归属人 Profile ID | 可空 |
| `results[].profile_name` | string | ✅ | 归属人名称（只读计算字段） | — |
| `results[].role` | enum | — | 归属角色 | ACCOUNT_OWNER / LEAD_SOURCE |
| `results[].stage` | enum | ✅ | 阶段 | PROVISIONAL / EARNED |
| `results[].status` | enum | ✅ | 账本状态 | ACTIVE / REVERSED |
| `results[].policy_name_snapshot` | string | ✅ | 计提时策略名快照 | — |
| `results[].base_amount` | string(decimal) | ✅ | 计提基数 | — |
| `results[].rate` | string(decimal) | ✅ | 费率 | — |
| `results[].gross_amount` | string(decimal) | ✅ | 佣金总额（分成前） | — |
| `results[].share_percent` | string(decimal) | ✅ | 分成占比 | — |
| `results[].amount` | string(decimal) | ✅ | 实际佣金金额 | — |
| `results[].currency` | string | ✅ | 币种 | 3 字母，默认 USD |
| `results[].customer_type` | string | — | 客户类型 | — |
| `results[].reason` | string | — | 说明/冲销原因 | — |
| `results[].created_at` | string(date-time) | ✅ | 创建时间 | 只读 |

**可能的错误响应**

- **401**: 未登录或 JWT 过期
- **403**: 无权限访问该资源（org 不匹配或无角色）
- **400**: 查询参数校验失败

---
### GET `/api/commission/summary/` 🔒

佣金汇总：统计当前用户可见范围内、状态为 ACTIVE 的条目，按阶段聚合金额。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `org` | header | string(uuid) | — | 组织 ID |

**200** → `{provisional, earned, total, currency}`

> ⚠ 代码直读（OpenAPI 快照未收录）；金额无数据时为 0。

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `provisional` | number | ✅ | PROVISIONAL 阶段金额合计 | 无数据时为 0 |
| `earned` | number | ✅ | EARNED 阶段金额合计 | 无数据时为 0 |
| `total` | number | ✅ | provisional + earned | — |
| `currency` | string | ✅ | 币种（组织默认币种，缺省 USD） | — |

**可能的错误响应**

- **401**: 未登录或 JWT 过期
- **403**: 无权限访问该资源（org 不匹配或无角色）

---
### POST `/api/commission/invoices/{id}/recalculate/` 🔒

对指定发票重新计算佣金。仅管理员可调用，**必须在 query 或 body 中带 `confirm=true`**，否则返回 400。重算为只追加：生成新的佣金条目并通过 `supersedes` 指向被替代的旧条目。若发票不存在（当前组织内）返回 404；若重算逻辑抛出 `ValueError`（如数据不合法）返回 400。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `id` | path | string(uuid) | ✅ | 发票 ID（URL 中 `invoice_id`） |
| `confirm` | query / body | string | ✅ | 二次确认，须为 `true`/`1`/`yes` |
| `org` | header | string(uuid) | — | 组织 ID |

**请求体**：无。无需请求体；二次确认 `confirm=true` 可从 query string 或请求体传入（见参数表）。

**200** → `{error: false, created: <int>}`

> ⚠ 代码直读（OpenAPI 快照未收录）；`created` 为新生成的佣金条目数量。

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `error` | boolean | ✅ | 是否出错（成功为 false） | — |
| `created` | integer | ✅ | 本次重算新建的条目数 | — |

**可能的错误响应**

- **400**: 缺少 confirm 确认（`Recalculation requires confirmation (confirm=true)`），或重算数据校验失败
- **403**: 非管理员
- **404**: 发票不存在（`Invoice not found`）
- **401**: 未登录或 JWT 过期

---
