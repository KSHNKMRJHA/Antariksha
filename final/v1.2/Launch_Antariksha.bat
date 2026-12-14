@echo off
setlocal
cd /d "%~dp0"
if "%ATLAS_HOST%"=="" set ATLAS_HOST=127.0.0.1
if "%ATLAS_PORT%"=="" set ATLAS_PORT=8000
where python >nul 2>nul
if errorlevel 1 (
  echo [Antariksha] Python 3.10+ was not found on PATH.
  echo Please install Python 3.14 ^(or 3.10+^) from https://www.python.org/downloads/
  pause
  exit /b 1
)
echo Starting Antariksha Cosmic Observatory at http://%ATLAS_HOST%:%ATLAS_PORT%/
start "" /b powershell -NoProfile -Command "Start-Sleep -Seconds 2; Start-Process 'http://%ATLAS_HOST%:%ATLAS_PORT%/'"
python server.py
endlocal
