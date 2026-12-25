# Tests the real Windows scripts on a real Windows (GitHub runner). Uses a made-up key and its own folder.
# It never runs on the CEO's PC: it stops if a Vote Watch or its tasks are already there.
$ErrorActionPreference = "Stop"
$repo = Split-Path -Parent $PSScriptRoot
if (Get-ScheduledTask -TaskName "Vote Watch" -ErrorAction SilentlyContinue) { throw "Vote Watch is installed here. This test is only for a test PC." }
$base = Join-Path $env:TEMP "vote watch test"          # a space in the path, on purpose
$app = Join-Path $base "vote-watch"
$script:bad = 0
function Ok([string]$name, $cond, $more = "") { if ($cond) { Write-Host "ok   $name" } else { $script:bad++; Write-Host "BAD  $name  $more" -ForegroundColor Red } }
function Run([string]$file, [string[]]$more = @()) {
  $o = Join-Path $base "out.txt"; $e = Join-Path $base "err.txt"
  $a = "-NoProfile -ExecutionPolicy Bypass -File `"$app\windows\$file`" " + ($more -join " ")
  $p = Start-Process powershell.exe -ArgumentList $a -PassThru -WindowStyle Hidden -RedirectStandardOutput $o -RedirectStandardError $e
  $null = $p.Handle; if (-not $p.WaitForExit(120000)) { $p.Kill(); return @{ code = -1; text = "too slow" } }
  @{ code = $p.ExitCode; text = ((Get-Content $o, $e -ErrorAction SilentlyContinue) -join "`n") }
}
function Health { try { Invoke-RestMethod "http://127.0.0.1:1881/health" -TimeoutSec 5 } catch { $null } }
function Bump([string]$dir, [string]$v) { $f = Join-Path $dir "package.json"; $t = [IO.File]::ReadAllText($f) -replace '"version": "[^"]+"', "`"version`": `"$v`""; [IO.File]::WriteAllText($f, $t) }

New-Item -ItemType Directory -Force -Path $app | Out-Null
foreach ($d in "src", "tools", "windows", "votes") { Copy-Item (Join-Path $repo $d) $app -Recurse }
Copy-Item (Join-Path $repo "*") $app -Include *.cmd, *.url, *.md, package.json, rules.json
Copy-Item (Join-Path $repo "votes\example.json") (Join-Path $app "votes\real.json")
$env:VOTE_WATCH_KEY_NAME = "VoteWatch/test"
$v = (Get-Content (Join-Path $app "package.json") -Raw | ConvertFrom-Json).version
Write-Host "PowerShell $($PSVersionTable.PSVersion), Windows $([Environment]::OSVersion.Version), node $(node --version), app $v"
try {
  # the key
  Ok "key: none at first" ((Run "keys.ps1" @("-Status")).text -match "No key")
  $r = Run "start.ps1"; Ok "starts without a key" ($r.code -eq 0) $r.text; $h = Health; Ok "says Gmail is not connected" ($h -and -not $h.connected -and $h.version -eq $v)
  $js = "const c=require(process.argv[1]);c.saveKeys(JSON.stringify({client_id:'cid',client_secret:'made-up-secret',refresh_token:'made-up-token',address:'owner@example.com'}));console.log('js ok')"
  $o = & node -e $js (Join-Path $app "tools\connect-gmail.js") 2>&1; Ok "key: the connect tool saves it in Credential Manager" ("$o" -match "js ok") "$o"
  $s = Run "keys.ps1" @("-Status"); Ok "key: status names the account and hides the key" ($s.text -match "owner@example.com" -and $s.text -notmatch "made-up") $s.text
  $r = Run "restart.ps1"; $h = Health; Ok "restart: uses the key" ($r.code -eq 0 -and $h.connected) $r.text
  $files = Get-ChildItem $app -Recurse -File | Where-Object { Select-String -LiteralPath $_.FullName -Pattern "made-up-secret|made-up-token" -Quiet }; Ok "key: in no file of the app" (-not $files) "$files"
  # start and stop
  $id = $h.pid; $r = Run "start.ps1"; Ok "a second start changes nothing" ($r.text -match "already running" -and (Health).pid -eq $id) $r.text
  $w = @(Get-Process -Id $id).MainWindowHandle; Ok "no window on the screen" ("$w" -eq "0")
  $c = @(Get-NetTCPConnection -LocalPort 1881 -State Listen); Ok "only this PC can reach it" ($c.Count -eq 1 -and $c[0].LocalAddress -eq "127.0.0.1")
  $r = Run "stop.ps1"; Ok "stop" ($r.code -eq 0 -and -not (Health) -and -not (Get-Process -Id $id -ErrorAction SilentlyContinue)) $r.text
  # another program on our port must survive
  $other = Start-Process node -ArgumentList "-e `"require('http').createServer((q,s)=>s.end('other')).listen(1881,'127.0.0.1')`"" -PassThru -WindowStyle Hidden; Start-Sleep 3
  $r = Run "restart.ps1"; Ok "another program on the port is left alone" ($r.code -ne 0 -and $r.text -match "Another program" -and -not $other.HasExited) $r.text; Stop-Process -Id $other.Id -Force; Start-Sleep 1
  # our own program hangs
  $watch = Join-Path $app "src\watch.js"; $good = [IO.File]::ReadAllText($watch); [IO.File]::WriteAllText($watch, "require('http').createServer(()=>{}).listen(1881,'127.0.0.1')")
  $r = Run "start.ps1"; Ok "a program that gives no answer is reported, in time" ($r.code -eq 1 -and $r.text -match "did not start") "$($r.code) $($r.text)"; [IO.File]::WriteAllText($watch, $good)
  $r = Run "start.ps1"; Ok "a hanging Vote Watch is replaced" ($r.code -eq 0 -and (Health)) $r.text
  # updates
  $r = Run "update.ps1" @("-NoPause"); Ok "update: nothing waiting" ($r.code -eq 0 -and $r.text -match "No update") $r.text
  $up = Join-Path $app "update\vote-watch"; New-Item -ItemType Directory -Force -Path $up | Out-Null; Copy-Item (Join-Path $app "src"), (Join-Path $app "package.json") $up -Recurse; Bump $up "9.0.1"
  [IO.File]::WriteAllText((Join-Path $app "data\mine.txt"), "keep")
  $r = Run "update.ps1" @("-NoPause"); Ok "update: the new version runs" ($r.code -eq 0 -and (Health).version -eq "9.0.1" -and -not (Test-Path (Join-Path $app "update"))) $r.text
  New-Item -ItemType Directory -Force -Path (Join-Path $app "update\src") | Out-Null; [IO.File]::WriteAllText((Join-Path $app "update\src\watch.js"), "this is broken("); Copy-Item (Join-Path $app "package.json") (Join-Path $app "update"); Bump (Join-Path $app "update") "9.0.2"
  $clock = [Diagnostics.Stopwatch]::StartNew(); $r = Run "update.ps1" @("-NoPause"); Ok "update: a broken version goes back by itself, in less than a minute" ($r.code -eq 1 -and (Health).version -eq "9.0.1" -and $clock.Elapsed.TotalSeconds -lt 60) "$($clock.Elapsed.TotalSeconds) s $($r.text)"
  $r = Run "rollback.ps1" @("-Pick", "2", "-NoPause"); Ok "rollback: the old version runs" ($r.code -eq 0 -and (Health).version -eq $v) $r.text
  Ok "votes and data are kept" ((Test-Path (Join-Path $app "data\mine.txt")) -and (Test-Path (Join-Path $app "votes\real.json")))
  # always on
  $r = Run "stop.ps1"; $r = Run "always-on.ps1" @("-NoPause"); Write-Host $r.text
  $t = Get-ScheduledTask -TaskName "Vote Watch" -ErrorAction SilentlyContinue; $d = Get-ScheduledTask -TaskName "Vote Watch watchdog" -ErrorAction SilentlyContinue
  Ok "always on: two tasks" ($t -and $d); Ok "always on: at sign-in, as the user, not as admin" ("$($t.Principal.LogonType)" -match "Interactive" -and "$($t.Principal.RunLevel)" -eq "Limited" -and "$($t.Triggers[0].CimClass.CimClassName)" -eq "MSFT_TaskLogonTrigger"); Ok "always on: the watchdog has no window, every 5 minutes" ("$($d.Principal.LogonType)" -eq "S4U" -and $d.Triggers[0].Repetition.Interval -eq "PT5M") "$($d.Principal.LogonType) $($d.Triggers[0].Repetition.Interval)"
  if (Health) { Ok "always on: running" $true; Stop-Process -Id (Health).pid -Force; Start-Sleep 1; if (Get-Process explorer -ErrorAction SilentlyContinue) { Start-ScheduledTask "Vote Watch watchdog"; for ($i = 0; $i -lt 60 -and -not (Health); $i++) { Start-Sleep 1 }; Ok "watchdog: brings it back after a crash" (Health) } else { Write-Host "skip watchdog: nobody is signed in on this test PC" } } else { Write-Host "skip: tasks for a signed-in person cannot run on this test PC" }
  $r = Run "always-on.ps1" @("-Undo", "-NoPause"); Ok "undo: tasks gone, app stopped" (-not (Get-ScheduledTask -TaskName "Vote Watch*" -ErrorAction SilentlyContinue) -and -not (Health)) $r.text
  # the double-click files, each in its own window, like a real double-click (Enter is pressed by "nul")
  function Click([string]$file, [int]$sec = 60) { $p = Start-Process cmd.exe -ArgumentList "/c `"`"$app\$file`" < nul`"" -PassThru -WindowStyle Minimized; $null = $p.Handle; $p.WaitForExit($sec * 1000) }
  Ok "restart.cmd: the window closes" (Click "restart.cmd"); Start-Sleep 2; Ok "restart.cmd: Vote Watch stays after the window is closed" (Health)
  $env:VOTE_WATCH_KEY_NAME = "VoteWatch/none"; Ok "connect-gmail.cmd: no key yet and nobody answers: it ends by itself" (Click "connect-gmail.cmd"); $env:VOTE_WATCH_KEY_NAME = "VoteWatch/test"; Ok "connect-gmail.cmd: nothing else changed" (Health)
  Ok "stop.cmd: the window closes" (Click "stop.cmd"); Ok "stop.cmd: stopped" (-not (Health))
} finally {
  try { $h = Health; if ($h) { Stop-Process -Id $h.pid -Force } } catch { }
  $r = Run "keys.ps1" @("-Remove"); Ok "key: removed" ((Run "keys.ps1" @("-Status")).text -match "No key")
}
Write-Host "BAD: $script:bad"; exit $script:bad
