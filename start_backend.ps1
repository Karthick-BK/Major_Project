# PowerShell script to start the Predictive Maintenance Backend Server
Write-Host "Starting Predictive Maintenance Backend Server..." -ForegroundColor Cyan
Write-Host ""

# Get the directory where this script is located
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

# Check if we're already in the backend directory
if (Test-Path "$ScriptDir\backend\app.py") {
    Set-Location "$ScriptDir\backend"
} elseif (Test-Path "app.py") {
    Write-Host "Already in backend directory." -ForegroundColor Green
} else {
    Write-Host "Error: Cannot find backend directory or app.py" -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

Write-Host "Starting Flask server..." -ForegroundColor Yellow

# Activate virtual environment if it exists
if (Test-Path "venv\Scripts\Activate.ps1") {
    Write-Host "Activating virtual environment..." -ForegroundColor Green
    & "venv\Scripts\Activate.ps1"
} elseif (Test-Path "..\venv\Scripts\Activate.ps1") {
    Write-Host "Activating virtual environment from parent directory..." -ForegroundColor Green
    & "..\venv\Scripts\Activate.ps1"
}

# Run the Flask app
python app.py
