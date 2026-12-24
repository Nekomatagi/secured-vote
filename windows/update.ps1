# Installs an update from the "update" folder: snapshot, copy, restart, check.
# If the new version does not start, the old one comes back by itself. Run: double-click install-update.cmd
param([switch]$NoPause)
$ErrorActionPreference = "Stop"
. "$PSScriptRoot\common.ps1"
function Done([int]$code = 0) { Write-Host ""; if (-not $NoPause) { Read-Host "Press Enter to close" | Out-Null }; exit $code }
try {
  $update = Join-Path $Root "update"
  $inner = Join-Path $update "vote-watch"   # the zip has one folder inside: take that one
  $from = if (Test-Path -LiteralPath (Join-Path $inner "package.json")) { $inner } else { $update }
  $old = Get-Version
  if (-not (Test-Path -LiteralPath (Join-Path $from "package.json"))) { Write-Host "No update is waiting. You have Vote Watch v$old." -ForegroundColor Green; Done }
  $new = Get-Version $from
  Write-Host "Vote Watch v$old -> v$new" -ForegroundColor Cyan
  $snap = New-Snapshot
  Write-Host "1/3  Snapshot: $snap"
  Stop-App
  & robocopy.exe $from $Root /E /NFL /NDL /NJH /NJS /NP | Out-Null
  $copied = $LASTEXITCODE -lt 8
  Write-Host "2/3  Files copied"
  & "$PSScriptRoot\start.ps1" | Out-Null
  $h = Get-Health
  if ($copied -and $h -and $h.version -eq $new) {
    $kept = Join-Path $Root ("updates-installed\v" + $new + "_" + (Stamp "yyyyMMdd-HHmmss"))
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $kept) | Out-Null
    Move-Item -LiteralPath $update -Destination $kept
    Write-Host "3/3  Vote Watch v$new is running" -ForegroundColor Green
    Done
  }
  Write-Host "3/3  The new version did not start. Going back to v$old." -ForegroundColor Yellow
  Stop-App; Restore-Code $snap
  & "$PSScriptRoot\start.ps1" | Out-Null
  $h = Get-Health
  if ($h) { Write-Host "Vote Watch v$($h.version) is running again. Send Claude a screenshot." -ForegroundColor Yellow } else { Write-Host "It does not start. Send Claude a screenshot." -ForegroundColor Red }
  Done 1
} catch { Write-Host ("Stopped: " + $_.Exception.Message) -ForegroundColor Red; Done 1 }
