@echo off
cd /d "%~dp0"
title BotonFutbol 3D - Zona de Testeo Local (dev)

set "PY_EXE="
if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" set "PY_EXE=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if not defined PY_EXE if exist "%LOCALAPPDATA%\Programs\Python\Python313\python.exe" set "PY_EXE=%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
if not defined PY_EXE if exist "%LOCALAPPDATA%\Programs\Python\Python311\python.exe" set "PY_EXE=%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
if not defined PY_EXE (
  where py >nul 2>&1 && set "PY_EXE=py"
)
if not defined PY_EXE set "PY_EXE=python"

set "LAN_IP=localhost"
for /f "usebackq delims=" %%I in (`"%PY_EXE%" -c "import socket; s=socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.connect(('8.8.8.8',80)); print(s.getsockname()[0]); s.close()" 2^>nul`) do set "LAN_IP=%%I"

echo ============================================================
echo   BOTONFUTBOL 3D - ZONA DE TESTEO LOCAL (rama dev)
echo   En esta PC:     http://localhost:8085
echo   En tu celular:  http://%LAN_IP%:8085  (mismo Wi-Fi)
echo   (Deja esta ventana abierta mientras probas)
echo ============================================================

start "" cmd /c "timeout /t 1 /nobreak >nul & start http://localhost:8085"
"%PY_EXE%" -m http.server 8085 --bind 0.0.0.0
pause
