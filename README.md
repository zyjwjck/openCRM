# openCRM

An **AI-native CRM workspace** where an embedded intelligent agent and MCP tools help your team capture, organize, update and act on customer data — in natural language, right inside the CRM.

[![Language Switch](https://img.shields.io/badge/README-%E4%B8%AD%E6%96%87%20%F0%9F%87%A8%F0%9F%87%B3-blueviolet.svg)](#language-switch) [中文版本](README_zh.md)

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![AI Copilot](https://img.shields.io/badge/AI-copilot-blueviolet.svg)
![MCP + Agent](https://img.shields.io/badge/MCP%20%2B%20Agent-integration-blue.svg)
![SaaS-ready](https://img.shields.io/badge/SaaS-ready-team%20collaboration-green.svg)

***

## Overview

openCRM is an **AI-native CRM** for startups, growing teams and small-to-medium enterprises. It pairs a complete, familiar CRM workspace — leads, accounts, contacts, opportunities, cases, tasks, products and invoices — with a deeply embedded AI agent and a **Model Context Protocol (MCP)** tool layer. Instead of switching between a CRM and a generic chatbot, your team can ask the agent inside openCRM to find, update and organize CRM information in natural language.

Designed after modern AI SaaS products, openCRM focuses on outcomes rather than infrastructure: the agent understands your CRM context, drafts follow-ups, summarizes customer history, qualifies and prioritizes leads, surfaces risks and next steps, and helps keep records clean and current. Shared records, comments, attachments, tasks and activity history keep everyone aligned, while the agent turns that context into summaries, follow-up drafts and actionable suggestions. Through MCP, the agent can use openCRM tools and connect external systems under the same identity, permissions and organization scope as your users — so AI can assist with daily CRM work and team collaboration, not just answer questions.

**Applicable business scenarios:** openCRM is well suited to **OPC**, **cross-border e-commerce**, **foreign trade**, **B2B**, SaaS and other SME service teams — anywhere a team needs structured lead/opportunity management, multi-tenant data isolation, and an AI copilot that can actively help maintain CRM information and support collaboration.

## Screenshots

A quick look at openCRM's interface and its built-in AI agent in action:

|      CRM management — leads, accounts, contacts      |                 Quotations, invoices, products                 |
| :--------------------------------------------------: | :------------------------------------------------------------: |
| ![CRM management](.screenshots/crm管理，线索、客户、联系人等.png) | ![Quotations, invoices, products](.screenshots/报价单、发票、产品等.png) |

|               Invoice edit preview               |              System reports              |
| :----------------------------------------------: | :--------------------------------------: |
| ![Invoice edit preview](.screenshots/发票编辑预览.png) | ![System reports](.screenshots/系统报表.png) |

**AI agent Q\&A (with MCP tools)**

![AI agent Q\&A with MCP](.screenshots/智能体问答（含MCP）.png)

**Agent permission scopes**

![Agent permissions](.screenshots/5智能体权限.png)

## AI Agent Integration (Core Feature)

openCRM's AI capabilities come from [nanobot](https://github.com/HKUDS/nanobot) — an ultra-lightweight (\~4,000 lines) personal AI agent framework — combined with an openCRM MCP server that exposes CRM data and actions as tools. The integration is minimal yet powerful:

- **Native micro-frontend embed**: nanobot's React + TypeScript WebUI is built as a mountable module and runs **inside the CRM's own page** (no iframe) at the `/agent` route and the leads AI drawer — same document, shared look and feel, full agent experience out of the box. Gateway HTTP/WS traffic goes through same-origin proxies (`/nanobot-api`, `/nanobot-ws`) to the gateway on port `8765`.
- **Signed per-user auth**: `/agent` obtains a short-lived, signed credential from the CRM backend (carrying `user_id` / `org_id` / admin flag) and passes it to the mounted agent programmatically — sessions are isolated per user and organization.
- **Full capability inheritance**: the embedded nanobot retains everything — sessions, long-term memory, MCP tools, automations, voice transcription, multi-channel gateways (Telegram / Discord / Feishu / ...)
- **Deep MCP + CRM integration**: CRM records and actions are exposed as MCP tools, so the agent can query and update leads, accounts, contacts, opportunities, tasks and invoices with the same permissions as the signed-in user
- **Flexible LLM switching**: configure OpenAI, Anthropic, Google, vLLM, and other providers inside nanobot's own Settings panel — no duplicate CRM-side config

**Architecture:**

```
┌───────────────────────────────────────────────────────────────┐
│  openCRM Frontend (Vue 3 + Vite :5173)                        │
│                                                               │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │ /agent route                                             │  │
│  │  ┌───────────────────────────────────────────────────┐   │  │
│  │  │ mounted React UI (no iframe) → /nanobot-api/ws proxy │  │  │
│  │  │   ✓ Sessions   ✓ Memory   ✓ MCP Tools   ✓ Automation│   │  │
│  │  │   ✓ Voice      ✓ Channel gateways (Feishu/TG/DC..) │   │  │
│  │  └───────────────────────────────────────────────────┘   │  │
│  └─────────────────────────────────────────────────────────┘  │
│                                                               │
│  Sidebar → AI → Agent                                         │
└───────────────────────────────────────────────────────────────┘
       ↕ REST API
┌───────────────────────────────────────────────────────────────┐
│  openCRM Backend (Django :8099)                               │
│  • Multi-tenant RLS isolation • JWT auth • 7 CRM modules      │
└───────────────────────────────────────────────────────────────┘
```

### Troubleshooting: all CRM MCP tools return 401

The embedded agent MUST run the **in-repo source** of nanobot (installed editable),
never the PyPI `nanobot-ai` release: upstream 0.5.x has no WebUI-credential ->
MCP injection, so every CRM MCP tool fails with 401. Three defenses are in
place; if you still see 401, check in this order:

```bash
# 1. Confirm which nanobot is loaded (must point into Agent\nanobot-agent):
.openCRM-venv\Scripts\python.exe -c "import nanobot; print(nanobot.__file__)"

# 2. Reinstall the source version if it does not:
.openCRM-venv\Scripts\python.exe -m pip install -e Agent\nanobot-agent --no-deps --force-reinstall

# 3. Run start-all.bat - it self-heals this automatically at startup, and the
#    Django backend prints a (common.E001) warning if the wrong version slips in.
```

`requirements.txt` pins the local project (`-e Agent/nanobot-agent`), so a
fresh `pip install -r requirements.txt` can never install the wrong version.

### CRM Operation Context (Operation Memory)

openCRM automatically tracks what each user does in the CRM and feeds that
context to the AI agent, so the agent can answer questions like *"what did I
just do?"* or *"summarize my recent activity"* without any manual logging.

**How it works:**

```
Django signals (pre_save / post_save)
        │
        ▼  writes per-user, per-org markdown file
   Agent/crm-context/store/{user_id}/{org_id}/operations.md
        │
        ▼  operation_context_read (MCP tool)
   nanobot agent answers in natural language
```

- **Automatic capture** — Django `signals.py` hooks into every CRM model
  save (leads, accounts, contacts, opportunities, cases, tasks, invoices…) and
  records a human-readable line with a Chinese field label, e.g.
  `客户 123公司 → 12306公司` or `线索 张三 状态: 新 → 已联系`.
- **Per-user isolation** — files are stored under
  `Agent/crm-context/store/{User.id}/{org_id}/operations.md`, so each user
  only sees their own activity history.
- **MCP tool** — the `operation_context_read` tool (exposed by the
  `openCRM-MCP` server at `:8101`) reads the current user's file and returns
  the content to the agent.
- **Credential chain** — the signed WebUI credential (`user_id` / `org_id`)
  is injected into every MCP call by the in-repo nanobot source, so the MCP
  server knows which user's file to read — no 401, no cross-user leak.

**No manual startup required** — `Agent/crm-context/` is a pure Python library
(no server process). Writing happens inside Django (auto-reload picks up code
changes); reading happens inside the MCP server process (restart
`start-all.bat` after editing `Agent/mcp/opencrm_server.py` or
`Agent/crm-context/` code).

## Features

### Core CRM Modules

- **Leads** — Track and manage sales leads through your pipeline
- **Accounts** — Manage company / organization records
- **Contacts** — Store and organize contact information
- **Opportunities** — Track deals and sales opportunities
- **Cases** — Customer support case management
- **Tasks** — Task management with calendar and Kanban board views
- **Products & Invoices** — Manage products, create invoices/bills, and analyze reports

### AI-Powered CRM Copilot (MCP + Agent)

- **CRM Data Stewardship** — Find, update, deduplicate and enrich CRM records through natural-language requests
- **MCP Tool Orchestration** — Use MCP tools to read/write CRM data and connect external systems within the user's permissions
- **Intelligent Lead Scoring** — AI-driven lead qualification and prioritization
- **Automated Follow-up** — Smart reminders and personalized outreach suggestions
- **Predictive Analytics** — Forecasting and trend analysis for sales and customer behavior
- **Natural Language Processing** — Conversational interfaces for data entry and retrieval
- **Smart Document Processing** — Automated extraction of information from documents
- **24/7 Market Analysis** — Real-time insights to inform sales and marketing strategies

### Platform Features

- **Multi-Tenant Architecture** — PostgreSQL RLS for secure data isolation between organizations
- **JWT Authentication** — Secure token-based authentication
- **Team Management** — Organize users into teams with role-based access
- **Activity Tracking** — Comprehensive audit logs and activity history
- **Comments & Attachments** — Collaborate with comments and file attachments on any record
- **Tags** — Flexible tagging system for organizing records
- **Email Integration** — AWS SES integration for transactional emails
- **Background Tasks** — Celery + Redis for async task processing

## Tech Stack

### Backend

- **Django 5.x** with Django REST Framework
- **PostgreSQL** with Row-Level Security (RLS)
- **Redis** for caching and Celery broker
- **Celery** for background task processing
- **JWT** for authentication
- **AWS S3** for file storage
- **AWS SES** for email delivery

### Frontend

- **Vue 3** with TypeScript and Vite
- **Vue Router** for routing and Pinia for state management
- **TailwindCSS 4** for styling
- **reka-ui / vue-sonner** for accessible UI components
- **Axios** for API communication
- **Lucide** icons

### AI Component (nanobot)

- **Ultra-lightweight AI framework** — \~4,000 lines of code, Python-native
- **Native React + TypeScript WebUI** — mounted as a micro-frontend inside the CRM page (no iframe)
- **Multi-LLM support** — OpenAI, Anthropic, Google, vLLM, etc.
- **Voice transcription** — clipboard + microphone available in the embedded UI
- **Multi-channel gateways** — Telegram, Discord, WhatsApp, Feishu

## Quick Start

### Prerequisites

- Python 3.12+
- Node.js 18+
- PostgreSQL 14+
- Redis

### Installation

#### 1. Clone the repository

```bash
git clone https://github.com/zyjwjck/openCRM.git
cd openCRM
```

#### 2. Backend Setup

```bash
# Create and activate virtual environment
cd backend
python -m venv .openCRM-venv
# On Windows:
.openCRM-venv\Scripts\activate.bat
# On macOS/Linux:
source .openCRM-venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# REQUIRED: install nanobot from the in-repo SOURCE, not PyPI.
# The upstream nanobot-ai 0.5.x lacks our WebUI-credential -> MCP injection and
# makes every CRM MCP tool fail with 401. requirements.txt deliberately does NOT
# install nanobot; run this from the repo root (exit backend/ first):
#   cd ..
#   .openCRM-venv\Scripts\python.exe -m pip install -e Agent\nanobot-agent --no-deps
# (or simply run start-all.bat, which enforces this automatically at startup)

# Set up environment variables
cp .env.example .env
# Edit .env with your database and other settings

# Run migrations
python manage.py migrate

# Create a superuser
python manage.py createsuperuser

# Start the development server
python manage.py runserver
```

#### 3. Frontend Setup

```bash
# In a new terminal, from the project root
cd frontend

# Install dependencies
npm install

# Start the development server
npm run dev
```

#### 4. AI Agent Setup (nanobot)

nanobot ships as a source bundle under `Agent/nanobot-agent/` and is embedded into the CRM as a mounted micro-frontend at `/agent` (no iframe). Its WebUI build is placed in `frontend/static/nanobot-agent/` and reached through the Vite dev proxies `/nanobot-api` and `/nanobot-ws`.

Run from an activated virtual environment (you can reuse the backend `.openCRM-venv` if it meets Python 3.11+):

```bash
# In a new terminal, from the project root
cd Agent/nanobot-agent

# Install nanobot from source (bun or npm required the first time to build WebUI)
python -m pip install -e .

# Initialise config & workspace (interactive onboarding)
nanobot onboard

# Register the openCRM-MCP server into nanobot (idempotent, portable).
# This adds the preconfigured `openCRM-MCP` entry (http://127.0.0.1:8101/mcp)
# to BOTH your global ~/.nanobot/config.json and the project config, so the
# CRM's AI agent has customer/lead/opportunity tools out of the box — no manual
# MCP setup required on a new machine.
python Agent/mcp/setup_mcp.py
```

Launch the nanobot **Gateway** (serves WebUI + websocket channels + automations on `http://127.0.0.1:8765`):

```bash
# Recommended for development: opens the browser and keeps channels alive
nanobot webui

# Or: gateway-only mode (no automatic browser open)
nanobot gateway

# Background / daemon variants
nanobot webui --background
nanobot gateway --background

# Control the background gateway
nanobot gateway status
nanobot gateway logs
nanobot gateway restart
nanobot gateway stop
```

**Inside the CRM**: sidebar → AI → Agent (or visit `/agent` directly). Model / Provider configuration happens inside nanobot's own **Settings** panel.

> **MCP is preconfigured.** openCRM ships with an `openCRM-MCP` server (`Agent/mcp/opencrm_server.py`, streamable-HTTP on `:8101`). It is registered automatically by `python Agent/mcp/setup_mcp.py` and started for you by `start-all.bat`. If you launch nanobot manually (e.g. `nanobot webui`), make sure the MCP server is running first so the MCP tools are available; otherwise nanobot's MCP panel will show *Connection failed*.

### Access the Application

- **Frontend**: <http://localhost:5173>
- **AI Agent**: <http://localhost:5173/agent>  (nanobot WebUI mounted in-page, no iframe)
- **API Documentation**: <http://localhost:8099/swagger-ui/>
- **Admin Panel**: <http://localhost:8099/admin/>
- **nanobot WebUI (direct access)**: <http://127.0.0.1:8765>
- **nanobot OpenAI-compatible API**: <http://127.0.0.1:8765/v1/>...

## AI Agent Configuration

nanobot's default config and workspace live under `~/.nanobot/`. Override with `NANOBOT_HOME` and `NANOBOT_WORKSPACE` environment variables, or point them to `Agent/nanobot-agent/.nanobot/` for a self-contained setup.

Create or edit `config.json` inside the nanobot home directory:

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

Or configure **everything graphically** inside the nanobot WebUI → **Settings → Models**.

Full docs at [nanobot.wiki](https://nanobot.wiki/docs/latest/getting-started/nanobot-overview).

## Project Structure

```
openCRM/
├── CHANGELOG.md            # Release notes / 更新日志
├── backend/                 # Django REST API
│   ├── accounts/           # Accounts module
│   ├── cases/              # Cases module
│   ├── common/             # Shared models, utilities, RLS
│   ├── contacts/           # Contacts module
│   ├── invoices/           # Invoices module
│   ├── leads/              # Leads module
│   ├── opportunity/        # Opportunities module
│   ├── tasks/              # Tasks module
│   └── crm/                # Django project settings
├── frontend/               # Vue 3 frontend
│   ├── src/
│   │   ├── components/
│   │   │   ├── common/     # NanobotFrame.vue, ChatPanel.vue, etc.
│   │   │   ├── dashboard/  # Dashboard widgets (i18n reactive)
│   │   │   └── layout/     # AppSidebar, etc.
│   │   ├── views/          # Page components (Leads.vue, Agent.vue, etc.)
│   │   ├── stores/         # Pinia state management
│   │   ├── router/         # Vue Router configuration
│   │   └── utils/i18n.js   # Translation dictionaries + helpers
│   └── static/            # Static assets (static/nanobot-agent/ = built hosted WebUI)
├── Agent/                  # nanobot AI agent (source bundle)
│   └── nanobot-agent/       # nanobot source tree (Python package + built-in WebUI)
│       ├── docs/           # nanobot upstream documentation
│       ├── nanobot/        # agent runtime, gateway, channels, memory, MCP
│       ├── skills/         # bundled skills: weather, cron, memory, github…
│       └── channels/       # Telegram, Discord, Feishu, WeChat, Email…
└── docker/                 # Docker configuration
```

## Reference Projects

openCRM is built upon two open-source foundations, enhancing them with AI agent capabilities:

- [Bottle-CRM](https://github.com/MicroPyramid/Django-CRM.git) — a robust CRM platform providing the multi-tenant architecture and Django REST API foundation
- [nanobot](https://github.com/HKUDS/nanobot) — an ultra-lightweight personal AI assistant framework, which provides all of openCRM's AI agent capabilities

## Multi-Tenancy & Security

openCRM uses PostgreSQL Row-Level Security (RLS) to ensure complete data isolation between organizations. Every database query is automatically filtered by organization context.

```bash
python manage.py manage_rls --status      # Check RLS status
python manage.py manage_rls --verify-user # Verify RLS user configuration
python manage.py manage_rls --test        # Test data isolation
```

## Development

### Backend Commands

```bash
cd backend
pytest                    # Run tests
black . && isort .         # Format code
pipdeptree                # Check dependency tree
pip-check -H              # Check for outdated deps
```

### Frontend Commands

```bash
cd frontend
npm run check             # Type checking
npm run lint              # Linting
npm run format            # Formatting
```

### AI Agent Commands

```bash
cd Agent/nanobot-agent
nanobot webui             # Launch gateway + WebUI
nanobot gateway           # Gateway only (no browser open)
nanobot onboard           # First-time interactive setup
nanobot models list       # View model configuration
```

## API Documentation

The API follows RESTful conventions:

```
GET/POST       /api/<module>/                 # List / Create
GET/PUT/DELETE /api/<module>/<pk>/            # Detail / Update / Delete
GET/POST       /api/<module>/comment/<pk>/    # Comments
GET/POST       /api/<module>/attachment/<pk>/ # Attachments
```

Interactive API docs at `/swagger-ui/` when running the backend.

## Contributing

We welcome contributions!

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## License

MIT License — see [LICENSE](LICENSE) file for details.

## Acknowledgements

- **[Django-CRM](https://github.com/MicroPyramid/Django-CRM.git)** — CRM platform foundation
- **[nanobot](https://github.com/HKUDS/nanobot)** — AI agent framework

## Contributors

- **zyjwjck** — Project creator and lead developer

## Future Roadmap

- [ ] Enhanced AI-driven lead qualification
- [ ] Predictive sales forecasting
- [ ] Intelligent customer segmentation
- [ ] Automated customer support workflows
- [ ] Voice-enabled CRM interactions
- [ ] Multi-language AI capabilities
- [ ] Advanced analytics dashboard
- [ ] Integration with more business tools

***

<p align="center">
  <em>openCRM: AI-Native CRM with an Embedded Agent and MCP</em>
</p>
