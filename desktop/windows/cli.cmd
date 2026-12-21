@echo off
setlocal EnableExtensions DisableDelayedExpansion
if not defined LOCALAPPDATA exit /b 1
set "LEX_HOME=%LOCALAPPDATA%\Programs\Lexora Studio Preview"
if not exist "%LEX_HOME%\.lexora-studio" exit /b 1
set "LEX_SRC=%~dp0"
set "LEX_CPU=%PROCESSOR_ARCHITECTURE%"
if defined PROCESSOR_ARCHITEW6432 set "LEX_CPU=%PROCESSOR_ARCHITEW6432%"
set "LEX_ARCH="
if /I "%LEX_CPU%"=="AMD64" set "LEX_ARCH=x64"
if /I "%LEX_CPU%"=="ARM64" set "LEX_ARCH=arm64"
if not defined LEX_ARCH exit /b 1
set "LEX_NODE=v24.24.0"
if "%LEX_ARCH%"=="x64" set "LEX_SHA=97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"
if "%LEX_ARCH%"=="arm64" set "LEX_SHA=e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -Command ^
 "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $dir=$env:LEX_HOME; $src=$env:LEX_SRC; $ver=$env:LEX_NODE; $name='node-'+$ver+'-win-'+$env:LEX_ARCH; $temp=Join-Path $env:TEMP ([Guid]::NewGuid().ToString()); [void][IO.Directory]::CreateDirectory($temp);" ^
 "try { $zip=Join-Path $temp 'runtime.zip'; $uri='https://nodejs.org/download/release/'+$ver+'/'+$name+'.zip'; Write-Host ('Fetching '+$name); Invoke-WebRequest -UseBasicParsing -Uri $uri -OutFile $zip;" ^
 "if((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $env:LEX_SHA){throw 'Runtime checksum mismatch'}; Expand-Archive -LiteralPath $zip -DestinationPath $temp; $runtime=Join-Path $temp $name;" ^
 "$exe=Join-Path $runtime 'node.exe'; $cli=Join-Path $src 'lexora.cjs'; & $exe $cli version; if($LASTEXITCODE -ne 0){throw 'CLI self-test failed'};" ^
 "$bin=Join-Path $dir 'bin'; [void][IO.Directory]::CreateDirectory($bin); Copy-Item -LiteralPath (Join-Path $runtime 'LICENSE') -Destination (Join-Path $dir 'NODE-LICENSE.txt') -Force; Copy-Item -LiteralPath $exe -Destination $dir -Force; Copy-Item -LiteralPath $cli -Destination $dir -Force; Copy-Item -LiteralPath (Join-Path $src 'http-worker.cjs') -Destination $dir -Force; Copy-Item -LiteralPath (Join-Path $src 'lexora.cmd') -Destination $bin -Force;" ^
 "$key=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment',$true); $old=$key.GetValue('Path','',[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames); if(($old -split ';') -notcontains $bin){ $kind=if($old){$key.GetValueKind('Path')}else{[Microsoft.Win32.RegistryValueKind]::ExpandString}; $key.SetValue('Path',(($old.TrimEnd(';')+';'+$bin).TrimStart(';')),$kind); [IO.File]::WriteAllText((Join-Path $dir '.path-added'),'1') }; $key.Close()" ^
 "} finally {Remove-Item -LiteralPath $temp -Force -Recurse}"
exit /b %errorlevel%

