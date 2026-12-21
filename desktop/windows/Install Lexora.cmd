@echo off
setlocal EnableExtensions DisableDelayedExpansion
title Lexora Studio - Preview setup
set "LEX_HOME=%LOCALAPPDATA%\Programs\Lexora Studio Preview"
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
if not defined LOCALAPPDATA goto failed
if not exist "%~dp0Lexora.html" goto failed
if not exist "%~dp0Studio.ico" goto failed
if not exist "%PS%" goto failed
echo Lexora Studio desktop preview
echo.
echo This installs the offline editor for your Windows account.
echo It adds Lexora Studio Preview to your desktop and Start menu.
echo The command-line tool is optional.
echo.
choice /M "Install Lexora Studio"
if errorlevel 2 exit /b 0
if exist "%LEX_HOME%" if not exist "%LEX_HOME%\.lexora-studio" goto conflict
if not exist "%LEX_HOME%" mkdir "%LEX_HOME%"
if not exist "%LEX_HOME%\" goto failed
echo Lexora Studio Preview>"%LEX_HOME%\.lexora-studio"
if not exist "%LEX_HOME%\.lexora-studio" goto failed
copy /Y "%~dp0Lexora.html" "%LEX_HOME%\Lexora.html" >nul || goto failed
copy /Y "%~dp0Studio.ico" "%LEX_HOME%\Studio.ico" >nul || goto failed
copy /Y "%~dp0Uninstall Lexora.cmd" "%LEX_HOME%\Uninstall Lexora.cmd" >nul || goto failed
"%PS%" -NoLogo -NoProfile -Command ^
 "$ErrorActionPreference='Stop'; $dir=$env:LEX_HOME; $file=Join-Path $dir 'Lexora.html';" ^
 "$browser=@('msedge.exe','chrome.exe') | ForEach-Object { $id=$_; foreach($root in 'HKLM:','HKCU:'){ $key=Join-Path $root ('SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\'+$id); if(Test-Path -LiteralPath $key){ $path=(Get-Item -LiteralPath $key).GetValue(''); if($path -and (Test-Path -LiteralPath $path)){ $path } } } } | Select-Object -First 1;" ^
 "$ws=New-Object -ComObject WScript.Shell; foreach($place in 'Desktop','Programs'){ $link=$ws.CreateShortcut((Join-Path ($ws.SpecialFolders.Item($place)) 'Lexora Studio Preview.lnk')); $link.WorkingDirectory=$dir; $link.IconLocation=(Join-Path $dir 'Studio.ico')+',0';" ^
 "if($browser){ $link.TargetPath=$browser; $link.Arguments='--app='+([Uri]::new($file)).AbsoluteUri } else { $link.TargetPath=$file; $link.Arguments='' }; $link.Save() }"
if errorlevel 1 goto failed
echo.
echo Open Lexora Studio Preview from your desktop to start coding.
echo The optional CLI downloads a private copy of Node.js from nodejs.org
echo and adds the lexora command to the PATH for your account.
choice /M "Also install the command-line tool"
if errorlevel 2 goto done
call "%~dp0cli.cmd"
if errorlevel 1 goto cli_failed
echo Open a new terminal and run lexora version. Sign out and back in if needed.
:done
echo To remove the preview, use Uninstall Lexora.cmd.
pause
exit /b 0
:conflict
echo The target folder already exists and is not managed by Lexora.
pause
exit /b 1
:failed
echo Setup could not finish. Extract the entire ZIP to a writable folder first.
echo You can use the editor by opening Lexora.html in Edge or Chrome.
pause
exit /b 1
:cli_failed
echo The editor is installed. CLI setup failed. Check the connection and try setup again.
pause
exit /b 1

