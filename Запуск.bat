@echo off
rem Launch "Svoy Codex" app (dev mode)
rem Double-click this file to open the app window.
rem Closing the app window = full exit (the engine stops correctly).

setlocal
cd /d "%~dp0"

where pnpm >nul 2>&1
if errorlevel 1 (
  echo [ERROR] pnpm not found. Install Node.js LTS and pnpm:
  echo     npm install -g pnpm
  pause
  exit /b 1
)

echo Starting "Svoy Codex"...
pnpm --filter @svoy/desktop dev

endlocal
