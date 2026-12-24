# Runs every 5 minutes (task "Vote Watch watchdog", made by always-on.cmd).
# If Vote Watch gives no answer twice, it starts the task "Vote Watch" again.
$ErrorActionPreference = "Stop"
. "$PSScriptRoot\common.ps1"
if (Get-Health) { exit 0 }
if (-not (Get-Process -Name "explorer" -ErrorAction SilentlyContinue)) { exit 0 }   # nobody is signed in yet
Start-Sleep -Seconds 20
if (Get-Health) { exit 0 }
$log = Join-Path $Logs "watchdog.txt"
function Note([string]$t) { New-Item -ItemType Directory -Force -Path $Logs | Out-Null; Add-Content -LiteralPath $log -Encoding UTF8 -Value ((Stamp "yyyy-MM-dd HH:mm:ss") + "  " + $t) }
try { Note "No answer. Starting it again."; Start-ScheduledTask -TaskName $TaskApp; if (Wait-Health 60) { Note "It is back." } else { Note "Still no answer. Next try in 5 minutes." } }
catch { Note ("Could not start it: " + $_.Exception.Message) }
$lines = @(Get-Content -LiteralPath $log -Encoding UTF8)
if ($lines.Count -gt 500) { Set-Content -LiteralPath $log -Encoding UTF8 -Value $lines[-500..-1] }
