# Shared parts of the Windows scripts. Do not run this file by itself.
$Root = Split-Path -Parent $PSScriptRoot
$Logs = Join-Path $Root "logs"
$SnapDir = Join-Path (Split-Path -Parent $Root) "vote-watch-snapshots"
$TaskApp = "Vote Watch"
$TaskDog = "Vote Watch watchdog"
$Port = 1881
try {
  $set = Get-Content -LiteralPath (Join-Path $Root "rules.json") -Raw | ConvertFrom-Json
  if ($set.port -ge 1024 -and $set.port -le 65535) { $Port = [int]$set.port }
} catch { }
$Url = "http://127.0.0.1:$Port"

# Date text in the normal calendar (Thai Windows settings could give the year 2569).
function Stamp([string]$fmt) { (Get-Date).ToString($fmt, [Globalization.CultureInfo]::InvariantCulture) }
function Get-Version([string]$folder = $Root) { (Get-Content -LiteralPath (Join-Path $folder "package.json") -Raw | ConvertFrom-Json).version }
function Test-Admin { ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) }
function Open-Page { Start-Process -FilePath "explorer.exe" -ArgumentList "`"$Url/`"" }

# The answer of Vote Watch, or nothing if it is not running (or if another program uses the port).
function Get-Health {
  try { $h = Invoke-RestMethod -Uri "$Url/health" -TimeoutSec 5; if ($h.app -eq "vote-watch") { return $h } } catch { }
  return $null
}
# Waits for the first answer. Stops waiting at once if the started program ($proc) has already ended.
function Wait-Health([int]$seconds = 20, $proc = $null) {
  $until = (Get-Date).AddSeconds($seconds)
  do {
    $h = Get-Health
    if ($h) { return $h }
    if ($proc -and $proc.HasExited) { return $null }
    Start-Sleep -Milliseconds 500
  } while ((Get-Date) -lt $until)
  return $null
}
function Get-Listener { @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) }

function Find-Node {
  $n = (Get-Command "node" -ErrorAction SilentlyContinue | Select-Object -First 1).Source
  if (-not $n) { $n = Join-Path $env:ProgramFiles "nodejs\node.exe" }
  if (-not (Test-Path -LiteralPath $n)) { throw "Node.js was not found. Buyee Watch uses it too, so check that Buyee Watch still runs." }
  $n
}

# Stops Vote Watch only. It asks first. If there is no answer, it ends the one program that holds our
# port, and only if that is really our own src\watch.js. Buyee Watch also runs on node.exe, so nothing
# is ever stopped by its name.
function Stop-App {
  if (Get-Health) { try { Invoke-RestMethod -Method Post -Uri "$Url/stop" -Headers @{ "X-Vote-Watch" = "script" } -TimeoutSec 5 | Out-Null } catch { } }
  for ($i = 0; $i -lt 16 -and @(Get-Listener).Count; $i++) { Start-Sleep -Milliseconds 500 }
  $own = Join-Path $Root "src\watch.js"
  foreach ($c in @(Get-Listener)) {
    $p = Get-CimInstance Win32_Process -Filter "ProcessId=$($c.OwningProcess)"
    if ($p -and $p.Name -eq "node.exe" -and "$($p.CommandLine)".ToLower().Contains($own.ToLower())) { Stop-Process -Id $p.ProcessId -Force }
    else { throw "Another program uses port $Port ($($p.Name)). Nothing was stopped." }
  }
  for ($i = 0; $i -lt 10 -and @(Get-Listener).Count; $i++) { Start-Sleep -Milliseconds 500 }
}

# ---------- snapshots: one zip per update, next to the Vote Watch folder ----------
$CodeDirs = "src", "tools", "windows", "test"
function New-Snapshot {
  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  New-Item -ItemType Directory -Force -Path $SnapDir | Out-Null
  $file = Join-Path $SnapDir ((Stamp "yyyy-MM-dd_HHmmss") + "_v" + (Get-Version) + ".zip")
  $zip = [System.IO.Compression.ZipFile]::Open($file, [System.IO.Compression.ZipArchiveMode]::Create)
  try {
    foreach ($top in Get-ChildItem -LiteralPath $Root -Force) {
      if ($top.PSIsContainer -and (@("logs", "update", "updates-installed", ".git", "node_modules") -contains $top.Name)) { continue }
      $files = if ($top.PSIsContainer) { @(Get-ChildItem -LiteralPath $top.FullName -Recurse -File -Force) } else { @($top) }
      foreach ($f in $files) { [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $f.FullName, $f.FullName.Substring($Root.Length + 1).Replace("\", "/")) | Out-Null }
    }
  } finally { $zip.Dispose() }
  Get-ChildItem -LiteralPath $SnapDir -Filter "*.zip" | Sort-Object Name -Descending | Select-Object -Skip 20 | Remove-Item -Force
  $file
}
# Puts the program files back. Votes, vote files and logs stay as they are now.
function Restore-Code([string]$zipFile) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $tmp = Join-Path $env:TEMP ("vote-watch-" + [Guid]::NewGuid().ToString("N"))
  [System.IO.Compression.ZipFile]::ExtractToDirectory($zipFile, $tmp)
  try {
    if (-not (Test-Path -LiteralPath (Join-Path $tmp "src\watch.js"))) { throw "This snapshot is not complete." }
    foreach ($d in $CodeDirs) {
      $from = Join-Path $tmp $d
      if (Test-Path -LiteralPath $from) { & robocopy.exe $from (Join-Path $Root $d) /MIR /NFL /NDL /NJH /NJS /NP | Out-Null; if ($LASTEXITCODE -ge 8) { throw "Copying failed (robocopy code $LASTEXITCODE)." } }
    }
    Get-ChildItem -LiteralPath $tmp -File -Force | Copy-Item -Destination $Root -Force
  } finally { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
