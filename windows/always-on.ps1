# Keeps Vote Watch running. Asks for admin once. It makes two tasks and changes nothing else on the PC:
#   "Vote Watch"            starts it when you sign in to Windows
#   "Vote Watch watchdog"   looks every 5 minutes and starts it again if it stopped
# It starts at sign-in, not before: the Google key opens only when you are signed in.
# (A locked screen is fine.) Votes that arrive earlier wait in Gmail, so none are lost.
# Undo: always-on-undo.cmd
param([switch]$Undo, [string]$User = "", [switch]$NoPause)
$ErrorActionPreference = "Stop"
. "$PSScriptRoot\common.ps1"
if (-not $User) { $User = "$env:USERDOMAIN\$env:USERNAME" }
function Done([int]$code = 0) { Write-Host ""; if (-not $NoPause) { Read-Host "Press Enter to close" | Out-Null }; exit $code }

if (-not (Test-Admin)) {
  $a = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -User `"$User`""
  if ($Undo) { $a += " -Undo" }
  try { Start-Process powershell -Verb RunAs -ArgumentList $a; Write-Host "Continuing in the admin window." }
  catch { Write-Host "Admin was not given, so nothing was changed." -ForegroundColor Yellow; Done 1 }
  exit 0
}
try {
  if ($Undo) {
    foreach ($t in $TaskDog, $TaskApp) { Unregister-ScheduledTask -TaskName $t -Confirm:$false -ErrorAction SilentlyContinue }
    Stop-App
    Write-Host "Vote Watch is stopped and does not start by itself any more. Your votes are kept." -ForegroundColor Green
    Done
  }
  Write-Host "Vote Watch: always on" -ForegroundColor Cyan
  function New-Action([string]$script) { New-ScheduledTaskAction -Execute "powershell.exe" -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$(Join-Path $PSScriptRoot $script)`"" }
  $common = @{ AllowStartIfOnBatteries = $true; DontStopIfGoingOnBatteries = $true; StartWhenAvailable = $true; MultipleInstances = "IgnoreNew"; ExecutionTimeLimit = (New-TimeSpan -Minutes 10) }

  $atSignIn = New-ScheduledTaskTrigger -AtLogOn -User $User
  $atSignIn.Delay = "PT30S"
  # No time limit, and a second start is allowed: start.ps1 itself checks if Vote Watch already runs.
  $app = $common.Clone(); $app.MultipleInstances = "Parallel"; $app.ExecutionTimeLimit = (New-TimeSpan -Seconds 0)
  Register-ScheduledTask -TaskName $TaskApp -Action (New-Action "start.ps1") -Trigger $atSignIn -Settings (New-ScheduledTaskSettingsSet @app) -Principal (New-ScheduledTaskPrincipal -UserId $User -LogonType Interactive -RunLevel Limited) -Force | Out-Null
  Write-Host "1/3  Starts when you sign in to Windows"

  # The watchdog runs without a window ("S4U"). If Windows refuses that, it runs every 30 minutes with a short flash.
  $every = { param($min) New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(3) -RepetitionInterval (New-TimeSpan -Minutes $min) }
  try { Register-ScheduledTask -TaskName $TaskDog -Action (New-Action "watchdog.ps1") -Trigger (& $every 5) -Settings (New-ScheduledTaskSettingsSet @common) -Principal (New-ScheduledTaskPrincipal -UserId $User -LogonType S4U -RunLevel Limited) -Force -ErrorAction Stop | Out-Null; $min = 5 }
  catch { Register-ScheduledTask -TaskName $TaskDog -Action (New-Action "watchdog.ps1") -Trigger (& $every 30) -Settings (New-ScheduledTaskSettingsSet @common) -Principal (New-ScheduledTaskPrincipal -UserId $User -LogonType Interactive -RunLevel Limited) -Force | Out-Null; $min = 30 }
  Write-Host "2/3  Checked every $min minutes, and started again if it stopped"

  if (-not (Get-Health)) { Start-ScheduledTask -TaskName $TaskApp }
  $h = Wait-Health 45
  if (-not $h) { throw "The tasks are ready, but Vote Watch gives no answer yet. Double-click restart.cmd and send Claude a screenshot." }
  Write-Host "3/3  Vote Watch $($h.version) is running" -ForegroundColor Green
  if (-not $h.connected) { Write-Host "     Gmail is not connected yet: double-click connect-gmail.cmd" -ForegroundColor Yellow }
  if (-not $NoPause) { Open-Page }
  Done
} catch { Write-Host ("Stopped: " + $_.Exception.Message) -ForegroundColor Red; Done 1 }
