# Spec Delta

## Purpose

在 Django 与 nanobot 之间提供跨 worker 的实时状态通道，使任务进度、Agent 流式输出和会话状态可以被多个订阅者一致地看到。

## ADDED Requirements

### Requirement: 实时事件按组织与会话广播
系统 SHALL 将任务进度与 Agent 流式事件广播给同一组织和同一会话的所有授权订阅者。

#### Scenario: 多标签页接收同一事件
- **GIVEN** 同一组织同一会话打开两个订阅端
- **WHEN** 后台任务发布一条进度事件
- **THEN** 两个订阅端都收到相同事件

#### Scenario: 跨组织不接收事件
- **GIVEN** 组织 A 发布了一条会话事件
- **WHEN** 组织 B 的订阅端处于连接状态
- **THEN** 组织 B 不收到该事件

### Requirement: 订阅必须鉴权且作用域受限
订阅端 SHALL 使用现有 HMAC credential 或等效短期凭证，并且只能订阅自身组织与会话范围。

#### Scenario: 有效凭证订阅成功
- **GIVEN** 客户端持有未过期的有效 credential
- **WHEN** 请求订阅自己的会话事件流
- **THEN** 系统建立事件流并仅推送该会话事件

#### Scenario: 越权订阅被拒绝
- **GIVEN** 客户端尝试指定其他组织的会话标识
- **WHEN** 建立订阅请求
- **THEN** 系统拒绝连接并返回明确的授权错误

### Requirement: 会话状态跨 worker 可见并在 TTL 后失效
Agent 会话状态 SHALL 在共享状态层保存短期数据，使不同 worker 可以接续处理，并在 TTL 到期后自动清理。

#### Scenario: Worker 间接续会话
- **GIVEN** Worker A 写入某会话的流式状态
- **WHEN** Worker B 接收同一会话的后续请求
- **THEN** Worker B 读取到一致的状态并继续处理

#### Scenario: 状态过期后重新初始化
- **GIVEN** 会话状态已超过 TTL
- **WHEN** 客户端再次连接
- **THEN** 系统不返回过期状态，客户端从初始状态开始

### Requirement: 断线重连可获得最后已知状态
订阅端重新连接后 SHALL 先收到最后已知状态，再继续接收新事件。

#### Scenario: 短暂断线后恢复
- **GIVEN** 客户端因网络波动断开并在保留窗口内重连
- **WHEN** 重新建立订阅
- **THEN** 客户端先收到最后状态快照，然后继续收到后续增量事件

#### Scenario: 超出保留窗口
- **GIVEN** 客户端断开时间超过状态保留窗口
- **WHEN** 重新连接
- **THEN** 系统不重放过期事件，客户端按无状态重新初始化

### Requirement: 实时能力可关闭且故障可降级
事件流 SHALL 可通过配置关闭；共享状态层不可用时，既有 REST 流程必须保持可用。

#### Scenario: 关闭实时能力
- **GIVEN** 实时能力开关未启用
- **WHEN** 客户端调用原有 REST 接口
- **THEN** 系统行为与本变更之前一致，且不暴露事件流端点

#### Scenario: 事件层不可用
- **GIVEN** 共享状态层不可用
- **WHEN** 客户端请求事件流
- **THEN** 系统返回明确错误或提示改用轮询，REST 主流程不受影响
