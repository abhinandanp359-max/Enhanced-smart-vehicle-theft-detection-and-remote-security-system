@echo off
cd /d "%~dp0"
title VehicleGuard AI - Cloudflare Remote Gateway Tunnel
echo ======================================================
echo   VehicleGuard AI - Cloudflare Secure Remote Tunnel
echo   Exposes Backend Port 5000 to a Global HTTPS URL
echo ======================================================
echo.
echo Starting Cloudflare Tunnel...
echo Look for the https://*.trycloudflare.com link below!
echo (Keep this window open while using the mobile app)
echo.
npx -y cloudflared tunnel --url http://127.0.0.1:5000
pause
