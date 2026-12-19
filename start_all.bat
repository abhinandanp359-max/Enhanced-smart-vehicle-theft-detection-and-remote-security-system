@echo off
title VehicleGuard AI - System Launcher
echo ======================================================
echo   Launching VehicleGuard AI System Components
echo ======================================================

echo [1/3] Starting Backend Server (Port 5000)...
start "VehicleGuard Backend (Port 5000)" cmd /k "cd /d %~dp0backend && node server.js"

timeout /t 2 /nobreak >nul

echo [2/3] Starting Mobile App (Expo)...
start "VehicleGuard Mobile App" cmd /k "cd /d %~dp0VehicleGuardAI_Mobile_New && call start.bat"

echo [3/3] Ready to launch AI Vision Engine?
echo Press any key to start AI Engine (or close this window if not using camera right now)...
pause >nul
start "VehicleGuard AI Engine" cmd /k "cd /d %~dp0 && python -m ai_engine.main"
