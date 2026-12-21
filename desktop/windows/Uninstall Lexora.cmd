@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Lexora Studio - Remove preview
if not defined LOCALAPPDATA exit /b 1
set "LEX_HOME=%LOCALAPPDATA%\Programs\Lexora Studio Preview"
if not exist "%LEX_HOME%\.lexora-studio" exit /b 1
choice /M "Remove the Lexora Studio preview, its shortcuts and local command-line tools"
if errorlevel 2 exit /b 0
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -Command ^
 "$ErrorActionPreference='Stop'; $dir=$env:LEX_HOME; $bin=Join-Path $dir 'bin'; $ws=New-Object -ComObject WScript.Shell;" ^
 "foreach($place in 'Desktop','Programs'){ $p=Join-Path ($ws.SpecialFolders.Item($place)) 'Lexora Studio Preview.lnk'; if((Test-Path -LiteralPath $p) -and ($ws.CreateShortcut($p).WorkingDirectory -eq $dir)){ Remove-Item -LiteralPath $p } };" ^
 "if(Test-Path -LiteralPath (Join-Path $dir '.path-added')){ $key=[Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Environment',$true); $old=$key.GetValue('Path','',[Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames); if(($old -split ';') -contains $bin){$new=(($old -split ';') | Where-Object {$_ -ne $bin}) -join ';'; $key.SetValue('Path',$new,$key.GetValueKind('Path'))}; $key.Close() };" ^
 "foreach($name in 'bin\lexora.cmd','lexora.cjs','http-worker.cjs','node.exe','NODE-LICENSE.txt','Lexora.html','Studio.ico','.path-added','.lexora-studio'){ $file=Join-Path $dir $name; if([IO.File]::Exists($file)){[IO.File]::Delete($file)} }"
if errorlevel 1 goto failed
echo Preview removed. Your .lex files are preserved.
pause
cd /d "%LOCALAPPDATA%"
(del /q "%LEX_HOME%\Uninstall Lexora.cmd" & rmdir "%LEX_HOME%\bin" 2>nul & rmdir "%LEX_HOME%" 2>nul & exit /b 0)
:failed
echo Close Lexora Studio and any running Lexora programs, then try again.
pause
exit /b 1
