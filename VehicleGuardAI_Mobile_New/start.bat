@echo off
cd /d "%~dp0"
title VehicleGuard AI - Mobile App (Expo Go)
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /C:"IPv4 Address"') do (
    set "RAW_IP=%%a"
)
for /f "tokens=* delims= " %%b in ("%RAW_IP%") do set "WIFI_IP=%%b"
set "REACT_NATIVE_PACKAGER_HOSTNAME=%WIFI_IP%"
echo ==============================================================================
echo   VehicleGuard AI - Mobile Application Launcher
echo   Detected LAN IP: %WIFI_IP%
echo   Expo Go URL:     exp://%WIFI_IP%:8081
echo ==============================================================================
echo.
npx expo start -c --web --max-workers 1
pause
