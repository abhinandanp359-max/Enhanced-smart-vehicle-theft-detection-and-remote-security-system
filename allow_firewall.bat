@echo off
title Allow VehicleGuard AI Ports (Firewall)
echo ======================================================
echo   Allowing VehicleGuard AI Ports through Windows Firewall
echo ======================================================
netsh advfirewall firewall add rule name="VehicleGuard AI Ports" dir=in action=allow protocol=TCP localport=5000,8081
if %ERRORLEVEL% EQU 0 (
    echo.
    echo [SUCCESS] Ports 5000 and 8081 have been opened successfully!
    echo Your phone can now connect to port 8081 (Expo Go) and port 5000 (Backend).
) else (
    echo.
    echo [ERROR] Please right-click 'allow_firewall.bat' and choose 'Run as administrator'!
)
echo.
pause
