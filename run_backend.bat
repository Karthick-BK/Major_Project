@echo off
echo ============================================================
echo   Starting Predictive Maintenance Backend Server
echo ============================================================
echo.

cd /d "%~dp0backend"

echo Activating virtual environment...
call venv\Scripts\activate.bat

if errorlevel 1 (
    echo ERROR: Failed to activate virtual environment
    echo Please make sure venv is properly set up in the backend directory
    pause
    exit /b 1
)

echo.
echo Starting Flask server...
echo.
python app.py

pause
