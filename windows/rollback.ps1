# Goes back to an earlier version. Your votes stay. Run: double-click rollback.cmd
param([int]$Pick = 0, [switch]$NoPause)
$ErrorActionPreference = "Stop"
. "$PSScriptRoot\common.ps1"
function Done([int]$code = 0) { Write-Host ""; if (-not $NoPause) { Read-Host "Press Enter to close" | Out-Null }; exit $code }
try {
  $all = @(Get-ChildItem -LiteralPath $SnapDir -Filter "*.zip" -ErrorAction SilentlyContinue | Sort-Object Name -Descending)
  if (-not $all.Count) { Write-Host "There are no snapshots yet. The first update makes one."; Done }
  if (-not $Pick) {
    Write-Host "Now: v$(Get-Version). Go back to:"
    for ($i = 0; $i -lt $all.Count; $i++) { Write-Host ("  [{0}] {1}" -f ($i + 1), $all[$i].BaseName) }
    $a = Read-Host "Number (Enter = cancel)"
    if (-not [int]::TryParse($a, [ref]$Pick)) { Write-Host "Nothing was changed."; Done }
  }
  if ($Pick -lt 1 -or $Pick -gt $all.Count) { Write-Host "That number is not in the list. Nothing was changed."; Done 1 }
  $target = $all[$Pick - 1].FullName
  New-Snapshot | Out-Null   # so this step can be undone too
  Stop-App; Restore-Code $target
  & "$PSScriptRoot\start.ps1"
  Done $LASTEXITCODE
} catch { Write-Host ("Stopped: " + $_.Exception.Message) -ForegroundColor Red; Done 1 }
