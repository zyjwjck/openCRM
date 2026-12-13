# Common Gotchas

## Do not use `ruff format`

`CONTRIBUTING.md` mentions `ruff format`, but **do not run it** — it destroys git blame history. Only `ruff check` should be used.

## Config `${VAR}` References

`config/loader.py` resolves `${VAR}` patterns in `config.json` at load time. This is **not** a shell-like default-value syntax. If the environment variable is missing, `load_config` raises `ValueError` and the agent falls back to default configuration.

Example valid usage:
```json
{ "providers": { "openrouter": { "apiKey": "${OPENROUTER_KEY}" } } }
```

## Windows Compatibility

nanobot explicitly supports Windows. Key differences to keep in mind:
- `ExecTool` defaults to PowerShell on Windows (`pwsh` when available, otherwise Windows PowerShell); pass `shell="cmd"` for cmd.exe syntax or cmd built-ins (`shell.py`).
- `cli/commands.py` forces `sys.stdout`/`stderr` to UTF-8 on startup to handle emoji and multilingual input.
- MCP stdio server commands are normalized for Windows path separators (`mcp.py`).
- Always use `pathlib.Path` for path manipulation; do not assume `/` separators.

## Prompt Templates

Agent system prompts and scenario-specific instructions live in `nanobot/templates/` as Jinja2 markdown files (`identity.md`, `platform_policy.md`, `HEARTBEAT.md`, `SOUL.md`, etc.). Changing these files alters agent behavior as directly as changing Python code. They are loaded by `utils/prompt_templates.py`.

Tool descriptions, skills, and replayed session history also shape model behavior. Treat changes to those surfaces like runtime code: keep them narrow, add a focused regression test when possible, and avoid teaching the model to repeat internal markers, local paths, or tool-call text.

## Context Pollution Persists

Anything written into memory, session history, or prompt inputs can be replayed into future LLM calls. Metadata such as timestamps, local media paths, tool-call echoes, and raw fallback dumps must be bounded and sanitized before they become examples for the model to imitate.

## Skills as Extension Point

Built-in skills live in `nanobot/skills/` (markdown + YAML frontmatter format). Agent capabilities that are "know-how" rather than code should be added as skills, not hardcoded into the agent loop. External skills can be published to and installed from ClawHub.

## MCP Caller-Credential Injection Is Load-Bearing

This fork contains an **openCRM-specific** MCP credential mechanism that upstream
nanobot-ai does NOT have: `_MCPWrapperBase._caller_meta()` in
`nanobot/agent/tools/mcp.py` (short-lived `nanobotCredential` meta extracted from
`RequestContext.metadata`, keyed by `MCP_CALL_CREDENTIAL_METADATA_KEY` in
`nanobot/webui/identity.py`). The openCRM MCP server verifies every tool call
against it; when it is missing, **every** CRM MCP tool fails with 401 — the
exact bug that broke the whole agent when someone installed the PyPI release.

Do not remove, "simplify", dedupe, or "sync to upstream" this code. Treat it as
a required integration patch: it is what lets the WebUI session credential flow
into MCP tool calls. Any upstream diff touching `agent/tools/mcp.py` should be
checked against this mechanism before merging.

Related, on the openCRM side (outside this repo): the operation-memory feature
(`operation_context_read` tool + `Agent/crm-context/` document store) is
documented in openCRM's OpenSpec change `agent-user-operation-context`; the
feature is configured by Django settings (`AGENT_OP_CONTEXT_*`), not by this
repo's config schema.

## Atomic Session Writes

`agent/memory.py` writes `history.jsonl` atomically (temp file + fsync + rename + directory fsync). This guarantees durability across crashes. Do not replace this with a plain `open(..., "w")` write.
