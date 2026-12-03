# brain installer (Windows): irm https://raw.githubusercontent.com/lxtzfr/brain/main/install.ps1 | iex
# Installs the `brain` CLI with npm (the latest release), then creates a brain in $env:BRAIN_HOME (default ~\brain).
# A script block: `irm | iex` runs in the caller's session, whose settings must not change.
& {
  $ErrorActionPreference = 'Stop'

  $repo = if ($env:BRAIN_REPO) { $env:BRAIN_REPO } else {URL}
  $homeDir = if ($env:BRAIN_HOME) { $env:BRAIN_HOME } else { Join-Path $HOME 'brain' }

  if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error '[brain] Node.js 20+ is needed: https://nodejs.org'
  }
  $major = [int](node -p 'process.versions.node.split(".")[0]')
  if ($major -lt 20) {
    Write-Error "[brain] Node.js 20+ is needed (found $(node -v)): https://nodejs.org"
  }

  npm install -g $repo
  if ($LASTEXITCODE -ne 0) { Write-Error '[brain] npm install failed' }

  if (Test-Path (Join-Path $homeDir '.brain/manifest.json')) {
    Push-Location $homeDir
    try { brain sync } finally { Pop-Location }
  } else {
    brain init $homeDir
  }
}
