# VehicleGuard AI - Cloud Deployment & Standalone Android APK Guide

## 1. MongoDB Atlas Setup (Production Database)
1. Create a free cluster on [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user and allow network access (`0.0.0.0/0` for cloud hosting).
3. Copy the connection string:
   `mongodb+srv://<username>:<password>@<cluster>.mongodb.net/vehicleguard?retryWrites=true&w=majority`
4. Notice: `backend/db/store.js` uses **Mongoose** (`backend/db/models.js`) automatically whenever `MONGODB_URI` is configured, and falls back to `backend/data/auth_store.json` locally when `MONGODB_URI` is unset.

---

## 2. Cloud Backend Deployment (Render / Railway / Docker)
A `render.yaml` and `backend/Dockerfile` are included in the repository root.

### Deploy on Render
1. Push the repository to GitHub.
2. Create a new **Blueprint** (or **Web Service**) on Render pointing to `backend/`.
3. Set environment variables:
   - `MONGODB_URI` = your MongoDB Atlas URI
   - `USER_AUTH_SECRET` = strong random 64-char secret
   - `ADMIN_AUTH_SECRET` = strong random 64-char secret
   - `ADMIN_USERNAME` = your dealer/admin username
   - `ADMIN_PASSWORD` = your dealer/admin password
4. Verify live health endpoint:
   `GET https://<your-backend>.onrender.com/api/health` -> should return `"dbMode": "mongodb"`.

---

## 3. Standalone Android APK Build (No Expo Go Required)
The mobile app (`VehicleGuardAI_Mobile_New/`) is configured with package `com.vehicleguard.ai`, custom icon, splash screen, Android permissions (`POST_NOTIFICATIONS`, `ACCESS_FINE_LOCATION`, `WAKE_LOCK`), and `eas.json` APK profiles.

1. Set your deployed HTTPS backend URL in `VehicleGuardAI_Mobile_New/eas.json`:
   ```json
   "production": {
     "android": { "buildType": "apk" },
     "env": {
       "EXPO_PUBLIC_API_URL": "https://<your-backend>.onrender.com"
     }
   }
   ```
2. Log into Expo and build the standalone APK:
   ```powershell
   cd VehicleGuardAI_Mobile_New
   npx eas login
   npx eas build -p android --profile production
   ```
3. Download and install the generated `.apk` on the Owner phone and Family Member phones. No Expo Go or dev QR code is needed, and AsyncStorage keeps sessions active across phone restarts.

---

## 4. Connecting Vehicle Hardware / AI Engine to Cloud Backend
In `.env` on the onboard vehicle unit (laptop / Raspberry Pi + USB ESP32):
```env
BACKEND_URL=https://<your-backend>.onrender.com/api/incidents
VEHICLE_ID=veh_01
```
Then run `python -m ai_engine.main`. Intrusion frames, GPS updates, ARM/DISARM/TRUSTED_DRIVER/SIREN polling (`/api/security/state`), and ESP32 serial relays (`ALARM_ON`, `ALARM_OFF`, `AUTH_OK`) work over HTTPS without depending on your local development computer.
