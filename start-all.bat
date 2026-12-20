@echo off
setlocal EnableDelayedExpansion
chcp 65001 >nul

REM ============================================
REM  openCRM - one-click launcher (Windows)
REM  Starts: Django backend + Vue 3 frontend + nanobot AI + MCP server
REM  Each service runs in its own window (close that window to stop it).
REM ============================================

cd /d "%~dp0"

set "VENV_PYTHON=%~dp0.openCRM-venv\Scripts\python.exe"

REM ---------- 0a. load shared identity secret for the MCP server ----------
REM MCP verifies each session-bound tool credential with the same secret Django
REM uses to sign it. Read it from backend\.env once; child processes inherit it.
set "NANOBOT_IDENTITY_SECRET="
if exist "%~dp0backend\.env" (
  for /f "usebackq tokens=1,* delims==" %%A in ("%~dp0backend\.env") do (
    if /I "%%A"=="NANOBOT_IDENTITY_SECRET" set "NANOBOT_IDENTITY_SECRET=%%B"
  )
)
if not defined NANOBOT_IDENTITY_SECRET (
  echo   WARNING: NANOBOT_IDENTITY_SECRET not found in backend\.env.
  echo   MCP identity verification will fail closed until it is configured.
)

echo.
echo ============================================
echo   openCRM - Starting all services...
echo ============================================
echo.

REM ---------- 0. ensure nanobot env dir (under .nanobot) ----------
if not exist "%~dp0.nanobot\workspace" mkdir "%~dp0.nanobot\workspace"

REM ---------- 0c. ENFORCE editable (source) nanobot ----------
REM The PyPI nanobot-ai (0.5.x) lacks our WebUI-credential -> MCP injection and
REM makes every CRM MCP tool fail with 401. Always ensure the in-repo source is
REM installed editable, so a fresh machine or a pip install -r requirements.txt
REM can never leave the wrong version in place.
echo [0c] Verifying nanobot is the in-repo source (editable install)...
"%VENV_PYTHON%" -c "import nanobot,os; p=os.path.realpath(nanobot.__file__); s=os.path.realpath(r'%~dp0Agent\nanobot-agent\nanobot'); assert p.startswith(s), p" >nul 2>&1
if errorlevel 1 (
  echo   nanobot is not the source version - installing editable from Agent\nanobot-agent...
  pushd "%~dp0Agent\nanobot-agent" && call "%VENV_PYTHON%" -m pip install -e . --no-deps --force-reinstall && popd
  "%VENV_PYTHON%" -c "import nanobot,os; p=os.path.realpath(nanobot.__file__); s=os.path.realpath(r'%~dp0Agent\nanobot-agent\nanobot'); assert p.startswith(s), p" >nul 2>&1
  if errorlevel 1 (
    echo   ERROR: failed to install editable nanobot from source.
    pause
    exit /b 1
  )
  echo   OK: nanobot now loads from source.
) else (
  echo   OK: nanobot already loads from source.
)

REM ---------- 0b. build hosted nanobot WebUI if missing ----------
REM NanobotFrame mounts this module in-page; build it once into the CRM's
REM static directory when absent. Rebuild manually after changing the WebUI:
REM   cd Agent\nanobot-agent\webui && npm run build:hosted
if not exist "%~dp0frontend\static\nanobot-agent\agent.js" (
  echo [0b] Building embedded nanobot WebUI (first run)...
  if exist "%~dp0Agent\nanobot-agent\webui\node_modules" (
    pushd "%~dp0Agent\nanobot-agent\webui" && call npm run build:hosted && popd
  ) else (
    echo   WARNING: Agent\nanobot-agent\webui\node_modules missing - AI agent UI may not load.
    echo   Run: cd Agent\nanobot-agent\webui ^&^& npm install ^&^& npm run build:hosted
  )
)

REM ---------- 1. Django Backend (blue window) ----------
echo [1/4] Starting Django Backend on port 8099...
start "openCRM - Backend (Django :8099)" cmd /k "color 1F && cd /d ""%~dp0backend"" && if exist ""%VENV_PYTHON%"" ( ""%VENV_PYTHON%"" manage.py runserver 8099 ) else ( echo ERROR: .openCRM-venv not found. & echo Run: python -m venv .openCRM-venv & echo Then: .openCRM-venv\Scripts\activate & echo Then: pip install -r requirements.txt & pause )"

timeout /t 2 /nobreak >nul

REM ---------- 2. openCRM MCP Server (teal window) ----------
REM HTTP mode on :8101; nanobot connects via streamableHTTP
echo [2/4] Starting openCRM MCP Server on port 8101...
start "openCRM - MCP Server (:8101)" cmd /k "color 3B && cd /d ""%~dp0Agent\mcp"" && if exist ""%VENV_PYTHON%"" ( echo MCP endpoint: http://127.0.0.1:8101/mcp & echo Tools: 20 tools (Lead CRUD + Kanban + Pipeline + Auth) & ""%VENV_PYTHON%"" opencrm_server.py --http ) else ( echo ERROR: venv not found. & pause )"

