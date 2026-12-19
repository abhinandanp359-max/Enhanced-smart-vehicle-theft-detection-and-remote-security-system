@echo off
title VehicleGuard AI - Mobile APK Builder
color 0A
cd /d "%~dp0\VehicleGuardAI_Mobile_New"

echo ======================================================================
echo           VEHICLEGUARD AI - ANDROID APK BUILDER
echo ======================================================================
echo.
echo   [1] Build Standalone APK (Recommended - EAS Cloud Build)
echo       Creates a fresh .apk install file with all latest updates.
echo.
echo   [2] Start Expo Go Live Server
echo       Test changes immediately on your phone without waiting for build.
echo.
echo   [3] Exit
echo.
echo ======================================================================
set /p choice="Enter your choice (1, 2, or 3): "

if "%choice%"=="1" goto build_apk
if "%choice%"=="2" goto start_expo
if "%choice%"=="3" goto end

:build_apk
echo.
echo ----------------------------------------------------------------------
echo Starting Standalone APK Build via EAS...
echo (If prompted to log in to Expo, enter your free Expo account)
echo ----------------------------------------------------------------------
call npx eas-cli build -p android --profile preview
echo.
echo Build command finished.
pause
goto end

:start_expo
echo.
echo ----------------------------------------------------------------------
echo Starting Expo Development Server...
echo Scan the QR code or enter the URL in Expo Go on your phone.
echo ----------------------------------------------------------------------
call npx expo start -c
pause
goto end

:end
exit /b
