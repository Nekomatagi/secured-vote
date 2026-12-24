@echo off
rem Restarts Vote Watch. Votes are kept.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\restart.ps1"
echo.
pause
