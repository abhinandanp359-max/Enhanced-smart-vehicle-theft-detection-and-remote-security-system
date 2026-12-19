/**
 * SMART VEHICLE THEFT DETECTION & ENHANCED REMOTE CONTROL SYSTEM
 * Universal Vehicle Security Web Application Engine
 * Vehicle-Independent Biometric HUD, Real-Time Socket.io & REST Controller
 */

// --- Global State ---
let socket = null;
let leafletMap = null;
let vehicleMarker = null;
let radarPulseCircle = null;
let theftRoutePolyline = null;
let theftRoutePoints = [];
let theftTrackingInterval = null;
let currentSecurityState = 'ARMED';
let currentAlarmActive = false;
let isAudioAlertEnabled = true; // Enabled by default so siren ALWAYS sounds on intrusion!
let audioContext = null;
let sirenOscillator = null;
let sirenAudioElem = null;
let audioUnlocked = false;

// Proactively unlock browser audio policy on user interaction
function unlockAudioEngine() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  const audio = getSirenAudio();
  if (audio) {
    audio.load();
  }
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx && !audioContext) {
      audioContext = new AudioCtx();
    }
    if (audioContext && audioContext.state === 'suspended') {
      audioContext.resume();
    }
  } catch (e) {}
}

['click', 'touchstart', 'keydown'].forEach(evt => {
  window.addEventListener(evt, unlockAudioEngine, { once: false, passive: true });
});

// Initialize or get siren audio element
function getSirenAudio() {
  if (!sirenAudioElem) {
    sirenAudioElem = document.getElementById('sirenSoundAudio');
    if (!sirenAudioElem) {
      sirenAudioElem = document.createElement('audio');
      sirenAudioElem.id = 'sirenSoundAudio';
      sirenAudioElem.src = '/siren.wav';
      sirenAudioElem.loop = true;
      sirenAudioElem.preload = 'auto';
      document.body.appendChild(sirenAudioElem);
    }
  }
  return sirenAudioElem;
}

function showSirenUnmuteBanner() {
  let b = document.getElementById('sirenUnmutePromptBanner');
  if (!b) {
    b = document.createElement('div');
    b.id = 'sirenUnmutePromptBanner';
    b.style.cssText = 'position:fixed; top:16px; left:50%; transform:translateX(-50%); z-index:99999; background:#ff3366; color:#fff; padding:12px 24px; border-radius:30px; font-weight:800; font-size:0.95rem; cursor:pointer; box-shadow:0 0 30px rgba(255,51,102,0.8); display:flex; align-items:center; gap:10px; animation:pulse 1s infinite;';
    b.innerHTML = '<span>🚨 INTRUSION DETECTED! CLICK HERE TO SOUND 110dB SIREN</span>';
    b.onclick = () => {
      unlockAudioEngine();
      playEmergencySiren();
      b.remove();
    };
    document.body.appendChild(b);
  }
}

function hideSirenUnmuteBanner() {
  const b = document.getElementById('sirenUnmutePromptBanner');
  if (b) b.remove();
}

function playEmergencySiren() {
  console.warn('🚨 [SIREN] Actuating 110dB Emergency Acoustic Alarm!');
  const audio = getSirenAudio();
  if (audio) {
    audio.volume = 1.0;
    audio.play().then(() => {
      hideSirenUnmuteBanner();
    }).catch((err) => {
      console.warn('[SIREN] Autoplay audio blocked by browser policy:', err.message);
      showSirenUnmuteBanner();
    });
  }
  startWebAudioSiren();
}

function stopEmergencySiren() {
  console.log('[SIREN] Silencing acoustic alarm.');
  hideSirenUnmuteBanner();
  const audio = getSirenAudio();
  if (audio) {
    audio.pause();
    audio.currentTime = 0;
  }
  stopWebAudioSiren();
}

