param([Parameter(Mandatory)][ValidateSet('x64','arm64')] [string]$Arch)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:LEXORA_RUNNER -ne 'github-hosted') {
  throw 'Run only on a disposable GitHub-hosted Windows runner.'
}
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$setup = (Resolve-Path "kit\Lexora-Setup-$version-$Arch.exe").Path
$root = Join-Path $env:LOCALAPPDATA "Programs\Lexora Studio $Arch"
$bin = Join-Path $root 'bin'
$cli = Join-Path $bin 'lexora.exe'
function Get-UserPathEntries { [Environment]::GetEnvironmentVariable('Path','User') -split ';' }
if ((Test-Path -LiteralPath $root) -or (Get-UserPathEntries) -contains $bin) {
  throw 'Existing installation detected'
}
function Invoke-Setup([string]$File) {
  $proc = Start-Process -FilePath $File -ArgumentList '/VERYSILENT','/SUPPRESSMSGBOXES','/NORESTART','/SP-' -Wait -PassThru
  if ($proc.ExitCode -ne 0) {throw "Installer returned $($proc.ExitCode)"}
}
Invoke-Setup $setup
try {
  if ((Get-UserPathEntries) -notcontains $bin) {throw 'Installer did not add the CLI to PATH'}
  node .github/scripts/verify-install.mjs $cli $Arch "$root\node.exe" "$root\Lexora.html"
  if ($LASTEXITCODE) {throw 'Installed CLI failed'}
} finally {
  Invoke-Setup "$root\unins000.exe"
}
if ((Test-Path -LiteralPath $cli) -or (Get-UserPathEntries) -contains $bin) {throw 'Incomplete removal'}
