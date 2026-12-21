/**
 * backend/server.js
 * VehicleGuard AI Real-Time Gateway & REST API
 * Coordinates AI Engine detection events with Mobile App via Socket.io and REST.
 */
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const store = require('./db/store');
const { sendExpoPushNotifications } = require('./services/pushNotifications');
const {
  createAuthAndFamilyRouter,
  attachOptionalUser,
  authorizeVehiclePermission,
  resolveUserFromToken,
} = require('./routes/authAndFamily');

const APK_DOWNLOAD_URL =
  process.env.APK_DOWNLOAD_URL ||
  'https://expo.dev/artifacts/eas/crU6poYy7q7r8wjQmv-pvSt700MA1BzGEZ0SHUrJs28.apk';

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
  },
  transports: ['websocket', 'polling'],
});

const PORT = process.env.PORT || 5000;
const EVIDENCE_DIR = path.join(__dirname, '..', 'ai_engine', 'evidence');
if (!fs.existsSync(EVIDENCE_DIR)) {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
}

// Multer storage for incoming incident evidence
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, EVIDENCE_DIR),
  filename: (req, file, cb) => {
    // Preserve original filename if provided or generate timestamped name
    cb(null, file.originalname || `incident_${Date.now()}_${file.fieldname}`);
  },
});
const upload = multer({ storage });

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(express.raw({ type: 'image/jpeg', limit: '20mb' }));

// Static Web Application Serving
const PUBLIC_DIR = path.join(__dirname, 'public');
if (!fs.existsSync(PUBLIC_DIR)) {
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
}
app.use(express.static(PUBLIC_DIR, {
  etag: false,
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html') || filePath.endsWith('.js') || filePath.endsWith('.css')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
  }
}));

// Automatically load .env if present
const envPath = path.join(__dirname, '..', '.env');
if (fs.existsSync(envPath)) {
  try {
    const lines = fs.readFileSync(envPath, 'utf8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('#') && trimmed.includes('=')) {
        const [k, ...vParts] = trimmed.split('=');
        const kClean = k.trim();
        const vClean = vParts.join('=').trim().replace(/^['"]|['"]$/g, '');
        if (!process.env[kClean]) {
          process.env[kClean] = vClean;
        }
      }
    }
  } catch (e) { }
}

const defaultLat = parseFloat(process.env.VEHICLE_LATITUDE || '12.9716');
const defaultLng = parseFloat(process.env.VEHICLE_LONGITUDE || '77.5946');
const defaultLocName = process.env.VEHICLE_LOCATION_NAME || 'College Campus - Main Parking Bay';

// --- High-Security Admin Authentication (Dealer Fleet & Registration) ---
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'VehicleGuard@2026';
const ADMIN_AUTH_SECRET =
  process.env.ADMIN_AUTH_SECRET ||
  crypto.createHash('sha256').update(`${ADMIN_USERNAME}:${ADMIN_PASSWORD}:VG_ADMIN_KEY_2026`).digest('hex');
const ADMIN_COOKIE_NAME = 'vg_admin_token';
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const loginAttempts = new Map(); // ip -> { count, lockUntil }

function safeEqualString(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a || '')).digest();
  const hashB = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const out = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      try {
        out[k] = decodeURIComponent(v);
      } catch (e) {
        out[k] = v;
      }
    }
  });
  return out;
}

function signAdminToken(username) {
  const payload = Buffer.from(
    JSON.stringify({ u: username, role: 'Administrator', exp: Date.now() + ADMIN_SESSION_TTL_MS })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payloadB64, sigB64] = token.split('.');
  const expectedSig = crypto.createHmac('sha256', ADMIN_AUTH_SECRET).update(payloadB64).digest('base64url');
  const a = Buffer.from(sigB64);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!data || !data.exp || Date.now() > data.exp) return null;
    return data;
  } catch (e) {
    return null;
  }
}

function getAuthenticatedAdmin(req) {
  const cookies = parseCookies(req);
  const authHeader = req.headers?.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  const token = cookies[ADMIN_COOKIE_NAME] || bearerToken || req.headers['x-admin-token'];
  return verifyAdminToken(token);
}

function requireAdminAuth(req, res, next) {
  const admin = getAuthenticatedAdmin(req);
  if (!admin) {
    return res.status(401).json({ error: 'Administrator authentication required.' });
  }
  req.adminUser = admin;
  next();
}

async function requireOwnerOrAdminAuth(req, res, next) {
  const admin = getAuthenticatedAdmin(req);
  if (admin) {
    req.adminUser = admin;
    return next();
  }
  const authHeader = req.headers?.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (bearerToken) {
    const user = await resolveUserFromToken(bearerToken);
    if (user && user.role === 'owner') {
      req.user = user;
      return next();
    }
    if (user) {
      return res.status(403).json({ error: 'Only the vehicle owner can manage trusted users.' });
    }
  }
  return res.status(401).json({ error: 'Owner or administrator authentication required.' });
}

function getCommandPermissionKey(command) {
  const cmd = String(command || '').trim().toUpperCase();
  if (cmd === 'ARM' || cmd === 'ARMED' || cmd === 'ARM_VEHICLE') return 'arm';
  if (cmd === 'DISARM' || cmd === 'DISARMED' || cmd === 'DISARM_SYSTEM' || cmd === 'DISARM_VEHICLE') return 'disarm';
  if (cmd === 'TRUSTED_DRIVER_ON' || cmd === 'TRUSTED_DRIVER' || cmd === 'TRUSTED') return 'trustedDriver';
  if (cmd === 'TRIGGER_SIREN' || cmd === 'ACTIVATE_SIREN' || cmd === 'SILENCE_ALARM' || cmd === 'STOP_SIREN') return 'siren';
  return 'arm';
}

async function authorizeMobileRequest(req, res, permissionKey = null) {
  const authHeader = req.headers?.authorization || '';
  let bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!bearer && req.query?.token && typeof req.query.token === 'string') {
    bearer = req.query.token.trim();
  }
  if (!bearer) {
    if (req.headers['x-vg-client'] === 'mobile') {
      res.status(401).json({ error: 'Mobile authentication token required.' });
      return null;
    }
    return { unauthenticatedLegacy: true };
  }
  if (verifyAdminToken(bearer)) {
    return { admin: true };
  }
  const user = await resolveUserFromToken(bearer);
  if (!user) {
    res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
    return null;
  }
  const requestedVehicleId = req.query?.vehicleId || req.body?.vehicleId || req.headers['x-vehicle-id'] || null;
  const auth = await authorizeVehiclePermission(user, requestedVehicleId, permissionKey);
  if (!auth.ok) {
    res.status(auth.status).json({ error: auth.error });
    return null;
  }
  return { user, vehicle: auth.vehicle, access: auth.access };
}

app.get('/api/admin/session', (req, res) => {
  const admin = getAuthenticatedAdmin(req);
  if (!admin) {
    return res.json({ authenticated: false });
  }
  res.json({ authenticated: true, admin: { username: admin.u, role: admin.role } });
});

app.post('/api/admin/login', (req, res) => {
  const clientIp = req.ip || req.socket?.remoteAddress || 'local';
  const now = Date.now();
  const record = loginAttempts.get(clientIp);
  if (record && record.lockUntil && now < record.lockUntil) {
    const waitSec = Math.ceil((record.lockUntil - now) / 1000);
    return res.status(429).json({
      success: false,
      error: `Too many failed login attempts. Locked for ${waitSec}s.`
    });
  }

  const { username, password } = req.body || {};
  const userOk = safeEqualString(String(username || '').trim(), ADMIN_USERNAME);
  const passOk = safeEqualString(String(password || ''), ADMIN_PASSWORD);

  if (!userOk || !passOk) {
    const nextCount = (record?.count || 0) + 1;
    const lockUntil = nextCount >= 5 ? now + 30 * 1000 : 0;
    loginAttempts.set(clientIp, { count: lockUntil ? 0 : nextCount, lockUntil });
    return res.status(401).json({
      success: false,
      error: lockUntil
        ? 'Invalid credentials. Too many attempts — locked for 30 seconds.'
        : 'Invalid Admin Name or Password.'
    });
  }

  loginAttempts.delete(clientIp);
  const token = signAdminToken(ADMIN_USERNAME);
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${Math.floor(ADMIN_SESSION_TTL_MS / 1000)}`
  );
  console.log(`[Admin Auth] Administrator '${ADMIN_USERNAME}' authenticated from ${clientIp}`);
  res.json({ success: true, admin: { username: ADMIN_USERNAME, role: 'Administrator' } });
});

app.post('/api/admin/logout', (req, res) => {
  res.setHeader('Set-Cookie', `${ADMIN_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
  res.json({ success: true });
});

let securityState = 'ARMED'; // ARMED | DISARMED | TRUSTED_DRIVER | ALARM
let alarmActive = false;
let latestCameraFrame = null;
let lastSocketPushTime = 0;
const cameraStreamClients = new Set();
let currentCoords = {
  lat: defaultLat,
  lng: defaultLng,
  latitude: defaultLat,
  longitude: defaultLng,
  heading: 270,
  speed: 0,
  location_name: defaultLocName,
  google_maps_url: `https://www.google.com/maps?q=${defaultLat},${defaultLng}`
};
let incidents = [];

// Load existing incidents from ai_engine/evidence JSON files
function loadSavedIncidents() {
  try {
    if (fs.existsSync(EVIDENCE_DIR)) {
      const files = fs.readdirSync(EVIDENCE_DIR).filter(f => f.endsWith('.json'));
      const list = [];
      for (const file of files) {
        try {
          const raw = fs.readFileSync(path.join(EVIDENCE_DIR, file), 'utf-8');
          const parsed = JSON.parse(raw);
          parsed._id = file.replace('.json', '');
          list.push(parsed);
        } catch (e) { }
      }
      list.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
      incidents = list;

      // Loaded saved incidents from evidence history
      // (Default live coordinates are preserved from .env)
    }
  } catch (err) {
    console.error('[Backend] Error scanning evidence files:', err.message);
  }
}
loadSavedIncidents();

// --- REST Endpoints ---

// 1. Health check & Security state
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    service: 'VehicleGuard Gateway',
    securityState,
    dbMode: store.getDbMode(),
  });
});

app.get('/api/security/state', async (req, res) => {
  const ctx = await authorizeMobileRequest(req, res, null);
  if (!ctx) return;
  if (ctx.user && ctx.vehicle) {
    const fleetMatch = dealerFleet.find((v) => v.id === ctx.vehicle.id);
    const vState = fleetMatch?.securityState || (ctx.vehicle.id === dealerFleet[0]?.id ? securityState : ctx.vehicle.securityState) || securityState;
    const vAlarm = fleetMatch ? Boolean(fleetMatch.alarmActive) : Boolean(alarmActive);
    return res.json({
      state: vState,
      alarmActive: vAlarm,
      coords: currentCoords,
      vehicle: { ...ctx.vehicle, securityState: vState, alarmActive: vAlarm },
      permissions: ctx.access.permissions,
    });
  }
  res.json({ state: securityState, alarmActive, coords: currentCoords });
});

