<# Checks the runtime, the build, the Claude Desktop config and the latest log. #>
. "$PSScriptRoot\common.ps1"
$ErrorActionPreference = 'Continue'

Write-Step 'Runtime'
Test-Node | Out-Null; Test-Pnpm | Out-Null
Write-Ok "Windows: $([Environment]::OSVersion.VersionString), PowerShell $($PSVersionTable.PSVersion)"

Write-Step 'Audition'
$app = Get-Process -Name 'Adobe Audition*' -ErrorAction SilentlyContinue | Where-Object MainWindowTitle | Select-Object -First 1
if ($app) { Write-Ok "Running: $($app.Path) $($app.FileVersion)" } else { Write-Warn2 'Audition is not open. The server uses the Audition you have open and does not start it.' }
if (Test-Path (Join-Path $ProjectRoot 'audition-scripts\bridge.jsx')) { Write-Ok 'audition-scripts\bridge.jsx' } else { Write-Fail 'audition-scripts\bridge.jsx is missing' }

Write-Step 'Server'
$entry = Join-Path $ProjectRoot 'dist\index.js'
if (Test-Path $entry) { Write-Ok (& node $entry --version) } else { Write-Fail 'dist\index.js is missing - run: pnpm build' }

Write-Step 'Claude Desktop config'
$cfg = Join-Path $env:APPDATA 'Claude\claude_desktop_config.json'
if (Test-Path $cfg) {
  $server = (Get-Content $cfg -Raw | ConvertFrom-Json).mcpServers.'audition'
  if ($server) { Write-Ok "audition: $($server.args -join ' ')" } else { Write-Warn2 'No "audition" server entry' }
} else { Write-Warn2 "$cfg not found" }

Write-Step 'Logs'
$latest = Get-ChildItem (Join-Path $ProjectRoot 'logs') -Filter '*.log' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($latest) { Write-Ok $latest.FullName; Get-Content $latest.FullName -Tail 5 } else { Write-Warn2 'No logs yet' }
