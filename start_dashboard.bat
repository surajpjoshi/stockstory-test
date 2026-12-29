@echo off
cd /d "%~dp0"
where py >nul 2>&1
if %errorlevel% equ 0 (
    py -3 dashboard_server.py
) else (
    python dashboard_server.py
)
pause