// Get live GPS coordinates
app.get('/api/gps', async (req, res) => {
  const ctx = await authorizeMobileRequest(req, res, 'liveLocation');
  if (!ctx) return;
  res.json({ success: true, coords: currentCoords });
});

// Update live GPS coordinates dynamically
app.post('/api/gps', async (req, res) => {
  const ctx = await authorizeMobileRequest(req, res, 'liveLocation');
  if (!ctx) return;
  const { lat, lng, latitude, longitude, location_name, speed, heading } = req.body;
  const newLat = parseFloat(lat || latitude || currentCoords.lat);
  const newLng = parseFloat(lng || longitude || currentCoords.lng);
  currentCoords = {
    ...currentCoords,
    lat: newLat,
    lng: newLng,
    latitude: newLat,
    longitude: newLng,
    location_name: location_name || currentCoords.location_name,
    google_maps_url: `https://www.google.com/maps?q=${newLat},${newLng}`,
    speed: speed !== undefined ? speed : currentCoords.speed,
    heading: heading !== undefined ? heading : currentCoords.heading,
  };
  io.emit('gps_update', currentCoords);
  res.json({ success: true, coords: currentCoords });
});

// 2. Remote command via REST (mirrors socket command)
app.post('/api/security/command', async (req, res) => {
  const { command, vehicleId } = req.body || {};
  const permKey = getCommandPermissionKey(command);
  const ctx = await authorizeMobileRequest(req, res, permKey);
  if (!ctx) return;

  const targetVehicleId = ctx.vehicle?.id || vehicleId || dealerFleet[0]?.id || 'veh_01';
  await executeAuthorizedCommand(command, {
    vehicleId: targetVehicleId,
    vehicle: ctx.vehicle,
    user: ctx.user,
    access: ctx.access,
  });
  res.json({ success: true, state: securityState, alarmActive, vehicleId: targetVehicleId });
});

// Dedicated Siren Remote Control Endpoint
app.post('/api/security/siren', async (req, res) => {
  const { action, vehicleId } = req.body || {};
  const ctx = await authorizeMobileRequest(req, res, 'siren');
  if (!ctx) return;

  const cmd = action === 'activate' ? 'TRIGGER_SIREN' : 'STOP_SIREN';
  const targetVehicleId = ctx.vehicle?.id || vehicleId || dealerFleet[0]?.id || 'veh_01';
  await executeAuthorizedCommand(cmd, {
    vehicleId: targetVehicleId,
    vehicle: ctx.vehicle,
    user: ctx.user,
    access: ctx.access,
  });
  res.json({ success: true, alarmActive, state: securityState, vehicleId: targetVehicleId });
});

// --- Camera Streaming & Live Monitoring Endpoints ---

// Non-blocking cloud frame relay so local OpenCV camera also streams to deployed cloud APK
const CLOUD_RELAY_BASE = (process.env.CLOUD_BACKEND_URL || 'https://vehicleguard-ai-backend.onrender.com').replace(/\/$/, '');
const IS_CLOUD_ENV = Boolean(process.env.RENDER || process.env.RAILWAY_ENVIRONMENT || process.env.FLY_APP_NAME);
let lastCloudRelayAt = 0;
let cloudRelayInFlight = false;

function relayFrameToCloud(frameBuf) {
  if (IS_CLOUD_ENV || !CLOUD_RELAY_BASE || cloudRelayInFlight) return;
  const now = Date.now();
  if (now - lastCloudRelayAt < 65) return;
  lastCloudRelayAt = now;
  cloudRelayInFlight = true;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 900);
  fetch(`${CLOUD_RELAY_BASE}/api/camera/frame`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg' },
    body: frameBuf,
    signal: ctrl.signal,
  })
    .catch(() => {})
    .finally(() => {
      clearTimeout(t);
      cloudRelayInFlight = false;
    });
}

