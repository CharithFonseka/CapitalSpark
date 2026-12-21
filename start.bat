@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Dependencies are missing. Run npm ci once while online.
  pause
  exit /b 1
)
call npm run build
if errorlevel 1 exit /b 1
call npm run preview -- --port 4173 --strictPort --open
