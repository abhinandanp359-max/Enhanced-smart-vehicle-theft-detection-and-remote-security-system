@echo off
cd /d "%~dp0"
title VehicleGuard AI - Standalone Android APK Builder
echo ==============================================================================
echo   VehicleGuard AI - Standalone Android APK Build Tool
echo   Builds an installable APK for your Android Phone (No Expo Go Required)
echo ==============================================================================
echo.
echo Checking EAS CLI...
where eas >nul 2>nul
if %errorlevel% neq 0 (
  echo [Info] Installing EAS CLI globally...
  npm install -g eas-cli
)

echo.
echo Select Build Method:
echo   [1] Cloud APK Build via EAS (Recommended - Free, No Android Studio needed)
echo   [2] Local APK Build via Gradle (Requires Android SDK & JDK installed)
echo.
set /p choice="Enter choice (1 or 2): "

if "%choice%"=="1" (
  echo.
  echo [Step 1] Logging into Expo...
  npx eas-cli login
  echo.
  echo [Step 2] Building Standalone Android APK...
  npx eas-cli build -p android --profile preview
  echo.
  echo Done! You will receive a direct download link for the .apk file.
  echo Download and install it on your Android phone!
) else if "%choice%"=="2" (
  echo.
  echo [Local Build] Generating Android native project...
  npx expo prebuild -p android
  cd android
  call gradlew.bat assembleRelease
  echo.
  echo APK generated at: android\app\build\outputs\apk\release\app-release.apk
) else (
  echo Invalid option selected.
)

pause
