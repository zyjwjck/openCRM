# 销售 — 产品

> 共 5 个端点。🔒 = 需要登录（JWT），🟢 = 无需鉴权。
> 产品目录 CRUD（用于发票/报价单行项目）。GET /api/invoices/products/ 返回 **DRF 标准分页**。

## 端点速览

| 方法 | 路径 | 鉴权 | 说明 |
|------|------|------|------|
| GET | `/api/invoices/products/` | 🔒 | 列表查询 + 新建 products |
| POST | `/api/invoices/products/` | 🔒 | 列表查询 + 新建 products |
| DELETE | `/api/invoices/products/{id}/` | 🔒 | 获取/更新/删除产品 |
| GET | `/api/invoices/products/{id}/` | 🔒 | 获取/更新/删除产品 |
| PUT | `/api/invoices/products/{id}/` | 🔒 | 获取/更新/删除产品 |
| GET | `/api/invoices/products/{id}/attachments/` | 🔒 | 列出产品的附件 |
| POST | `/api/invoices/products/{id}/attachments/` | 🔒 | 为产品上传附件 |
| GET | `/api/invoices/products/attachments/{id}/` | 🔒 | 下载产品附件 |
| DELETE | `/api/invoices/products/attachments/{id}/` | 🔒 | 删除产品附件（本人或管理员） |

## 端点详情

### GET `/api/invoices/products/` 🔒

列表查询 + 新建 products

**200** → `Paginated[Product]`

> ✅ 后端实测: DRF 分页响应，10 字段

**Schema: `Paginated[Product]（后端实测）`**

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `count` | integer(int64) | ✅ | 总记录数 | — |
| `next` | string(uri) | ✅ | 下一页 URL | 可空 |
| `previous` | string(uri) | ✅ | 上一页 URL | 可空 |
| `results` | [Product] | ✅ | 当前页 `Product` 列表 | — |
| `results[].id` | string(uuid) | ✅ | — | 只读 |
| `results[].name` | string | ✅ | Product Name | ≤255字符 |
| `results[].description` | string | — | — | 可空 |
| `results[].sku` | string | — | — | 可空; ≤100字符 |
| `results[].price` | string(decimal) | — | — | 正则: ^-?\d{0,10}(?:\.\d{0,2})?$ |
| `results[].currency` | enum(CurrencyEnum) | — | — | 枚举: USD, EUR, GBP, INR, CAD, AUD, JPY, CNY, CHF, SGD, AED, BRL, MXN; 可空 |
| `results[].category` | string | — | — | 可空; ≤100字符 |
| `results[].is_active` | boolean | — | — | — |
| `results[].created_at` | string(date-time) | ✅ | — | 只读 |
| `results[].updated_at` | string(date-time) | ✅ | Last Modified At | 只读 |

**可能的错误响应（DRF 标准）**

- **401**: 未登录或 JWT 过期（`Authorization: Bearer <token>`）
- **403**: 无权限访问该资源（org 不匹配或无角色）

---
### POST `/api/invoices/products/` 🔒

列表查询 + 新建 products

**200** → `object(Product)`

> ⚠ 代码直读：响应为 `ProductSerializer` 序列化的完整产品实体；字段定义见同模块请求体表 / Schema。

**请求体** `application/json`

> ⚠ 代码直读：依据 `ProductCreateSerializer`。PUT 使用 `partial=True`，字段均可选。

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `name` | string | ✅ | 产品名称 | ≤255字符 |
| `description` | string | — | 描述 | 可空 |
| `sku` | string | — | SKU | ≤100字符; 组织内唯一; 可空 |
| `price` | string(decimal) | — | 售价 | 默认 0 |
| `standard_cost` | string(decimal) | — | 标准成本 | 默认 0 |
| `currency` | enum | — | 币种 | 缺省取组织默认币种 |
| `cost_currency` | enum | — | 成本币种 | 缺省取 currency |
| `category` | string | — | 类别 | ≤100字符 |
| `is_active` | boolean | — | 是否启用 | 默认 true |

**可能的错误响应（DRF 标准）**

- **400 / 422**: 请求体校验失败（字段缺失、类型错误、约束违反）
- **401**: 未登录或 JWT 过期（`Authorization: Bearer <token>`）
- **403**: 无权限访问该资源（org 不匹配或无角色）

---
### DELETE `/api/invoices/products/{id}/` 🔒

获取/更新/删除产品

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `id` | path | string(uuid) | ✅ | — |

**204** → 无响应体（删除成功）

**可能的错误响应（DRF 标准）**

- **404**: 资源不存在（指定的 id/token 未找到）
- **401**: 未登录或 JWT 过期（`Authorization: Bearer <token>`）
- **403**: 无权限访问该资源（org 不匹配或无角色）
- **400**: 请求参数校验失败（query/header/body 不合法）

---
### GET `/api/invoices/products/{id}/` 🔒

获取/更新/删除产品

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `id` | path | string(uuid) | ✅ | — |

**200** → `object(Product)`

