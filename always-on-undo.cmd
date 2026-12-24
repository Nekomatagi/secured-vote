@echo off
rem Stops Vote Watch and removes its two tasks. Votes are kept. Asks for admin once.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\always-on.ps1" -Undo