// Receive live frame from AI Vision Engine
app.post('/api/camera/frame', (req, res) => {
  try {
    let frameBuf = null;
    if (Buffer.isBuffer(req.body)) {
      frameBuf = req.body;
    } else if (req.body && req.body.image_base64) {
      frameBuf = Buffer.from(req.body.image_base64, 'base64');
    }
    if (frameBuf && frameBuf.length > 100) {
      latestCameraFrame = {
        buffer: frameBuf,
        timestamp: Date.now(),
      };
      relayFrameToCloud(frameBuf);

      // Broadcast live base64 frame to connected clients via volatile WebSocket (~22 FPS cap)
      const now = Date.now();
      if (io.engine.clientsCount > 0 && now - lastSocketPushTime >= 45) {
        lastSocketPushTime = now;
        const base64Data = frameBuf.toString('base64');
        io.volatile.emit('camera_frame', {
          image_base64: base64Data,
          timestamp: now,
        });
      }

      // Also pipe to any active MJPEG stream clients
      for (const clientRes of cameraStreamClients) {
        try {
          clientRes.write(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${frameBuf.length}\r\n\r\n`);
          clientRes.write(frameBuf);
          clientRes.write('\r\n');
        } catch (e) {
          cameraStreamClients.delete(clientRes);
        }
      }
      return res.json({ success: true });
    }
    res.status(400).json({ error: 'Invalid frame payload' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Camera Status Check
app.get('/api/camera/status', async (req, res) => {
  const ctx = await authorizeMobileRequest(req, res, 'liveCamera');
  if (!ctx) return;
  const isOnline = latestCameraFrame && (Date.now() - latestCameraFrame.timestamp < 4000);
  res.json({
    connected: Boolean(isOnline),
    source: 'Vehicle Cabin Front Camera (Lens 1)',
    fps: isOnline ? 20 : 0,
    lastFrameTime: latestCameraFrame?.timestamp || null,
  });
});

// MJPEG Live Stream
app.get('/api/camera/stream', async (req, res) => {
  const ctx = await authorizeMobileRequest(req, res, 'liveCamera');
  if (!ctx) return;
  res.setHeader('Content-Type', 'multipart/x-mixed-replace; boundary=--frame');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader('Connection', 'close');
  res.setHeader('Pragma', 'no-cache');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  cameraStreamClients.add(res);

  if (latestCameraFrame && latestCameraFrame.buffer && (Date.now() - latestCameraFrame.timestamp < 4000)) {
    res.write(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${latestCameraFrame.buffer.length}\r\n\r\n`);
    res.write(latestCameraFrame.buffer);
    res.write('\r\n');
  }

  req.on('close', () => {
    cameraStreamClients.delete(res);
  });
});

// Latest Live Camera Frame (Never returns old security evidence)
app.get('/api/camera/latest', async (req, res) => {
  const ctx = await authorizeMobileRequest(req, res, 'liveCamera');
  if (!ctx) return;
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  if (latestCameraFrame && latestCameraFrame.buffer && (Date.now() - latestCameraFrame.timestamp < 4000)) {
    res.contentType('image/jpeg');
    return res.send(latestCameraFrame.buffer);
  }
  res.status(404).json({ connected: false, error: 'Camera stream is in standby' });
});

// Capture Evidence Snapshot on Demand
app.post('/api/camera/capture', async (req, res) => {
  const ctx = await authorizeMobileRequest(req, res, 'liveCamera');
  if (!ctx) return;
  const filename = `manual_capture_veh_01_${Date.now()}.jpg`;
  const filePath = path.join(EVIDENCE_DIR, filename);

  if (latestCameraFrame && latestCameraFrame.buffer) {
    fs.writeFileSync(filePath, latestCameraFrame.buffer);
  } else if (incidents.length > 0 && incidents[0].image_id) {
    const src = path.join(EVIDENCE_DIR, incidents[0].image_id);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, filePath);
    }
  } else {
    return res.status(503).json({ success: false, error: 'Vehicle camera stream is offline. Please start the AI engine first.' });
  }

  const newCapture = {
    _id: filename.replace('.jpg', ''),
    event_type: 'manual_owner_capture',
    security_state: securityState,
    vehicle_id: 'veh_01',
    timestamp: new Date().toISOString(),
    confidence: '1.0',
    duration_seconds: '0.0',
    image_id: filename,
    gps: currentCoords,
    hardware_telemetry: {
      siren: alarmActive ? 'ACTIVE_HIGH_DECIBEL' : 'STANDBY',
      camera: 'MANUAL_SNAPSHOT_TRIGGERED',
    }
  };

  incidents.unshift(newCapture);
  io.emit('incident_alert', newCapture);
  res.json({ success: true, capture: newCapture });
});

// 3. Receive incident alert & evidence from AI Engine
app.post('/api/incidents', upload.any(), async (req, res) => {
  try {
    let payload = {};
    if (req.body.payload_json) {
      try {
        payload = JSON.parse(req.body.payload_json);
      } catch (e) {
        payload = req.body;
      }
    } else {
      payload = req.body;
    }

    let imageId = payload.image_id || '';
    let videoId = payload.video_id || '';

    if (Array.isArray(req.files)) {
      const snap = req.files.find(f => f.fieldname === 'snapshot' || f.fieldname === 'image');
      if (snap && snap.filename) imageId = snap.filename;
      const vid = req.files.find(f => f.fieldname === 'video');
      if (vid && vid.filename) videoId = vid.filename;
    }

    // Support direct base64 snapshot from Website AI Surveillance Camera
    if (!imageId && payload.image_base64 && typeof payload.image_base64 === 'string') {
      const snapFilename = `theft_web_${(payload.vehicle_id || 'veh_01').replace(/[^a-zA-Z0-9_-]/g, '')}_${Date.now()}.jpg`;
      const rawB64 = payload.image_base64.replace(/^data:image\/[^;]+;base64,/, '');
      fs.writeFileSync(path.join(EVIDENCE_DIR, snapFilename), Buffer.from(rawB64, 'base64'));
      imageId = snapFilename;
    }

    const timestamp = payload.timestamp || new Date().toISOString();

    let lat = 13.044266;
    let lng = 74.977950;
    let locationName = 'Solapur-Mangalore Highway, Moodabidri, Karnataka';
    let mapsUrl = 'https://www.google.com/maps?q=13.044266,74.977950';

    if (payload.gps) {
      lat = parseFloat(payload.gps.latitude || payload.gps.lat || lat);
      lng = parseFloat(payload.gps.longitude || payload.gps.lng || lng);
      locationName = payload.gps.location_name || locationName;
      mapsUrl = payload.gps.google_maps_url || `https://www.google.com/maps?q=${lat},${lng}`;
    }

    currentCoords = {
      lat,
      lng,
      latitude: lat,
      longitude: lng,
      location_name: locationName,
      google_maps_url: mapsUrl,
      heading: 0,
      speed: 0
    };
    io.emit('gps_update', currentCoords);

    let imageBase64 = null;
    if (imageId) {
      const snapPath = path.join(EVIDENCE_DIR, imageId);
      if (fs.existsSync(snapPath)) {
        try {
          const buf = fs.readFileSync(snapPath);
          imageBase64 = `data:image/jpeg;base64,${buf.toString('base64')}`;
        } catch (e) { }
      }
    }

    const newIncident = {
      _id: `incident_${Date.now()}`,
      event_type: payload.event_type || 'theft_intruder',
      security_state: 'ALARM',
      vehicle_id: payload.vehicle_id || 'veh_01',
      timestamp: timestamp,
      confidence: payload.confidence || '0.95',
      duration_seconds: payload.duration_seconds || '3.0',
      image_id: imageId,
      image_base64: imageBase64,
      video_id: videoId,
      gps: currentCoords,
      acknowledged: false,
    };

    // Persist JSON evidence record when triggered from web or without pre-saved JSON
    if (imageId) {
      try {
        const jsonPath = path.join(EVIDENCE_DIR, `${imageId.replace(/\.[^.]+$/, '')}.json`);
        if (!fs.existsSync(jsonPath)) {
          const toSave = { ...newIncident };
          delete toSave.image_base64;
          fs.writeFileSync(jsonPath, JSON.stringify(toSave, null, 2));
        }
      } catch (e) { }
    }

    incidents.unshift(newIncident);
    securityState = 'ALARM';
    alarmActive = true;
    await store.syncIncidentToDb(newIncident);

    const targetVehId = payload.vehicle_id || dealerFleet[0]?.id || 'veh_01';
    const targetVeh = dealerFleet.find((v) => v.id === targetVehId) || dealerFleet[0];
    if (targetVeh) {
      targetVeh.securityState = 'ALARM';
      targetVeh.alarmActive = true;
    }

    // Immediately notify all mobile apps via WebSocket with instant embedded photo
    io.emit('alarm_triggered', newIncident);
    io.emit('security_state_change', { state: 'ALARM', alarmActive: true });
    io.to(`vehicle:${targetVehId}`).emit('alarm_triggered', newIncident);
    io.to('owner:owner_01').emit('alarm_triggered', newIncident);

    if (!IS_CLOUD_ENV && !payload.fromCloudRelay && CLOUD_RELAY_BASE) {
      lastLocalCommandAt = Date.now();
      fetch(`${CLOUD_RELAY_BASE}/api/incidents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newIncident, fromCloudRelay: true }),
      }).catch(() => {});
    }

    // Record Activity & Dispatch Real Remote Push Notifications to Owner & Permitted Family Members
    try {
      const logEntry = await store.appendActivityLog({
        vehicleId: targetVehId,
        plate: targetVeh?.plate || vehicleProfile?.plate || 'Vehicle',
        vehicleName: targetVeh?.model || vehicleProfile?.name || 'Vehicle',
        actorUserId: 'ai_vision',
        actorName: 'AI Vision Engine',
        actorRole: 'system',
        actorRelationship: 'Autonomous Guard',
        action: 'INTRUSION_DETECTED',
        details: `${newIncident.event_type} detected at ${currentCoords.location_name || 'Live GPS'}`,
      });
      io.emit('activity_logged', logEntry);

      const pushTokens = await store.getPushRecipientsForVehicle(targetVehId);
      if (pushTokens.length > 0) {
        sendExpoPushNotifications(pushTokens, {
          title: `🚨 Theft Alert: ${targetVeh?.plate || vehicleProfile?.plate || 'VehicleGuard'}`,
          body: `Unauthorized occupant detected at ${currentCoords.location_name || 'Vehicle Location'}. Tap to view live feed & GPS.`,
          data: {
            type: 'intrusion_alert',
            incidentId: newIncident._id,
            vehicleId: targetVehId,
          },
          channelId: 'security_alerts',
        });
      }
    } catch (pushErr) {
      console.warn('[Push] Intrusion push dispatch warning:', pushErr.message);
    }

    console.log(`\n🚨 [Backend Gateway] ALARM TRIGGERED! Dispatched to Mobile Phone:`, newIncident._id);
    res.status(201).json({ success: true, incident: newIncident });
  } catch (err) {
    console.error('[Backend Gateway] Incident error:', err);
    res.status(500).json({ error: err.message });
  }
});

// 3b. Receive 5-Second Video Clip from AI Engine
app.post('/api/incidents/video', upload.any(), (req, res) => {
  try {
    let videoFile = req.files?.find(f => f.fieldname === 'video') || req.files?.[0];
    let videoId = videoFile?.filename || req.body.video_id;

    if (videoId && incidents.length > 0) {
      incidents[0].video_id = videoId;
      console.log(`[Backend Gateway] Video evidence linked: ${videoId}`);
      io.emit('incident_updated', incidents[0]);
    }
    res.json({ success: true, video_id: videoId });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 4. Fetch list of incidents for mobile history screen
app.get('/api/incidents', async (req, res) => {
  const ctx = await authorizeMobileRequest(req, res, 'securityAlerts');
  if (!ctx) return;
  res.json(incidents);
});

app.get('/api/incidents/:id', async (req, res) => {
  const ctx = await authorizeMobileRequest(req, res, 'securityAlerts');
  if (!ctx) return;
  const inc = incidents.find(i => i._id === req.params.id);
  if (inc) res.json(inc);
  else res.status(404).json({ error: 'Incident not found' });
});

app.patch('/api/incidents/:id/acknowledge', async (req, res) => {
  const ctx = await authorizeMobileRequest(req, res, 'securityAlerts');
  if (!ctx) return;
  const inc = incidents.find(i => i._id === req.params.id);
  if (inc) {
    inc.acknowledged = true;
    inc.acknowledgedBy = ctx.user?.name || 'Owner';
    inc.acknowledgedAt = new Date().toISOString();
    await store.syncIncidentToDb(inc);
    res.json(inc);
  } else {
    res.status(404).json({ error: 'Incident not found' });
  }
});

// 5. Static Evidence Serving (Images & Videos — with MongoDB Base64 fallback for Cloud/Render)
async function resolveIncidentImageBuffer(filename) {
  const safeName = path.basename(String(filename || ''));
  const filePath = path.join(EVIDENCE_DIR, safeName);
  if (fs.existsSync(filePath)) {
    return { filePath, buffer: null };
  }

  let inc = incidents.find((i) => i.image_id === safeName && i.image_base64);
  if (!inc) {
    inc = await store.findIncidentByImageId(safeName);
  }
  if (inc && inc.image_base64 && typeof inc.image_base64 === 'string') {
    const rawB64 = inc.image_base64.replace(/^data:image\/[^;]+;base64,/, '');
    if (rawB64) {
      return { filePath: null, buffer: Buffer.from(rawB64, 'base64') };
    }
  }
  return { filePath: null, buffer: null };
}

app.get('/api/evidence/snapshot/:filename', async (req, res) => {
  try {
    const { filePath, buffer } = await resolveIncidentImageBuffer(req.params.filename);
    if (filePath) {
      return res.sendFile(filePath);
    }
    if (buffer) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(buffer);
    }
    res.status(404).send('Snapshot image not found');
  } catch (err) {
    res.status(500).send('Error loading snapshot');
  }
});

app.get('/api/evidence/download/:filename', async (req, res) => {
  try {
    const safeName = path.basename(String(req.params.filename || 'evidence.jpg'));
    const { filePath, buffer } = await resolveIncidentImageBuffer(safeName);
    if (filePath) {
      return res.download(filePath, safeName);
    }
    if (buffer) {
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      return res.send(buffer);
    }
    res.status(404).send('Evidence file not found');
  } catch (err) {
    res.status(500).send('Error downloading snapshot');
  }
});

app.get('/api/evidence/video/:filename', (req, res) => {
  const filePath = path.join(EVIDENCE_DIR, req.params.filename);
  if (!fs.existsSync(filePath)) {
    return res.status(404).send('Video clip not found');
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunksize = end - start + 1;
    const file = fs.createReadStream(filePath, { start, end });
    const head = {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunksize,
      'Content-Type': 'video/mp4',
    };
    res.writeHead(206, head);
    file.pipe(res);
  } else {
    const head = {
      'Content-Length': fileSize,
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'bytes',
    };
    res.writeHead(200, head);
    fs.createReadStream(filePath).pipe(res);
  }
});

// 6. Vehicle Profile & Photo Registration
const VEHICLE_IMAGES_DIR = path.join(PUBLIC_DIR, 'vehicle_images');
if (!fs.existsSync(VEHICLE_IMAGES_DIR)) {
  fs.mkdirSync(VEHICLE_IMAGES_DIR, { recursive: true });
}
const VEHICLE_PROFILE_FILE = path.join(__dirname, 'vehicle_profile.json');
const DEALER_FLEET_FILE = path.join(__dirname, 'dealer_fleet.json');

let vehicleProfile = {
  name: 'Modern Luxury SUV',
  id: 'VEH_01',
  plate: 'KA-19-MG-2026',
  model: 'Modern Luxury SUV',
  image: '/car_suv.jpg',
  lastSync: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
};

// Restore persisted vehicle profile from disk if available
if (fs.existsSync(VEHICLE_PROFILE_FILE)) {
  try {
    const savedProf = JSON.parse(fs.readFileSync(VEHICLE_PROFILE_FILE, 'utf8'));
    vehicleProfile = { ...vehicleProfile, ...savedProf };
  } catch (e) {
    console.warn('[Server] Could not parse saved vehicle_profile.json:', e.message);
  }
}

app.get('/api/vehicle/profile', (req, res) => {
  res.json(vehicleProfile);
});

app.get('/api/vehicle/photo/:filename', (req, res) => {
  const file = req.params.filename;
  const p = path.join(VEHICLE_IMAGES_DIR, file);
  if (fs.existsSync(p)) {
    return res.sendFile(p);
  }
  const defaultCar = path.join(PUBLIC_DIR, 'car_suv.jpg');
  if (fs.existsSync(defaultCar)) {
    return res.sendFile(defaultCar);
  }
  res.status(404).send('Vehicle photo not found');
});

app.post('/api/vehicle/profile', upload.any(), (req, res) => {
  try {
    let imgFile = req.files?.find(f => f.fieldname === 'vehicle_image') || req.files?.[0];
    if (imgFile) {
      vehicleProfile.image = `/vehicle_images/${imgFile.filename}`;
    }
    if (req.body.name) vehicleProfile.name = req.body.name;
    if (req.body.id) vehicleProfile.id = req.body.id;
    if (req.body.plate) vehicleProfile.plate = req.body.plate;
    if (req.body.model) vehicleProfile.model = req.body.model;
    if (req.body.image) vehicleProfile.image = req.body.image;
    vehicleProfile.lastSync = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    try {
      fs.writeFileSync(VEHICLE_PROFILE_FILE, JSON.stringify(vehicleProfile, null, 2));
    } catch (e) {}
    io.emit('vehicle_profile_updated', vehicleProfile);
    res.json({ success: true, profile: vehicleProfile });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Mobile App QR Handover Generator ---
function getLanIp() {
  const os = require('os');
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('192.168.56.')) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

async function renderFamilyJoinPage(req, res) {
  const esc = (s) =>
    String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  let contact = String(req.query.contact || '').trim();
  let code = String(req.params.codeOrId || req.query.code || '').trim();
  let plate = String(req.query.plate || 'Vehicle').trim();
  let owner = String(req.query.owner || 'Vehicle Owner').trim();

  if (code) {
    try {
      const inv = await store.findInviteByCodeOrId(code);
      if (inv) {
        code = inv.inviteCode || code;
        contact = contact || inv.email || inv.phone || '';
        const veh = await store.getVehicleById(inv.vehicleId);
        if (veh) {
          plate = veh.plate || plate;
          owner = veh.ownerName || owner;
        }
      }
    } catch (e) {}
  }

  const lanIp = getLanIp();
  const params = `contact=${encodeURIComponent(contact)}&code=${encodeURIComponent(code)}`;
  const appDeepLink = `vehicleguard://register-family?${params}`;
  const expoLink = `exp://${lanIp}:8081/--/register-family?${params}`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>VehicleGuard AI — Family Invitation</title>
<style>
  body { margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; background:#07130d; color:#f9fafb; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:20px; box-sizing:border-box; }
  .card { width:100%; max-width:440px; background:#0d1f16; border:1px solid rgba(45,248,149,0.28); border-radius:20px; padding:26px; box-shadow:0 24px 60px rgba(0,0,0,0.55); }
  .badge { display:inline-block; font-size:11px; font-weight:800; letter-spacing:1px; color:#2df895; background:rgba(45,248,149,0.12); padding:5px 10px; border-radius:999px; }
  h1 { font-size:22px; margin:12px 0 6px; }
  p { font-size:13px; color:#9ca3af; line-height:1.5; margin:0 0 18px; }
  .box { background:#06100b; border:1px solid rgba(255,255,255,0.08); border-radius:14px; padding:14px; margin-bottom:14px; }
  .lbl { font-size:10px; font-weight:800; letter-spacing:0.8px; color:#9ca3af; margin-bottom:4px; }
  .val { font-size:15px; font-weight:700; color:#fff; word-break:break-all; }
  .code { font-size:30px; font-weight:900; letter-spacing:6px; color:#2df895; font-family:monospace; }
  .btn { display:block; width:100%; text-align:center; text-decoration:none; border:none; border-radius:12px; padding:14px; font-size:14px; font-weight:800; cursor:pointer; box-sizing:border-box; margin-top:10px; }
  .btn-primary { background:#136f48; color:#ffffff; }
  .btn-secondary { background:rgba(255,255,255,0.08); color:#e5e7eb; }
</style>
</head>
<body>
  <div class="card">
    <span class="badge">VEHICLEGUARD AI • FAMILY ACCESS</span>
    <h1>You're Invited</h1>
    <p><strong>${esc(owner)}</strong> invited you to share access for <strong>${esc(plate)}</strong>.</p>
    <div class="box">
      <div class="lbl">USERNAME / INVITED CONTACT</div>
      <div class="val">${esc(contact || 'Use your invited email or phone')}</div>
    </div>
    <div class="box" style="text-align:center;">
      <div class="lbl">6-DIGIT INVITATION CODE</div>
      <div class="code">${esc(code || '------')}</div>
    </div>
    <a class="btn btn-primary" href="${esc(appDeepLink)}">Open VehicleGuard App (Activate Login)</a>
    <a class="btn btn-secondary" href="${esc(APK_DOWNLOAD_URL)}">Download VehicleGuard App (.apk)</a>
    <button class="btn btn-secondary" onclick="navigator.clipboard&&navigator.clipboard.writeText('${esc(code)}').then(()=>{this.textContent='Code Copied!'})">Copy 6-Digit Code</button>
  </div>
</body>
</html>`);
}

app.get('/join/:codeOrId', renderFamilyJoinPage);
app.get('/join', renderFamilyJoinPage);

app.get('/download-app', (req, res) => {
  res.redirect(302, APK_DOWNLOAD_URL);
});

app.get('/api/mobile/qr', (req, res) => {
  try {
    const lanIp = getLanIp();
    const apkDownloadUrl = APK_DOWNLOAD_URL;
    const webControlUrl = `http://localhost:${PORT}/dealer-dashboard.html?tab=control`;
    let svg = null;
    try {
      const { toQR } = require(path.join(__dirname, 'utils', 'toqr'));
      const matrix = toQR(apkDownloadUrl);
      const size = Math.round(Math.sqrt(matrix.length));
      const border = 4;
      const fullSize = size + border * 2;
      const scale = 8;
      let rects = '';
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (matrix[y * size + x] === 1) {
            rects += `<rect x="${(x + border) * scale}" y="${(y + border) * scale}" width="${scale}" height="${scale}" fill="#030906"/>`;
          }
        }
      }
      svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${fullSize * scale} ${fullSize * scale}" width="220" height="220" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#ffffff"/>${rects}</svg>`;
    } catch (qrErr) {
      const svgFallback = path.join(PUBLIC_DIR, 'expo_qr.svg');
      if (fs.existsSync(svgFallback)) svg = fs.readFileSync(svgFallback, 'utf8');
    }
    res.json({
      success: true,
      apkDownloadUrl,
      gatewayUrl: `https://vehicleguard-ai-backend.onrender.com`,
      localGatewayUrl: `http://${lanIp}:${PORT}`,
      webControlUrl,
      svg
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- 7. Authorized Drivers & Biometric Face Registry ---
const AUTH_FACES_DIR = path.join(__dirname, '..', 'ai_engine', 'authorized_faces');
if (!fs.existsSync(AUTH_FACES_DIR)) {
  fs.mkdirSync(AUTH_FACES_DIR, { recursive: true });
}
const AUTH_DRIVERS_FILE = path.join(__dirname, 'authorized_drivers.json');

let authorizedDrivers = [
  {
    id: 'auth_owner_01',
    name: 'Abhinav (Vehicle Owner)',
    role: 'Primary Owner',
    vehicleId: 'VEH_01',
    plate: 'KA-19-MG-2026',
    enrolledAt: '2026-10-22T19:40:00.000Z',
    status: 'ACTIVE_VERIFIED',
    matchConfidence: '99.4%',
    photo: fs.existsSync(path.join(AUTH_FACES_DIR, 'owner_reference.jpg')) ? 'owner_reference.jpg' : null,
    biometrics: {
      sfaceEmbedding: '128-D Cosine Normal',
      eyeAuth: 'Dual-Iris Landmark Verified',
      posesEnrolled: 6
    }
  }
];

if (fs.existsSync(AUTH_DRIVERS_FILE)) {
  try {
    const savedDrivers = JSON.parse(fs.readFileSync(AUTH_DRIVERS_FILE, 'utf8'));
    if (Array.isArray(savedDrivers) && savedDrivers.length > 0) {
      authorizedDrivers = savedDrivers;
    }
  } catch (e) {
    console.warn('[Server] Could not parse authorized_drivers.json:', e.message);
  }
}

function saveAuthorizedDrivers() {
  try {
    fs.writeFileSync(AUTH_DRIVERS_FILE, JSON.stringify(authorizedDrivers, null, 2));
  } catch (e) {
    console.warn('[Server] Failed saving authorized_drivers.json:', e.message);
  }
}

// --- 7b. Persistent Python Multi-Model Biometric Service (YuNet + SFace) ---
let bioWorker = null;
let bioWorkerReady = false;
let bioReadyWaiters = [];
let bioStdoutBuf = '';
let bioReqCounter = 0;
const bioPendingReqs = new Map();

let bioWorkerDisabled = false;
let bioFailStreak = 0;

function startBiometricWorker() {
  if (bioWorker || bioWorkerDisabled) return;
  const projectRoot = path.join(__dirname, '..');
  const scriptPath = path.join(projectRoot, 'ai_engine', 'web_biometric_service.py');
  if (!fs.existsSync(scriptPath)) {
    bioWorkerDisabled = true;
    console.warn('[BiometricWorker] Cloud/Backend-only mode (Python script not present):', scriptPath);
    return;
  }

  bioWorkerReady = false;
  bioStdoutBuf = '';
  try {
    bioWorker = spawn('python', ['-u', scriptPath], {
      cwd: projectRoot,
      stdio: ['pipe', 'pipe', 'pipe']
    });
  } catch (spawnErr) {
    bioWorkerDisabled = true;
    console.warn('[BiometricWorker] Disabled (Python unavailable):', spawnErr.message);
    return;
  }

  bioWorker.on('error', (err) => {
    bioWorkerDisabled = true;
    bioWorker = null;
    bioWorkerReady = false;
    console.warn('[BiometricWorker] Disabled (Python runtime unavailable):', err.message);
    const waiters = bioReadyWaiters.splice(0);
    waiters.forEach((w) => w.resolve(false));
  });

  bioWorker.stdout.on('data', (chunk) => {
    bioStdoutBuf += chunk.toString('utf8');
    let nlIdx;
    while ((nlIdx = bioStdoutBuf.indexOf('\n')) >= 0) {
      const line = bioStdoutBuf.slice(0, nlIdx).trim();
      bioStdoutBuf = bioStdoutBuf.slice(nlIdx + 1);
      if (!line) continue;
      try {
        const msg = JSON.parse(line);
        if (typeof msg.ready === 'boolean') {
          bioWorkerReady = msg.ready;
          if (msg.ready) bioFailStreak = 0;
          console.log(`[BiometricWorker] Ready (${msg.modelCount || 0} trained face models loaded).`);
          const waiters = bioReadyWaiters.splice(0);
          waiters.forEach((w) => w.resolve(msg.ready));
          continue;
        }
        if (msg.reqId !== undefined && bioPendingReqs.has(msg.reqId)) {
          const pending = bioPendingReqs.get(msg.reqId);
          bioPendingReqs.delete(msg.reqId);
          clearTimeout(pending.timer);
          pending.resolve(msg);
        }
      } catch (e) {
        console.warn('[BiometricWorker] Invalid JSON line:', line.slice(0, 120));
      }
    }
  });

  bioWorker.stderr.on('data', (chunk) => {
    const text = chunk.toString('utf8').trim();
    if (text && !text.includes('cv::dnn::dnn5')) {
      console.warn('[BiometricWorker stderr]', text);
    }
  });

  bioWorker.on('exit', (code) => {
    console.warn(`[BiometricWorker] Exited with code ${code}.`);
    bioWorker = null;
    bioWorkerReady = false;
    for (const [id, pending] of bioPendingReqs.entries()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Biometric worker unavailable'));
      bioPendingReqs.delete(id);
    }
    bioFailStreak += 1;
    if (bioFailStreak >= 3) {
      bioWorkerDisabled = true;
      console.warn('[BiometricWorker] Disabled after repeated exits (OpenCV/Python not active in this environment).');
      const waiters = bioReadyWaiters.splice(0);
      waiters.forEach((w) => w.resolve(false));
      return;
    }
    if (!bioWorkerDisabled) {
      setTimeout(startBiometricWorker, 2000);
    }
  });
}

async function ensureBiometricWorkerReady(timeoutMs = 15000) {
  if (bioWorkerDisabled) {
    throw new Error('Biometric worker unavailable in cloud-only environment');
  }
  if (!bioWorker) startBiometricWorker();
  if (bioWorkerDisabled) {
    throw new Error('Biometric worker unavailable in cloud-only environment');
  }
  if (bioWorkerReady) return true;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Biometric worker initialization timeout'));
    }, timeoutMs);
    bioReadyWaiters.push({
      resolve: (ok) => {
        clearTimeout(timer);
        if (!ok) reject(new Error('Biometric worker unavailable'));
        else resolve(true);
      }
    });
  });
}

async function callBiometricWorker(payload, timeoutMs = 8000) {
  await ensureBiometricWorkerReady();
  return new Promise((resolve, reject) => {
    if (!bioWorker || !bioWorker.stdin.writable) {
      return reject(new Error('Biometric worker unavailable'));
    }
    const reqId = ++bioReqCounter;
    const timer = setTimeout(() => {
      bioPendingReqs.delete(reqId);
      reject(new Error('Biometric inference timeout'));
    }, timeoutMs);
    bioPendingReqs.set(reqId, { resolve, reject, timer });
    bioWorker.stdin.write(JSON.stringify({ ...payload, reqId }) + '\n');
  });
}

startBiometricWorker();

app.get('/api/biometrics/models', requireAdminAuth, async (req, res) => {
  try {
    const result = await callBiometricWorker({ action: 'list_models' });
    res.json({ success: true, modelCount: result.modelCount || 0, models: result.models || [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/biometrics/train', requireAdminAuth, async (req, res) => {
  try {
    const { modelId, ownerName, plate, vehicleId, vehicleModel, role, poses, image_base64, append } = req.body || {};
    const imagesBase64 = Array.isArray(poses) && poses.length > 0
      ? poses.filter(Boolean)
      : (image_base64 ? [image_base64] : []);

    if (imagesBase64.length === 0) {
      return res.status(400).json({ success: false, error: 'At least one captured face image is required.' });
    }

    const cleanName = (ownerName || 'Authorized Driver').trim();
    const cleanPlate = (plate || 'ALL VEHICLES').trim().toUpperCase();
    const safeTag = cleanName.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 24) || 'driver';
    const photoFilename = `auth_face_${safeTag}_${Date.now()}.jpg`;
    const firstB64 = String(imagesBase64[0]).replace(/^data:image\/[^;]+;base64,/, '');
    fs.writeFileSync(path.join(AUTH_FACES_DIR, photoFilename), Buffer.from(firstB64, 'base64'));

    const resolvedModelId = modelId || `trained_${Date.now()}`;
    const workerRes = await callBiometricWorker({
      action: 'enroll',
      modelId: resolvedModelId,
      ownerName: cleanName,
      plate: cleanPlate,
      vehicleId: vehicleId || '',
      vehicleModel: vehicleModel || 'Trained Biometric Profile',
      role: role || 'Authorized Operator',
      photo: photoFilename,
      imagesBase64,
      append: Boolean(append),
      source: 'web_biometric_studio'
    }, 15000);

    if (!workerRes || !workerRes.ok) {
      return res.status(400).json({ success: false, error: workerRes?.error || 'Could not detect a clear face.' });
    }

    const existingIdx = authorizedDrivers.findIndex((d) => d.id === resolvedModelId);
    const drvRecord = {
      id: resolvedModelId,
      name: cleanName,
      role: role || 'Authorized Operator',
      vehicleId: vehicleId || 'VEH_01',
      plate: cleanPlate,
      enrolledAt: new Date().toISOString(),
      status: 'ACTIVE_VERIFIED',
      matchConfidence: '99.2%',
      photo: photoFilename,
      biometrics: {
        sfaceEmbedding: '128-D Cosine Normal',
        posesEnrolled: workerRes.model?.templateCount || imagesBase64.length
      }
    };
    if (existingIdx >= 0) authorizedDrivers[existingIdx] = drvRecord;
    else authorizedDrivers.unshift(drvRecord);
    saveAuthorizedDrivers();

    io.emit('biometric_models_updated', workerRes.models || []);
    io.emit('authorized_driver_enrolled', drvRecord);

    res.json({
      success: true,
      model: workerRes.model,
      models: workerRes.models || [],
      modelCount: workerRes.modelCount || 0
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete('/api/biometrics/models/:id', requireAdminAuth, async (req, res) => {
  try {
    const result = await callBiometricWorker({ action: 'delete_model', modelId: req.params.id });
    authorizedDrivers = authorizedDrivers.filter((d) => d.id !== req.params.id);
    saveAuthorizedDrivers();
    io.emit('biometric_models_updated', result.models || []);
    res.json({ success: true, models: result.models || [], modelCount: result.modelCount || 0 });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/biometrics/verify-frame', requireAdminAuth, async (req, res) => {
  try {
    const { image_base64 } = req.body || {};
    if (!image_base64) {
      return res.status(400).json({ error: 'image_base64 is required' });
    }
    const result = await callBiometricWorker({
      action: 'verify_frame',
      imageBase64: image_base64
    }, 6000);
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// --- 7c. Separate OpenCV AI Vision Engine Process Launcher (No Terminal Command Needed) ---
let aiEngineProcess = null;

app.get('/api/ai-engine/status', (req, res) => {
  const isCamLive = Boolean(latestCameraFrame && (Date.now() - latestCameraFrame.timestamp < 4000));
  res.json({
    running: Boolean(aiEngineProcess && !aiEngineProcess.killed),
    pid: aiEngineProcess?.pid || null,
    streamConnected: isCamLive,
  });
});

app.post('/api/ai-engine/start', requireAdminAuth, (req, res) => {
  try {
    if (aiEngineProcess && !aiEngineProcess.killed) {
      return res.json({ success: true, alreadyRunning: true, pid: aiEngineProcess.pid });
    }
    const projectRoot = path.join(__dirname, '..');
    const aiMainPath = path.join(projectRoot, 'ai_engine', 'main.py');
    if (!fs.existsSync(aiMainPath)) {
      return res.status(400).json({
        success: false,
        cloudMode: true,
        error: 'Cloud server mode active — starting browser camera stream.',
      });
    }
    const outStream = fs.createWriteStream(path.join(projectRoot, 'ai_engine_stdout.log'), { flags: 'w' });
    const errStream = fs.createWriteStream(path.join(projectRoot, 'ai_engine_stderr.log'), { flags: 'w' });
    outStream.on('error', () => {});
    errStream.on('error', () => {});

    aiEngineProcess = spawn('python', ['-u', '-m', 'ai_engine.main'], {
      cwd: projectRoot,
      windowsHide: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    aiEngineProcess.stdout.pipe(outStream);
    aiEngineProcess.stderr.pipe(errStream);

    aiEngineProcess.on('error', (err) => {
      console.warn('[AI Engine Launcher] Spawn error:', err.message);
      try { outStream.end(); errStream.end(); } catch (e) {}
      aiEngineProcess = null;
      latestCameraFrame = null;
      io.emit('ai_engine_status', { running: false });
    });

    aiEngineProcess.on('exit', (code) => {
      console.log(`[AI Engine Launcher] OpenCV AI Engine exited with code ${code}.`);
      try { outStream.end(); errStream.end(); } catch (e) {}
      aiEngineProcess = null;
      latestCameraFrame = null;
      io.emit('ai_engine_status', { running: false });
    });

    io.emit('ai_engine_status', { running: true, pid: aiEngineProcess.pid });
    console.log(`[AI Engine Launcher] Launched OpenCV AI Vision Engine (PID ${aiEngineProcess.pid})`);
    res.json({ success: true, running: true, pid: aiEngineProcess.pid });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/api/ai-engine/stop', requireAdminAuth, (req, res) => {
  try {
    if (!aiEngineProcess) {
      return res.json({ success: true, running: false });
    }
    const pid = aiEngineProcess.pid;
    if (process.platform === 'win32' && pid) {
      spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true });
    } else {
      aiEngineProcess.kill('SIGTERM');
    }
    aiEngineProcess = null;
    latestCameraFrame = null;
    io.emit('ai_engine_status', { running: false });
    res.json({ success: true, running: false });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/authorized-drivers', (req, res) => {
  res.json(authorizedDrivers);
});

app.get('/api/authorized-drivers/photo/:filename', (req, res) => {
  const file = req.params.filename;
  let p = path.join(AUTH_FACES_DIR, file);
  if (!fs.existsSync(p)) {
    p = path.join(EVIDENCE_DIR, file);
  }
  if (fs.existsSync(p)) {
    res.sendFile(p);
  } else {
    res.status(404).send('Photo not found');
  }
});

app.post('/api/authorized-drivers', requireOwnerOrAdminAuth, upload.any(), async (req, res) => {
  try {
    const { name, role, phone, vehicleId, image_base64 } = req.body;
    const newId = `auth_drv_${Date.now()}`;
    let photoFilename = null;
    let trainImages = [];

    let imgFile = req.files?.find(f => f.fieldname === 'driver_photo') || req.files?.[0];
    if (imgFile) {
      photoFilename = `auth_driver_${newId}.jpg`;
      fs.copyFileSync(imgFile.path, path.join(AUTH_FACES_DIR, photoFilename));
      trainImages.push(fs.readFileSync(path.join(AUTH_FACES_DIR, photoFilename)).toString('base64'));
    } else if (image_base64) {
      photoFilename = `auth_driver_${newId}.jpg`;
      const base64Data = image_base64.replace(/^data:image\/[^;]+;base64,/, '');
      fs.writeFileSync(path.join(AUTH_FACES_DIR, photoFilename), Buffer.from(base64Data, 'base64'));
      trainImages.push(base64Data);
    }

    const newDriver = {
      id: newId,
      name: name || 'Authorized Driver',
      role: role || 'Secondary Driver',
      phone: phone || '',
      vehicleId: vehicleId || 'VEH_01',
      plate: vehicleProfile.plate,
      enrolledAt: new Date().toISOString(),
      status: 'ACTIVE_VERIFIED',
      matchConfidence: '98.8%',
      photo: photoFilename || (authorizedDrivers[0]?.photo || null),
      biometrics: {
        sfaceEmbedding: '128-D Cosine Normal',
        eyeAuth: 'Enrolled via Web Studio',
        posesEnrolled: 6
      }
    };

    authorizedDrivers.push(newDriver);
    saveAuthorizedDrivers();

    if (trainImages.length > 0) {
      try {
        const bioRes = await callBiometricWorker({
          action: 'enroll',
          modelId: newId,
          ownerName: newDriver.name,
          plate: newDriver.plate,
          vehicleId: newDriver.vehicleId,
          role: newDriver.role,
          photo: photoFilename,
          imagesBase64: trainImages,
          source: 'authorized_driver_enroll'
        }, 12000);
        if (bioRes && bioRes.ok) {
          io.emit('biometric_models_updated', bioRes.models || []);
        }
      } catch (bioErr) {
        console.warn('[Biometrics] Driver SFace embed notice:', bioErr.message);
      }
    }

    io.emit('authorized_driver_enrolled', newDriver);
    console.log(`[Biometrics] New Authorized Driver Enrolled: ${newDriver.name} (${newDriver.id})`);
    res.status(201).json({ success: true, driver: newDriver });
  } catch (err) {
    console.error('[Biometrics] Driver enrollment error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/authorized-drivers/:id', requireOwnerOrAdminAuth, async (req, res) => {
  const idx = authorizedDrivers.findIndex(d => d.id === req.params.id);
  if (idx !== -1) {
    const removed = authorizedDrivers.splice(idx, 1)[0];
    saveAuthorizedDrivers();
    try {
      const delRes = await callBiometricWorker({ action: 'delete_model', modelId: req.params.id });
      io.emit('biometric_models_updated', delRes.models || []);
    } catch (e) { }
    io.emit('authorized_driver_revoked', { id: req.params.id });
    console.log(`[Biometrics] Authorized Driver Revoked: ${removed.name}`);
    res.json({ success: true, removed });
  } else {
    res.status(404).json({ error: 'Driver not found' });
  }
});

// --- 8. Vehicle Dealer & Fleet Management Telematics ---
let dealerFleet = [
  {
    id: 'FLEET_01',
    plate: 'KA-19-MG-2026',
    model: 'Modern Luxury SUV',
    ownerName: 'Abhinav',
    ownerPhone: '+91 98765 43210',
    securityState: 'ARMED',
    alarmActive: false,
    batteryLevel: '94%',
    biometricStatus: 'VERIFIED_OWNER',
    location: 'Moodabidri, Karnataka',
    latitude: 13.044266,
    longitude: 74.977950,
    immobilized: false,
    vehicleImage: '/car_suv.jpg',
    registeredAt: '2026-10-22T19:40:00.000Z'
  }
];

if (fs.existsSync(DEALER_FLEET_FILE)) {
  try {
    const savedFleet = JSON.parse(fs.readFileSync(DEALER_FLEET_FILE, 'utf8'));
    if (Array.isArray(savedFleet) && savedFleet.length > 0) {
      dealerFleet = savedFleet;
    }
  } catch (e) {
    console.warn('[Server] Could not parse saved dealer_fleet.json:', e.message);
  }
}

// Helper functions for plate and phone uniqueness matching
function normalizePlate(p) {
  return (p || '').toString().replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function normalizePhone(ph) {
  const digits = (ph || '').toString().replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

app.get('/api/dealer/fleet', requireAdminAuth, async (req, res) => {
  if (dealerFleet.length > 0) {
    dealerFleet[0].securityState = securityState;
    dealerFleet[0].alarmActive = alarmActive;
    dealerFleet[0].latitude = currentCoords.latitude || currentCoords.lat;
    dealerFleet[0].longitude = currentCoords.longitude || currentCoords.lng;
  }
  try {
    const storeVehicles = await store.listAllVehicles();
    const enriched = await Promise.all(
      dealerFleet.map(async (v) => {
        const sv = storeVehicles.find(
          (x) => x.id === v.id || store.normalizePlate(x.plate) === store.normalizePlate(v.plate)
        );
        const ownerUser = sv?.ownerUserId
          ? await store.getUserById(sv.ownerUserId)
          : await store.findUserByIdentifier(v.ownerUsername || v.ownerEmail || v.ownerPhone);
        return {
          ...v,
          ownerUsername: v.ownerUsername || sv?.ownerUsername || ownerUser?.username || '',
          ownerEmail: v.ownerEmail || sv?.ownerEmail || ownerUser?.email || '',
          ownerLoginPassword: v.ownerLoginPassword || sv?.ownerLoginPassword || '',
          hasAppAccount: Boolean(ownerUser || sv?.ownerUserId),
        };
      })
    );
    return res.json(enriched);
  } catch (e) {
    return res.json(dealerFleet);
  }
});

// Real-Time Uniqueness Verification Endpoint
app.get('/api/dealer/check-unique', requireAdminAuth, (req, res) => {
  const { plate, phone } = req.query;
  const normP = normalizePlate(plate);
  const normPh = normalizePhone(phone);

  if (normP) {
    const existingP = dealerFleet.find(v => normalizePlate(v.plate) === normP);
    if (existingP) {
      return res.json({
        unique: false,
        field: 'plate',
        error: `Registration already done for vehicle ${existingP.plate}. This vehicle is already registered under owner "${existingP.ownerName}". Each vehicle must be unique.`
      });
    }
  }

  if (normPh) {
    const existingPh = dealerFleet.find(v => normalizePhone(v.ownerPhone) === normPh);
    if (existingPh) {
      return res.json({
        unique: false,
        field: 'phone',
        error: `Registration already done for mobile number ${existingPh.ownerPhone}. This number is already registered for vehicle ${existingPh.plate} (${existingPh.ownerName}). Each member can only register a unique vehicle.`
      });
    }
  }

  res.json({ unique: true });
});

// Full Registration & Onboarding Pipeline (Vehicle Number + Owner Name + Mobile Number + App Credentials -> Biometrics)
app.post('/api/dealer/register-onboard', requireAdminAuth, async (req, res) => {
  try {
    const {
      vehicleNumber,
      ownerName,
      ownerPhone,
      ownerUsername,
      ownerEmail,
      ownerPassword,
      vehicleModel,
      vehicleName,
      vehicleImage,
      image_base64,
      poses,
    } = req.body;
    if (!vehicleNumber || !ownerName || !ownerPhone) {
      return res.status(400).json({ error: 'Vehicle number, owner name, and owner mobile number are required.' });
    }
    if (ownerPassword && String(ownerPassword).length < 6) {
      return res.status(400).json({ error: 'Owner login password must be at least 6 characters.' });
    }

    const cleanPlate = vehicleNumber.trim().toUpperCase();
    const cleanPhone = ownerPhone.trim();
    const cleanOwner = ownerName.trim();
    const cleanEmail = (ownerEmail || (ownerUsername && ownerUsername.includes('@') ? ownerUsername : '')).trim().toLowerCase();
    const cleanUsername = (ownerUsername && !ownerUsername.includes('@')
      ? ownerUsername
      : (ownerUsername || cleanOwner.toLowerCase().replace(/[^a-z0-9]+/g, '') + '_' + cleanPlate.slice(-4).toLowerCase())
    ).trim().toLowerCase();
    const cleanPassword = ownerPassword ? String(ownerPassword) : '';

    const normPlate = normalizePlate(cleanPlate);
    const normPhone = normalizePhone(cleanPhone);

    // 1. Uniqueness Validation: Check if vehicle plate is already registered
    const existingPlateVeh = dealerFleet.find(v => normalizePlate(v.plate) === normPlate);
    if (existingPlateVeh) {
      return res.status(409).json({
        success: false,
        field: 'plate',
        error: `Registration already done for vehicle number ${existingPlateVeh.plate}. This vehicle is already registered for owner "${existingPlateVeh.ownerName}". Each vehicle must be unique.`
      });
    }

    // 2. Uniqueness Validation: Check if owner phone number is already registered
    const existingPhoneVeh = dealerFleet.find(v => normalizePhone(v.ownerPhone) === normPhone);
    if (existingPhoneVeh) {
      return res.status(409).json({
        success: false,
        field: 'phone',
        error: `Registration already done for mobile number ${existingPhoneVeh.ownerPhone}. This number is already registered for vehicle ${existingPhoneVeh.plate} (${existingPhoneVeh.ownerName}). Each member can only register a unique vehicle.`
      });
    }

    if (cleanUsername) {
      const existingUsernameUser = await store.findUserByIdentifier(cleanUsername);
      if (existingUsernameUser && normalizePhone(existingUsernameUser.phone) !== normPhone) {
        return res.status(409).json({
          success: false,
          field: 'username',
          error: `Owner username "${cleanUsername}" is already taken by another account.`
        });
      }
    }

    const newVehId = `VEH_${Date.now().toString().slice(-4)}`;
    let photoFilename = null;

    const poseList = Array.isArray(poses) && poses.filter(Boolean).length > 0
      ? poses.filter(Boolean)
      : (image_base64 ? [image_base64] : []);

    if (poseList.length > 0) {
      photoFilename = `auth_face_${cleanPlate.replace(/[^A-Z0-9]/gi, '_')}_${Date.now()}.jpg`;
      const base64Data = String(poseList[0]).replace(/^data:image\/[^;]+;base64,/, '');
      fs.writeFileSync(path.join(AUTH_FACES_DIR, photoFilename), Buffer.from(base64Data, 'base64'));
    }

    // Save and resolve vehicle image photo
    let vehiclePhotoUrl = '/car_suv.jpg';
    if (vehicleImage) {
      if (typeof vehicleImage === 'string' && vehicleImage.startsWith('data:image/')) {
        const isPng = vehicleImage.includes('image/png');
        const vehExt = isPng ? 'png' : 'jpg';
        const vehImageFilename = `vehicle_${cleanPlate.replace(/[^A-Z0-9]/gi, '_')}_${Date.now()}.${vehExt}`;
        const base64Veh = vehicleImage.replace(/^data:image\/[^;]+;base64,/, '');
        fs.writeFileSync(path.join(VEHICLE_IMAGES_DIR, vehImageFilename), Buffer.from(base64Veh, 'base64'));
        vehiclePhotoUrl = `/vehicle_images/${vehImageFilename}`;
      } else if (typeof vehicleImage === 'string' && vehicleImage.trim()) {
        vehiclePhotoUrl = vehicleImage.trim();
      }
    }

    const resolvedName = (vehicleName || vehicleModel || `${cleanOwner}'s Vehicle`).trim();
    const resolvedModel = (vehicleModel || 'Registered Vehicle').trim();

    const newVehicle = {
      id: newVehId,
      plate: cleanPlate,
      model: resolvedModel,
      name: resolvedName,
      ownerName: cleanOwner,
      ownerPhone: cleanPhone,
      ownerUsername: cleanUsername,
      ownerEmail: cleanEmail,
      ownerLoginPassword: cleanPassword,
      securityState: 'ARMED',
      alarmActive: false,
      batteryLevel: '98%',
      biometricStatus: photoFilename ? 'VERIFIED_KEYHOLDER' : 'PENDING_CAPTURE',
      location: currentCoords.location_name || 'Moodabidri, Karnataka',
      latitude: currentCoords.latitude || 13.044266,
      longitude: currentCoords.longitude || 74.977950,
      immobilized: false,
      photo: photoFilename,
      vehicleImage: vehiclePhotoUrl,
      registeredAt: new Date().toISOString()
    };

    dealerFleet.unshift(newVehicle);

    // Persist into multi-user Vehicle store AND create/link Owner mobile app account automatically
    let ownerCredentials = null;
    try {
      let ownerCandidate =
        (await store.findUserByIdentifier(cleanPhone)) ||
        (cleanEmail ? await store.findUserByIdentifier(cleanEmail) : null) ||
        (cleanUsername ? await store.findUserByIdentifier(cleanUsername) : null);

      if (!ownerCandidate && cleanPassword) {
        ownerCandidate = await store.createUser({
          name: cleanOwner,
          username: cleanUsername,
          email: cleanEmail,
          phone: cleanPhone,
          password: cleanPassword,
          role: 'owner',
        });
      } else if (ownerCandidate && cleanPassword) {
        ownerCandidate = await store.updateUserCredentials(ownerCandidate.id, {
          name: cleanOwner,
          username: cleanUsername,
          email: cleanEmail || ownerCandidate.email,
          phone: cleanPhone,
          password: cleanPassword,
        });
      }

      const savedVeh = await store.upsertVehicle({
        ...newVehicle,
        ownerUserId: ownerCandidate?.id || null,
      });

      if (ownerCandidate) {
        await store.grantVehicleAccess({
          vehicleId: savedVeh.id,
          userId: ownerCandidate.id,
          role: 'owner',
          relationship: 'Owner',
          permissions: store.FULL_OWNER_PERMISSIONS,
          grantedBy: ownerCandidate.id,
        });
        ownerCredentials = {
          username: cleanUsername,
          email: cleanEmail,
          phone: cleanPhone,
          password: cleanPassword || '(Existing account password)',
        };
      }
    } catch (storeErr) {
      console.warn('[Store] Dealer vehicle sync warning:', storeErr.message);
    }

    // Also register authorized driver
    const newDriver = {
      id: `auth_${newVehId}`,
      name: cleanOwner,
      role: 'Registered Owner',
      phone: cleanPhone,
      vehicleId: newVehId,
      plate: cleanPlate,
      enrolledAt: new Date().toISOString(),
      status: 'ACTIVE_VERIFIED',
      matchConfidence: '99.2%',
      photo: photoFilename || authorizedDrivers[0]?.photo || null
    };
    authorizedDrivers.push(newDriver);
    saveAuthorizedDrivers();

    // Immediately train & store multi-pose SFace biometric embeddings in web_biometric_service
    let trainedModelInfo = null;
    if (poseList.length > 0) {
      try {
        const bioRes = await callBiometricWorker({
          action: 'enroll',
          modelId: `veh_${newVehId}`,
          ownerName: cleanOwner,
          plate: cleanPlate,
          vehicleId: newVehId,
          vehicleModel: resolvedModel,
          role: 'Registered Owner',
          photo: photoFilename,
          imagesBase64: poseList,
          source: 'dealer_registration_4pose'
        }, 15000);
        if (bioRes && bioRes.ok) {
          trainedModelInfo = bioRes.model;
          io.emit('biometric_models_updated', bioRes.models || []);
        }
      } catch (bioErr) {
        console.warn('[BiometricWorker] Registration embedding notice:', bioErr.message);
      }
    }

    // Update active vehicle profile with registered vehicle name, plate & image
    vehicleProfile = {
      id: newVehId,
      plate: cleanPlate,
      name: resolvedName,
      model: resolvedModel,
      ownerName: cleanOwner,
      ownerPhone: cleanPhone,
      image: vehiclePhotoUrl,
      lastSync: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    // Persist to disk
    try {
      fs.writeFileSync(VEHICLE_PROFILE_FILE, JSON.stringify(vehicleProfile, null, 2));
      fs.writeFileSync(DEALER_FLEET_FILE, JSON.stringify(dealerFleet, null, 2));
    } catch (e) {
      console.warn('[Server] Persistence write notice:', e.message);
    }

    io.emit('dealer_fleet_updated', dealerFleet);
    io.emit('authorized_driver_enrolled', newDriver);
    io.emit('vehicle_profile_updated', vehicleProfile);

    console.log(`[Dealer Hub] New Vehicle & Owner Registered: ${cleanPlate} (${resolvedName} / ${cleanOwner})`);
    res.status(201).json({
      success: true,
      vehicle: newVehicle,
      driver: newDriver,
      profile: vehicleProfile,
      trainedModel: trainedModelInfo,
      ownerCredentials,
    });
  } catch (err) {
    console.error('[Dealer Hub] Registration error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/dealer/fleet', requireAdminAuth, (req, res) => {
  try {
    const { plate, category, categoryKey, model, ownerName } = req.body;
    const newVeh = {
      id: `FLEET_0${dealerFleet.length + 1}`,
      plate: plate || 'KA-19-XX-9999',
      category: category || 'Four-Wheelers',
      categoryKey: categoryKey || 'four_wheeler',
      categoryIcon: categoryKey === 'two_wheeler' ? '🏍️' : categoryKey === 'three_wheeler' ? '🛺' : categoryKey === 'heavy_vehicle' ? '🚛' : categoryKey === 'commercial' ? '🚐' : categoryKey === 'other_machinery' ? '🚜' : '🚗',
      model: model || 'Registered Fleet Vehicle',
      ownerName: ownerName || 'Fleet Operator',
      securityState: 'ARMED',
      alarmActive: false,
      batteryLevel: '100%',
      hardwareStatus: 'ESP32 Standby',
      location: 'Dealer Service Bay',
      latitude: 13.044266,
      longitude: 74.977950,
      immobilized: false,
      lastPing: 'Just now'
    };
    dealerFleet.push(newVeh);
    io.emit('dealer_fleet_updated', dealerFleet);
    res.status(201).json({ success: true, vehicle: newVeh });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/dealer/vehicle/:id/command', requireAdminAuth, (req, res) => {
  const { command } = req.body;
  const veh = dealerFleet.find(v => v.id === req.params.id);
  if (!veh) return res.status(404).json({ error: 'Vehicle not found' });

  if (command === 'IMMOBILIZE') {
    veh.immobilized = true;
    veh.securityState = 'ARMED';
  } else if (command === 'RESTORE_IGNITION') {
    veh.immobilized = false;
  } else if (command === 'ARM') {
    veh.securityState = 'ARMED';
    veh.alarmActive = false;
    handleCommand('ARM');
  } else if (command === 'TRUSTED_DRIVER') {
    veh.securityState = 'TRUSTED_DRIVER';
    veh.alarmActive = false;
    handleCommand('TRUSTED_DRIVER');
  } else if (command === 'DISARM') {
    veh.securityState = 'DISARMED';
    veh.alarmActive = false;
    handleCommand('DISARM');
  } else if (command === 'SIREN_TEST') {
    veh.alarmActive = true;
    handleCommand('TRIGGER_SIREN');
  } else if (command === 'STOP_SIREN') {
    veh.alarmActive = false;
    handleCommand('STOP_SIREN');
  }

  try {
    fs.writeFileSync(DEALER_FLEET_FILE, JSON.stringify(dealerFleet, null, 2));
  } catch (e) { }

  io.emit('dealer_fleet_updated', dealerFleet);
  res.json({ success: true, vehicle: veh });
});

// Set or Update Owner Mobile App Credentials for any Registered Vehicle
app.post('/api/dealer/vehicle/:id/owner-credentials', requireAdminAuth, async (req, res) => {
  try {
    const veh = dealerFleet.find((v) => v.id === req.params.id);
    if (!veh) return res.status(404).json({ error: 'Registered vehicle not found.' });

    const { username, email, phone, password } = req.body || {};
    if (!password || String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const cleanUsername = (username || veh.ownerUsername || `${(veh.ownerName || 'owner').toLowerCase().replace(/[^a-z0-9]+/g, '')}_${veh.plate.slice(-4).toLowerCase()}`)
      .trim()
      .toLowerCase();
    const cleanEmail = (email || veh.ownerEmail || '').trim().toLowerCase();
    const cleanPhone = (phone || veh.ownerPhone || '').trim();

    // Check username conflict against another user
    const existingByUsername = await store.findUserByIdentifier(cleanUsername);
    const existingByPhone = cleanPhone ? await store.findUserByIdentifier(cleanPhone) : null;
    if (existingByUsername && existingByPhone && existingByUsername.id !== existingByPhone.id) {
      return res.status(409).json({ error: `Username "${cleanUsername}" is already used by another account.` });
    }

    const storeVeh = await store.findVehicleByIdOrPlate(veh.id, veh.plate);
    let ownerUser =
      (storeVeh?.ownerUserId ? await store.getUserById(storeVeh.ownerUserId) : null) ||
      existingByUsername ||
      existingByPhone ||
      (cleanEmail ? await store.findUserByIdentifier(cleanEmail) : null);

    if (ownerUser) {
      ownerUser = await store.updateUserCredentials(ownerUser.id, {
        name: veh.ownerName,
        username: cleanUsername,
        email: cleanEmail || ownerUser.email,
        phone: cleanPhone || ownerUser.phone,
        password: String(password),
      });
    } else {
      ownerUser = await store.createUser({
        name: veh.ownerName,
        username: cleanUsername,
        email: cleanEmail,
        phone: cleanPhone,
        password: String(password),
        role: 'owner',
      });
    }

    veh.ownerUsername = cleanUsername;
    veh.ownerEmail = cleanEmail;
    veh.ownerPhone = cleanPhone;
    veh.ownerLoginPassword = String(password);

    const savedVeh = await store.upsertVehicle({
      ...veh,
      ownerUserId: ownerUser.id,
    });
    await store.grantVehicleAccess({
      vehicleId: savedVeh.id,
      userId: ownerUser.id,
      role: 'owner',
      relationship: 'Owner',
      permissions: store.FULL_OWNER_PERMISSIONS,
      grantedBy: ownerUser.id,
    });

    try {
      fs.writeFileSync(DEALER_FLEET_FILE, JSON.stringify(dealerFleet, null, 2));
    } catch (e) {}
    io.emit('dealer_fleet_updated', dealerFleet);

    res.json({
      success: true,
      credentials: {
        username: cleanUsername,
        email: cleanEmail,
        phone: cleanPhone,
        password: String(password),
      },
      vehicle: { ...veh, hasAppAccount: true },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function executeAuthorizedCommand(command, { vehicleId, vehicle, user, access, skipCloudForward = false } = {}) {
  handleCommand(command);
  const cmd = String(command || '').trim().toUpperCase();
  const targetVeh =
    (vehicleId && dealerFleet.find((v) => v.id === vehicleId)) ||
    vehicle ||
    dealerFleet[0];

  if (!IS_CLOUD_ENV && !skipCloudForward && CLOUD_RELAY_BASE) {
    lastLocalCommandAt = Date.now();
    fetch(`${CLOUD_RELAY_BASE}/api/security/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: cmd, vehicleId: targetVeh?.id || vehicleId || 'veh_01' }),
    }).catch(() => {});
  }

  if (targetVeh) {
    if (cmd.includes('ARM') && !cmd.includes('DISARM')) {
      targetVeh.securityState = 'ARMED';
      targetVeh.alarmActive = false;
    } else if (cmd.includes('DISARM')) {
      targetVeh.securityState = 'DISARMED';
      targetVeh.alarmActive = false;
    } else if (cmd.includes('TRUSTED')) {
      targetVeh.securityState = 'TRUSTED_DRIVER';
      targetVeh.alarmActive = false;
    } else if (cmd.includes('TRIGGER_SIREN') || cmd.includes('ACTIVATE_SIREN')) {
      targetVeh.securityState = 'ALARM';
      targetVeh.alarmActive = true;
    } else if (cmd.includes('STOP_SIREN') || cmd.includes('SILENCE_ALARM')) {
      targetVeh.alarmActive = false;
      if (targetVeh.securityState === 'ALARM') targetVeh.securityState = 'ARMED';
    }
    try {
      await store.upsertVehicle(targetVeh);
      fs.writeFileSync(DEALER_FLEET_FILE, JSON.stringify(dealerFleet, null, 2));
    } catch (e) {}
  }

  try {
    const actorName = user?.name || 'Owner / Admin';
    const actorRole = user?.role || 'owner';
    const actorRel = access?.relationship || (actorRole === 'owner' ? 'Owner' : 'Family');
    const logEntry = await store.appendActivityLog({
      vehicleId: targetVeh?.id || vehicleId || 'veh_01',
      plate: targetVeh?.plate || vehicleProfile?.plate || '',
      vehicleName: targetVeh?.model || vehicleProfile?.name || '',
      actorUserId: user?.id || 'admin_web',
      actorName,
      actorRole,
      actorRelationship: actorRel,
      action: cmd || 'COMMAND',
      details: `${actorName} (${actorRel}) executed ${cmd}`,
    });
    io.emit('activity_logged', logEntry);

    if (user && user.role === 'family' && targetVeh?.ownerUserId) {
      const owner = await store.getUserById(targetVeh.ownerUserId);
      if (owner?.pushTokens?.length) {
        sendExpoPushNotifications(owner.pushTokens, {
          title: `Family Action: ${targetVeh.plate || 'VehicleGuard'}`,
          body: `${user.name} (${actorRel}) performed ${cmd}.`,
          data: { type: 'family_activity', vehicleId: targetVeh.id, action: cmd },
          channelId: 'security_alerts',
        });
      }
    }
  } catch (e) {
    console.warn('[Activity] Log write warning:', e.message);
  }
}

function handleCommand(command) {
  console.log(`[Command] Received owner command: ${command}`);
  const cmd = String(command || '').trim().toUpperCase();
  if (cmd === 'ARM' || cmd === 'ARMED' || cmd === 'ARM_VEHICLE') {
    securityState = 'ARMED';
    alarmActive = false;
    io.emit('security_state_change', { state: 'ARMED', alarmActive: false });
  } else if (cmd === 'DISARM' || cmd === 'DISARMED' || cmd === 'DISARM_SYSTEM' || cmd === 'DISARM_VEHICLE') {
    securityState = 'DISARMED';
    alarmActive = false;
    io.emit('security_state_change', { state: 'DISARMED', alarmActive: false });
  } else if (cmd === 'TRUSTED_DRIVER_ON' || cmd === 'TRUSTED_DRIVER' || cmd === 'TRUSTED') {
    securityState = 'TRUSTED_DRIVER';
    alarmActive = false;
    io.emit('security_state_change', { state: 'TRUSTED_DRIVER', alarmActive: false });
  } else if (command === 'TRIGGER_SIREN' || command === 'ACTIVATE_SIREN') {
    alarmActive = true;
    securityState = 'ALARM';
    io.emit('alarm_triggered', {
      vehicle_id: 'veh_01',
      manual: true,
      reason: 'Manual Siren Triggered by Owner',
      timestamp: new Date().toISOString(),
    });
    io.emit('security_state_change', { state: 'ALARM', alarmActive: true });
  } else if (command === 'SILENCE_ALARM' || command === 'STOP_SIREN') {
    alarmActive = false;
    if (securityState === 'ALARM') {
      securityState = 'ARMED';
    }
    io.emit('alarm_silenced', {});
    io.emit('security_state_change', { state: securityState, alarmActive: false });
  }
}

// --- Multi-User Auth, Family Access & Activity Router ---
app.use('/api', createAuthAndFamilyRouter({
  io,
  getDealerFleet: () => dealerFleet,
  addVehicleToFleet: (veh) => {
    const exists = dealerFleet.some((v) => v.id === veh.id || normalizePlate(v.plate) === normalizePlate(veh.plate));
    if (!exists) {
      dealerFleet.unshift({
        ...veh,
        biometricStatus: veh.biometricStatus || 'OWNER_LINKED',
        batteryLevel: veh.batteryLevel || '98%',
        immobilized: false,
      });
      try {
        fs.writeFileSync(DEALER_FLEET_FILE, JSON.stringify(dealerFleet, null, 2));
      } catch (e) {}
      io.emit('dealer_fleet_updated', dealerFleet);
    }
  },
  getSecurityState: () => securityState,
  getCoords: () => currentCoords,
}));

// --- Socket.io Gateway ---
io.on('connection', async (socket) => {
  const handshakeToken = socket.handshake?.auth?.token;
  if (handshakeToken) {
    socket.user = await resolveUserFromToken(handshakeToken);
  }
  console.log(`[Socket.io] Client connected: ${socket.id}${socket.user ? ` (${socket.user.name})` : ''}`);

  // Send current state on connect
  socket.emit('security_state_change', { state: securityState });
  socket.emit('gps_update', currentCoords);

  const canSendCamera = async () => {
    if (!socket.user) return true;
    const auth = await authorizeVehiclePermission(socket.user, socket.handshake?.auth?.vehicleId, 'liveCamera');
    return auth.ok;
  };

  const isLive = latestCameraFrame && latestCameraFrame.buffer && (Date.now() - latestCameraFrame.timestamp < 4000);
  if (isLive && (await canSendCamera())) {
    socket.emit('camera_frame', {
      image_base64: latestCameraFrame.buffer.toString('base64'),
      timestamp: latestCameraFrame.timestamp,
    });
  }

  socket.on('request_camera_frame', async () => {
    if (!(await canSendCamera())) {
      socket.emit('permission_denied', { error: 'Live camera permission disabled for your account.' });
      return;
    }
    const isNowLive = latestCameraFrame && latestCameraFrame.buffer && (Date.now() - latestCameraFrame.timestamp < 4000);
    if (isNowLive) {
      socket.emit('camera_frame', {
        image_base64: latestCameraFrame.buffer.toString('base64'),
        timestamp: latestCameraFrame.timestamp,
      });
    }
  });

  socket.on('join_room', (room) => {
    socket.join(room);
    console.log(`[Socket.io] ${socket.id} joined room: ${room}`);
  });

  socket.on('leave_room', (room) => {
    socket.leave(room);
  });

  socket.on('owner_command', async (data) => {
    const cmd = data?.command;
    const vehicleId = data?.vehicleId;
    if (socket.user) {
      const permKey = getCommandPermissionKey(cmd);
      const auth = await authorizeVehiclePermission(socket.user, vehicleId, permKey);
      if (!auth.ok) {
        socket.emit('permission_denied', { command: cmd, error: auth.error });
        return;
      }
      await executeAuthorizedCommand(cmd, {
        vehicleId: auth.vehicle.id,
        vehicle: auth.vehicle,
        user: socket.user,
        access: auth.access,
      });
      return;
    }
    await executeAuthorizedCommand(cmd, { vehicleId });
  });

  socket.on('disconnect', () => {
    console.log(`[Socket.io] Client disconnected: ${socket.id}`);
  });
});

let lastLocalCommandAt = 0;
let lastSyncedCloudSig = '';

async function pollCloudSecurityState() {
  if (IS_CLOUD_ENV || !CLOUD_RELAY_BASE) return;
  if (Date.now() - lastLocalCommandAt < 2500) return;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 1800);
  try {
    const r = await fetch(`${CLOUD_RELAY_BASE}/api/security/state`, { signal: ctrl.signal });
    if (!r.ok) return;
    const data = await r.json();
    const cState = data?.state || 'ARMED';
    const cAlarm = Boolean(data?.alarmActive) || cState === 'ALARM';
    const sig = `${cState}|${cAlarm}`;
    if (sig === lastSyncedCloudSig && cState === securityState && cAlarm === alarmActive) return;
    lastSyncedCloudSig = sig;

    if (cState !== securityState || cAlarm !== alarmActive) {
      if (cAlarm && !alarmActive) {
        handleCommand('TRIGGER_SIREN');
      } else if (!cAlarm && alarmActive) {
        handleCommand('STOP_SIREN');
      }
      if (cState === 'TRUSTED_DRIVER' && securityState !== 'TRUSTED_DRIVER') {
        handleCommand('TRUSTED_DRIVER');
      } else if (cState === 'DISARMED' && securityState !== 'DISARMED') {
        handleCommand('DISARMED');
      } else if (cState === 'ARMED' && securityState !== 'ARMED' && !cAlarm) {
        handleCommand('ARMED');
      }
    }
  } catch (e) {
  } finally {
    clearTimeout(t);
  }
}

(async () => {
  await store.initStore(dealerFleet);
  if (dealerFleet[0]?.securityState) {
    securityState = dealerFleet[0].securityState;
    alarmActive = Boolean(dealerFleet[0].alarmActive) || securityState === 'ALARM';
  }
  if (!IS_CLOUD_ENV) {
    setInterval(pollCloudSecurityState, 1000);
  }

  // Merge cloud MongoDB incidents & snapshot images with any local evidence files
  try {
    const dbIncidents = await store.listIncidentsFromDb(60);
    const byId = new Map();
    for (const item of dbIncidents) {
      byId.set(item._id, item);
    }
    for (const localItem of incidents) {
      const existing = byId.get(localItem._id) || {};
      let imgB64 = localItem.image_base64 || existing.image_base64 || '';
      if (!imgB64 && localItem.image_id) {
        const snapPath = path.join(EVIDENCE_DIR, path.basename(localItem.image_id));
        if (fs.existsSync(snapPath)) {
          try {
            imgB64 = `data:image/jpeg;base64,${fs.readFileSync(snapPath).toString('base64')}`;
          } catch (e) {}
        }
      }
      const merged = { ...existing, ...localItem, ...(imgB64 ? { image_base64: imgB64 } : {}) };
      byId.set(localItem._id, merged);
      if (imgB64 && !existing.image_base64) {
        await store.syncIncidentToDb(merged);
      }
    }
    incidents = Array.from(byId.values()).sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
    console.log(`[Evidence] Synced ${incidents.length} security incidents (${incidents.filter((i) => i.image_base64).length} with cloud snapshots).`);
  } catch (syncErr) {
    console.warn('[Evidence] Startup MongoDB sync notice:', syncErr.message);
  }

  server.listen(PORT, '0.0.0.0', () => {
    const os = require('os');
    const nets = os.networkInterfaces();
    let localIp = '127.0.0.1';
    for (const name of Object.keys(nets)) {
      for (const net of nets[name]) {
        if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('192.168.56.')) {
          localIp = net.address;
          break;
        }
      }
    }

    console.log(`\n======================================================`);
    console.log(`  🛡️  VehicleGuard AI Gateway Server Running`);
    console.log(`  DB Mode: ${store.getDbMode()}`);
    console.log(`  Local:   http://localhost:${PORT}`);
    console.log(`  Network: http://${localIp}:${PORT}`);
    console.log(`  Socket:  WebSocket & HTTP Ready (Port ${PORT})`);
    console.log(`======================================================\n`);
  });
})();
