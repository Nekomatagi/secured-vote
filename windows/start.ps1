# Starts Vote Watch in the background. Safe to run again: it does nothing if Vote Watch already runs.
# The task "Vote Watch" runs this when you sign in to Windows (see always-on.ps1).
$ErrorActionPreference = "Stop"
. "$PSScriptRoot\common.ps1"
. "$PSScriptRoot\keys.ps1"
try {
  $h = Get-Health
  if ($h) { Write-Host "Vote Watch $($h.version) is already running: $Url"; exit 0 }
  if (@(Get-Listener).Count) { Stop-App }   # it holds the port but gives no answer: start fresh
  New-Item -ItemType Directory -Force -Path $Logs | Out-Null
  $out = Join-Path $Logs "console.log"; $err = Join-Path $Logs "error.log"
  foreach ($f in $out, $err) { if ((Test-Path -LiteralPath $f) -and (Get-Item -LiteralPath $f).Length) { Move-Item -LiteralPath $f -Destination ($f -replace '\.log$', '-old.log') -Force -ErrorAction SilentlyContinue } }
  # The key goes only to the Vote Watch program, in its memory. It is never written to a file.
  $env:VOTE_WATCH_KEYS = Read-Keys
  try {
    $proc = Start-Process -PassThru -FilePath (Find-Node) -ArgumentList ("`"" + (Join-Path $Root "src\watch.js") + "`"") -WorkingDirectory $Root -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err
  } finally { Remove-Item Env:VOTE_WATCH_KEYS -ErrorAction SilentlyContinue }
  $h = Wait-Health 20 $proc
  if (-not $h) { throw ("Vote Watch did not start. " + ((Get-Content -LiteralPath $err -Tail 3 -ErrorAction SilentlyContinue) -join " ")) }
  Write-Host "Vote Watch $($h.version) is running: $Url" -ForegroundColor Green
  exit 0
} catch {
  Write-Host $_.Exception.Message -ForegroundColor Red
  try { New-Item -ItemType Directory -Force -Path $Logs | Out-Null; Add-Content -LiteralPath (Join-Path $Logs "watchdog.txt") -Encoding UTF8 -Value ((Stamp "yyyy-MM-dd HH:mm:ss") + "  Start failed: " + $_.Exception.Message) } catch { }
  exit 1
}
