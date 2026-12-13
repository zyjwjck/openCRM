# Spec Delta

## Purpose

让线索与客户列表能够按归属范围（公海/私海）筛选，使销售团队可在同一页面区分无主记录与已分配记录，管理员也能按该维度统一管理。

## ADDED Requirements

### Requirement: 归属范围的定义

系统 SHALL 按直接负责人（`assigned_to`）是否为空划分归属范围：

- 私海（private）：`assigned_to` 非空的记录（有直接负责人，不论负责人是谁）。仅分配团队但无直接负责人的记录不属于私海。
- 公海（public）：`assigned_to` 为空的记录（包括仅分配了团队的记录）。其他人的私海不属于公海。

#### Scenario: 仅团队分配的记录归入公海

- **WHEN** 一条线索/客户分配了团队但没有直接负责人
- **THEN** 该记录出现在公海筛选结果中
- **AND** 不出现在私海筛选结果中

### Requirement: 列表接口支持 pool 查询参数

线索列表 `GET /api/leads/` 与客户列表 `GET /api/accounts/` SHALL 接受可选的 `pool` 查询参数，取值为 `private`、`public` 或 `all`。非法或缺省值时 SHALL 按角色采用默认（ADMIN 为 `all`，普通用户为 `private`）。`pool` 参数 SHALL 与现有 search、status、source、rating、assigned_to、tags、created_at 范围及分页参数共同生效，且组织隔离始终生效。

#### Scenario: 非法 pool 值按角色默认

- **WHEN** 请求携带 `pool=bogus`
- **THEN** 普通用户得到与 `pool=private` 相同的结果
- **AND** ADMIN 得到与 `pool=all` 相同的结果

### Requirement: 私海筛选的可见性

当 `pool=private` 时，系统 SHALL 仅返回有直接负责人的记录，并按角色限制：

- 普通用户：仅返回自己被分配（`assigned_to` 含当前用户）的记录。
- ADMIN：返回组织内所有有直接负责人的记录。

#### Scenario: 普通用户私海

- **WHEN** 普通用户请求 `pool=private`
- **THEN** 仅返回分配给该用户的记录
- **AND** 其他人的私海与公海记录均不出现

#### Scenario: ADMIN 私海

- **WHEN** ADMIN 请求 `pool=private`
- **THEN** 返回组织内所有有直接负责人的记录
- **AND** 公海记录不出现

### Requirement: 公海筛选的可见性

当 `pool=public` 时，系统 SHALL 返回组织内 `assigned_to` 为空的全部记录，对 ADMIN 与普通用户一致；组织隔离始终生效。

#### Scenario: 普通用户公海

- **WHEN** 普通用户请求 `pool=public`
- **THEN** 返回组织内全部无直接负责人的记录
- **AND** 任何人负责的私海记录均不出现

#### Scenario: ADMIN 公海

- **WHEN** ADMIN 请求 `pool=public`
- **THEN** 返回组织内全部无直接负责人的记录
- **AND** 其它组织记录不出现

### Requirement: 全部范围的可见性

当 `pool=all` 时，系统 SHALL 按角色返回：

- 普通用户：自己被分配的记录 + 全部公海记录，不含其他人的私海。
- ADMIN：组织内全部记录。

#### Scenario: 普通用户全部范围

- **WHEN** 普通用户请求 `pool=all`
- **THEN** 返回分配给该用户的记录与全部公海记录的并集
- **AND** 其他人的私海记录不出现

#### Scenario: ADMIN 全部范围

- **WHEN** ADMIN 请求 `pool=all`
- **THEN** 返回组织内全部记录

### Requirement: 列表页顶部公海/私海多选 Tab

`/leads` 与 `/accounts` 列表页 SHALL 在顶部区域提供「公海」「私海」两个 Tab 按钮，均为多选开关，且至少保持一个选中。ADMIN 用户 SHALL 同样看到这两个按钮。

状态映射：

- 仅私海选中 → URL `pool=private`
- 仅公海选中 → URL `pool=public`
- 两者都选 → URL `pool=all`
- 缺省（URL 无 pool）→ 按角色默认：普通用户仅私海，ADMIN 两者都选

#### Scenario: 只剩一个选中时不可取消

- **WHEN** 当前仅「私海」选中，用户点击「私海」
- **THEN** 「私海」仍保持选中，状态不变

#### Scenario: 从单选取到双选（普通用户）

- **WHEN** 普通用户当前仅「私海」选中，点击「公海」
- **THEN** 两个 Tab 均选中，URL 变为 `pool=all`
- **AND** 列表显示自己负责的记录与全部公海记录

#### Scenario: 从双选取仅公海（ADMIN）

- **WHEN** ADMIN 当前两者都选，点击「私海」
- **THEN** 仅「公海」保持选中，URL 变为 `pool=public`
- **AND** 列表显示组织内全部公海记录

#### Scenario: ADMIN 可见 Tab

- **WHEN** ADMIN 用户打开列表页（URL 无 pool）
- **THEN** 顶部两个 Tab 均显示为选中态（默认 `all`）

#### Scenario: 普通用户默认态

- **WHEN** 普通用户打开列表页（URL 无 pool）
- **THEN** 仅「私海」Tab 显示为选中态（默认 `private`）

### Requirement: 中英文文案

系统 SHALL 为中英文提供「公海」「私海」的界面文案，且 en / zh 字典中不得出现重复 key。

#### Scenario: 语言切换

- **WHEN** 用户在中文与英文之间切换语言
- **THEN** 两个 Tab 分别显示对应语言的文案（中文「公海」「私海」，英文 `Public Pool` / `My Pool`）
