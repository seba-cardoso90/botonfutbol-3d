@echo off
cd /d "%~dp0"
title BotonFutbol 3D - Prueba Local

set "PY_EXE="
if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" set "PY_EXE=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not defined PY_EXE if exist "%LOCALAPPDATA%\Programs\Python\Python313\python.exe" set "PY_EXE=%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
if not defined PY_EXE if exist "%LOCALAPPDATA%\Programs\Python\Python311\python.exe" set "PY_EXE=%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
if not defined PY_EXE (
  where py >nul 2>&1 && set "PY_EXE=py"
)
if not defined PY_EXE set "PY_EXE=python"

echo ===================================================
echo   BOTONFUTBOL 3D (Standalone PWA Offline)
echo   Servidor local: http://localhost:8085
echo   Python: %PY_EXE%
echo   (Deja esta ventana abierta mientras jugas)
echo ===================================================

start "" cmd /c "timeout /t 1 /nobreak >nul & start http://localhost:8085"
"%PY_EXE%" -m http.server 8085
pause
