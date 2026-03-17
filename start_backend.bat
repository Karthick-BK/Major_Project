@echo off
echo Starting Predictive Maintenance Backend Server...
echo.

REM Get the directory where this batch file is located
set SCRIPT_DIR=%~dp0

REM Check if we're already in the backend directory
if exist "%SCRIPT_DIR%backend\app.py" (
    cd /d "%SCRIPT_DIR%backend"
) else if exist "app.py" (
    REM Already in backend directory
    echo Already in backend directory.
) else (
    echo Error: Cannot find backend directory or app.py
    pause
    exit /b 1
)

echo Starting Flask server...
python app.py
pause
