# Stops Vote Watch. Votes are kept. If always-on is set up, it comes back within 5 minutes.
$ErrorActionPreference = "Stop"
. "$PSScriptRoot\common.ps1"
try { Stop-App; Write-Host "Vote Watch is stopped."; exit 0 } catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }
