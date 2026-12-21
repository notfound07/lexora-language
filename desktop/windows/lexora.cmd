@echo off
setlocal
set "NODE_OPTIONS="
set "NODE_PATH="
"%~dp0..\node.exe" "%~dp0..\lexora.cjs" %*
exit /b %errorlevel%
