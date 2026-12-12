@echo off
setlocal
cd /d "%~dp0"
if not exist backend\.venv\Scripts\python.exe (
 python -m venv backend\.venv || exit /b 1
)
backend\.venv\Scripts\python.exe -m pip install --disable-pip-version-check -r backend\requirements.txt || exit /b 1
pushd frontend
if not exist node_modules\.bin\vite.cmd call npm ci
if errorlevel 1 exit /b 1
call npm run build || exit /b 1
popd
if not defined HOME_DEMO set HOME_DEMO=1
backend\.venv\Scripts\python.exe launch.py
pause
