# Spec Delta

## Purpose

为 JWT 提供短期服务端状态，使 refresh token 轮换、登出失效和登录失败计数真正生效，同时保持现有认证接口兼容。

## ADDED Requirements

### Requirement: Refresh token 轮换后旧 token 必须失效
系统 SHALL 在 refresh token 轮换成功后立即使旧 token 不可用。

#### Scenario: 使用新 token 刷新成功
- **GIVEN** 用户通过登录获得 refresh token 并完成一次轮换
- **WHEN** 使用轮换后返回的新 refresh token 再次刷新
- **THEN** 系统按现有组织上下文签发新的 access token

#### Scenario: 重用旧 token 被拒绝
- **GIVEN** 同一 refresh token 已被轮换过
- **WHEN** 再次提交该旧 token
- **THEN** 系统拒绝请求并返回明确的认证失败响应

### Requirement: 登出立即使既有令牌不可用
登出成功后，该用户或会话在当前设备上的 access token 与 refresh token SHALL 在剩余有效期内不再被接受。

#### Scenario: 登出后旧 access token 被拒绝
- **GIVEN** 用户持有有效 access token
- **WHEN** 用户调用登出并收到成功响应
- **THEN** 随后使用该 access token 的请求返回 401

#### Scenario: 重新登录恢复正常访问
- **GIVEN** 用户已登出
- **WHEN** 用户重新登录获得新 token
- **THEN** 新 token 可正常访问原有权限范围内的资源

### Requirement: 登录失败计数受控
系统 SHALL 记录短期登录失败次数，并在达到阈值后限制进一步尝试。

#### Scenario: 连续失败触发临时限制
- **GIVEN** 同一账号或来源 IP 在窗口内多次登录失败
- **WHEN** 达到配置的失败阈值
- **THEN** 系统返回 429 或明确的临时锁定响应

#### Scenario: 成功登录重置计数
- **GIVEN** 之前存在失败记录但未达到锁定阈值
- **WHEN** 用户用正确凭据登录成功
- **THEN** 该账号或来源的失败计数被清零

### Requirement: 令牌状态按用户与组织隔离且自动过期
所有短期令牌状态 SHALL 绑定用户与组织上下文，并在超过token有效期后自动失效。

#### Scenario: 跨组织状态不串用
- **GIVEN** 用户在组织 A 有一条登出状态
- **WHEN** 该用户切换到组织 B 并登录
- **THEN** 组织 A 的登出状态不影响组织 B 的会话

#### Scenario: 过期状态不阻塞新登录
- **GIVEN** 某条登录失败计数已超过保留窗口
- **WHEN** 用户再次登录
- **THEN** 系统不因过期计数拒绝请求

### Requirement: 状态存储故障不得静默放行已撤销令牌
当启用本能力但状态存储不可用时，系统 SHALL 对令牌校验采取安全失败策略。

#### Scenario: 状态存储不可达
- **GIVEN** 令牌状态能力已启用但状态存储不可用
- **WHEN** 请求携带 access token
- **THEN** 系统拒绝请求或要求重新认证，而不是无条件信任该 token

#### Scenario: 能力未启用时保持兼容
- **GIVEN** 令牌状态能力未启用
- **WHEN** 用户调用现有登录、刷新和组织切换接口
- **THEN** 行为与本变更之前一致
