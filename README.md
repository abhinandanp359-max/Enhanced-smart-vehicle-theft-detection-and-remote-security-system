# 🛡️ VehicleGuard AI — Smart Vehicle Theft Detection & Enhanced Remote Control

**VehicleGuard AI** is a full-stack automotive security, biometric authentication, and remote telemetry ecosystem. It combines an **AI Computer Vision & Facial Biometrics Engine (Python)**, a **Real-Time Node.js + Socket.IO Gateway**, an **Authenticated Dealer Onboarding & Web Vehicle Control Center**, a **Cross-Platform Mobile App (React Native / Expo Go)**, and optional **ESP32 Hardware Deterrence** (110dB siren + status LEDs).

---

## 📋 Table of Contents

1. [Project Overview & What Was Built](#-project-overview--what-was-built)
2. [System Architecture & How Everything Works](#-system-architecture--how-everything-works)
3. [Complete Technology Stack](#-complete-technology-stack)
4. [Data Storage & Persistence Design](#-data-storage--persistence-design)
5. [Core Features Implemented](#-core-features-implemented)
6. [Backend REST API & WebSocket Reference](#-backend-rest-api--websocket-reference)
7. [Project Directory Structure](#-project-directory-structure)
8. [Configuration (.env)](#-configuration-env)
9. [How to Run the Project Manually](#-how-to-run-the-project-manually)

---

## 🚀 Project Overview & What Was Built

VehicleGuard AI solves both **showroom/dealer vehicle handover** and **real-time owner theft defense**:

1. **Dealer Vehicle Onboarding & Biometric Registration (`backend/public/dealer-dashboard.html`)**:
   - Protected by **Administrator Authentication** (`HttpOnly` HMAC-SHA256 signed session cookie + brute-force lockout).
   - Step 1 collects Vehicle Registration Number, Model/Make, Owner Name, Mobile Number, and Vehicle Photo (JPEG/PNG upload with client-side image compression/resize or preset selection) with uniqueness checks on license plate and owner phone.
   - Step 2 launches a hands-free **4-Pose On-Camera Biometric Scan** (`Front View`, `Turn Left`, `Turn Right`, `Tilt Up`) using the browser webcam and voice synthesis prompts (`Web Speech API`), storing face photos and 128-D **OpenCV SFace** embeddings via the backend Python worker (`ai_engine/web_biometric_service.py`).
   - Immediately upon registration, a **Customer Handover Modal** displays:
     - **Option 1 — Mobile App QR Scanner**: Dynamically generated QR code (`GET /api/mobile/qr`) pointing to the live Expo Go bundle URL (`exp://<LAN_IP>:8081`) so the customer scans and pairs their phone instantly.
     - **Option 2 — Open in Website**: Direct launch into the browser **Vehicle Control Center** (`?tab=control`).

2. **Web Vehicle Control Center (`backend/public/dealer-dashboard.html` & `web-cockpit.js`)**:
   - Mirrors the mobile app controls inside the web portal:
     - **Vehicle Defense Modes**: `Arm Vehicle`, `Trusted Driver`, and `Disarm System` synced in real time via Socket.IO.
     - **110dB Acoustic Siren Relay**: `Manual Siren Test` and `Silence Siren` synced across website, mobile app, and AI engine.
     - **Live GPS Radar Map**: Interactive Leaflet map powered by free OpenStreetMap tiles (no API key required) with live coordinates and Google Maps link.
     - **Theft Evidence Vault**: Filterable history (`All`, `Unreviewed`, `Resolved`) of captured intruder snapshots, timestamps, confidence scores, and acknowledgment controls.

3. **Mobile Security Application (`VehicleGuardAI_Mobile_New/`)**:
   - Built with **React Native + Expo Router** for Android/iOS via **Expo Go** (and Web).
   - Features live gateway connectivity badge, vehicle photo/plate banner, defense mode switcher, **Vehicle Location Radar**, **Cabin CCTV Monitoring** (with fullscreen landscape/portrait camera screen), **110dB Siren Relay**, **Evidence Vault**, and **Settings** (custom gateway IP / LAN auto-discovery via `expo-constants`).

4. **AI Vision, Biometrics & IoT Hardware (`ai_engine/` & `hardware/`)**:
   - Detects cabin occupants inside the configurable Driver Seat Region of Interest (`DEFAULT_ROI_POLYGON`) using **YOLOv8 (`yolov8n.pt`)**.
   - Authenticates faces with **OpenCV YuNet** facial landmarks + **SFace 128-D cosine/L2 embeddings** (`ai_engine/biometric_authenticator.py`) plus optional ocular check (`ai_engine/eye_authenticator.py`) and anti-flicker temporal hysteresis.
   - Prevents false alarms via a **Theft State Machine** (`ai_engine/state_machine.py`) requiring sustained unauthorized presence (`SUSTAINED_SECONDS`, default `3.0s` in `.env` / `1.0s` fallback) before triggering alerts, local acoustic siren (`ai_engine/sound_alarm.py`), ESP32 GPIO hardware (`hardware/esp32_firmware/esp32_firmware.ino`), snapshot + rolling pre-event MP4 video evidence capture (`ai_engine/video_recorder.py`), and Telegram/WhatsApp notifications.

---

## 🏗️ System Architecture & How Everything Works

```mermaid
flowchart LR
    AI["AI Engine (Python)\nYOLOv8 + YuNet + SFace"] -->|"POST /api/camera/frame\nPOST /api/incidents\nGET /api/security/state"| GW["Backend Gateway\nNode.js + Express + Socket.IO\nPort 5000"]
    AI -->|"Serial USB 115200 baud\nGPIO 18/19/21"| ESP["ESP32 Hardware\nBuzzer + Red/Green LEDs"]
    AI -->|"Telegram Bot API /\nCallMeBot WhatsApp"| Alerts["Instant Owner Alerts"]

    GW <-->|"Managed Child Process\nstdin/stdout JSON-RPC"| BIO["web_biometric_service.py\nMulti-Model SFace Worker"]
    GW <-->|"REST + Socket.IO\n(Real-Time Sync)"| WEB["Web Portal\nindex.html & dealer-dashboard.html"]
    GW <-->|"REST + Socket.IO\n(LAN / Tunnel)"| APP["Expo Go Mobile App\nVehicleGuardAI_Mobile_New\nMetro Port 8081"]
```

### End-to-End Runtime Workflow

1. **Startup & Discovery**:
   - `backend/server.js` listens on `0.0.0.0:5000`, loads `.env` and JSON/evidence files from disk, and automatically spawns `ai_engine/web_biometric_service.py`.
   - `VehicleGuardAI_Mobile_New/utils/api.js` resolves the backend URL dynamically in priority order: custom override -> browser hostname -> Expo `Constants.expoConfig.hostUri` LAN IP (`http://<LAN_IP>:5000`) -> `LAN_BACKEND_URL`.
2. **Registration & Biometric Training Flow**:
   - Dealer signs into `/dealer-dashboard.html` (`admin` credentials stored in `.env`).
   - Form data + compressed vehicle photo + 4-pose camera captures are sent to `POST /api/dealer/register-onboard`.
   - `server.js` saves the face photo under `ai_engine/authorized_faces/`, the vehicle image under `backend/public/vehicle_images/`, updates `dealer_fleet.json`, `vehicle_profile.json`, and `authorized_drivers.json`, asks `web_biometric_service.py` to extract and save SFace 128-D vectors (`models_npy/*.npy` + `biometric_models_db.json`), and emits Socket.IO updates (`dealer_fleet_updated`, `vehicle_profile_updated`) to both Web and Mobile.
3. **Real-Time Surveillance & Theft Detection Flow**:
   - When `python -m ai_engine.main` runs, it captures camera/stream frames (`VIDEO_SOURCE`), polls `/api/security/state` every `1.0s`, and pushes resized `480x270` JPEG frames to `POST /api/camera/frame` via `LowLatencyStreamWorker`.
   - The backend immediately relays frames via `io.volatile.emit('camera_frame', ...)` to the mobile app and pipes MJPEG frames to `/api/camera/stream`.
   - If `ARMED` and an unrecognized face remains in the driver seat ROI for `>= SUSTAINED_SECONDS`:
     - Triggers local siren + ESP32 `ALARM_ON` (GPIO 18 Buzzer + GPIO 19 Red LED).
     - Uploads snapshot + incident JSON + 5-second buffered MP4 clip to `/api/incidents` and `/api/incidents/video`.
     - Backend sets `securityState = 'ALARM'`, `alarmActive = true`, and emits `alarm_triggered` + `security_state_change` via Socket.IO so all connected Web and Mobile clients sound/show the intrusion alert instantly.
4. **Remote Control & Silence Flow**:
   - Pressing **Arm Vehicle**, **Trusted Driver**, **Disarm System**, **Manual Siren Test**, or **Silence Siren** from either the Mobile App or Website Control Center calls `/api/security/command` or `/api/security/siren` -> updates server state -> broadcasts Socket.IO events -> Python AI Engine & ESP32 sync within ~1 second.

---

## 🛠️ Complete Technology Stack

| Layer | Technologies & Libraries Used |
| :--- | :--- |
| **Backend Gateway** | Node.js, Express (`^4.21.2`), Socket.IO (`^4.8.1`), CORS (`^2.8.5`), Multer (`^1.4.5-lts.1`), Node `crypto` (HMAC-SHA256 & `timingSafeEqual`), Node `child_process` |
| **Web Frontend** | Vanilla HTML5, CSS3 (Custom Emerald-Obsidian theme in `emerald-palette.css` / `home-emerald.css`), ES6 JavaScript (`web-cockpit.js`, `app.js`), Socket.IO client (`4.8.1`), Leaflet (`1.9.4`) + OpenStreetMap tiles, WebRTC `getUserMedia` + Canvas API, Web Speech Synthesis & Web Audio API |
| **Mobile Application** | React Native (`0.88.0`), Expo SDK (`~58.0.17`), Expo Router (`~58.0.25`), React (`19.3.0`), Axios (`^1.7.9`), `socket.io-client` (`^4.8.1`), `expo-constants`, `expo-linking`, `expo-notifications`, custom SVG QR generator (`toqr`) |
| **AI & Computer Vision** | Python 3.12, Ultralytics YOLOv8 (`yolov8n.pt`, `>=8.0.0`), OpenCV (`cv2` DNN — **YuNet** `face_detection_yunet_2023mar.onnx` & **SFace** `face_recognition_sface_2021dec.onnx`, `>=4.8.0`), NumPy (`>=1.24.0`), Requests (`>=2.28.0`) |
| **IoT & Hardware Deterrent** | ESP32 (`hardware/esp32_firmware/esp32_firmware.ino`), USB Serial UART (`115200` baud), Active Buzzer (`GPIO 18`), Red Alert LED (`GPIO 19`), Green Auth LED (`GPIO 21`) |
| **Notifications & Mapping** | Telegram Bot API, CallMeBot WhatsApp API, OpenStreetMap + Google Maps coordinate deep links |

---

## 💾 Data Storage & Persistence Design

VehicleGuard AI uses a **zero-database, local file-backed JSON + binary vector storage architecture** so the entire system runs out of the box without installing MongoDB or PostgreSQL:

| Data Category | Storage Path | Format & Contents |
| :--- | :--- | :--- |
| **Registered Vehicle Fleet** | `backend/dealer_fleet.json` | JSON array of onboarded vehicles (`id`, `plate`, `model`, `name`, `ownerName`, `ownerPhone`, `securityState`, `alarmActive`, `biometricStatus`, `location`, `latitude`, `longitude`, `immobilized`, `photo`, `vehicleImage`, `registeredAt`) |
| **Active Vehicle Profile** | `backend/vehicle_profile.json` | JSON object for the currently active synced vehicle (`id`, `plate`, `name`, `model`, `ownerName`, `ownerPhone`, `image`, `lastSync`) |
| **Authorized Drivers Registry** | `backend/authorized_drivers.json` | JSON array of enrolled owner/driver metadata, roles, confidence, photo filenames, and biometric specs |
| **Uploaded Vehicle Images** | `backend/public/vehicle_images/` | Saved `.jpg` / `.png` vehicle photos served statically at `/vehicle_images/<filename>` |
| **Multi-Pose SFace CLI Profile** | `ai_engine/authorized_faces/owner_sface_biometrics.npy` + `owner_reference.jpg` | NumPy dictionary containing 128-D normalized SFace embeddings, centroid vector, and template count enrolled via `python -m ai_engine.train` |
| **Multi-Model Web Biometric DB** | `ai_engine/authorized_faces/biometric_models_db.json` + `ai_engine/authorized_faces/models_npy/<modelId>.npy` + `auth_face_*.jpg` | Persistent metadata index and per-person 128-D SFace embedding vectors managed by `ai_engine/web_biometric_service.py` |
| **AI Vision ONNX Models** | `ai_engine/models/` & `./yolov8n.pt` | `face_detection_yunet_2023mar.onnx`, `face_recognition_sface_2021dec.onnx`, and YOLOv8 weights |
| **Intrusion Snapshots, Clips & Logs** | `ai_engine/evidence/` | Incident `.jpg` snapshots (`theft_*.jpg`, `manual_*.jpg`), `.mp4` 5-second video buffers, and per-incident `.json` metadata loaded automatically by `server.js` on startup |
| **Ephemeral Runtime State** | In-memory in `backend/server.js` | `securityState` (`ARMED` / `DISARMED` / `TRUSTED_DRIVER` / `ALARM`), `alarmActive`, `latestCameraFrame` buffer (4s live window), `currentCoords`, and `loginAttempts` brute-force tracker |

---

## ✨ Core Features Implemented

- **High-Security Admin Login Gate**: `POST /api/admin/login` verifies credentials using SHA-256 constant-time comparison (`crypto.timingSafeEqual`), issues a signed `HttpOnly; SameSite=Lax` cookie (`vg_admin_token`, 12-hour TTL), locks out after 5 failed attempts for 30s, and protects all `/api/dealer/*`, `/api/biometrics/*`, and driver mutation endpoints.
- **Zero-Cache Static Delivery**: HTML/CSS/JS responses include `Cache-Control: no-store, no-cache, must-revalidate` so frontend changes reflect immediately on reload.
- **Multi-Angle Web Biometric Capture**: Automated 4-pose facial scan (`Front`, `Left`, `Right`, `Tilt Up`) with voice cues, shutter flash feedback, and instant SFace embedding persistence.
- **Instant Handover QR + Web Link**: Post-registration modal dynamically renders the active Expo Go QR code (`toqr`) and provides one-click navigation to the website's **Vehicle Control Center**.
- **Low-Latency Live Camera Relay**: Single-slot bounded queue (`maxsize=1`) in Python + volatile Socket.IO emission (`camera_frame`) and MJPEG streaming (`/api/camera/stream`) prevent frame buildup and mobile lag.
- **Anti-False-Alarm Dual Gate**: Combines YOLOv8 person-in-seat ROI detection, YuNet+SFace 128-D matching (`cosine >= 0.363`, `L2 <= 1.128`), temporal grace frames, and sustained intrusion timing before firing alarms.

---

## 🔌 Backend REST API & WebSocket Reference

### Admin & Biometrics
- `GET /api/admin/session` — Check current admin cookie session
- `POST /api/admin/login` / `POST /api/admin/logout` — Authenticate or clear `vg_admin_token` cookie
- `GET /api/biometrics/models` *(Admin)* — List all stored SFace models
- `POST /api/biometrics/train` *(Admin)* — Enroll face poses into SFace model store
- `DELETE /api/biometrics/models/:id` *(Admin)* — Remove a stored biometric model
- `POST /api/biometrics/verify-frame` *(Admin)* — Verify a base64 frame against stored models

### Dealer Fleet & Onboarding
- `GET /api/dealer/fleet` *(Admin)* — List registered vehicles
- `GET /api/dealer/check-unique` *(Admin)* — Validate unique license plate and mobile number
- `POST /api/dealer/register-onboard` *(Admin)* — Complete vehicle + owner + multi-pose face onboarding
- `POST /api/dealer/vehicle/:id/command` *(Admin)* — `ARM`, `DISARM`, `TRUSTED_DRIVER`, `IMMOBILIZE`, `RESTORE_IGNITION`, `SIREN_TEST`, `STOP_SIREN`
- `GET /api/mobile/qr` — Generate live LAN Expo Go QR SVG + gateway/web URLs

### Vehicle Control, Camera, GPS & Evidence
- `GET /api/health` | `GET /api/security/state`
- `POST /api/security/command` — `{ command: "ARM" | "DISARM" | "TRUSTED_DRIVER" | "TRIGGER_SIREN" | "STOP_SIREN" }`
- `POST /api/security/siren` — `{ action: "activate" | "deactivate" }`
- `GET /api/gps` | `POST /api/gps`
- `GET /api/vehicle/profile` | `POST /api/vehicle/profile`
- `POST /api/camera/frame` | `GET /api/camera/status` | `GET /api/camera/stream` | `GET /api/camera/latest` | `POST /api/camera/capture`
- `POST /api/incidents` | `POST /api/incidents/video` | `GET /api/incidents` | `GET /api/incidents/:id` | `PATCH /api/incidents/:id/acknowledge`
- `GET /api/evidence/snapshot/:filename` | `GET /api/evidence/download/:filename` | `GET /api/evidence/video/:filename`

### Socket.IO Events
- **Server -> Client**: `security_state_change`, `alarm_triggered`, `alarm_silenced`, `camera_frame`, `gps_update`, `incident_updated`, `incident_alert`, `dealer_fleet_updated`, `vehicle_profile_updated`, `authorized_driver_enrolled`, `authorized_driver_revoked`, `biometric_models_updated`
- **Client -> Server**: `owner_command`, `request_camera_frame`, `join_room`, `leave_room`

---

## 📁 Project Directory Structure

```text
Mini_Project/
├── .env / .env.example                 # Camera source, GPS, admin login, Telegram/WhatsApp config
├── ai_engine/
│   ├── main.py                         # Main YOLOv8 + YuNet + SFace surveillance loop & streamer
│   ├── train.py                        # Interactive 6-pose CLI biometric training utility
│   ├── detector.py                     # YOLOv8 person detector & driver ROI check
│   ├── biometric_authenticator.py      # YuNet + SFace 128-D face recognition & hysteresis
│   ├── eye_authenticator.py            # Secondary ocular biometric verifier
│   ├── web_biometric_service.py        # Multi-model SFace JSON-RPC worker for Node backend
│   ├── state_machine.py                # ARMED / DISARMED / TRUSTED_DRIVER / ALARM state machine
│   ├── sound_alarm.py                  # PC 110dB deterrent alarm audio player
│   ├── video_recorder.py               # Pre/post-event rolling MP4 evidence recorder
│   ├── hardware_controller.py          # ESP32 Serial UART bridge
│   ├── authorized_faces/               # Stored .npy SFace vectors, model DB JSON & reference photos
│   └── evidence/                       # Saved intruder JPG snapshots, MP4 clips & incident JSONs
├── backend/
│   ├── server.js                       # Express + Socket.IO gateway, auth, QR & biometric IPC
│   ├── package.json
│   ├── dealer_fleet.json               # Persisted fleet directory
│   ├── vehicle_profile.json            # Persisted active vehicle profile
│   ├── authorized_drivers.json         # Persisted authorized driver list
│   └── public/
│       ├── index.html                  # Landing page (Emerald-Obsidian theme)
│       ├── dealer-dashboard.html       # Admin login, onboarding studio, handover QR & Web Control Center
│       ├── web-cockpit.js              # Web Control Center, Leaflet OSM radar & Evidence Vault controller
│       └── vehicle_images/             # Saved uploaded vehicle photographs
├── VehicleGuardAI_Mobile_New/
│   ├── app/                            # Expo Router screens: index, map, camera, siren, evidence, settings
│   ├── components/                     # UI cards, SecurityModeControl, SirenControlCard, CameraStreamView, LiveMapEmbed
│   ├── hooks/                          # useVehicleSecurity & useSocketClient
│   └── utils/                          # Dynamic LAN/hostUri API resolution, Socket events, audio player
├── hardware/
│   ├── README.md                       # ESP32 wiring & flashing guide
│   └── esp32_firmware/                 # Arduino sketch for GPIO 18/19/21
└── scripts/
    └── generate_qr.js                  # CLI QR generator for Expo Go URL
```

---

## ⚙️ Configuration (`.env`)

Configure your environment in `.env` (template in [`.env.example`](.env.example)):

```env
VIDEO_SOURCE=0                  # 0 for webcam, or IP stream URL (e.g. DroidCam http://...:4747/video)
VEHICLE_ID=veh_01
SUSTAINED_SECONDS=3.0           # Seconds unauthorized person must be in seat before alarm
SOUND_ENABLED=true

GPS_MODE=EXACT
VEHICLE_LATITUDE=13.044266
VEHICLE_LONGITUDE=74.977950
VEHICLE_LOCATION_NAME=Solapur-Mangalore Highway Corridor, Moodabidri

# Dealer Portal Admin Credentials
ADMIN_USERNAME=admin
ADMIN_PASSWORD=VehicleGuard@2026

# Optional Instant Notifications
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=
WHATSAPP_PHONE=
WHATSAPP_API_KEY=
```

---

## ▶️ How to Run the Project Manually

Open separate PowerShell terminals inside `C:\Users\abhin\Downloads\Mini_Project`:

### 1. Start the Backend Gateway & Web Portal (Port `5000`)
```powershell
cd backend
npm install
node server.js
```
- **Website Home**: `http://localhost:5000/index.html`
- **Dealer Portal & Web Control Center**: `http://localhost:5000/dealer-dashboard.html`

### 2. Start the Mobile App (Expo Go — Port `8081`)
Check your PC's Wi-Fi IP (`ipconfig`), then run:
```powershell
cd VehicleGuardAI_Mobile_New
npm install
$env:REACT_NATIVE_PACKAGER_HOSTNAME="<YOUR_WIFI_IP>"
npx expo start --web --max-workers 1
```
- Scan the QR code shown in the terminal (or in the Website Handover Modal after registration) using **Expo Go** on your phone on the same Wi-Fi network.

### 3. (Optional) Run the Python AI Surveillance & Biometric Training Engine
Install Python requirements once:
```powershell
pip install -r ai_engine/requirements.txt
```
- **Train multi-pose owner biometrics via webcam (6 poses / 150 samples)**:
  ```powershell
  python -m ai_engine.train
  ```
- **Start live AI Surveillance + Mobile CCTV Stream**:
  ```powershell
  python -m ai_engine.main
  ```

*(Or use [`start_all.bat`](start_all.bat), [`start_backend.bat`](start_backend.bat), [`start_mobile.bat`](start_mobile.bat), and [`run_ai_engine.bat`](run_ai_engine.bat) on Windows.)*
