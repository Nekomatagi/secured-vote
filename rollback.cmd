@echo off
rem Goes back to an earlier version. Votes are kept.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\rollback.ps1"
