# Sets up (or updates) the bass app's home helper on Windows.
# Run in PowerShell:  powershell -ExecutionPolicy Bypass -File setup.ps1 -Site https://your-site.workers.dev
# Safe to run again: it updates everything and keeps the password. It only touches its
# own folder and scheduled task, never guitar-app's ChordWindowHelper.
param([Parameter(Mandatory = $true)][string]$Site)
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"  # downloads are much faster without the bar
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$name = "BassAppHelper"
$dir = Join-Path $env:LOCALAPPDATA $name

if ($Site -notmatch '^https://[^/\s]+/?$') { throw "The site address should look like https://your-site.workers.dev" }
$Site = $Site.TrimEnd("/")
if ($PSScriptRoot -eq $dir) { throw "Run this from the folder you downloaded, not from $dir" }

function Step($text) { Write-Host "`n$text" -ForegroundColor Cyan }

# Windows PowerShell doesn't stop when a program fails, so check each one.
function Run($exe, [string[]]$arguments) {
  & $exe @arguments
  if ($LASTEXITCODE -ne 0) { throw "This step failed: $exe $arguments" }
}

function Update-Path {
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
}

function Find-Node {
  $found = Get-Command node -ErrorAction SilentlyContinue
  if ($found -and [int]((& $found.Source --version) -replace '^v(\d+)\..*', '$1') -ge 20) { return $found.Source }
}

function Find-Python {
  $places = @((Join-Path $env:LOCALAPPDATA "Programs\Python\Python313\python.exe"), (Join-Path $env:ProgramFiles "Python313\python.exe"))
  $found = $places | Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($found) { return $found }
  if (Get-Command py -ErrorAction SilentlyContinue) {
    # Without this, a missing 3.13 would stop the script instead of returning nothing.
    $ErrorActionPreference = "Continue"
    $found = & py -3.13 -c "import sys; print(sys.executable)" 2>$null
    if ($LASTEXITCODE -eq 0 -and $found) { return $found }
  }
}

Step "1 of 7: Looking for Node.js and Python 3.13"
$node = Find-Node
if (-not $node) {
  winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
  Update-Path
  $node = Find-Node
  if (-not $node) { throw "Node.js 20 or newer is needed. Install it from https://nodejs.org, then run this again." }
}
$python = Find-Python
if (-not $python) {
  winget install --id Python.Python.3.13 -e --scope user --accept-source-agreements --accept-package-agreements
  Update-Path
  $python = Find-Python
  if (-not $python) { throw "Python 3.13 is needed. Install it from https://www.python.org/downloads, then run this again." }
}
Write-Host "Node: $node"
Write-Host "Python: $python"

