# PowerShell script to start the Predictive Maintenance Backend Server
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  Starting Predictive Maintenance Backend Server" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

# Get the directory where this script is located
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $ScriptDir "backend"

# Check if backend directory exists
if (-not (Test-Path $BackendDir)) {
    Write-Host "ERROR: Backend directory not found at: $BackendDir" -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

# Change to backend directory
Set-Location $BackendDir

# Check if app.py exists
if (-not (Test-Path "app.py")) {
    Write-Host "ERROR: app.py not found in backend directory" -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit 1
}

# Activate virtual environment
$VenvActivate = Join-Path $BackendDir "venv\Scripts\Activate.ps1"
if (Test-Path $VenvActivate) {
    Write-Host "Activating virtual environment..." -ForegroundColor Green
    & $VenvActivate
} else {
    Write-Host "WARNING: Virtual environment not found at: $VenvActivate" -ForegroundColor Yellow
    Write-Host "Attempting to run without venv activation..." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Starting Flask server..." -ForegroundColor Yellow
Write-Host ""

# Run the Flask app
python app.py

# Keep window open if there's an error
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "ERROR: Server failed to start (Exit code: $LASTEXITCODE)" -ForegroundColor Red
    Read-Host "Press Enter to exit"
}