// Vehicle category presets for universal configuration
const VEHICLE_CATEGORIES = {
  'two_wheeler': {
    name: 'Two-Wheeler (Bikes / Scooters)',
    category: 'Two-Wheelers',
    telemetry: '12V / 48V EV Bus',
    sensorProfile: 'Rider Optical Biometrics + Tilt & Vibration Axis',
    cameraPosition: 'Handlebar Cockpit Optical Sensor (Lens 1)',
    zoneRadius: '1.8m Proximity Boundary',
    icon: '🏍️'
  },
  'three_wheeler': {
    name: 'Three-Wheeler (Auto Rickshaws)',
    category: 'Three-Wheelers',
    telemetry: '12V Alternator / Battery',
    sensorProfile: 'Driver Seat YuNet Landmarks + Open-Cabin Perimeter',
    cameraPosition: 'Front Pillar Wide-Angle (Lens 1)',
    zoneRadius: '2.5m Perimeter Halo',
    icon: '🛺'
  },
  'four_wheeler': {
    name: 'Four-Wheeler (Cars / SUVs / EVs)',
    category: 'Four-Wheelers',
    telemetry: '12V CAN Bus / High-Voltage EV',
    sensorProfile: 'Cabin Occupant YOLOv8 + SFace Biometric Link',
    cameraPosition: 'Rearview Mirror Wide-Angle (Lens 1)',
    zoneRadius: '4.5m Spatial Shield',
    icon: '🚗'
  },
  'heavy_vehicle': {
    name: 'Heavy Vehicle (Trucks / Interstate Buses)',
    category: 'Heavy Vehicles',
    telemetry: '24V Industrial Transport Circuit',
    sensorProfile: 'Driver Fatigue + Facial Biometrics + Dual-Zone Cargo',
    cameraPosition: 'High-Mount Cockpit Cam (Lens 1)',
    zoneRadius: '12.0m Perimeter Fence',
    icon: '🚛'
  },
  'commercial': {
    name: 'Commercial Vehicle (Vans / Taxis / Fleet)',
    category: 'Commercial Vehicles',
    telemetry: 'Fleet OBD-II & Remote Telematics',
    sensorProfile: 'Multi-Driver Facial Enrollment + Geo-Locking',
    cameraPosition: 'Cabin Fleet Camera (Lens 1)',
    zoneRadius: '5.0m Fleet Bubble',
    icon: '🚐'
  },
  'other_machinery': {
    name: 'Other Categories (Tractors / ATVs / Equipment)',
    category: 'Other Vehicle Categories',
    telemetry: 'Ruggedized IP67 Edge Battery',
    sensorProfile: 'Operator Face Verification + Ignition Interlock',
    cameraPosition: 'Roll-Bar Optical Module (Lens 1)',
    zoneRadius: '3.0m Worksite Zone',
    icon: '🚜'
  }
};

let activeVehicleKey = 'four_wheeler';

// --- Document Initialization ---
document.addEventListener('DOMContentLoaded', () => {
  initHeroCanvas();
  initSocketConnection();
  initLeafletMap();
  initControls();
  initCategoryCards();
  fetchInitialState();
  fetchInitialIncidents();
  fetchLiveGps();
  fetchCameraStatus();
  startClock();
  startCameraAutoRefresh();
});