> ⚠ 代码直读：响应为 `ProductSerializer` 序列化的完整产品实体；字段定义见同模块请求体表 / Schema。

**可能的错误响应（DRF 标准）**

- **404**: 资源不存在（指定的 id/token 未找到）
- **401**: 未登录或 JWT 过期（`Authorization: Bearer <token>`）
- **403**: 无权限访问该资源（org 不匹配或无角色）
- **400**: 请求参数校验失败（query/header/body 不合法）

---
### PUT `/api/invoices/products/{id}/` 🔒

获取/更新/删除产品

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `id` | path | string(uuid) | ✅ | — |

**200** → `object(Product)`

> ⚠ 代码直读：响应为 `ProductSerializer` 序列化的完整产品实体；字段定义见同模块请求体表 / Schema。

**请求体** `application/json`

> ⚠ 代码直读：依据 `ProductCreateSerializer`。PUT 使用 `partial=True`，字段均可选。

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `name` | string | ✅ | 产品名称 | ≤255字符 |
| `description` | string | — | 描述 | 可空 |
| `sku` | string | — | SKU | ≤100字符; 组织内唯一; 可空 |
| `price` | string(decimal) | — | 售价 | 默认 0 |
| `standard_cost` | string(decimal) | — | 标准成本 | 默认 0 |
| `currency` | enum | — | 币种 | 缺省取组织默认币种 |
| `cost_currency` | enum | — | 成本币种 | 缺省取 currency |
| `category` | string | — | 类别 | ≤100字符 |
| `is_active` | boolean | — | 是否启用 | 默认 true |

**可能的错误响应（DRF 标准）**

- **400 / 422**: 请求体校验失败（字段缺失、类型错误、约束违反）
- **404**: 资源不存在（指定的 id/token 未找到）
- **401**: 未登录或 JWT 过期（`Authorization: Bearer <token>`）
- **403**: 无权限访问该资源（org 不匹配或无角色）

---
### GET `/api/invoices/products/{id}/attachments/` 🔒

列出某产品的所有附件（按创建时间倒序）。产品须属于当前组织。

> ⚠ 代码直读（OpenAPI 快照未收录）：依据 `backend/invoices/api_views.py` 的 `ProductAttachmentView`。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `id` | path | string(uuid) | ✅ | 产品 ID |

**200** → `{attachments: [Attachments]}`

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `attachments` | [Attachments] | ✅ | 附件列表（按 `-created_at` 排序） | — |

**可能的错误响应**

- **404**: 产品不存在（`Product not found`）
- **401**: 未登录或 JWT 过期
- **403**: 无权限访问该资源（org 不匹配或无角色）

---
### POST `/api/invoices/products/{id}/attachments/` 🔒

为某产品上传附件。请求为 `multipart/form-data`，文件字段名为 `file`，文件名截断为 60 字符。成功返回 201。

> ⚠ 代码直读（OpenAPI 快照未收录）。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `id` | path | string(uuid) | ✅ | 产品 ID |

**请求体** `multipart/form-data`

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `file` | string(binary) | ✅ | 上传的文件 | 文件名保存时截断为 60 字符 |

**201** → `{error: false, message: "Attachment uploaded", attachment: Attachments}`

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `error` | boolean | ✅ | 是否出错（成功为 false） | — |
| `message` | string | ✅ | 结果消息 | — |
| `attachment` | object(Attachments) | ✅ | 新建附件的序列化数据 | — |

**可能的错误响应**

- **404**: 产品不存在
- **400**: 缺少文件（`File required`）
- **401**: 未登录或 JWT 过期
- **403**: 无权限访问该资源

---
### GET `/api/invoices/products/attachments/{id}/` 🔒

下载（获取二进制内容）某个产品附件。响应为文件流，`Content-Disposition` 为 `attachment`，`Content-Type` 按文件名推断（缺省 `application/octet-stream`）。

> ⚠ 代码直读（OpenAPI 快照未收录）。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `id` | path | string(uuid) | ✅ | 附件 ID |

**200** → `application/octet-stream`（文件二进制流）

> 无 JSON schema；响应头含 `Content-Disposition: attachment; filename="..."`。

**可能的错误响应**

- **404**: 附件不存在或文件为空（`Attachment not found`）
- **401**: 未登录或 JWT 过期
- **403**: 无权限访问该资源

---
### DELETE `/api/invoices/products/attachments/{id}/` 🔒

删除某个产品附件。仅附件的创建者本人或组织管理员可删除，其余用户返回 403。成功返回 200（非 204）。

> ⚠ 代码直读（OpenAPI 快照未收录）。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `id` | path | string(uuid) | ✅ | 附件 ID |

**200** → `{error: false, message: "Attachment deleted"}`

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `error` | boolean | ✅ | 是否出错（成功为 false） | — |
| `message` | string | ✅ | 结果消息 | — |

**可能的错误响应**

- **403**: 非创建者且非管理员（`Permission denied`）
- **404**: 附件不存在
- **401**: 未登录或 JWT 过期

---