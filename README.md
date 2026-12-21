# 🛡️ VehicleGuard AI — Smart Vehicle Theft Detection, Biometric Security & Remote Fleet Platform

**VehicleGuard AI** is a cloud-connected, full-stack smart vehicle security and remote management platform. It combines an **AI Computer Vision & Facial Biometric Engine (Python + OpenCV + YOLOv8)**, a **Real-Time Cloud Gateway (Node.js + Express + Socket.IO + MongoDB Atlas)**, a **Responsive Dealer Fleet & Security Web Platform**, an **Independent Production Android APK (React Native + Expo)** with **Owner & Family Access Management**, and **Rich Instant Mobile Alerts (Telegram Bot & Meta WhatsApp Cloud API + Expo Push Notifications)**.

---

## 📋 Table of Contents

1. [Project Overview & Start-to-End Evolution](#-project-overview--start-to-end-evolution)
2. [System Architecture & End-to-End Workflow](#-system-architecture--end-to-end-workflow)
3. [Complete Technology Stack](#-complete-technology-stack)
4. [Database Schema & Storage Architecture](#-database-schema--storage-architecture)
5. [Core Features Implemented](#-core-features-implemented)
6. [Backend REST API & WebSocket Reference](#-backend-rest-api--websocket-reference)
7. [Project Directory Structure](#-project-directory-structure)
8. [Environment Configuration (.env)](#-environment-configuration-env)
9. [Running Locally & Cloud Deployment](#-running-locally--cloud-deployment)

---

## 🚀 Project Overview & Start-to-End Evolution

VehicleGuard AI was designed and built incrementally across five major engineering stages to turn a local AI webcam security prototype into an independently deployable commercial web platform and installable Android application:

### Stage 1: AI Vision, Facial Biometrics & Evidence Capture (`ai_engine/`)
- Built an intelligent cabin monitoring pipeline using **YOLOv8 (`yolov8n.pt`)** to detect occupants inside a calibrated driver-seat Region of Interest (`DEFAULT_ROI_POLYGON`).
- Integrated **OpenCV YuNet** face detection + **SFace 128-D deep facial embeddings** with temporal hysteresis (`ai_engine/biometric_authenticator.py`) and optional ocular verification (`ai_engine/eye_authenticator.py`).
- Implemented an **Anti-False-Alarm State Machine** (`ai_engine/state_machine.py`) supporting `ARMED`, `DISARMED`, `TRUSTED_DRIVER`, and `ALARM` modes—ensuring alarms fire only when an unrecognized person continuously occupies the seat for `SUSTAINED_SECONDS`.
- Added automatic **JPG evidence snapshot capture**, **rolling 5-second MP4 pre/post-event video recording** (`ai_engine/video_recorder.py`), and acoustic deterrent audio playback (`ai_engine/sound_alarm.py`).

### Stage 2: Authenticated Dealer Web Platform & Control Center (`backend/public/`)
- Built a luxury dark **Obsidian & Emerald** web application with responsive layouts across desktop, tablet, and mobile viewports (`index.html`, `dealer-dashboard.html`, `home-emerald.css`, `platform-dashboard.css`).
- Secured administrative operations behind **HMAC-SHA256 cookie authentication** (`vg_admin_token`, `crypto.timingSafeEqual`, brute-force lockout).
- Added a **4-Pose Hands-Free Browser Biometric Studio** (`Front View`, `Turn Left`, `Turn Right`, `Tilt Up`) with speech guidance and real-time SFace vector training managed by `ai_engine/web_biometric_service.py`.
- Added **Customer Onboarding & Handover** creating owner login credentials, vehicle images, and a handover modal offering **Direct APK Download + Scannable APK QR Code** and a direct link to the web **Vehicle Control Center**.
- Embedded the **Web Security Cockpit** (`web-cockpit.js`) with live low-lag camera streaming, fullscreen vehicle control overlay (`Arm`, `Trusted Driver`, `Disarm`, `Siren`), global intrusion alert banner with location links, Leaflet GPS map, and Theft Evidence Vault.

### Stage 3: Independent Mobile Application (`VehicleGuardAI_Mobile_New/`)
- Upgraded from local Expo Go development into a standalone installable **Android APK** (`com.vehicleguard.ai`) built via **Expo Application Services (EAS Build)** with custom app branding, icon, splash screen, and dark automotive UI.
- Implemented a smooth hardware-rendered **Live Camera Monitoring** view using `react-native-webview` MJPEG streaming (`components/CameraStreamView.jsx`) paired with lightweight `480×270` frame streaming (`~22 FPS`).
- Added remote defense controls, live interactive map view (`components/LiveMapEmbed.jsx`), 110dB siren controller, incident evidence gallery with snapshot viewing, and multi-vehicle selection.

### Stage 4: Family Access Management, Permissions & Push Notifications
- Extended single-owner vehicle access into a multi-user **Family Access Management** system (`backend/routes/authAndFamily.js`).
- **Owner workflow**: Register/sign in → manage vehicle → invite family members with name, email/phone, relationship (Wife, Husband, Son, Daughter, etc.), and granular per-member permissions (`arm`, `disarm`, `liveCamera`, `liveLocation`, `siren`, `securityAlerts`).
- **Family workflow**: Receive an invite link (`/join/<codeOrId>`) and 6-digit invite code → verify invitation → set personal password → sign in directly using their own email/phone credentials.
- Enforced server-side permission checks on every vehicle action and recorded every security event into a real-time **Family Activity Audit Trail** alongside **Expo Push Notifications** (`backend/services/pushNotifications.js`).

### Stage 5: Cloud Deployment & Rich Multi-Channel Instant Alerts
- Deployed the Node.js/Express gateway and web frontend cleanly to **Render Cloud** (`https://vehicleguard-ai-backend.onrender.com`) using `render.yaml` and `backend/Dockerfile`, backed by **MongoDB Atlas** (`mongoose` schemas with persistent cloud incident snapshots).
- Engineered **Cloud-to-Local Real-Time Sync** so owner/family remote commands (`ARM`, `TRUSTED_DRIVER`, `DISARM`, `SIREN`) and evidence/video telemetry stay synchronized whether connected via LAN or over 4G/5G anywhere while the AI camera engine is active.
- Upgraded instant breach notifications to support **both Telegram Bot API** (`sendPhoto`, `sendLocation`, `sendVideo`) and **Meta WhatsApp Cloud API** (`image` + interactive `location` map card + `video`) delivering full media and GPS pins straight to owner and family phones.

---

## 🏗️ System Architecture & End-to-End Workflow

```mermaid
flowchart LR
    CAM["Camera / Video Stream\n(Webcam or IP Stream)"] --> AI["AI Vision Engine (Python)\nYOLOv8 + YuNet + SFace\nai_engine/main.py"]

    AI -->|"POST /api/camera/frame\nPOST /api/incidents\nPOST /api/incidents/video\nGET /api/security/state"| GW["Backend Gateway & Web App\nNode.js + Express + Socket.IO\nPort 5000 / Render Cloud"]

    AI -->|"Bot API (Photo + Map Pin + MP4)"| TG["Telegram Alerts"]
    AI -->|"Meta Graph API (Photo + Map Pin + MP4)"| WA["WhatsApp Alerts"]

    GW <-->|"child_process JSON-RPC\nSFace Training & Verify"| BIO["web_biometric_service.py"]
    GW <-->|"Mongoose ODM"| DB[("MongoDB Atlas\n+ Local JSON Mirror")]
    GW -->|"Expo Push API"| PUSH["Remote Push Notifications"]
    GW <-->|"HTTPS REST + Socket.IO\n+ MJPEG Stream"| WEB["Web Platform\nindex.html & dealer-dashboard.html"]
    GW <-->|"HTTPS REST + Socket.IO\n+ MJPEG WebView"| APK["Standalone Android APK\nVehicleGuard AI (EAS)"]
```

### Runtime Data Flow

1. **Onboarding & Biometric Enrollment**:
   - Dealer logs into `/dealer-dashboard.html` (`POST /api/admin/login`).
   - Dealer submits vehicle plate, model, photo, owner contact, and app login password along with 4-pose camera snapshots (`POST /api/dealer/register-onboard`).
   - `backend/server.js` stores the vehicle + owner account in MongoDB Atlas (`Vehicle`, `User`, `VehicleAccess`), saves the vehicle image under `backend/public/vehicle_images/`, extracts and stores 128-D SFace embeddings via `ai_engine/web_biometric_service.py` (`ai_engine/authorized_faces/`), and returns an APK Download button + QR code (`GET /api/mobile/qr`).
2. **Real-Time Surveillance & Theft Detection**:
   - `ai_engine/main.py` reads `VIDEO_SOURCE` (webcam or DroidCam IP stream), polls security mode/commands every `1.0s`, and streams `480×270` JPEG frames to `/api/camera/frame`.
   - The backend emits volatile Socket.IO frames and serves `/api/camera/stream` (`multipart/x-mixed-replace` MJPEG) for smooth live monitoring in both the website fullscreen viewer and Android APK.
   - When `ARMED` and an unauthorized occupant stays in the driver seat ROI for `>= SUSTAINED_SECONDS`:
     - Triggers alarm siren audio (`ai_engine/sound_alarm.py`) and captures an annotated intruder JPG + rolling 5-second MP4 video (`ai_engine/video_recorder.py`).
     - Posts snapshot, GPS coordinates, and confidence payload to `/api/incidents` (persisting base64 snapshot into MongoDB Atlas so history images work from any phone over the cloud).
     - Broadcasts `alarm_triggered` + `security_state_change` via Socket.IO, sends **Expo Push Notifications** to permitted owner/family devices, and dispatches **Photo + Native Map Pin + 5s Video** to **Telegram** and **Meta WhatsApp Cloud API**.
3. **Shared Owner & Family Remote Control**:
   - From either the Android APK or Web Control Center, authorized users issue `ARM`, `TRUSTED_DRIVER`, `DISARM`, or `SIREN` actions (`POST /api/security/command`, `POST /api/security/siren`).
   - Backend validates JWT-style HMAC user token + `VehicleAccess` permissions, logs the actor/action/timestamp into `ActivityLog`, updates cloud state in MongoDB Atlas, broadcasts Socket.IO updates, and syncs state down to the active AI Vision Engine.

---

## 🛠️ Complete Technology Stack

| Layer | Technologies & Libraries |
| :--- | :--- |
| **Backend Gateway** | Node.js, Express (`^4.21.2`), Socket.IO (`^4.8.1`), Mongoose (`^9.13.6`), Multer (`^1.4.5-lts.1`), CORS (`^2.8.5`), Node `crypto` (HMAC-SHA256 & `timingSafeEqual`), `child_process` |
| **Web Frontend** | Semantic HTML5, CSS3 (`home-emerald.css`, `platform-dashboard.css`, `emerald-palette.css`, `styles.css`), Vanilla ES6 JavaScript (`web-cockpit.js`, `app.js`), Socket.IO Client (`4.8.1`), Leaflet (`1.9.4`) + OpenStreetMap, WebRTC `getUserMedia` + Canvas API, Web Speech Synthesis & Web Audio API |
| **Mobile Application** | React Native (`0.88.0`), Expo SDK (`~58.0.17`), Expo Router (`~58.0.25`), React (`19.3.0`), Axios (`^1.7.9`), `socket.io-client` (`^4.8.1`), `react-native-webview` (`14.0.1`), `expo-notifications` (`~58.1.6`), `expo-constants`, `expo-linking`, `expo-device`, `@react-native-async-storage/async-storage`, EAS Build |
| **AI & Computer Vision** | Python 3, Ultralytics YOLOv8 (`yolov8n.pt`, `>=8.0.0`), OpenCV (`>=4.8.0` DNN — **YuNet** `face_detection_yunet_2023mar.onnx` & **SFace** `face_recognition_sface_2021dec.onnx`), NumPy (`>=1.24.0`), Requests (`>=2.28.0`) |
| **Cloud, Database & Alerts** | Render Web Service (`render.yaml` / `Dockerfile`), MongoDB Atlas, Expo Push Notification Service, Telegram Bot API, Meta WhatsApp Cloud API (`Graph API v21.0+`), OpenStreetMap & Google Maps deep links |

---

## 💾 Database Schema & Storage Architecture

The backend (`backend/db/store.js` & `backend/db/models.js`) uses **MongoDB Atlas** as its primary production store when `MONGODB_URI` is configured, seamlessly mirrored with local JSON & evidence files for fast offline/local fallback:

| MongoDB Model / Collection | Purpose & Key Fields |
| :--- | :--- |
| **`User`** | Individual Owner & Family Member accounts (`userId`, `name`, `email`, `phone`, `passwordHash`, `role`, `expoPushTokens`) |
| **`Vehicle`** | Registered vehicles (`vehicleId`, `plate`, `model`, `name`, `ownerUserId`, `ownerName`, `ownerPhone`, `vehicleImage`, `securityState`, `alarmActive`, `biometricStatus`, `location`, `latitude`, `longitude`, `registeredAt`) |
| **`VehicleAccess`** | Role-based vehicle access linking users (`owner` / `family`) to `vehicleId`, `relationship`, and granular `permissions` (`arm`, `disarm`, `trustedDriver`, `siren`, `liveCamera`, `liveLocation`, `securityAlerts`, `manageFamily`), indexed uniquely on `(vehicleId, userId)` |
| **`FamilyInvite`** | Pending 6-digit invite codes (`inviteId`, `inviteCode`, `vehicleId`, `name`, `email`, `phone`, `relationship`, `permissions`, `status`, `expiresAt`) |
| **`ActivityLog`** | Timestamped audit history of `ARMED`, `DISARMED`, `TRUSTED_DRIVER`, `SIREN_ON`, `SIREN_OFF`, `INTRUSION_DETECTED`, and family actions (`actorName`, `actorRole`, `actorRelationship`, `vehicleId`, `plate`, `details`) |
| **`Incident`** | Security breach records synced to cloud (`incidentId`, `event_type`, `security_state`, `vehicle_id`, `timestamp`, `confidence`, `duration_seconds`, `image_id`, `image_base64`, `video_id`, `gps`, `acknowledged`) |

**Local Asset & Biometric Files:**
- **Trained Face Embeddings**: `ai_engine/authorized_faces/biometric_models_db.json`, `models_npy/<modelId>.npy`, `owner_sface_biometrics.npy`, and `auth_face_*.jpg`
- **Vehicle Photos**: `backend/public/vehicle_images/`
- **Local Evidence Archive**: `ai_engine/evidence/` (`.jpg` snapshots, `.mp4` 5-second clips, and per-incident `.json` telemetry)
- **Local Fallback Mirrors**: `backend/dealer_fleet.json`, `backend/vehicle_profile.json`, `backend/authorized_drivers.json`, and `backend/data/auth_family_db.json`

---

## ✨ Core Features Implemented

- **High-Security Admin Gate & Role-Based Auth**:
  - Dealer/Admin cookies use SHA-256 HMAC signatures with `HttpOnly; SameSite=Lax` flags and brute-force lockout.
  - Owner and Family accounts authenticate via HMAC-signed Bearer tokens (`USER_AUTH_SECRET`) with backend permission enforcement on every command, map, camera, siren, and incident endpoint.
- **Dealer Onboarding + One-Click App Handover**:
  - Checks unique registration plates/mobile numbers, compresses/uploads vehicle photos, runs 4-pose webcam biometric capture, creates owner app credentials, and provides both **Direct APK Download + Scannable APK QR Code** and web cockpit launch.
- **Low-Lag Live Camera & Fullscreen Surveillance Controls**:
  - Lightweight `480×270` stream relay with MJPEG playback inside Web (`dealer-dashboard.html`) and Mobile (`CameraStreamView.jsx`), including overlaid **Arm Vehicle / Trusted Driver / Disarm / Siren** controls in fullscreen mode.
- **Family Access Management & Deep Links**:
  - Generate shareable clickable invite links (`/join/<codeOrId>`) + 6-digit invite codes; assign or edit individual family member permissions; view live audit logs of who armed or disarmed the vehicle.
- **Instant Rich Multi-Channel Security Alerts**:
  - **Mobile App**: Real-time Socket.IO alarm modal + audible deterrent + Expo remote push notifications even when app is backgrounded/closed.
  - **Telegram & Meta WhatsApp Cloud API**: Dispatches intruder photo with breach telemetry, native interactive GPS map pin, and 5-second MP4 video clip in parallel.

---

## 🔌 Backend REST API & WebSocket Reference

### Admin, Biometrics & AI Engine Control
- `GET /api/admin/session` | `POST /api/admin/login` | `POST /api/admin/logout`
- `GET /api/biometrics/models` *(Admin)* | `POST /api/biometrics/train` *(Admin)* | `DELETE /api/biometrics/models/:id` *(Admin)* | `POST /api/biometrics/verify-frame` *(Admin)*
- `GET /api/ai-engine/status` | `POST /api/ai-engine/start` *(Admin)* | `POST /api/ai-engine/stop` *(Admin)*

### Owner & Family Authentication (`/api/*` via `routes/authAndFamily.js`)
- `POST /api/auth/register-owner` | `POST /api/auth/login` | `GET /api/auth/me` | `POST /api/auth/push-token`
- `POST /api/auth/verify-invite` | `POST /api/auth/register-family` | `GET /join/:codeOrId`
- `GET /api/vehicles/my` | `POST /api/vehicles/register`
- `GET /api/family/members` | `POST /api/family/invite` | `DELETE /api/family/invite/:inviteId`
- `PATCH /api/family/member/:accessId` | `DELETE /api/family/member/:accessId` | `GET /api/family/activity`

### Dealer Fleet & Mobile Onboarding
- `GET /api/dealer/fleet` *(Admin)* | `GET /api/dealer/check-unique` *(Admin)* | `POST /api/dealer/register-onboard` *(Admin)*
- `POST /api/dealer/vehicle/:id/command` *(Admin)* | `POST /api/dealer/vehicle/:id/owner-credentials` *(Admin)*
- `GET /api/mobile/qr` | `GET /download-app`

### Security Control, Camera, GPS & Evidence
- `GET /api/health` | `GET /api/security/state`
- `POST /api/security/command` — `ARM`, `DISARM`, `TRUSTED_DRIVER`, `TRIGGER_SIREN`, `STOP_SIREN`
- `POST /api/security/siren` — `{ action: "activate" | "deactivate" | "stop" }`
- `GET /api/gps` | `POST /api/gps` | `GET /api/vehicle/profile` | `POST /api/vehicle/profile` | `GET /api/vehicle/photo/:filename`
- `POST /api/camera/frame` | `GET /api/camera/status` | `GET /api/camera/stream` | `GET /api/camera/latest` | `POST /api/camera/capture`
- `POST /api/incidents` | `POST /api/incidents/video` | `GET /api/incidents` | `GET /api/incidents/:id` | `PATCH /api/incidents/:id/acknowledge`
- `GET /api/evidence/snapshot/:filename` | `GET /api/evidence/download/:filename` | `GET /api/evidence/video/:filename`

### Socket.IO Real-Time Events
- **Server → Client**: `security_state_change`, `alarm_triggered`, `alarm_silenced`, `camera_frame`, `gps_update`, `incident_updated`, `incident_alert`, `activity_logged`, `dealer_fleet_updated`, `vehicle_profile_updated`, `authorized_driver_enrolled`, `authorized_driver_revoked`, `biometric_models_updated`
- **Client → Server**: `owner_command`, `request_camera_frame`, `join_room`, `leave_room`

---

## 📁 Project Directory Structure

```text
Mini_Project/
├── .env / .env.example                     # Camera, GPS, MongoDB, Admin, Telegram & Meta WhatsApp config
├── render.yaml                             # Render Cloud Blueprint deployment configuration
├── ai_engine/
│   ├── main.py                             # YOLOv8 + YuNet + SFace real-time surveillance & MJPEG relay
│   ├── train.py                            # CLI 6-pose biometric training utility
│   ├── detector.py                         # YOLOv8 occupant & driver ROI detector
│   ├── biometric_authenticator.py          # YuNet + SFace 128-D face matcher & temporal hysteresis
│   ├── eye_authenticator.py                # Secondary ocular biometric verifier
│   ├── web_biometric_service.py            # Multi-model SFace JSON-RPC worker spawned by Node backend
│   ├── state_machine.py                    # ARMED / DISARMED / TRUSTED_DRIVER / ALARM logic
│   ├── sound_alarm.py                      # Audible siren alert playback
│   ├── video_recorder.py                   # Rolling pre/post-event 5-second MP4 clip recorder
│   ├── backend_client.py                   # Backend incident uploader + Telegram & Meta WhatsApp dispatcher
│   ├── config.py                           # Unified env loader & AI configuration
│   ├── authorized_faces/                   # Saved .npy face vectors, model index JSON & reference photos
│   └── evidence/                           # Captured intruder JPGs, MP4 video clips & telemetry JSONs
├── backend/
│   ├── server.js                           # Express + Socket.IO API gateway, cloud relay & biometric IPC
│   ├── Dockerfile                          # Container build definition for cloud deployment
│   ├── package.json
│   ├── db/
│   │   ├── models.js                       # Mongoose schemas (User, Vehicle, VehicleAccess, FamilyInvite, ActivityLog, Incident)
│   │   └── store.js                        # MongoDB Atlas + local JSON dual-persistence storage layer
│   ├── routes/
│   │   └── authAndFamily.js                # Owner/Family registration, login, invites & RBAC middleware
│   ├── services/
│   │   └── pushNotifications.js            # Expo Push Notification dispatcher
│   ├── utils/                              # Security helpers
│   └── public/
│       ├── index.html & home-emerald.css   # Responsive public landing page
│       ├── dealer-dashboard.html & platform-dashboard.css # Admin gate, onboarding studio & Web Cockpit
│       ├── web-cockpit.js & app.js         # Camera stream, Leaflet GPS map, biometrics & fleet controller
│       └── vehicle_images/                 # Saved uploaded vehicle photographs
└── VehicleGuardAI_Mobile_New/
    ├── app.json & eas.json                 # Standalone Android APK config (com.vehicleguard.ai) & EAS profiles
    ├── app/                                # Screens: login, register-owner, register-family, index (Home),
    │                                       # map, camera, siren, evidence, family, settings
    ├── components/                         # SecurityModeControl, SirenControlCard, CameraStreamView,
    │                                       # LiveMapEmbed, IntruderAlarmModal
    ├── hooks/                              # useVehicleSecurity & useSocketClient
    └── utils/                              # API client, notifications, audio siren & auth storage
```

---

## ⚙️ Environment Configuration (`.env`)

Use [`.env.example`](.env.example) as a reference to configure your `.env`:

```env
# AI Camera & GPS
VIDEO_SOURCE=0                              # 0 for webcam or IP stream URL (e.g. DroidCam)
VEHICLE_ID=veh_01
SUSTAINED_SECONDS=3.0
SOUND_ENABLED=true
GPS_MODE=DYNAMIC
VEHICLE_LATITUDE=13.044266
VEHICLE_LONGITUDE=74.977950
VEHICLE_LOCATION_NAME=Solapur-Mangalore Highway Corridor, Moodabidri

# Database & Security
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/vehicleguard?retryWrites=true&w=majority
ADMIN_USERNAME=admin
ADMIN_PASSWORD=VehicleGuard@2026
USER_AUTH_SECRET=<64-char-random-secret>
ADMIN_AUTH_SECRET=<64-char-random-secret>

# Instant Telegram Alerts
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=

# Instant Meta WhatsApp Cloud API Alerts (Photo + Map Pin + Video)
WHATSAPP_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_RECIPIENT_PHONES=91XXXXXXXXXX
WHATSAPP_TEMPLATE_NAME=
WHATSAPP_TEMPLATE_LANG=en_US
WHATSAPP_GRAPH_VERSION=v21.0
```

---

## ▶️ Running Locally & Cloud Deployment

### 1. Cloud Deployment (Render + MongoDB Atlas)
- **Live Cloud Service**: `https://vehicleguard-ai-backend.onrender.com`
- Configured via [`render.yaml`](render.yaml) pointing to `backend/`.
- Required Render environment variables: `MONGODB_URI`, `USER_AUTH_SECRET`, `ADMIN_AUTH_SECRET`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`.
- Verify health endpoint: `GET https://vehicleguard-ai-backend.onrender.com/api/health` → returns `"status": "online"` and `"dbMode": "mongodb"`.

### 2. Standalone Android APK Build (EAS Build)
`VehicleGuardAI_Mobile_New/eas.json` targets `"EXPO_PUBLIC_API_URL": "https://vehicleguard-ai-backend.onrender.com"` so the installed APK works independently over Wi-Fi or 4G/5G without needing Expo Go or your PC backend running:
```powershell
cd VehicleGuardAI_Mobile_New
npm install
npx eas-cli build -p android --profile preview
```

### 3. Running Locally on Windows (Development / Live Camera Engine)
- **Start Backend Gateway & Web Platform (Port `5000`)**:
  ```powershell
  cd backend
  npm install
  node server.js
  ```
- **Start AI Vision Surveillance Engine (Camera, Face Recognition & Telegram/WhatsApp Alerts)**:
  ```powershell
  pip install -r ai_engine/requirements.txt
  python -m ai_engine.main
  ```
- **Train Face Biometrics via Terminal (Optional CLI Trainer)**:
  ```powershell
  python -m ai_engine.train
  ```
- **Start Expo Dev Server (Optional Mobile Dev Mode)**:
  ```powershell
  cd VehicleGuardAI_Mobile_New
  npm install
  npx expo start --web -c
  ```