// ===================================================================
// 1. ABSTRACT HERO CANVAS: Biometric Recognition & Cyber Mesh Visuals
//    Strictly vehicle-independent! (No car/bike/truck renders)
// ===================================================================
function initHeroCanvas() {
  const canvas = document.getElementById('heroCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  let width = (canvas.width = window.innerWidth);
  let height = (canvas.height = window.innerHeight);

  window.addEventListener('resize', () => {
    width = canvas.width = window.innerWidth;
    height = canvas.height = window.innerHeight;
  });

  // Cyber Particles
  const particles = [];
  const PARTICLE_COUNT = 65;
  for (let i = 0; i < PARTICLE_COUNT; i++) {
    particles.push({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.7,
      vy: (Math.random() - 0.5) * 0.7,
      radius: Math.random() * 2 + 1,
      alpha: Math.random() * 0.5 + 0.2,
      pulse: Math.random() * Math.PI,
    });
  }

  let radarAngle = 0;

  function render() {
    ctx.clearRect(0, 0, width, height);

    // 1. Connective Cyber Neural Lattice
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.pulse += 0.03;

      if (p.x < 0) p.x = width;
      if (p.x > width) p.x = 0;
      if (p.y < 0) p.y = height;
      if (p.y > height) p.y = 0;

      const currentAlpha = p.alpha + Math.sin(p.pulse) * 0.15;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(0, 240, 255, ${Math.max(0.1, currentAlpha)})`;
      ctx.fill();

      // Connect nearby particles
      for (let j = i + 1; j < particles.length; j++) {
        const p2 = particles[j];
        const dx = p.x - p2.x;
        const dy = p.y - p2.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 130) {
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.strokeStyle = `rgba(0, 240, 255, ${0.12 * (1 - dist / 130)})`;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }
      }
    }

    // 2. Abstract Automotive Security Radar Arc (Right side background)
    const centerX = width * 0.75;
    const centerY = height * 0.5;
    const maxRadius = Math.min(width, height) * 0.38;

    radarAngle += 0.015;

    // Concentric range circles
    for (let r = 80; r <= maxRadius; r += 75) {
      ctx.beginPath();
      ctx.arc(centerX, centerY, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Rotating Radar Sweep Wedge
    const sweepGradient = ctx.createRadialGradient(centerX, centerY, 10, centerX, centerY, maxRadius);
    sweepGradient.addColorStop(0, 'rgba(0, 240, 255, 0.12)');
    sweepGradient.addColorStop(1, 'rgba(0, 240, 255, 0)');

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.arc(centerX, centerY, maxRadius, radarAngle, radarAngle + 0.55);
    ctx.closePath();
    ctx.fillStyle = sweepGradient;
    ctx.fill();

    // Leading edge beam
    ctx.beginPath();
    ctx.moveTo(centerX, centerY);
    ctx.lineTo(centerX + Math.cos(radarAngle + 0.55) * maxRadius, centerY + Math.sin(radarAngle + 0.55) * maxRadius);
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.4)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    requestAnimationFrame(render);
  }

  render();
}

// ===================================================================
// 2. REAL-TIME SOCKET.IO & REST INTEGRATION
// ===================================================================
function initSocketConnection() {
  const host = window.location.origin;
  const sysPill = document.getElementById('systemPill');
  const pillStatusText = document.getElementById('pillStatusText');

  try {
    socket = io(host, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 20,
      reconnectionDelay: 1500,
    });

    socket.on('connect', () => {
      console.log('[Web HUD] Connected to backend gateway via Socket.io:', socket.id);
      if (sysPill) {
        sysPill.classList.remove('offline');
        if (pillStatusText) pillStatusText.textContent = 'ONLINE';
      }
    });

    socket.on('disconnect', () => {
      console.warn('[Web HUD] Socket disconnected from backend');
      if (sysPill) {
        sysPill.classList.add('offline');
        pillStatusText.textContent = 'DISCONNECTED';
      }
    });

    // Real-time Security State Changed
    socket.on('security_state_change', (data) => {
      console.log('[Web HUD] Security state received:', data);
      updateSecurityStateUI(data.state, data.alarmActive);
    });

    // Real-time Siren / Alarm Triggered
    socket.on('alarm_triggered', (data) => {
      console.warn('🚨 [Web HUD] ALARM TRIGGERED:', data);
      triggerAlarmAlertUI(data);
    });

    // Real-time Alarm Silenced
    socket.on('alarm_silenced', () => {
      console.log('[Web HUD] Alarm Silenced');
      silenceAlarmAlertUI();
    });

    // Real-time Live Camera Frame (Base64)
    socket.on('camera_frame', (data) => {
      if (data && data.image_base64) {
        updateCameraFeed(data.image_base64);
      }
    });

    // Real-time GPS Telemetry Update
    socket.on('gps_update', (coords) => {
      if (coords) {
        updateGpsMap(coords);
      }
    });

    // Real-time Incident Alert Logged
    socket.on('incident_alert', (incident) => {
      if (incident) {
        prependIncidentRow(incident);
      }
    });

  } catch (err) {
    console.error('[Web HUD] Socket initialization error:', err);
    if (sysPill) {
      sysPill.classList.add('offline');
      pillStatusText.textContent = 'REST ONLY (NO WS)';
    }
  }
}

// Fetch Initial State from Backend REST
async function fetchInitialState() {
  try {
    const res = await fetch('/api/security/state');
    if (res.ok) {
      const data = await res.json();
      updateSecurityStateUI(data.state, data.alarmActive);
    }
  } catch (err) {
    console.warn('[Web HUD] Initial state fetch error:', err.message);
  }
}

// Update Security State UI across HUD
function updateSecurityStateUI(state, alarmActive) {
  currentSecurityState = state || 'ARMED';
  currentAlarmActive = Boolean(alarmActive);

  const modeBadge = document.getElementById('systemModeTag');
  const hudMetricState = document.getElementById('hudSecurityModeVal');
  const btnArm = document.getElementById('btnArmVehicle');
  const btnDisarm = document.getElementById('btnDisarmVehicle');
  const btnTrusted = document.getElementById('btnTrustedDriver');
  const alarmBanner = document.getElementById('alarmWarningBanner');

  // Clear button active classes
  [btnArm, btnDisarm, btnTrusted].forEach((btn) => {
    if (btn) btn.className = 'ctrl-btn';
  });

  const upperState = currentSecurityState.toUpperCase();

  if (modeBadge) {
    modeBadge.className = 'system-mode-tag ' + upperState.toLowerCase();
    modeBadge.textContent = upperState;
  }
  if (hudMetricState) {
    hudMetricState.textContent = upperState;
  }

  if (upperState === 'ARMED') {
    if (btnArm) btnArm.classList.add('active-arm');
    if (alarmBanner) alarmBanner.style.display = 'none';
    stopEmergencySiren();
    stopTheftMovementTracking();
  } else if (upperState === 'DISARMED') {
    if (btnDisarm) btnDisarm.classList.add('active-disarm');
    if (alarmBanner) alarmBanner.style.display = 'none';
    stopEmergencySiren();
    stopTheftMovementTracking();
  } else if (upperState === 'TRUSTED_DRIVER' || upperState === 'TRUSTED') {
    if (btnTrusted) btnTrusted.classList.add('active-trusted');
    if (alarmBanner) alarmBanner.style.display = 'none';
    stopEmergencySiren();
    stopTheftMovementTracking();
  } else if (upperState === 'ALARM' || currentAlarmActive) {
    if (alarmBanner) alarmBanner.style.display = 'flex';
    playEmergencySiren();
    startTheftMovementTracking();
  }

  // Update ESP32 hardware indicators
  const espSirenLed = document.getElementById('espSirenStatus');
  if (espSirenLed) {
    espSirenLed.textContent = currentAlarmActive ? '110dB ACTIVE' : 'STANDBY';
    espSirenLed.className = 'spec-val ' + (currentAlarmActive ? 'crimson' : 'emerald');
  }
}

function triggerAlarmAlertUI(data) {
  currentAlarmActive = true;
  updateSecurityStateUI('ALARM', true);
  playEmergencySiren();

  // Show exact location where the intruder image was captured
  if (data) {
    const gps = data.gps || data.coords;
    if (gps) {
      const gLat = parseFloat(gps.latitude !== undefined ? gps.latitude : gps.lat);
      const gLng = parseFloat(gps.longitude !== undefined ? gps.longitude : gps.lng);
      if (!isNaN(gLat) && !isNaN(gLng)) {
        updateGpsMap({
          latitude: gLat,
          longitude: gLng,
          speed: 0,
          location_name: `Exact Capture Spot: ${gps.location_name || 'Vehicle Incident Point'}`
        });
      }
    }
  }

  const banner = document.getElementById('alarmWarningBanner');
  const reasonText = document.getElementById('alarmReasonText');
  if (banner) banner.style.display = 'flex';
  if (reasonText) {
    reasonText.textContent = (data && data.reason) || 'Unauthorized Occupant Detected via Facial Biometrics';
  }
}

function silenceAlarmAlertUI() {
  currentAlarmActive = false;
  stopEmergencySiren();
  clearTheftMovementTrack();
  updateSecurityStateUI('ARMED', false);
  const banner = document.getElementById('alarmWarningBanner');
  if (banner) banner.style.display = 'none';
}

// ===================================================================
// 3. REMOTE CONTROL COMMANDS
// ===================================================================
function initControls() {
  const btnArm = document.getElementById('btnArmVehicle');
  const btnDisarm = document.getElementById('btnDisarmVehicle');
  const btnTrusted = document.getElementById('btnTrustedDriver');
  const btnTriggerSiren = document.getElementById('btnTriggerSiren');
  const btnSilenceSiren = document.getElementById('btnSilenceSiren');
  const btnSnapshot = document.getElementById('btnCaptureSnapshot');
  const audioToggle = document.getElementById('audioAlarmToggle');
  const vehicleSelect = document.getElementById('consoleVehicleSelect');

  if (btnArm) {
    btnArm.addEventListener('click', () => sendSecurityCommand('ARM'));
  }
  if (btnDisarm) {
    btnDisarm.addEventListener('click', () => sendSecurityCommand('DISARM'));
  }
  if (btnTrusted) {
    btnTrusted.addEventListener('click', () => sendSecurityCommand('TRUSTED'));
  }
  if (btnTriggerSiren) {
    btnTriggerSiren.addEventListener('click', () => sendSirenAction('activate'));
  }
  if (btnSilenceSiren) {
    btnSilenceSiren.addEventListener('click', () => sendSirenAction('stop'));
  }
  if (btnSnapshot) {
    btnSnapshot.addEventListener('click', triggerManualSnapshot);
  }

  if (audioToggle) {
    audioToggle.addEventListener('change', (e) => {
      isAudioAlertEnabled = e.target.checked;
      if (!isAudioAlertEnabled) {
        stopWebAudioSiren();
      }
    });
  }

  if (vehicleSelect) {
    vehicleSelect.addEventListener('change', (e) => {
      switchVehicleCategory(e.target.value);
    });
  }
}

async function sendSecurityCommand(cmd) {
  try {
    const res = await fetch('/api/security/command', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: cmd }),
    });
    const data = await res.json();
    if (data.success) {
      updateSecurityStateUI(data.state, data.alarmActive);
    }
  } catch (err) {
    console.error('[Web HUD] Failed to dispatch command:', err);
  }
}

async function sendSirenAction(action) {
  try {
    const res = await fetch('/api/security/siren', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (data.success) {
      updateSecurityStateUI(data.state, data.alarmActive);
    }
  } catch (err) {
    console.error('[Web HUD] Failed to dispatch siren action:', err);
  }
}

async function triggerManualSnapshot() {
  const btn = document.getElementById('btnCaptureSnapshot');
  if (btn) {
    btn.textContent = '📸 Capturing...';
    btn.disabled = true;
  }
  try {
    const res = await fetch('/api/camera/capture', { method: 'POST' });
    const data = await res.json();
    if (data.success) {
      alert('Snapshot Captured Successfully! Added to Evidence Vault.');
      fetchInitialIncidents();
    } else {
      alert(data.error || 'Camera offline. Ensure AI Vision Engine is running.');
    }
  } catch (err) {
    alert('Failed to capture snapshot: ' + err.message);
  } finally {
    if (btn) {
      btn.innerHTML = `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg> Capture Snapshot`;
      btn.disabled = false;
    }
  }
}

// ===================================================================
// 4. LIVE CAMERA STREAM & REFRESH LOGIC
// ===================================================================
let localWebcamStream = null;

function updateCameraFeed(base64Data) {
  const img = document.getElementById('cameraFeed');
  const standby = document.getElementById('cameraStandby');
  const hudBadge = document.getElementById('camStatusBadge');

  if (img && base64Data) {
    img.src = 'data:image/jpeg;base64,' + base64Data;
    img.style.display = 'block';
    if (standby) standby.classList.add('hidden');
    if (hudBadge) {
      hudBadge.innerHTML = `<span class="pulse-dot"></span> CABIN OPTICAL LINK LIVE`;
      hudBadge.style.color = '#10b981';
    }
  }
}

async function fetchCameraStatus() {
  try {
    const res = await fetch('/api/camera/status');
    const standby = document.getElementById('cameraStandby');
    const img = document.getElementById('cameraFeed');
    const fpsBadge = document.getElementById('cameraFpsBadge');

    if (res.ok) {
      const status = await res.json();
      if (fpsBadge) {
        fpsBadge.textContent = status.fps > 0 ? `${status.fps} FPS` : 'STANDBY';
      }

      if (status.connected) {
        if (img) {
          img.src = '/api/camera/stream?t=' + Date.now();
          img.style.display = 'block';
        }
        if (standby) standby.classList.add('hidden');
        return;
      }
    }
    
    // Fallback: If hardware camera engine is in standby, check for latest evidence snapshot so monitor is never blank
    if (standby && img) {
      try {
        const incRes = await fetch('/api/incidents');
        if (incRes.ok) {
          const incs = await incRes.json();
          if (incs.length > 0 && incs[0].image_id) {
            img.src = `/api/evidence/snapshot/${incs[0].image_id}`;
            img.style.display = 'block';
            standby.classList.add('hidden');
            const hudBadge = document.getElementById('camStatusBadge');
            if (hudBadge) {
              hudBadge.innerHTML = `<span class="pulse-dot" style="background:#f59e0b;"></span> LAST EVIDENCE SNAPSHOT`;
              hudBadge.style.color = '#f59e0b';
            }
            if (fpsBadge) fpsBadge.textContent = 'CACHED';
            return;
          }
        }
      } catch (e) {}
      
      // If no snapshot exists either, show standby message
      standby.classList.remove('hidden');
    }
  } catch (e) {}
}

function startCameraAutoRefresh() {
  setInterval(async () => {
    fetchCameraStatus();
  }, 4000);
}

// In-Browser Local Camera Toggle for Monitoring
async function toggleLocalBrowserWebcam() {
  const videoElem = document.getElementById('localWebcamVideo');
  const imgElem = document.getElementById('cameraFeed');
  const standby = document.getElementById('cameraStandby');
  const hudBadge = document.getElementById('camStatusBadge');

  if (localWebcamStream) {
    // Stop local camera
    localWebcamStream.getTracks().forEach(t => t.stop());
    localWebcamStream = null;
    if (videoElem) videoElem.style.display = 'none';
    if (imgElem) imgElem.style.display = 'block';
    if (hudBadge) hudBadge.innerHTML = `<span class="pulse-dot"></span> OPTICAL LINK`;
    fetchCameraStatus();
    return false;
  } else {
    try {
      localWebcamStream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 } });
      if (videoElem) {
        videoElem.srcObject = localWebcamStream;
        videoElem.style.display = 'block';
      }
      if (imgElem) imgElem.style.display = 'none';
      if (standby) standby.classList.add('hidden');
      if (hudBadge) {
        hudBadge.innerHTML = `<span class="pulse-dot"></span> BROWSER WEBCAM ACTIVE (LIVE)`;
        hudBadge.style.color = '#10b981';
      }
      return true;
    } catch (err) {
      alert('Unable to access webcam: ' + err.message);
      return false;
    }
  }
}

// ===================================================================
// 5. LIVE SATELLITE GPS MAP EMBED (100% Free OpenStreetMap & ESRI - NO API KEY REQUIRED)
// ===================================================================
function initLeafletMap() {
  const mapElem = document.getElementById('leafletMap');
  if (!mapElem || typeof L === 'undefined') return;

  const defaultLat = 13.044266;
  const defaultLng = 74.977950;

  try {
    leafletMap = L.map('leafletMap', {
      center: [defaultLat, defaultLng],
      zoom: 16,
      zoomControl: true,
      attributionControl: false,
    });

    // 100% Free OpenStreetMap Standard & Humanitarian Tiles - NEVER REQUIRES API KEY
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap contributors'
    }).addTo(leafletMap);

    // Custom Neon Radar Pin Marker
    const customMarkerIcon = L.divIcon({
      className: 'custom-vehicle-radar-marker',
      html: `
        <div style="position:relative; width:36px; height:36px; display:flex; align-items:center; justify-content:center;">
          <div style="position:absolute; width:36px; height:36px; border-radius:50%; background:rgba(0, 240, 255, 0.35); animation:pulse-glow 1.8s infinite ease-out;"></div>
          <div style="position:absolute; width:16px; height:16px; border-radius:50%; background:#00f0ff; box-shadow:0 0 16px #00f0ff; border:2px solid #ffffff;"></div>
        </div>
      `,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });

    vehicleMarker = L.marker([defaultLat, defaultLng], { icon: customMarkerIcon }).addTo(leafletMap);

    radarPulseCircle = L.circle([defaultLat, defaultLng], {
      color: '#00f0ff',
      fillColor: 'rgba(0, 240, 255, 0.15)',
      fillOpacity: 0.2,
      radius: 50,
      weight: 2,
    }).addTo(leafletMap);

    // Invalidate size after container renders
    setTimeout(() => {
      if (leafletMap) leafletMap.invalidateSize();
    }, 400);

  } catch (err) {
    console.error('[Web HUD] Leaflet Map init error:', err);
  }
}

async function fetchLiveGps() {
  try {
    const res = await fetch('/api/gps');
    if (res.ok) {
      const data = await res.json();
      updateGpsMap(data);
    }
  } catch (err) {
    console.warn('[Web HUD] GPS fetch error:', err.message);
  }
}

function updateGpsMap(coords) {
  if (!coords) return;
  // Unpack coords if nested under coords.coords or coords.data
  const c = coords.coords || coords.data || coords;
  const lat = parseFloat(c.latitude !== undefined ? c.latitude : c.lat);
  const lng = parseFloat(c.longitude !== undefined ? c.longitude : c.lng);

  if (isNaN(lat) || isNaN(lng)) return;

  const latElem = document.getElementById('gpsLatVal');
  const lngElem = document.getElementById('gpsLngVal');
  const speedElem = document.getElementById('gpsSpeedVal');
  const locElem = document.getElementById('gpsLocationName');
  const mapLink = document.getElementById('gpsMapsLink');

  if (latElem) latElem.textContent = lat.toFixed(5);
  if (lngElem) lngElem.textContent = lng.toFixed(5);
  const speedVal = c.speed !== undefined ? Number(c.speed) : 0;
  if (speedElem) speedElem.textContent = `${speedVal} km/h`;
  if (locElem && c.location_name) locElem.textContent = c.location_name;
  if (mapLink) mapLink.href = `https://www.google.com/maps?q=${lat},${lng}`;

  if (leafletMap && vehicleMarker) {
    const newLatLng = [lat, lng];
    vehicleMarker.setLatLng(newLatLng);
    if (radarPulseCircle) radarPulseCircle.setLatLng(newLatLng);
    leafletMap.panTo(newLatLng);

    // Track vehicle route ONLY when vehicle is actually traveling / moving
    if (speedVal > 0) {
      recordVehicleMovementIfMoving(lat, lng, speedVal);
    }
  }
}

// Authentic Real-Time Vehicle Motion Tracking
// Tracks the vehicle's movement only when it is actually traveling/moving (speed > 0 or position delta > 15m)
function recordVehicleMovementIfMoving(newLat, newLng, speed) {
  if (!leafletMap) return;

  if (theftRoutePoints.length === 0) {
    theftRoutePoints = [[newLat, newLng]];
    return;
  }

  const lastPoint = theftRoutePoints[theftRoutePoints.length - 1];
  // Calculate approximate distance moved in meters
  const dLat = (newLat - lastPoint[0]) * 111320;
  const dLng = (newLng - lastPoint[1]) * (111320 * Math.cos(newLat * (Math.PI / 180)));
  const distMeters = Math.sqrt(dLat * dLat + dLng * dLng);

  // Only extend the pursuit path if vehicle has actually traveled/moved (> 15m or speed > 0)
  if (distMeters >= 15 || (speed && speed > 0)) {
    theftRoutePoints.push([newLat, newLng]);

    if (!theftRoutePolyline) {
      theftRoutePolyline = L.polyline(theftRoutePoints, {
        color: '#ff3366',
        weight: 5,
        opacity: 0.9,
        dashArray: '6, 8',
        lineCap: 'round'
      }).addTo(leafletMap);
    } else {
      theftRoutePolyline.setLatLngs(theftRoutePoints);
    }
  }
}

function clearTheftMovementTrack() {
  theftRoutePoints = [];
  if (theftRoutePolyline && leafletMap) {
    leafletMap.removeLayer(theftRoutePolyline);
    theftRoutePolyline = null;
  }
}

function startTheftMovementTracking() {
  // Pinpoints exact location without fabricating fake movements
  if (leafletMap && vehicleMarker) {
    const currentPos = vehicleMarker.getLatLng();
    theftRoutePoints = [[currentPos.lat, currentPos.lng]];
  }
}

function stopTheftMovementTracking() {
  clearTheftMovementTrack();
}

// ===================================================================
// 6. INCIDENTS & EVIDENCE HISTORY
// ===================================================================
async function fetchInitialIncidents() {
  try {
    const res = await fetch('/api/incidents');
    if (res.ok) {
      const list = await res.json();
      const tbody = document.getElementById('incidentsTableBody');
      if (tbody) {
        tbody.innerHTML = '';
        if (list.length === 0) {
          tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#64748b; padding:24px;">No security breaches recorded. Perimeter secure.</td></tr>`;
          return;
        }
        list.slice(0, 6).forEach((inc) => {
          prependIncidentRow(inc);
        });
      }
    }
  } catch (err) {
    console.warn('[Web HUD] Incidents fetch error:', err.message);
  }
}

function prependIncidentRow(inc) {
  const tbody = document.getElementById('incidentsTableBody');
  if (!tbody) return;

  // Remove empty placeholder row if present
  if (tbody.children.length === 1 && tbody.children[0].textContent.includes('No security breaches')) {
    tbody.innerHTML = '';
  }

  const row = document.createElement('tr');
  const dateStr = inc.timestamp ? new Date(inc.timestamp).toLocaleTimeString() : 'Just now';
  const eventLabel = (inc.event_type || 'THEFT_ATTEMPT').replace(/_/g, ' ').toUpperCase();
  const confPercent = Math.round(parseFloat(inc.confidence || 0.95) * 100);

  let snapLink = '-';
  if (inc.image_id) {
    snapLink = `<a href="/api/evidence/snapshot/${inc.image_id}" target="_blank" style="color:#00f0ff; text-decoration:none;">View Snapshot</a>`;
  }

  row.innerHTML = `
    <td><span class="system-pill" style="font-size:0.68rem; padding:2px 8px;">${dateStr}</span></td>
    <td style="color:#ff3366; font-weight:700;">${eventLabel}</td>
    <td>${confPercent}% match</td>
    <td>${inc.gps ? (inc.gps.location_name || 'Active GPS') : 'Sensor Zone 1'}</td>
    <td>${snapLink}</td>
  `;

  tbody.insertBefore(row, tbody.firstChild);
}

// ===================================================================
// 7. UNIVERSAL VEHICLE CATEGORY SWITCHER
// ===================================================================
function initCategoryCards() {
  const cards = document.querySelectorAll('.category-card');
  cards.forEach((card) => {
    card.addEventListener('click', () => {
      const catKey = card.getAttribute('data-cat');
      if (catKey && VEHICLE_CATEGORIES[catKey]) {
        switchVehicleCategory(catKey);
      }
    });
  });
}

function switchVehicleCategory(key) {
  if (!VEHICLE_CATEGORIES[key]) return;
  activeVehicleKey = key;
  const data = VEHICLE_CATEGORIES[key];

  // Update card highlights
  document.querySelectorAll('.category-card').forEach((c) => {
    c.classList.toggle('selected', c.getAttribute('data-cat') === key);
  });

  // Update console dropdown
  const select = document.getElementById('consoleVehicleSelect');
  if (select) select.value = key;

  // Update HUD Display Metrics
  const activeNameElem = document.getElementById('activeVehicleCategoryName');
  const activeTelemetryElem = document.getElementById('activeVehicleTelemetry');
  const activeSensorElem = document.getElementById('activeVehicleSensor');
  const activeZoneElem = document.getElementById('activeVehicleZone');

  if (activeNameElem) activeNameElem.textContent = `${data.icon} ${data.name}`;
  if (activeTelemetryElem) activeTelemetryElem.textContent = data.telemetry;
  if (activeSensorElem) activeSensorElem.textContent = data.sensorProfile;
  if (activeZoneElem) activeZoneElem.textContent = data.zoneRadius;

  console.log(`[Web HUD] Universal Vehicle Profile Switched: ${data.name}`);
}

// ===================================================================
// 8. WEB AUDIO DEFENSE SYNTHESIZER
// ===================================================================
function startWebAudioSiren() {
  if (!isAudioAlertEnabled || sirenOscillator) return;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    audioContext = new AudioContext();

    sirenOscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();

    sirenOscillator.type = 'sawtooth';
    sirenOscillator.frequency.setValueAtTime(600, audioContext.currentTime);

    // Siren pitch modulation
    const lfo = audioContext.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(1.5, audioContext.currentTime);

    const lfoGain = audioContext.createGain();
    lfoGain.gain.setValueAtTime(300, audioContext.currentTime);

    lfo.connect(lfoGain);
    lfoGain.connect(sirenOscillator.frequency);

    gainNode.gain.setValueAtTime(0.12, audioContext.currentTime); // Safe volume
    sirenOscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);

    sirenOscillator.start();
    lfo.start();
  } catch (e) {
    console.warn('[Web Audio] Siren synthesis error:', e);
  }
}

function stopWebAudioSiren() {
  if (sirenOscillator) {
    try {
      sirenOscillator.stop();
      sirenOscillator.disconnect();
    } catch (e) {}
    sirenOscillator = null;
  }
  if (audioContext) {
    try {
      audioContext.close();
    } catch (e) {}
    audioContext = null;
  }
}

// ===================================================================
// 9. SYSTEM CLOCK
// ===================================================================
function startClock() {
  function update() {
    const el = document.getElementById('hudClock');
    if (el) {
      const now = new Date();
      el.textContent = now.toTimeString().split(' ')[0] + ' UTC' + (now.getTimezoneOffset() > 0 ? '-' : '+');
    }
  }
  update();
  setInterval(update, 1000);
}

