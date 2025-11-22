@echo off
echo ========================================
echo Stock Master IMS - Quick Start
echo ========================================
echo.

cd ims

echo Checking Node.js installation...
node --version >nul 2>&1
if errorlevel 1 (
    echo ERROR: Node.js is not installed!
    echo Please install Node.js from https://nodejs.org/
    pause
    exit /b 1
)

echo Node.js found!
echo.

echo Starting Stock Master IMS Server...
echo.
echo The application will be available at:
echo http://localhost:8080
echo.
echo Test accounts:
echo   Manager: admin@stockmaster.com / admin123
echo   Staff:   staff@stockmaster.com / staff123
echo.
echo Press Ctrl+C to stop the server
echo.

node server.js

pause
