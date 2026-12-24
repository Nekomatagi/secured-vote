@echo off
rem Stops Vote Watch. With always-on it comes back within 5 minutes.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\stop.ps1"
echo.
pause