timeout /t 2 /nobreak >nul

REM ---------- 3. Vue 3 Frontend (green window) ----------
REM Auto-detect Node.js from PATH, then common install locations.
echo [3/4] Starting Vue 3 Frontend (Vite :5173)...
set "NODE_FOUND=0"
where node >nul 2>nul && set "NODE_FOUND=1"
if %NODE_FOUND%==0 if exist "C:\Program Files\nodejs\node.exe" ( set "PATH=C:\Program Files\nodejs;%PATH%" & set "NODE_FOUND=1" )
if %NODE_FOUND%==0 if exist "D:\nodejs\node.exe" ( set "PATH=D:\nodejs;%PATH%" & set "NODE_FOUND=1" )
if %NODE_FOUND%==0 if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" ( set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%" & set "NODE_FOUND=1" )
start "openCRM - Frontend (Vue 3 :5173)" cmd /k "color 2F && cd /d ""%~dp0frontend"" && where node >nul 2>nul && ( if exist node_modules ( npm run dev ) else ( echo WARNING: node_modules missing, running npm install first... & npm install & npm run dev ) ) || ( echo ERROR: Node.js not found. & echo Install Node.js (https://nodejs.org) or add its install dir to PATH. & pause )"

timeout /t 2 /nobreak >nul

REM ---------- Vue 3 migration (dual-stack, port 5174) ----------
REM The legacy SvelteKit frontend above stays on :5173 as the golden baseline.
REM During migration the Vue 3 frontend runs separately on :5174 so both stacks
REM can be compared side by side. Start it manually with:
REM   cd frontend-vue && npm run dev        (Vite is configured with strictPort 5174)
REM Do NOT change :5173: the nanobot gateway CORS allowlist and WS port logic
REM are pinned to 5173 (.nanobot/nanobot.config.json, webui bootstrap.ts).
REM Task group 8 wires this into the one-click script and adds grey-release switching.

REM ---------- wait for MCP server to be ready (prevents "Connection failed") ----------
echo Waiting for openCRM MCP Server on :8101 ...
set "MCP_READY=0"
for /L %%i in (1,1,40) do (
  powershell -NoProfile -Command "try { (New-Object System.Net.Sockets.TcpClient).Connect('127.0.0.1', 8101); exit 0 } catch { exit 1 }" >nul 2>&1
  if !ERRORLEVEL! EQU 0 (
    set "MCP_READY=1"
    goto :mcp_ready
  )
  timeout /t 1 /nobreak >nul
)
echo   WARNING: MCP server not reachable on :8101 after 40s. nanobot may show "Connection failed".
:mcp_ready
if !MCP_READY! EQU 1 echo   MCP server is up - nanobot will connect.

REM ---------- 4. nanobot AI Agent (purple window) ----------
REM Uses project config .nanobot\nanobot.config.json (openCRM MCP + SSRF allowlist preset)
REM NANOBOT_WORKSPACE is set explicitly so the workspace path is portable (no hardcoded drive).
echo [4/4] Starting nanobot AI Agent (gateway) on port 8765...
start "openCRM - AI Agent (nanobot :8765)" cmd /k "color 5F && set "NANOBOT_HOME=%~dp0.nanobot" && set "NANOBOT_WORKSPACE=%~dp0.nanobot\workspace" && cd /d ""%~dp0Agent\nanobot-agent"" && if exist ""%~dp0.openCRM-venv\Scripts\nanobot.exe"" ( echo NANOBOT_HOME: %~dp0.nanobot & echo Config: %~dp0.nanobot\nanobot.config.json & echo openCRM MCP: http://127.0.0.1:8101/mcp & ""%~dp0.openCRM-venv\Scripts\nanobot.exe"" gateway -c ""%~dp0.nanobot\nanobot.config.json"" ) else ( echo ERROR: nanobot not installed. & echo Run: cd Agent\nanobot-agent & echo Then: %~dp0.openCRM-venv\Scripts\python.exe -m pip install -e . & pause )"

echo.
echo ============================================
echo   All services launched!
echo ============================================
echo.
echo   CRM UI            http://localhost:5173
echo   CRM + AI          http://localhost:5173/agent
echo   Django API        http://localhost:8099/swagger-ui/
echo   Django Admin      http://localhost:8099/admin/
echo   nanobot UI        http://127.0.0.1:8765
echo   openCRM MCP       http://127.0.0.1:8101/mcp
echo.
echo   Login: admin@example.com  /  testpass123
echo.
echo   Stop a service by closing its window.
echo   This window can be closed; services keep running.
echo.
pause
