@echo off
setlocal
cd /d "%~dp0"
title Antariksha Studio
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY ( where python >nul 2>nul && set "PY=python" )
if not defined PY (
  echo [Antariksha Studio] Python 3.10+ was not found.
  echo Install it from https://www.python.org/downloads/ ^(tick "Add python.exe to PATH"^) and run this again.
  pause
  exit /b 1
)
%PY% -c "import sys; sys.exit(0 if sys.version_info>=(3,10) else 1)" || (
  echo [Antariksha Studio] Python 3.10 or newer is required.
  pause
  exit /b 1
)
%PY% tools\check_runtime.py || (
  echo.
  echo Installing the three scientific packages once ^(numpy, sgp4, spiceypy^)...
  %PY% -m pip install --user -r requirements.txt || echo Continuing without them: Kepler fallback mode.
)
if exist user\updates\release\pending.json %PY% tools\update.py recover
%PY% studio_server.py %*
endlocal
