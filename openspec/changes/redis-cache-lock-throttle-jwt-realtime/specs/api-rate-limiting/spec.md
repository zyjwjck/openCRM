# Spec Delta

## Purpose

保护登录、注册、凭证兑换和昂贵查询接口免受暴力尝试与滥用，同时保证正常用户不被误伤。

## ADDED Requirements

### Requirement: 敏感端点执行限流
登录、注册、MCP token exchange、agent credential、邮件触发和汇总报表接口 SHALL 按身份与来源 IP 计数并执行配置阈值。

#### Scenario: 正常用户登录成功
- **GIVEN** 用户处于允许的请求频率内
- **WHEN** 用户调用登录接口
- **THEN** 请求按现有逻辑处理并返回原有响应

#### Scenario: 登录爆破被拒绝
- **GIVEN** 同一来源或同一账号在窗口内超过登录阈值
- **WHEN** 继续提交登录请求
- **THEN** 系统返回 429 与可解析的重试等待信息，不执行密码校验

### Requirement: 无认证凭证兑换接口必须受保护
即使端点本身允许匿名调用，凭证兑换请求 SHALL 仍受短期计数与重放保护。

#### Scenario: 合法凭证首次兑换成功
- **GIVEN** 请求携带有效且未过期的 HMAC credential
- **WHEN** 在阈值内首次调用 token exchange
- **THEN** 系统签发原有 scoped access token

#### Scenario: 凭证重放被拒绝
- **GIVEN** 同一 credential 在短时间内被重复提交超过阈值
- **WHEN** 再次调用 token exchange
- **THEN** 系统拒绝请求并返回 429 或等价的明确错误

### Requirement: 阈值可配置且默认保守
系统管理员 SHALL 能在不修改代码的情况下调整限流阈值与窗口。

#### Scenario: 管理员提高阈值
- **GIVEN** 运维人员设置了更高的登录阈值
- **WHEN** 服务重启或配置重载完成
- **THEN** 新阈值生效且无需部署代码

#### Scenario: 使用默认值时不误伤正常操作
- **GIVEN** 采用系统默认阈值
- **WHEN** 正常用户进行常规 CRM 操作
- **THEN** 用户不会收到 429

### Requirement: 限流存储故障处理可区分场景
当计数存储不可用时，认证相关端点 SHALL 拒绝超出保守保护的请求，普通只读端点 MAY 降级为不限流并告警。

#### Scenario: 认证端点在限流故障时拒绝可疑请求
- **GIVEN** 计数存储不可用且登录请求持续失败
- **WHEN** 达到本地保守阈值
- **THEN** 系统返回 429/503 并记录告警，不绕过保护

#### Scenario: 普通只读端点降级
- **GIVEN** 计数存储不可用
- **WHEN** 用户读取普通 CRM 列表
- **THEN** 请求仍由业务代码处理，并记录限流降级告警

### Requirement: 限流能力可关闭
系统 SHALL 在限流开关关闭时保持与本变更前一致的行为。

#### Scenario: 限流关闭时行为不变
- **GIVEN** 限流开关未启用
- **WHEN** 用户调用任何端点
- **THEN** 行为与未引入本能力前一致，且不产生限流计数
