@echo off
rem Connects Gmail. Needed once. (You can also drop a downloaded client_secret file on it.)
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\connect.ps1" "%~1"
echo.
pause
