# VehicleGuard AI — New Standalone Mobile Application

A standalone, professional dark-dashboard mobile application built for the **VehicleGuard AI — Enhanced Smart Vehicle Theft Detection and Remote Security System**.

Developed independently in `VehicleGuardAI_Mobile_New` with **zero modifications** to the existing project codebase.

---

## 1. Project Overview & Folder Structure

```
VehicleGuardAI_Mobile_New/
├── app/                              # Expo Router Screens & Navigation
│   ├── _layout.jsx                   # Bottom Tab Bar & Global High-Priority Intruder Alarm
│   ├── index.jsx                     # Home Security Dashboard (Status grid, mode switcher, cards)
│   ├── map.jsx                       # Dedicated Live Map & Satellite Telemetry Screen
│   ├── camera.jsx                    # Dedicated Cabin CCTV Surveillance Screen
│   ├── siren.jsx                     # Dedicated Siren Acoustic Defense Interface
│   ├── evidence.jsx                  # Dedicated Evidence Vault with Filter & Inspection
│   └── settings.jsx                  # Gateway API, GPS Config & Diagnostics
├── components/                       # Modular UI Components
│   ├── VectorIcon.jsx                # Scalable geometric vector icons (Shield, Siren, MapPin, etc.)
│   ├── LocationPin.jsx               # Custom teardrop location pin with circular center highlight
│   ├── StatusBadge.jsx               # Security mode badges (Armed, Disarmed, Trusted, Alarm)
│   ├── MetricTile.jsx                # 4-Tile dashboard summary metrics
│   ├── SecurityModeControl.jsx       # 3-State optimistic mode switcher with error rollback
│   ├── LiveMapEmbed.jsx              # Real-time Street/Satellite live map with RTK HUD
│   ├── SirenControlCard.jsx          # Manual siren test & stop hardware interface
│   ├── CameraStreamView.jsx          # Live MJPEG stream & WebSocket base64 CCTV player
│   ├── IncidentItemCard.jsx          # Incident cards with thumbnails, YOLO metrics & actions
│   ├── EvidenceViewerModal.jsx       # Full-resolution evidence snapshot modal & export
│   └── IntruderAlarmModal.jsx        # Smart phone theft alarm with audio & independent mute
├── hooks/
│   ├── useVehicleSecurity.js         # Centralized state management & optimistic execution
│   └── useSocketClient.js            # Resilient auto-reconnecting Socket.io manager
├── utils/
│   ├── api.js                        # REST client connecting to backend Gateway (port 5000)
│   ├── theme.js                      # Dark charcoal security dashboard palette
│   ├── soundPlayer.js                # Dual-tone emergency siren audio & vibration controller
│   └── socketEvents.js               # WebSocket event definitions
├── assets/                           # Adaptive icons, splash screens, and images
├── app.json                          # Standalone Android APK metadata & permissions
├── eas.json                          # Standalone APK build profile (`buildType: "apk"`)
├── package.json                      # Standalone dependencies
├── metro.config.js                   # Metro bundler configuration
├── start.bat                         # 1-Click launcher
├── build_apk.bat                     # 1-Click Android APK build script
└── README.md                         # Complete documentation
```

---

## 2. Design Aesthetics & Visual Identity

- **Theme**: Clean, high-clarity light theme designed to match the current VehicleGuard app's clean aesthetic.
- **Palette**:
  - `Background (#F4F6F8)`: Soft, clean daylight surface.
  - `Cards (#FFFFFF)`: Pure white cards with soft elevation shadows (`elevation: 2-3`) and subtle rounded corners (18–20px).
  - `Typography`: Deep slate heading `#111827`, cool grey secondary `#6B7280`, muted `#9CA3AF`.
- **Brand Accents**:
  - `Deep Emerald (#136F48 / #0F5132)`: System armed, secure, online status, and primary buttons.
  - `Mint Pills (#E8F5E9)`: Soft badge backgrounds with `#0F5132` dark emerald text.
  - `Amber (#D97706 / #FEF3C7)`: Trusted Driver authorization and warning badges.
  - `Crimson Red (#DC2626 / #FEE2E2)`: Theft breach, emergency siren, and high-priority alarms.
- **Vector Icons & Pin**: Custom scalable vector icons and custom teardrop location pin with circular center highlight matching the original application.

---

## 3. Working Features

1. **Autonomous Security Modes**:
   - **Arm Vehicle (`ARM`)**: Engages computer vision detection and auto-siren.
   - **Trusted Driver Mode (`TRUSTED_DRIVER`)**: Driver authorization mode without disabling perimeter defenses.
   - **Disarm System (`DISARM`)**: Pauses monitoring during servicing/maintenance (with confirmation prompt).
   - Optimistic state updates with immediate UI feedback and rollback on network failure.
