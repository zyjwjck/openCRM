# 系统集成 — AI Agent（nanobot / MCP）

> 共 3 个端点。🔒 = 需要登录（JWT），🟢 = 无需鉴权。
> 支撑嵌入式 nanobot Agent 与 MCP Server 的凭证签发、令牌兑换，以及官网表单线索捕获。凭证采用 HMAC-SHA256 签名（`NANOBOT_IDENTITY_SECRET`，缺省回退到 `SECRET_KEY`），有效期 8 小时（28800 秒）。

## 数据来源说明

本模块在生成文档的 OpenAPI 快照（2026-11-19）之后加入，未进入该快照，因此本文档**直接依据后端代码整理**（`backend/common/urls.py`、`backend/common/views/agent_views.py`），并以 `@extend_schema` 注解与视图实现为准。标记 ⚠（未经后端实测）。

## 鉴权模型说明

三个端点使用两种不同的身份机制，请勿混淆：

- **JWT**：`Authorization: Bearer <token>`，标准登录令牌。
- **nanobot credential**：HMAC 签名的短时凭证串（`base64url(payload).signature`），由 `/api/agent/nanobot-credential/` 签发，供 MCP Server 兑换 scoped JWT 或供官网表单证明调用方身份。可通过 `X-Nanobot-Credential` 请求头、body 的 `credential` 字段、或 query 的 `credential` 参数传递（按此优先级读取）。

## 端点速览

| 方法 | 路径 | 鉴权 | 说明 |
|------|------|------|------|
| GET | `/api/agent/nanobot-credential/` | 🔒 | 签发嵌入式 nanobot WebUI 的 HMAC 身份凭证（JWT 登录） |
| POST | `/api/agent/mcp-token/` | 🟢 | 用 nanobot credential 兑换短时 scoped CRM access token |
| POST | `/api/agent/website-lead/` | 🟢 | 从官网咨询表单创建线索（需 credential，AI 优先 + 后端兜底） |

## 端点详情

### GET `/api/agent/nanobot-credential/` 🔒

签发一个短时、HMAC 签名的身份凭证，供 CRM 前端嵌入到 nanobot iframe URL。nanobot 用共享密钥校验签名，防止浏览器伪造他人身份或管理员标记。凭证有效期 28800 秒（8 小时）。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `allowed_ops` | query | string(JSON) | — | 操作类型权限，JSON 对象，如 `{"read":true,"write":true,"delete":false}`；缺省为该默认值。解析失败时回退默认 |
| `Authorization` | header | string | ✅ | JWT Bearer token（本端点使用 `JWTAuthentication` + `IsAuthenticated`） |

**200** → `{credential, expires_in}`

> ⚠ 代码直读（OpenAPI 快照未收录）；响应来自 `@extend_schema(responses={200: dict})` 与视图实际返回。

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `credential` | string | ✅ | HMAC 签名的凭证串（`body.signature` 格式） | — |
| `expires_in` | integer | ✅ | 有效期秒数 | 28800 |

> 凭证 payload 含：`uid`（用户 ID）、`oid`（组织 ID）、`email`、`adm`（是否管理员）、`iat`、`exp`、`nonce`、`allowed_ops`。管理员判定依据 profile 的 `is_organization_admin` / `role=ADMIN` 或 superuser。

**可能的错误响应**

- **403**: 用户无活跃组织 profile（`No active organization profile`）
- **401**: 未登录或 JWT 过期

---
### POST `/api/agent/mcp-token/` 🟢

MCP Server 用已验证的 nanobot credential 兑换一个短时、限定范围的 CRM access token，以便以真实调用者身份（而非共享服务账号）操作 CRM。组织信息仅从签名凭证中提取（**不接受客户端 header**），并校验调用者在该组织的活跃成员资格。仅返回 access token（不含 refresh token、不含密码材料）。

本端点无 Django 鉴权类（`authentication_classes = []`、`permission_classes = []`），但**依赖 body 中的有效 credential**，无效凭证返回 401。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `credential` | body | string | ✅ | nanobot credential 串 |

**请求体** `application/json`

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `credential` | string | ✅ | 由 `/api/agent/nanobot-credential/` 签发的凭证 | HMAC 签名校验 + 过期校验 |

**200** → `{access_token, user_id, org_id}`

> ⚠ 代码直读（OpenAPI 快照未收录）。

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `access_token` | string | ✅ | 短时 scoped JWT（用于后续 CRM API 调用） | — |
| `user_id` | string(uuid) | ✅ | 调用者用户 ID | — |
| `org_id` | string(uuid) | ✅ | 凭证中携带的组织 ID | — |

**可能的错误响应**

- **401**: credential 无效或过期（`Invalid or expired credential`）
- **403**: 调用者用户/组织不存在，或不是该组织的活跃成员
- **400**: 请求体解析失败

---
### POST `/api/agent/website-lead/` 🟢

从官网咨询表单创建 CRM 线索。**AI 优先**：先尝试通过 MCP `lead_create` 工具以虚拟 Agent 用户身份创建（携带签发的 Agent credential）；任何 MCP 失败则回退到直接后端创建。两条路径都将线索归属到该组织的虚拟 Agent 用户。

本端点开放访问（`AllowAny`、`authentication_classes = []`），但**必须提供有效 credential** 才能通过身份校验——credential 从 `X-Nanobot-Credential` 请求头、body `credential` 字段或 query 参数读取（按此优先级）。

**参数**

| 参数 | 位置 | 类型 | 必填 | 说明 |
|------|------|------|------|------|
| `X-Nanobot-Credential` | header | string | — | credential（三处择一，优先级最高） |
| `credential` | body / query | string | — | credential（header 缺省时使用） |

**请求体** `application/json`

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `name` | string | ✅ | 咨询人姓名 | 非空 |
| `phone` | string | ✅ | 联系电话 | 长度 7–25 字符 |
| `email` | string | ✅ | 邮箱 | 须含 `@` 且域名部分含 `.` |
| `company` | string | ✅ | 公司名称 | 非空 |
| `message` | string | ✅ | 咨询内容 | 非空 |
| `credential` | string | — | nanobot credential（若未走 header） | 有效 HMAC 签名 |

**201** → `{status, path, lead_id}`

> ⚠ 代码直读（OpenAPI 快照未收录）。

| 字段 | 类型 | 必填 | 说明 | 约束 |
|------|------|------|------|------|
| `status` | string | ✅ | 固定为 `created` | — |
| `path` | enum | ✅ | 创建路径：`ai`（MCP 成功）/ `fallback`（后端兜底） | — |
| `lead_id` | string(uuid) | ✅ | 新建线索 ID | — |

**可能的错误响应**

- **401**: credential 无效或过期（`Invalid or expired credential`）
- **403**: 调用者用户/组织不存在，或不是该组织活跃成员
- **400**: 表单字段校验失败（`Validation failed`，含逐字段 errors）
- **500**: MCP 与后端兜底均失败（`Lead creation failed`，含 `mcp_error` / `backend_error`）

---
