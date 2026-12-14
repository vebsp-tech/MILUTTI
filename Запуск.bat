@echo off
rem Launch MILUTTI app (dev mode)
rem Double-click this file to open the app window.
rem Closing the app window = full exit (the app stops correctly).

setlocal
cd /d "%~dp0"

where pnpm >nul 2>&1
if errorlevel 1 (
  echo [ERROR] pnpm not found. Install Node.js LTS and pnpm:
  echo     npm install -g pnpm
  pause
  exit /b 1
)

echo Starting MILUTTI...
pnpm --filter @milutti/desktop dev

endlocal