2. **Interactive Live Map & Telemetry**:
   - Real-time GPS coordinate tracking (`lat`, `lng`, `speed`, `heading`, `location_name`).
   - 1-Click toggle between **Streets** and **Satellite** view.
   - **🎯 Sync My GPS** action to lock vehicle location to the physical device's GPS.
   - Turn-by-turn navigation via **🌐 Open in Google Maps**.
3. **Acoustic Siren Control**:
   - Independent manual test button with confirmation dialogue.
   - Separate **Stop Siren Audio** action.
   - Operates independently from automatic AI-triggered siren alarms.
4. **Cabin CCTV Camera Surveillance**:
   - Real-time WebSocket base64 frame player and MJPEG stream integration.
   - Live CCTV watermark with timestamp and FPS counter.
   - "Capture Manual Snapshot" action.
   - Clear diagnostic feedback when camera is in standby.
5. **Evidence Vault & Unauthorized-Person Detection**:
   - Chronological list of recorded intrusions from `ai_engine/evidence`.
   - Filter by **All**, **Unreviewed**, and **Resolved**.
   - Displays YOLOv8 confidence scores (e.g. `94%`), sustained duration (`3.0s`), timestamps, and GPS coordinates.
   - Full-screen high-resolution modal with zoom and export image feature.
   - Mark incident as resolved.
6. **Smart Phone Alarm**:
   - Automatic pop-up when `alarm_triggered` is received.
   - Distinctive dual-tone synthesized police/security alarm audio.
   - Continuous device vibration pattern.
   - **Mute Phone Alarm Only**: Silences phone audio/vibration without stopping the vehicle siren or disarming the vehicle.

---

## 4. How to Run the App (Locally / Development)

### Prerequisites
The existing backend server must be running on port `5000`:
```bash
# In the original backend directory:
cd backend
node server.js
```

### Launch the New Mobile App
Double-click `start.bat` inside `VehicleGuardAI_Mobile_New` or run:
```bash
cd VehicleGuardAI_Mobile_New
npm start
```
- Press **`w`** in the terminal to view in your web browser.
- Or scan the QR code using Expo Go on your Android phone if testing during development.

---

## 5. How to Build Standalone Android APK (No Expo Go Required)

To install the application directly onto your Android phone as a regular native APK (with its own icon and splash screen):

### Method 1: Free Cloud Build via EAS (Recommended)
1. Double-click `build_apk.bat` in `VehicleGuardAI_Mobile_New`.
2. Select option **`1`**.
3. It will run:
   ```bash
   npx eas-cli login
   npx eas-cli build -p android --profile preview
   ```
4. EAS builds the native APK in the cloud for free (free Expo account).
5. Once completed, a direct `.apk` download link is printed in your terminal.
6. Download the `.apk` on your Android phone and install it directly!

### Method 2: Local Native Build (Offline / Android Studio)
If you have Android SDK and JDK installed locally:
```bash
cd VehicleGuardAI_Mobile_New
npx expo prebuild -p android
cd android
./gradlew assembleRelease
```
The installable APK will be produced at:
`android/app/build/outputs/apk/release/app-release.apk`

---

## 6. Remote 1KM+ Monitoring Requirements

To monitor the vehicle when parked far away (e.g. 1 km across campus or city):

1. **Vehicle Hardware Link**:
   - The vehicle processing unit (laptop/Raspberry Pi) must have internet access (via 4G/5G mobile hotspot or in-vehicle 4G SIM dongle).
2. **Cloud/Tunnel Gateway**:
   - Expose backend port 5000 to the internet using Ngrok or a Cloud VPS:
     ```bash
     ngrok http 5000
     ```
   - Copy the generated `https://xxxx.ngrok-free.app` URL.
3. **App Configuration**:
   - In the new mobile app, open the **Settings** tab.
   - Paste the public URL into the **Remote Gateway** field and tap **Save & Test Gateway Link**.
   - The app will now communicate securely from anywhere in the world.
4. **Autonomous Offline Safety**:
   - If the vehicle enters an underground basement or loses internet connectivity, the local computer vision engine and 110dB hardware siren continue protecting the vehicle offline with zero interruption.

---

## 7. Limitations & Missing Integrations Disclosed Honestly

- **Push Notifications when App is Swiped Closed**:
  Local notifications, sound, and vibration trigger while the app is running in the foreground or background. Delivering remote push notifications when the app is completely terminated requires registering a Google Firebase Cloud Messaging (FCM) project and server key.
- **Live Video Streaming FPS**:
  Live streaming depends on the camera frame rate output by the Python engine. When computer vision inference is active on a CPU, stream frame rate is typically 12–15 FPS.
- **Hardware Siren**:
  Manual siren commands require the ESP32 serial relay or GPIO board to be plugged into the host running the backend.