Step "2 of 7: Copying the helper to $dir"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
# Stop the previous version, so its files can be replaced.
if (Get-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue) { Stop-ScheduledTask -TaskName $name }
Get-CimInstance Win32_Process | Where-Object {
  $_.Name -in @("node.exe", "python.exe", "cloudflared.exe", "yt-dlp.exe") -and $_.CommandLine -and $_.CommandLine.Contains("$dir\")
} | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 2
Copy-Item -Force (Join-Path $PSScriptRoot "helper.mjs"), (Join-Path $PSScriptRoot "requirements.txt") $dir
$package = Join-Path $dir "bassworker"
if (Test-Path $package) { Remove-Item -Recurse -Force $package }
Copy-Item -Recurse -Force (Join-Path $PSScriptRoot "bassworker") $package

Step "3 of 7: Getting yt-dlp and cloudflared"
Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe" -OutFile (Join-Path $dir "yt-dlp.exe")
Invoke-WebRequest -UseBasicParsing -Uri "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe" -OutFile (Join-Path $dir "cloudflared.exe")

Step "4 of 7: Installing the audio programs (large downloads, up to 5 GB with an NVIDIA card)"
$venv = Join-Path $dir ".venv"
$venvPython = Join-Path $venv "Scripts\python.exe"
if (-not (Test-Path $venvPython)) { Run $python @("-m", "venv", $venv) }
Run $venvPython @("-m", "pip", "install", "--quiet", "--upgrade", "pip")
$card = $false
if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
  & nvidia-smi | Out-Null
  $card = $LASTEXITCODE -eq 0
}
if ($card) {
  Write-Host "Found an NVIDIA card."
  # CUDA 13.2 is the standard build for torch 2.16 (pytorch/RELEASE.md, compatibility table).
  # If torch in requirements.txt changes, check that table and change cu132 to match.
  # A processor-only torch from an earlier run has to go first, or pip would keep it.
  & $venvPython -c "import importlib.util as u, sys; sys.exit(bool(u.find_spec('torch')) and __import__('torch').version.cuda is None)"
  if ($LASTEXITCODE -ne 0) { Run $venvPython @("-m", "pip", "uninstall", "-y", "torch") }
  $torch = (Get-Content (Join-Path $dir "requirements.txt") | Where-Object { $_ -match '^torch==' }).Trim()
  Run $venvPython @("-m", "pip", "install", $torch, "--index-url", "https://download.pytorch.org/whl/cu132")
}
Run $venvPython @("-m", "pip", "install", "-r", (Join-Path $dir "requirements.txt"))
if ($card) {
  $check = "import torch; torch.ones(8, device='cuda').sum().item(); print('The graphics card works:', torch.cuda.get_device_name())"
  & $venvPython -c $check
  if ($LASTEXITCODE -ne 0) { Write-Host "The graphics card can't be used: it may be too old or need a newer NVIDIA driver. The helper will use the processor, which is slower." -ForegroundColor Yellow }
}

Step "5 of 7: Getting the separation models"
$models = Join-Path $dir "models"
$env:TORCH_HOME = $models
$env:HF_HOME = Join-Path $models "hf"
Push-Location $dir
try { Run $venvPython @("-m", "bassworker", "download-models") } finally { Pop-Location }

Step "6 of 7: Saving the settings"
# A random password shared with the site. Keep the existing one if set up before.
$configPath = Join-Path $dir "config.json"
$config = $null
if (Test-Path $configPath) { $config = Get-Content -Raw $configPath | ConvertFrom-Json }
if (-not $config) { $config = New-Object PSObject }
if (-not $config.token) {
  $bytes = New-Object byte[] 32
  $random = [Security.Cryptography.RandomNumberGenerator]::Create()
  $random.GetBytes($bytes)
  $random.Dispose()
  $config | Add-Member -Force token (-join ($bytes | ForEach-Object { $_.ToString("x2") }))
}
$config | Add-Member -Force site $Site
# Written without a byte-order mark (Windows PowerShell 5 adds one with -Encoding utf8).
[IO.File]::WriteAllText($configPath, ($config | ConvertTo-Json), (New-Object Text.UTF8Encoding $false))
$tokenFile = Join-Path $dir "HELPER_TOKEN.txt"
[IO.File]::WriteAllText($tokenFile, "HELPER_TOKEN`r`n`r`n$($config.token)`r`n")

Step "7 of 7: Starting the helper, now and at every sign-in"
$action = New-ScheduledTaskAction -Execute $node -Argument "`"$(Join-Path $dir 'helper.mjs')`"" -WorkingDirectory $dir
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero)
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $name

$port = 47331
if ($config.port) { $port = $config.port }
$running = $false
foreach ($i in 1..20) {
  Start-Sleep -Seconds 1
  try { if ((Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:$port/").Content -match "ok") { $running = $true; break } } catch {}
}
Start-Process notepad.exe $tokenFile
if ($running) { Write-Host "`nDone. The helper is installed and running from $dir" -ForegroundColor Green }
else { Write-Host "`nInstalled in $dir, but the helper isn't answering yet. See 'Check it is running' in README.md." -ForegroundColor Yellow }
