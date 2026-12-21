param([ValidateSet('x64','arm64')] [string]$Arch='x64')
$ErrorActionPreference='Stop'
Set-Location (Join-Path $PSScriptRoot '..\..')
$root=(Get-Location).Path
$version=(Get-Content -Raw package.json | ConvertFrom-Json).version
$hashes=@{
  x64='97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
  arm64='e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f'
}
$node="node-v24.24.0-win-$Arch"
$temp=Join-Path $env:TEMP ([Guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $temp | Out-Null
try {
  $zip=Join-Path $temp 'node.zip'
  Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/download/release/v24.24.0/$node.zip" -OutFile $zip
  if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $hashes[$Arch]) {throw 'Runtime integrity failed'}
  Expand-Archive -LiteralPath $zip -DestinationPath $temp
  $bundle=Join-Path $root ('desktop\build\win-'+[Guid]::NewGuid().ToString())
  New-Item -ItemType Directory -Path "$bundle\bin" -Force | Out-Null
  Copy-Item -LiteralPath "$temp\$node\node.exe" -Destination $bundle
  Copy-Item -LiteralPath "$temp\$node\LICENSE" -Destination "$bundle\NODE-LICENSE.txt"
  Copy-Item -LiteralPath 'desktop\build\Studio.ico' -Destination $bundle
  Copy-Item -Path 'desktop\build\host\*' -Destination $bundle
  $compiler="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
  & $compiler /nologo /target:exe /platform:anycpu "/out:$bundle\bin\lexora.exe" /win32icon:desktop\build\Studio.ico desktop\windows\Launcher.cs
  if ($LASTEXITCODE) {throw 'Launcher build failed'}
  if ($Arch -eq 'x64') {
    $check=& "$bundle\bin\lexora.exe" version
    if ($LASTEXITCODE -or $check -ne "lexora $version") {throw 'Launcher failed its version check'}
    & "$bundle\bin\lexora.exe" run examples\callbacks.lex
    if ($LASTEXITCODE) {throw 'Launcher failed to run callbacks.lex'}
  }
  $env:LEXORA_STAGE=$bundle
  $env:LEXORA_VERSION=$version
  $env:LEXORA_ARCH=$Arch
  $iscc=Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Inno Setup 6\ISCC.exe'
  if (!(Test-Path $iscc)) {$iscc='ISCC.exe'}
  & $iscc desktop\windows\installer.iss
  if ($LASTEXITCODE) {throw 'Inno Setup build failed'}
  Compress-Archive -Path "$bundle\*" -DestinationPath "releases\v${version}-preview\Lexora-Portable-$version-$Arch.zip" -Force
} finally {
  Remove-Item -LiteralPath $temp -Recurse -Force
}

