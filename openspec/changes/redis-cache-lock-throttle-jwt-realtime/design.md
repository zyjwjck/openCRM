# Design

## Context

项目当前已在 `backend/crm/settings.py:142-144` 与 `backend/.env` 中使用 `redis://localhost:6379/0` 作为 Celery broker/result backend，但没有 `CACHES`、DRF 限流、任务锁或 JWT 服务端状态。部署目标目前是笔记本，后续是一台云主机，因此按“单 Redis 实例 + 多 Celery worker”设计，不引入 Cluster/Sentinel。

现状中几个关键落差决定了本设计必须保守：

- SimpleJWT 已设置 `ROTATE_REFRESH_TOKENS=True` 与 `BLACKLIST_AFTER_ROTATION=True`，但 `token_blacklist` 未安装，轮换后的旧 token 实际不会被服务端拒绝。
- `/api/agent/mcp-token/` 使用 `authentication_classes=[]`，是限流与重放保护的最高优先级落点。
- `backend/crm/celery.py:25-46` 的 4 个 Beat 任务中，周期开票与付款提醒存在并发重复窗口。
- Django 侧没有 Channels/ASGI；nanobot 通过 HTTP + HMAC credential 接入，前端为微前端动态挂载（非 iframe），nanobot 自有 WebSocket channel 负责浏览器侧交互。

详见 `proposal.md` 的动机与 `specs/` 的行为契约。

## Goals / Non-Goals

**Goals:**

- 用一个共享 Redis 实例承载缓存、锁/幂等、限流、JWT 短期状态、实时事件五类能力。
- 所有能力默认可关闭；启用后不改变现有 API 的成功路径语义。
- 数据正确性优先：租户隔离、写后失效、幂等兜底、故障安全降级都要有明确规则。
- 为 nanobot 提供跨 worker 的状态与事件通道，同时不破坏现有 HMAC credential 模型。

**Non-Goals:**

- 不把 Redis 当作业务主数据库。
- 不把 Django 迁移到 ASGI，也不引入 Channels。
- 不重构 nanobot 自有 WebSocket 协议。
- 不在本变更中做前端实时 UI 改版，只提供 SSE 契约与状态端点。

## Decisions

### 1. 单 Redis 实例，逻辑 DB 与 key 前缀双重隔离

沿用现有 Redis 服务，新增 `REDIS_APP_URL`（默认复用 `CELERY_BROKER_URL`）与 `REDIS_APP_DB`（默认 1）。所有应用 key 形如：

```text
crm:<env>:<namespace>:<scope>
namespace = cache | lock | rl | jwt | rt
```

**理由：** Celery 已占用 DB 0；用独立 DB + 前缀可避免 key 冲突和误删。若托管 Redis 仅允许 DB 0，则前缀仍提供隔离。

**备选：** 直接与 Celery 共用 DB 0（风险：清理键时易误伤）；部署 Redis Cluster（超出当前单机目标）。

### 2. 缓存使用版本化 key + 显式失效，不使用模式扫描

`django-redis` 作为 Django cache backend。缓存 key 包含 `org_id`、`user_id`、查询参数哈希与命名空间。失效通过“版本键”递增完成，而不是 `KEYS`/`SCAN` 删除。

TTL 分层：

| 数据类型 | TTL | 说明 |
|---|---:|---|
| 静态字典/选择项 | 数小时 | 变更少，可较长缓存 |
| Dashboard/发票汇总/佣金汇总 | 1–5 分钟 | 用户可接受短延迟 |
| CRM 列表 | 30–120 秒 | 写后显式失效 |
| 单条明细/权限相关数据 | 不缓存或极短 TTL | 避免敏感数据扩散 |

**理由：** 用户明确要求“数据别乱”，版本键失效比批量删键更可控；短 TTL 限制脏读窗口。

**备选：** `cache_page` 整页缓存（粒度太粗，难做租户隔离）；不缓存（无法解决报表压力）。

### 3. 幂等采用 Redis 锁 + 业务幂等键 + 数据库唯一约束三层防护

