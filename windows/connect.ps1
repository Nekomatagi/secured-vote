# Connects Gmail, then restarts Vote Watch so it uses the new key. Run: double-click connect-gmail.cmd
param([string]$File = "")
$ErrorActionPreference = "Stop"
. "$PSScriptRoot\common.ps1"
. "$PSScriptRoot\keys.ps1"
try {
  $env:VOTE_WATCH_KEYS = Read-Keys   # only so a Google key you made before can be used again
  try { & (Find-Node) (Join-Path $Root "tools\connect-gmail.js") $File } finally { Remove-Item Env:VOTE_WATCH_KEYS -ErrorAction SilentlyContinue }
  if ($LASTEXITCODE -ne 0) { exit 1 }
  Stop-App
  & "$PSScriptRoot\start.ps1"
  if ($LASTEXITCODE -eq 0) { Open-Page }
  if (-not (Get-ScheduledTask -TaskName $TaskApp -ErrorAction SilentlyContinue)) { Write-Host "`n  Next: double-click always-on.cmd, so it keeps running after a restart." -ForegroundColor Cyan }
} catch { Write-Host ("  Stopped: " + $_.Exception.Message) -ForegroundColor Red; exit 1 }
