# openCRM

面向团队的 **AI 原生 CRM 工作空间**：内置智能体与 MCP 工具，让团队用自然语言在 CRM 内直接查找、整理、更新客户信息并推动下一步动作。

[![Language Switch](https://img.shields.io/badge/README-EN%20%F0%9F%87%AC%F0%9F%87%A2-blueviolet.svg)](#language-switch) [English Version](README.md)

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![AI Copilot](https://img.shields.io/badge/AI-copilot-blueviolet.svg)
![MCP + Agent](https://img.shields.io/badge/MCP%20%2B%20Agent-integration-blue.svg)
![SaaS-ready](https://img.shields.io/badge/SaaS-ready-team%20collaboration-green.svg)

***

## 项目概述

openCRM 是面向初创团队、成长型团队和中小型企业的 **AI 原生 CRM**。它将完整易用的 CRM 工作空间——线索、客户、联系人、商机、工单、任务、产品与票据——与深度内嵌的 AI 智能体和 **MCP ** 工具层结合在一起。团队无需在 CRM 和通用聊天机器人之间来回切换，直接在 openCRM 中用自然语言让智能体查找、更新和整理客户信息。

借鉴业界 AI SaaS 产品的功能与交互设计，openCRM 更关注实际业务结果而非底层实现：智能体能够理解 CRM 上下文，生成跟进建议、总结客户历史、评估并排序线索、提示风险与下一步动作，并帮助保持记录完整、及时、干净。共享记录、评论、附件、任务和活动历史让团队保持一致，而智能体把这些上下文转化为摘要、跟进草稿和可执行的建议。通过 MCP，智能体还能在用户相同的身份、权限与组织范围内调用 openCRM 工具和外部系统，让 AI 真正参与日常 CRM 维护与团队协作，而不只是回答问题。

**适用商业场景：** openCRM 广泛适用于 **OPC**、**跨境电商**、**外贸**、**B2B**、SaaS 及各类中小企业服务团队——凡是需要规范的线索/商机管理、多租户数据隔离，并希望 AI 主动帮忙打理 CRM 信息、支撑团队协作的业务场景，都能直接创造价值。

## 界面预览

一睹 openCRM 的界面与其内置 AI 智能体的实际效果：

|              CRM 管理——线索、客户、联系人等              |                 报价单、发票、产品等                 |
| :------------------------------------------: | :----------------------------------------: |
| ![CRM 管理](.screenshots/crm管理，线索、客户、联系人等.png) | ![报价单、发票、产品等](.screenshots/报价单、发票、产品等.png) |

|               发票编辑预览               |              系统报表              |
| :--------------------------------: | :----------------------------: |
| ![发票编辑预览](.screenshots/发票编辑预览.png) | ![系统报表](.screenshots/系统报表.png) |

**AI 智能体问答（含 MCP 工具）**

![智能体问答（含MCP）](.screenshots/智能体问答（含MCP）.png)

**智能体权限范围**

![智能体权限](.screenshots/5智能体权限.png)

## AI 智能体集成（核心特色）

openCRM 的 AI 能力来自 [nanobot](https://github.com/HKUDS/nanobot) —— 一个超轻量级（约 4,000 行）的个人 AI 智能体框架 —— 并结合 openCRM MCP Server，将 CRM 数据与操作暴露为工具。集成方式极简而强大：

- **原生微前端嵌入**：nanobot 的 React + TypeScript WebUI 被构建为可挂载模块，**直接运行在 CRM 页面内（无 iframe）**，位于 `/agent` 路由和线索 AI 抽屉中。网关的 HTTP/WS 流量经同源代理（`/nanobot-api`、`/nanobot-ws`）转发到 `8765` 端口的网关
- **按用户签名鉴权**：`/agent` 从 CRM 后端获取短期签名凭证（含 `user_id` / `org_id` / 管理员标记）并以编程方式传给挂载的智能体——会话按用户与组织隔离
- **完整能力继承**：CRM 内嵌的 nanobot 保留全部功能——会话管理、长期记忆、MCP 工具、自动化、语音转录、多渠道网关（Telegram / Discord / 飞书等）
- **MCP 与 CRM 深度打通**：CRM 记录与操作以 MCP 工具形式开放，智能体可在当前登录用户的身份、权限与组织范围内查询和更新线索、客户、联系人、商机、任务与票据
- **多 LLM 灵活切换**：在 nanobot 自身的设置面板中配置 OpenAI、Anthropic、Google、vLLM 等模型提供商，无需 CRM 侧重复维护

**架构示意：**

```
┌───────────────────────────────────────────────────────────────┐
│  openCRM 前端 (Vue 3 + Vite :5173)                             │
│                                                               │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │ /agent 路由                                               │  │
│  │  ┌───────────────────────────────────────────────────┐   │  │
│  │  │ 容器内挂载 React UI（无 iframe）→ /nanobot-api/ws 代理 │  │  │
│  │  │   ✓ 会话   ✓ 记忆   ✓ MCP 工具   ✓ 自动化          │   │  │
│  │  │   ✓ 语音   ✓ 渠道网关 (飞书/Telegram/Discord...)  │   │  │
│  │  └───────────────────────────────────────────────────┘   │  │
│  └─────────────────────────────────────────────────────────┘  │
│                                                               │
│  侧边栏 → AI → Agent                                           │
└───────────────────────────────────────────────────────────────┘
       ↕ REST API
┌───────────────────────────────────────────────────────────────┐
│  openCRM 后端 (Django :8099)                                  │
│  • 多租户 RLS 数据隔离   • JWT 认证   • 7 大 CRM 模块         │
└───────────────────────────────────────────────────────────────┘
```

### 排错：所有 CRM MCP 工具返回 401

内嵌智能体必须使用**仓库源码版** nanobot（可编辑安装），不能装 PyPI 的
`nanobot-ai`：上游 0.5.x 缺少 WebUI 凭证 -> MCP 注入机制，会导致所有 CRM
MCP 工具 401。项目已内置三道防线；若仍遇到 401，按以下顺序排查：

```bash
# 1. 确认实际加载的 nanobot（必须指向 Agent\nanobot-agent）：
.openCRM-venv\Scripts\python.exe -c "import nanobot; print(nanobot.__file__)"

# 2. 若不是，重装源码版：
.openCRM-venv\Scripts\python.exe -m pip install -e Agent\nanobot-agent --no-deps --force-reinstall

# 3. 直接运行 start-all.bat——它会在启动时自动检查并修复；
#    Django 后端检测到错误版本时会输出 (common.E001) 警告。
```

`requirements.txt` 已锁定本地项目（`-e Agent/nanobot-agent`），全新环境执行
`pip install -r requirements.txt` 不可能装错版本。

### CRM 操作上下文（操作记忆）

openCRM 自动记录用户在 CRM 中的操作，并将其作为上下文提供给 AI 智能体，使智能体能回答诸如 *"我刚刚做了什么？"*、*"总结一下我最近的活动"* 之类的问题，无需手动记录。

**工作原理：**

```
Django 信号（pre_save / post_save）
        │
        ▼  按用户、按组织写入 markdown 文件
   Agent/crm-context/store/{user_id}/{org_id}/operations.md
        │
        ▼  operation_context_read（MCP 工具）
   nanobot 智能体用自然语言回答
```

- **自动捕获** — Django `signals.py` 挂接到所有 CRM 模型的保存操作（线索、客户、联系人、商机、工单、任务、票据等），记录带中文标签的可读行，例如 `客户 123公司 → 12306公司` 或 `线索 张三 状态: 新 → 已联系`
- **按用户隔离** — 文件存储在 `Agent/crm-context/store/{User.id}/{org_id}/operations.md`，每个用户只能看到自己的操作历史
- **MCP 工具** — `operation_context_read` 工具（由 `:8101` 的 `openCRM-MCP` 服务器暴露）读取当前用户的文件并返回内容给智能体
- **凭证链** — WebUI 签名凭证（`user_id` / `org_id`）由仓库源码版 nanobot 注入到每次 MCP 调用中，MCP 服务器据此知道读哪个用户的文件——无 401、无跨用户泄露

**无需手动启动** — `Agent/crm-context/` 是纯 Python 库（无独立进程）。写入发生在 Django 进程内（代码改动由 auto-reload 自动生效）；读取发生在 MCP 服务器进程内（修改 `Agent/mcp/opencrm_server.py` 或 `Agent/crm-context/` 代码后需重启 `start-all.bat`）。

## 功能特性

### 核心 CRM 模块

- **线索管理** - 通过销售管道跟踪和管理销售线索
- **客户管理** - 管理公司/组织记录
- **联系人管理** - 存储和组织联系信息
- **商机管理** - 跟踪交易和销售机会
- **客户支持** - 客户支持案例管理
- **任务管理** - 带有日历和看板视图的任务管理
- **产品与票据** - 产品管理、发票/票据开具与报表分析

### AI 驱动的 CRM 助手（MCP + Agent）

- **CRM 信息打理** - 通过自然语言查找、更新、去重和补全 CRM 记录
- **MCP 工具编排** - 在用户权限范围内调用 MCP 工具读写 CRM 数据并连接外部系统
- **智能线索评分** - AI 驱动的线索资格认证和优先级排序
- **自动跟进** - 智能提醒和个性化外展建议
- **预测分析** - 销售和客户行为的预测和趋势分析
- **自然语言处理** - 用于数据输入和检索的对话界面
- **智能文档处理** - 自动从文档中提取信息
- **24/7 市场分析** - 实时洞察，为销售和营销策略提供信息

### 平台特性

- **多租户架构** - PostgreSQL RLS 确保组织间的安全数据隔离
- **JWT 认证** - 安全的基于令牌的认证
- **团队管理** - 组织用户组成团队，具有基于角色的访问权限
- **活动跟踪** - 全面的审计日志和活动历史
- **评论和附件** - 通过评论和文件附件在任何记录上进行协作
- **标签系统** - 灵活的标签系统，用于组织记录
- **电子邮件集成** - AWS SES 集成，用于事务性电子邮件
- **后台任务** - Celery + Redis 用于异步任务处理

## 技术栈

### 后端

- **Django 5.x** 与 Django REST Framework
- **PostgreSQL** 与行级安全性 (RLS)
- **Redis** 用于缓存和 Celery 代理
- **Celery** 用于后台任务处理
- **JWT** 用于认证
- **AWS S3** 用于文件存储
- **AWS SES** 用于电子邮件传递

### 前端

- **Vue 3** 与 TypeScript、Vite 构建
- **Vue Router** 路由与 **Pinia** 状态管理
- **TailwindCSS 4** 样式设计
- **reka-ui / vue-sonner** 无障碍 UI 组件
- **Axios** API 通信
- **Lucide** 图标

### AI 组件（nanobot）

- **超轻量级 AI 框架** - 约 4,000 行代码，Python 原生
- **原生 React + TypeScript WebUI** - 作为微前端挂载在 CRM 页面内（无 iframe）
- **多 LLM 支持** - OpenAI、Anthropic、Google、vLLM 等
- **语音转录** - 内嵌界面中可直接使用剪贴板和麦克风
- **多渠道网关** - Telegram、Discord、WhatsApp、飞书等

## 快速开始

### 先决条件

- Python 3.12+
- Node.js 18+
- PostgreSQL 14+
- Redis

### 安装

#### 1. 克隆仓库

```bash
git clone https://github.com/zyjwjck/openCRM.git
cd openCRM
```

#### 2. 后端设置

```bash
# 创建并激活虚拟环境
cd backend
python -m venv .openCRM-venv
# 在 Windows 上：
.openCRM-venv\Scripts\activate.bat
# 在 macOS/Linux 上：
source .openCRM-venv/bin/activate

# 安装依赖
pip install -r requirements.txt

# 必须：从仓库源码可编辑安装 nanobot，不要用 PyPI 版本。
# 上游 nanobot-ai 0.5.x 缺少我们的 WebUI 凭证 -> MCP 注入机制，会导致所有
# CRM MCP 工具返回 401。requirements.txt 故意不安装 nanobot；请在仓库根目录
# 执行（先退出 backend/）：
#   cd ..
#   .openCRM-venv\Scripts\python.exe -m pip install -e Agent\nanobot-agent --no-deps
# （或直接运行 start-all.bat，它会在启动时自动检查并保证源码版）

# 设置环境变量
cp .env.example .env
# 编辑 .env 文件，配置数据库和其他设置

# 运行迁移
python manage.py migrate

# 创建超级用户
python manage.py createsuperuser

# 启动开发服务器
python manage.py runserver
```

#### 3. 前端设置

```bash
# 在新终端中，从项目根目录
cd frontend

# 安装依赖
npm install

# 启动开发服务器
npm run dev
```

#### 4. AI 智能体设置（nanobot）

nanobot 以源码包形式位于 `Agent/nanobot-agent/`，作为微前端挂载到 CRM 的 `/agent` 路由（无 iframe）。其 WebUI 构建产物位于 `frontend/static/nanobot-agent/`，通过 Vite 代理 `/nanobot-api` 和 `/nanobot-ws` 访问网关。

在已激活的虚拟环境中操作（可以复用后端的 `.openCRM-venv`，Python ≥ 3.11 即可）：

```bash
# 打开新终端，从项目根目录进入
cd Agent/nanobot-agent

# 从源码安装 nanobot（首次构建 WebUI 需要 bun 或 npm）
python -m pip install -e .

# 初始化配置和工作空间（交互式引导）
nanobot onboard

# 将 openCRM-MCP 服务注册到 nanobot（幂等、可移植）。
# 该命令会把预置的 `openCRM-MCP` 条目（http://127.0.0.1:8101/mcp）
# 同时写入全局 ~/.nanobot/config.json 与项目配置，使 CRM 的 AI 智能体
# 开箱即可使用客户/线索/商机类工具——无需在新机器上手动配置 MCP。
python Agent/mcp/setup_mcp.py
```

启动 nanobot **网关**（监听 `http://127.0.0.1:8765`）：

```bash
# 开发推荐：自动打开浏览器并保持渠道运行
nanobot webui

# 或：仅网关模式（不自动打开浏览器）
nanobot gateway

# 后台 / 守护进程模式
nanobot webui --background
nanobot gateway --background

# 管理后台网关
nanobot gateway status
nanobot gateway logs
nanobot gateway restart
nanobot gateway stop
```

**在 CRM 中使用**：侧边栏 → AI → Agent（或直接访问 `/agent`）。模型 / 提供商的配置都在 nanobot 自身的**设置**面板中完成。

> **MCP 已预配置。** openCRM 自带 `openCRM-MCP` 服务（`Agent/mcp/opencrm_server.py`，以 streamable-HTTP 运行在 `:8101`）。它由 `python Agent/mcp/setup_mcp.py` 自动注册、并由 `start-all.bat` 为你启动。如果你手动启动 nanobot（例如 `nanobot webui`），请先确认 MCP 服务已启动，否则 nanobot 的 MCP 面板会显示 *Connection failed*。

### 访问应用

- **前端**：<http://localhost:5173>
- **AI 智能体**：<http://localhost:5173/agent> （nanobot WebUI 页面内挂载，无 iframe）
- **API 文档**：<http://localhost:8099/swagger-ui/>
- **管理面板**：<http://localhost:8099/admin/>
- **nanobot WebUI（直接访问）**：<http://127.0.0.1:8765>
- **nanobot OpenAI 兼容 API**：<http://127.0.0.1:8765/v1/>...

## AI 智能体配置

nanobot 默认配置和工作空间位于 `~/.nanobot/`。可通过环境变量 `NANOBOT_HOME` 和 `NANOBOT_WORKSPACE` 覆写路径，或指向 `Agent/nanobot-agent/.nanobot/` 使 CRM 安装保持自包含。

在 nanobot home 目录创建或编辑 `config.json`：

```json
{
  "providers": {
    "openrouter": {
      "apiKey": "sk-or-v1-xxx"
    }
  },
  "agents": {
    "defaults": {
      "model": "anthropic/claude-opus-4-5"
    }
  }
}
```

也可以在 nanobot WebUI → **设置 → 模型** 中图形化完成配置。

更多文档参考 [nanobot.wiki](https://nanobot.wiki/cn/docs/latest/getting-started/nanobot-overview)。

## 项目结构

```
openCRM/
├── CHANGELOG.md            # 更新日志
├── backend/                 # Django REST API
│   ├── accounts/           # 账户模块
│   ├── cases/              # 案例模块
│   ├── common/             # 共享模型、工具、RLS
│   ├── contacts/           # 联系人模块
│   ├── invoices/           # 发票模块
│   ├── leads/              # 线索模块
│   ├── opportunity/        # 商机模块
│   ├── tasks/              # 任务模块
│   └── crm/                # Django 项目设置
├── frontend/               # Vue 3 前端
│   ├── src/
│   │   ├── components/
│   │   │   ├── common/     # NanobotFrame.vue、ChatPanel.vue 等
│   │   │   ├── dashboard/  # 仪表盘小组件（i18n 响应式）
│   │   │   └── layout/     # AppSidebar 等
│   │   ├── views/          # 页面组件（Leads.vue、Agent.vue 等）
│   │   ├── stores/         # Pinia 状态管理
│   │   ├── router/         # Vue Router 配置
│   │   └── utils/i18n.js   # 翻译字典与辅助函数
│   └── static/            # 静态资源（static/nanobot-agent/ = 内嵌 WebUI 构建产物）
├── Agent/                  # nanobot AI 智能体（源码包）
│   └── nanobot-agent/       # nanobot 源码树（Python 包 + 内置 WebUI）
│       ├── docs/           # nanobot 上游文档
│       ├── nanobot/        # 智能体运行时、网关、渠道、记忆、MCP
│       ├── skills/         # 内置技能：天气、定时、记忆、GitHub…
│       └── channels/       # Telegram、Discord、飞书、微信、邮件…
└── docker/                 # Docker 配置
```

## 参考项目

openCRM 基于以下两个开源项目构建，在它们的基础上整合了 AI 智能体能力：

- [Bottle-CRM](https://github.com/MicroPyramid/Django-CRM.git) - 一个强大的 CRM 平台，提供多租户架构和完整的 Django REST API 基础
- [nanobot](https://github.com/HKUDS/nanobot) - 一个超轻量级的个人 AI 助手框架，为 openCRM 提供全部 AI 智能体能力

## 多租户和安全性

openCRM 使用 PostgreSQL 行级安全性 (RLS) 确保组织间的完整数据隔离。每个数据库查询都会自动按组织上下文进行过滤。

```bash
python manage.py manage_rls --status    # 检查 RLS 状态
python manage.py manage_rls --verify-user  # 验证 RLS 用户配置
python manage.py manage_rls --test        # 测试数据隔离
```

## 开发

### 后端命令

```bash
cd backend
pytest                    # 运行测试
black . && isort .         # 格式化代码
pipdeptree                # 检查依赖树
pip-check -H              # 检查过时依赖
```

### 前端命令

```bash
cd frontend
npm run dev                # 启动开发服务器
npm run build              # 构建生产版本
npm run check              # 类型检查
```

### AI 智能体命令

```bash
cd Agent/nanobot-agent
nanobot webui             # 启动网关 + WebUI
nanobot gateway           # 仅启动网关
nanobot onboard           # 首次交互式配置
nanobot models list       # 查看模型配置
```

## API 文档

API 遵循 RESTful 约定：

```
GET/POST       /api/<module>/                 # 列表/创建
GET/PUT/DELETE /api/<module>/<pk>/            # 详情/更新/删除
GET/POST       /api/<module>/comment/<pk>/    # 评论
GET/POST       /api/<module>/attachment/<pk>/ # 附件
```

运行后端时，交互式 API 文档在 `/swagger-ui/`。

## Language Switch

- [English README](README.md)
- [中文 README](README_zh.md)

## 贡献

欢迎贡献！

1. Fork 仓库
2. 创建功能分支 (`git checkout -b feature/amazing-feature`)
3. 提交更改 (`git commit -m 'Add amazing feature'`)
4. 推送到分支 (`git push origin feature/amazing-feature`)
5. 打开 Pull Request

## 社区

- **openCRM Issues**：[GitHub Issues](https://github.com/zyjwjck/openCRM/issues)
- **原始 CRM 项目 Issues**：[Django-CRM Issues](https://github.com/MicroPyramid/Django-CRM/issues)
- **AI 智能体 Issues**：[nanobot Issues](https://github.com/HKUDS/nanobot/issues)

## 许可证

MIT 许可证 - 详情请参阅 [LICENSE](LICENSE) 文件。

## 致谢

- **Django-CRM** by [MicroPyramid](https://github.com/MicroPyramid/Django-CRM.git) — CRM 平台基础
- **nanobot** by [HKUDS](https://github.com/HKUDS/nanobot) — AI 智能体框架

## 贡献者

- **zyjwjck** - 项目创建者和主要开发者

## 未来路线图

- [ ] 增强的 AI 驱动线索资格认证
- [ ] 预测性销售预测
- [ ] 智能客户细分
- [ ] 自动化客户支持工作流程
- [ ] 语音启用的 CRM 交互
- [ ] 多语言 AI 能力
- [ ] 高级分析仪表板
- [ ] 与更多业务工具集成

***

<p align="center">
  <em>openCRM: AI 智能体驱动的客户关系管理</em>
</p>