Beat 任务用 `SET key value NX PX` 获取租约，释放时用 Lua 校验 token 后删除，避免误删他人的锁。业务幂等键包含 `task_name + org_id + business_id + date`。

对周期开票，在数据库层为 `(template_id, billing_period)` 增加唯一约束作为最终防线；Redis 锁只负责降低并发冲突，不单独承担正确性。

```mermaid
sequenceDiagram
    participant B as Celery Beat
    participant W1 as Worker A
    participant W2 as Worker B
    participant R as Redis
    participant DB as PostgreSQL

    B->>W1: recurring_invoices(2026-11-22)
    B->>W2: recurring_invoices(2026-11-22)
    W1->>R: SET lock NX PX
    R-->>W1: OK
    W2->>R: SET lock NX PX
    R-->>W2: nil (skip)
    W1->>R: SET idem key NX
    W1->>DB: create invoice + unique(template, period)
    DB-->>W1: success
    W1->>R: release lock (Lua verify token)
```

**理由：** 单主机多 worker 是真实场景；仅靠数据库行锁会带来等待，仅靠 Redis 锁在 Redis 异常时不够安全。

**备选：** 只加 Redis 锁（实现简单但无兜底）；全局单 worker（牺牲吞吐）。

### 4. 限流采用固定窗口计数，匿名凭证兑换走视图级保护

普通 DRF 端点用 DRF throttle 接口；`mcp-token` 与 `nanobot-credential` 因后者/前者涉及匿名或弱上下文，使用视图级 Redis 计数器。计数 key 包含 `endpoint + ip + identity/org + window`。超限返回 429 与 `Retry-After`。

故障策略：

- 认证/凭证类端点：计数存储不可用时，本地保守阈值继续生效，超过则拒绝。
- 普通只读端点：降级为不限流并记录告警，保证 CRM 可用。

**理由：** 阈值可配置、语义清晰；对“被刷”风险最高的匿名兑换端点不能 fail-open。

**备选：** 进程内计数（多 worker 不共享）；`django-ratelimit` 中间件（对 DRF 429 语义和按 org 计数支持不如 DRF throttle 直接）。

### 5. JWT 短期状态由 Redis 提供，默认关闭，启用后 fail-closed

启用 `JWT_REDIS_STATE_ENABLED` 后：

- refresh token 轮换时写入 `jti -> generation` 状态，旧 `jti` 标记为已使用。
- 登出时写入用户/会话的 token generation 版本号；自定义认证类中校验 access token 的 `ver` 声明。
- 登录失败次数按 `ip + username` 计数，成功登录清零。

同时将当前无效的 `BLACKLIST_AFTER_ROTATION=True` 明确处理：未安装 DB blacklist 时设为 False，避免“以为已拉黑”的假象；Redis 状态作为唯一服务端真相。

```mermaid
sequenceDiagram
    participant U as Browser
    participant A as Auth API
    participant R as Redis
    participant C as Custom Auth

    U->>A: login
    A->>R: clear failure count
    A-->>U: access(ver=1) + refresh(jti=J1)
    U->>A: refresh(J1)
    A->>R: mark J1 used, issue J2
    A-->>U: access(ver=1) + refresh(J2)
    U->>A: logout
    A->>R: bump ver for session -> 2
    U->>C: GET /api/... with access(ver=1)
    C->>R: read ver=2
    C-->>U: 401
```

**理由：** 比 DB blacklist 更轻，且能实现 access token 立即失效；默认关闭保证升级安全。

**备选：** 安装 `rest_framework_simplejwt.token_blacklist`（ durable，但需迁移，且默认不校验 access token 的即时空失效）；完全无状态（无法满足登出即失效）。

### 6. 实时层选择 Redis Pub/Sub + SSE，不引入 Channels

Django 保持 WSGI。新增 SSE 端点订阅 Redis channel；nanobot gateway 在产生进度/流式事件时发布到同一 channel，并写入带 TTL 的最后状态快照。凭据沿用现有 HMAC credential，订阅范围绑定 `org_id + session_id`。

