@echo off
setlocal
cd /d "%~dp0"
title Creative Code Reels Studio

set "DASH_PY=%~dp0dashboard\.venvs\dashboard\Scripts\python.exe"
set "DASH_PORT=8787"
set "DASH_URL=http://127.0.0.1:%DASH_PORT%"

if not exist "%DASH_PY%" (
    echo [ERROR] Dashboard Python 3.12 virtual environment not found at:
    echo         %DASH_PY%
    pause
    exit /b 1
)

REM If dashboard is already running on port 8787, just open it in the browser
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing '%DASH_URL%/api/health' -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; exit 1"
if %ERRORLEVEL% EQU 0 (
    echo Creative Code Reels Studio is already running at %DASH_URL%
    start "" "%DASH_URL%"
    exit /b 0
)

echo ============================================================
echo   Creative Code Reels Studio
echo   Opening %DASH_URL% once server is ready...
echo   Press Ctrl+C in this window to stop the studio server.
echo ============================================================

start "" powershell -NoProfile -WindowStyle Hidden -Command "for ($i = 0; $i -lt 40; $i++) { try { $r = Invoke-WebRequest -UseBasicParsing '%DASH_URL%/api/health' -TimeoutSec 1; if ($r.StatusCode -eq 200) { Start-Process '%DASH_URL%'; break } } catch {}; Start-Sleep -Milliseconds 350 }"

set "DASHBOARD_PORT=%DASH_PORT%"
"%DASH_PY%" "%~dp0dashboard\server.py"
