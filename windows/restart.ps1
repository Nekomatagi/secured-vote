# Stops Vote Watch and starts it again. Votes are kept. Buyee Watch is not touched.
$ErrorActionPreference = "Stop"
. "$PSScriptRoot\common.ps1"
try { Stop-App } catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }
& "$PSScriptRoot\start.ps1"
exit $LASTEXITCODE