```mermaid
sequenceDiagram
    participant N as nanobot Worker
    participant R as Redis
    participant S as Django SSE View
    participant F as Frontend Micro-frontend

    N->>R: SETEX rt:last:org:1:sess:X (snapshot)
    N->>R: PUBLISH rt:org:1:sess:X (delta)
    F->>S: GET /api/agent/events?session=X (credential)
    S->>S: verify HMAC + scope
    S->>R: subscribe channel
    R-->>S: delta
    S-->>F: text/event-stream delta
    F->>S: reconnect
    S->>R: GET last snapshot
    S-->>F: snapshot then live deltas
```

**理由：** 当前 Django 无 ASGI/Channels；SSE 足够覆盖进度与流式输出，改造面最小。nanobot 自有 WebSocket 保持不变，Redis 只做跨 worker 桥接。

**备选：** `channels_redis` + ASGI（能力完整但需改部署模型）；纯数据库轮询（延迟高、DB 压力大）。

### 7. 统一环境开关，逐能力灰度

新增布尔开关：`REDIS_CACHE_ENABLED`、`REDIS_IDEMPOTENCY_ENABLED`、`REDIS_RATE_LIMIT_ENABLED`、`JWT_REDIS_STATE_ENABLED`、`REDIS_REALTIME_ENABLED`，默认 `false`。沿用 `settings.py` 现有的 `os.environ.get(..., "False") == "true"` 模式，无需引入 feature flag 框架。

**理由：** 用户不懂技术且强调数据安全，默认关闭可以先把代码合入，再逐项打开验证。

## Risks / Trade-offs

- [缓存脏读影响报表] → 仅白名单数据入缓存、短 TTL、版本键写后失效、默认关闭。
- [多租户串数据] → 所有 key 强制包含 `org_id`，spec 中已有跨组织负向场景，测试必须覆盖。
- [Redis 单点故障] → 五个能力均有降级路径；Celery 已依赖 Redis，需补充健康检查与告警。
- [锁租约过期导致双执行] → 锁 TTL 大于任务预期耗时，业务幂等键兜底，周期开票再加 DB 唯一约束。
- [限流误伤正常用户] → 默认阈值保守、内部健康检查豁免、记录 429 日志以便调参。
- [JWT 启用后认证行为变化] → 默认关闭；启用后文档说明登出即失效；测试覆盖旧 token 被拒。
- [SSE 长连接资源占用] → 事件体保持小、心跳+超时、单主机阶段限制并发订阅数。
- [nanobot 与 Django 状态不一致] → 共享同一 key schema 与 credential secret，事件带单调递增序号。
- [与 Celery key 冲突] → 默认使用独立逻辑 DB 与 `crm:` 前缀。

## Migration Plan

1. **Phase 0 - 配置与可观测性**：新增 Redis app URL/DB、命名空间、功能开关、健康检查与日志字段；所有开关保持关闭。
2. **Phase 1 - 缓存**：先开静态字典与 Dashboard 汇总；验证租户隔离和写后失效后再开放列表缓存。
3. **Phase 2 - 幂等**：加数据库唯一约束迁移，再启用 Beat 锁与付款提醒幂等；先只覆盖发票相关任务。
4. **Phase 3 - 限流**：先保护 `mcp-token` 与登录，再扩展到邮件触发与昂贵汇总接口。
5. **Phase 4 - JWT 状态**：本地验证轮换/登出/失败计数；上线时单独开关灰度。
6. **Phase 5 - 实时层**：提供 SSE 端点与 nanobot 发布适配；前端消费端单独后续变更。

回滚方式：将对应能力开关置回 `false`；清理该命名空间 key（不触碰 Celery DB/keys）。数据库唯一约束迁移保留，因其本身只防重复且不影响正常路径。

## Open Questions

- 具体限流阈值与窗口数值：可上线后根据 429 日志调整，不影响机制设计。
- 云主机 Redis 是否为托管服务及连接参数：部署时通过环境变量提供，不影响 key 设计。
- 前端是否在后续变更中展示实时进度：本变更只交付 SSE 契约与状态端点，不改变现有 UI。
