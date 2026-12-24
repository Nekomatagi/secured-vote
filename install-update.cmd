@echo off
rem Installs the update from the "update" folder. Makes a snapshot first.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0windows\update.ps1"
