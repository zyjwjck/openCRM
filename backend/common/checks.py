"""Environment sanity checks for the OpenCRM agent stack.

The embedded agent gateway MUST run the in-repo (editable) nanobot source.
The upstream PyPI nanobot-ai 0.5.x uses a different MCP auth contract and has
no WebUI-credential injection, so every CRM MCP tool fails with 401 when it is
installed instead. requirements.txt pins the local project, but this check
catches the mistake early (e.g. someone ran `pip install nanobot-ai` by hand)
and prints the exact fix command on backend startup.
"""

import os

from django.core.checks import Warning, register

# backend/common/checks.py -> repo root is two levels up.
_REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
_SOURCE_NANOBOT = os.path.normcase(
    os.path.join(_REPO_ROOT, "Agent", "nanobot-agent", "nanobot")
)
_FIX_COMMAND = (
    ".openCRM-venv\\Scripts\\python.exe -m pip install "
    "-e Agent\\nanobot-agent --no-deps --force-reinstall"
)


@register()
def nanobot_source_version(app_configs, **kwargs):
    try:
        import nanobot
    except ImportError:
        return [
            Warning(
                "nanobot is not installed in this venv. The CRM agent gateway "
                "requires the in-repo source version. Run: "
                + _FIX_COMMAND,
                id="common.E001",
            )
        ]

    loaded = os.path.normcase(os.path.realpath(os.path.dirname(nanobot.__file__)))
    if not loaded.startswith(_SOURCE_NANOBOT):
        return [
            Warning(
                f"nanobot is loaded from {loaded}, which is NOT the in-repo "
                "source. The PyPI nanobot-ai lacks our WebUI-credential -> MCP "
                "injection, so ALL CRM MCP tools will fail with 401. Reinstall "
                "the source version with: " + _FIX_COMMAND,
                id="common.E001",
            )
        ]
    return []