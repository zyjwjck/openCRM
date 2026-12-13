# Proposal

## Out of Scope

- 不替换现有 Celery broker / result backend（项目已使用 Redis）；本变更只补齐 Redis 的其他用途。
- 不部署 Redis Cluster、Sentinel 或跨机房方案；当前目标是一台笔记本、后续一台云主机，按单 Redis 实例设计，但 key 设计保留多实例兼容。
- 不把 CRM 业务主数据写入 Redis；Redis 只保存可重建的派生状态、临时状态和短 TTL 缓存。
- 不修改 PostgreSQL RLS 或多租户隔离模型；所有缓存 key 强制包含 org/user 维度。
- 不替代 nanobot 自带的 WebSocket channel；Django 侧只提供状态桥接与广播，不做前端 UI 改版。
- 无关联 issue 编号（用户未提供）。

## Why

当前项目只在 Celery broker / result backend 使用 Redis，README 声称 “Redis for caching” 但代码中没有 `CACHES` 配置；同时没有 DRF 限流、没有任务幂等保护，SimpleJWT 配置了 `BLACKLIST_AFTER_ROTATION=True` 却又未安装 `token_blacklist`，导致 token 轮换/登出缺少可靠的服务端状态。随着从笔记本迁移到单台云主机、Celery worker 增多，重复开票、重复提醒、报表查询变慢、MCP 凭证接口被滥用，以及 nanobot 流式状态跨 worker 不可见，会成为实际风险。复用已存在的 Redis 作为统一临时状态层，是成本最低且能同时解决这些问题的方案。

## What Changes

- 新增 Redis-backed Django 缓存：按能力划分 key 命名空间与 TTL，只缓存幂等读数据；写操作显式失效，避免脏读。
- 新增 Celery 分布式锁 / 幂等键：覆盖 4 个 Beat 定时任务和邮件 fan-out 调用，防止多 worker 重复开票或重复发信。
- 新增 Redis 限流：覆盖登录、注册、MCP token exchange、agent credential、邮件触发和昂贵汇总接口；超限返回 429，阈值可通过环境变量配置，默认值保守。
- 补齐 JWT 短期状态：refresh token 轮换黑名单、登出即失效、登录失败计数；修复 `BLACKLIST_AFTER_ROTATION=True` 但缺少服务端状态存储的落差。
- 新增 Redis Pub/Sub + SSE 实时层：为 nanobot 提供跨 worker 的会话状态、任务进度、流式输出广播；沿用现有 HMAC credential 身份模型，不引入 Django Channels / ASGI。
- 新增环境开关：所有能力默认关闭或以保守值启用，保证现有行为不被破坏；安全和数据正确性优先于性能。

## Capabilities

### New Capabilities

- `query-caching`: 定义哪些读查询可以缓存、key 如何隔离租户、TTL 与写后失效规则。
- `task-idempotency`: 定义定时任务与异步任务的分布式锁、幂等键、失败释放与可观测性要求。
- `api-rate-limiting`: 定义 Redis 限流的适用端点、计数维度、阈值来源与 429 行为。
- `jwt-token-state`: 定义 refresh token 轮换、黑名单、登出失效和登录失败计数的 Redis 状态要求。
- `realtime-agent-state`: 定义 Redis Pub/Sub 到 SSE 的广播、nanobot 会话/进度/流式状态契约。

### Modified Capabilities

- 无（项目当前没有已发布的 `openspec/specs/` 能力）。

## Impact

- `backend/crm/settings.py`、`backend/.env.example`、`requirements.txt` / `backend/requirements.txt`：新增 `django-redis`，新增功能开关与 Redis 命名空间配置。
- `backend/common/`、`backend/invoices/`、`backend/leads/` 等：增加缓存装饰器、失效钩子、限流类、幂等保护和任务锁。
- `backend/common/views/auth_views.py`、`backend/common/external_auth.py`：补齐 JWT 服务端状态与登出接口。
- `backend/common/urls.py`、`backend/crm/urls.py`：新增 SSE 状态端点与可选登出端点，保持 URL namespace 不变。
- nanobot / MCP：通过现有 HMAC credential 关联 Redis 状态通道，不改变现有鉴权协议。
- API 客户端：新增 429 响应场景；实时客户端可订阅 SSE，但旧 REST 调用方式保持兼容。
