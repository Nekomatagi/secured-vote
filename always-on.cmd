@echo off
rem Keeps Vote Watch running: starts when you sign in, comes back if it stops. Asks for admin once.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\always-on.ps1"
