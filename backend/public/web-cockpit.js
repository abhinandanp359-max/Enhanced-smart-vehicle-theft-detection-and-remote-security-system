/**
 * backend/public/web-cockpit.js
 * Drives the VehicleGuard AI Commercial Platform:
 * - Responsive Sidebar & View Navigation
 * - Overview Monitoring, 4 Security Cards, Recent Activity
 * - Shared Live AI Camera (YuNet + SFace via /api/biometrics/verify-frame) + Gateway Stream Fallback
 * - AI Face Training & Registered Models Grid (/api/biometrics/models & /train)
 * - Clean Vehicle Control Center (Arm, Trusted Driver, Disarm, 110dB Siren Relay)
 * - Multi-View OpenStreetMap Leaflet Radar
 * - Alerts & Theft Evidence Vault (Acknowledge, Resolve, Save)
 * - Post-Registration Mobile App QR & Website Handover Modal
 */
(function () {
  const VIEW_META = {
    overview: 'Dashboard Overview',
    surveillance: 'Live Cabin Monitoring',
    training: 'AI Face Training',
    control: 'Vehicle Control Center',
    fleet: 'Dealer Fleet & Registration',
    evidence: 'Alerts & Theft Evidence',
  };

  const state = {
    activeView: 'overview',
    securityMode: 'ARMED',
    alarmActive: false,
    coords: {
      lat: 13.044266,
      lng: 74.97795,
      speed: 0,
      location_name: 'Solapur-Mangalore Highway Corridor, Moodabidri',
      google_maps_url: 'https://www.google.com/maps?q=13.044266,74.97795',
    },
    vehicleProfile: {
      plate: 'KA-19-MG-2026',
      name: 'Modern Luxury SUV',
      model: 'Modern Luxury SUV',
      ownerName: 'Abhinav',
      image: '/car_suv.jpg',
    },
    trainedModels: [],
    incidents: [],
    incidentFilter: 'all',
    aiCameraActive: false,
    aiEngineRunning: false,
    gatewayStreamActive: false,
    lastDetection: null,
    unauthorizedSince: null,
    lastFaceSeenAt: 0,
    intruderAlertedThisVisit: false,
  };

  let aiStream = null;
  let aiRafId = null;
  let verifyTimerId = null;
  let streamPushTimerId = null;
  let pollTimerId = null;
  let inFlightVerify = false;

  // Map registry keyed by container id
  const maps = {
    overviewGpsMap: { instance: null, marker: null },
    survGpsMap: { instance: null, marker: null },
    controlGpsMap: { instance: null, marker: null },
  };

  // =========================================================================
  // NAVIGATION & RESPONSIVE SIDEBAR DRAWER
  // =========================================================================
  window.toggleMobileSidebar = function toggleMobileSidebar(forceOpen) {
    const isOpen = document.body.classList.contains('vg-sidebar-open');
    const next = typeof forceOpen === 'boolean' ? forceOpen : !isOpen;
    document.body.classList.toggle('vg-sidebar-open', next);
  };

  window.navigatePlatformView = function navigatePlatformView(viewId, opts = {}) {
    if (!VIEW_META[viewId]) viewId = 'overview';
    state.activeView = viewId;

    // Close mobile drawer on navigation
    window.toggleMobileSidebar(false);

    // Stop registration camera when leaving fleet view
    if (viewId !== 'fleet' && typeof window.stopOnboardCamera === 'function') {
      try { window.stopOnboardCamera(); } catch (e) {}
    }

    // Update views
    document.querySelectorAll('.vg-view').forEach((sec) => {
      sec.classList.toggle('active', sec.id === `view-${viewId}`);
    });

    // Update sidebar active state
    document.querySelectorAll('.vg-nav-item[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-view') === viewId);
    });

    // Update topbar title & Dashboard button active highlight
    const titleEl = document.getElementById('topbarViewTitle');
    if (titleEl) titleEl.textContent = VIEW_META[viewId];
    const dashTopBtn = document.getElementById('topbarDashboardBtn');
    if (dashTopBtn) {
      dashTopBtn.style.background = viewId === 'overview' ? 'rgba(16, 185, 129, 0.22)' : '';
      dashTopBtn.style.borderColor = viewId === 'overview' ? 'var(--vg-emerald-bright)' : '';
      dashTopBtn.style.color = viewId === 'overview' ? 'var(--vg-emerald-bright)' : '';
    }

    // Reattach active camera stream to currently visible camera stage
    attachCameraStreamToVisibleStage();

    // Refresh relevant data & Leaflet map sizes
    if (viewId === 'fleet' && typeof window.loadFleetDirectory === 'function') {
      window.loadFleetDirectory();
      if (opts.scrollToForm) {
        const card = document.getElementById('part1RegistrationCard');
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
    if (viewId === 'surveillance') {
      syncGatewayCameraStatus().then(() => {
        if (!state.aiCameraActive && !state.gatewayStreamActive) {
          window.toggleSharedAiCamera(true);
        }
      });
    }
    if (viewId === 'training') loadTrainedModels();
    if (viewId === 'evidence' || viewId === 'overview') loadCockpitIncidents();

    setTimeout(() => {
      syncMapsForActiveView();
    }, 120);
  };

  window.initWebCockpit = function initWebCockpit() {
    syncAllData();
    if (!pollTimerId) {
      pollTimerId = setInterval(() => {
        if (document.getElementById('dealerProtectedContent')?.style.display !== 'none') {
          syncSecurityState();
          syncGatewayCameraStatus();
          loadCockpitIncidents();
        }
      }, 1500);
    }

    const params = new URLSearchParams(window.location.search);
    const reqView = params.get('view') || params.get('tab');
    if (reqView === 'control') {
      window.navigatePlatformView('control');
    } else if (reqView && VIEW_META[reqView]) {
      window.navigatePlatformView(reqView);
    } else {
      window.navigatePlatformView('fleet');
    }
  };

  function syncAllData() {
    syncSecurityState();
    loadVehicleProfile();
    loadTrainedModels();
    loadCockpitIncidents();
    syncGatewayCameraStatus();
  }

  async function syncSecurityState() {
    try {
      const res = await fetch('/api/security/state');
      if (!res.ok) return;
      const data = await res.json();
      const prevAlarm = Boolean(state.alarmActive);
      const nextMode = data.state || 'ARMED';
      const nextAlarm = Boolean(data.alarmActive) || nextMode === 'ALARM';

      state.securityMode = nextMode;
      state.alarmActive = nextAlarm;
      if (nextMode === 'TRUSTED_DRIVER' || nextMode === 'DISARMED') {
        state.unauthorizedSince = null;
        state.intruderAlertedThisVisit = false;
      }
      if (!prevAlarm && nextAlarm && typeof window.startDealerSiren === 'function') {
        window.startDealerSiren();
      } else if (prevAlarm && !nextAlarm) {
        if (typeof window.stopDealerSiren === 'function') window.stopDealerSiren();
        if (typeof window.closeWebAlertModal === 'function') window.closeWebAlertModal();
      }
      if (data.coords) state.coords = { ...state.coords, ...data.coords };
      renderSecurityAndVehicleUI();
      syncMapsForActiveView();
    } catch (e) {}
  }

  async function loadVehicleProfile() {
    try {
      const res = await fetch('/api/vehicle/profile');
      if (!res.ok) return;
      const prof = await res.json();
      state.vehicleProfile = { ...state.vehicleProfile, ...prof };
      renderSecurityAndVehicleUI();
    } catch (e) {}
  }

  async function loadTrainedModels() {
    try {
      const res = await fetch('/api/biometrics/models', { credentials: 'same-origin' });
      if (res.status === 401) {
        if (typeof window.lockDealerUI === 'function') window.lockDealerUI('Session expired. Please sign in again.');
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      state.trainedModels = data.models || [];
      renderTrainedModels();
    } catch (e) {}
  }
  window.loadTrainedModels = loadTrainedModels;

  async function loadCockpitIncidents() {
    try {
      const res = await fetch('/api/incidents');
      if (!res.ok) return;
      state.incidents = await res.json();
      renderRecentActivity();
      renderEvidenceVault();
    } catch (e) {}
  }

  async function syncGatewayCameraStatus() {
    if (state.aiCameraActive) return;
    try {
      const [camRes, engRes] = await Promise.all([
        fetch('/api/camera/status'),
        fetch('/api/ai-engine/status'),
      ]);
      if (engRes.ok) {
        const engData = await engRes.json();
        state.aiEngineRunning = Boolean(engData.running);
      }
      if (camRes.ok) {
        const data = await camRes.json();
        state.gatewayStreamActive = Boolean(data.connected);
      }
      updateGatewayStreamFallback();
    } catch (e) {}
  }

  function updateGatewayStreamFallback() {
    if (state.aiCameraActive) return;
    const isRunningOrLive = state.gatewayStreamActive || state.aiEngineRunning;
    const imgIds = ['ovGatewayStreamImg', 'survGatewayStreamImg'];
    const standbyIds = ['ovCameraStandby', 'survCameraStandby'];

    imgIds.forEach((id, idx) => {
      const imgEl = document.getElementById(id);
      const stEl = document.getElementById(standbyIds[idx]);
      if (state.gatewayStreamActive) {
        if (imgEl) {
          if (!imgEl.src || !imgEl.src.startsWith('data:image')) {
            imgEl.src = `/api/camera/latest?t=${Date.now()}`;
          }
          imgEl.style.display = 'block';
        }
        if (stEl) stEl.style.display = 'none';
      } else {
        if (imgEl) imgEl.style.display = 'none';
        if (stEl) stEl.style.display = 'flex';
      }
    });

    const badgeText = state.gatewayStreamActive
      ? 'LIVE • OPENCV AI'
      : state.aiEngineRunning
        ? 'INITIALIZING OPENCV...'
        : 'STANDBY';
    updateCameraBadges(badgeText, isRunningOrLive);

    const ovBar = document.getElementById('ovAuthStatusBar');
    const survBar = document.getElementById('survAuthStatusBar');
    if (state.gatewayStreamActive) {
      if (ovBar) {
        ovBar.textContent = 'LIVE — OpenCV AI Surveillance Engine streaming & verifying faces';
        ovBar.className = 'vg-auth-status-bar authorized';
      }
      if (survBar) {
        survBar.textContent = `LIVE • Watching inside vehicle (${state.vehicleProfile?.plate || 'CABIN CAM'})`;
        survBar.className = 'vg-auth-status-bar authorized';
      }
    } else if (state.aiEngineRunning) {
      if (ovBar) ovBar.textContent = 'Launching Python OpenCV AI Engine window (loading YOLOv8 & SFace)...';
      if (survBar) survBar.textContent = 'Opening OpenCV Live Cabin Feed...';
    } else {
      if (ovBar) {
        ovBar.textContent = 'Verification Idle — Click Start AI Camera to open OpenCV AI Engine';
        ovBar.className = 'vg-auth-status-bar';
      }
      if (survBar) {
        survBar.textContent = 'STANDBY — Click Start Live Monitoring to open camera feed';
        survBar.className = 'vg-auth-status-bar';
      }
    }
  }

  // =========================================================================
  // VEHICLE & SECURITY UI RENDERING
  // =========================================================================
  function renderSecurityAndVehicleUI() {
    const p = state.vehicleProfile || {};
    const c = state.coords || {};
    const mode = state.securityMode;
    const alarm = state.alarmActive;

    const imgSrc = p.image || '/car_suv.jpg';
    const vehName = p.name || p.model || 'Modern Luxury SUV';
    const vehPlate = p.plate || 'KA-19-MG-2026';
    const vehOwner = p.ownerName ? `Owner: ${p.ownerName}` : 'Authorized Telemetry Active';

    ['sidebarVehImg', 'ovVehImg', 'ctrlVehImg'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.src = imgSrc;
    });
    setText('sidebarVehPlate', vehPlate);
    setText('ovVehName', vehName);
    setText('ovVehPlate', vehPlate);
    setText('ovVehOwner', vehOwner);
    setText('ctrlVehName', vehName);
    setText('ctrlVehPlate', vehPlate);
    setText('ctrlVehOwner', vehOwner);

    // Coordinates & Speed
    const lat = Number(c.lat || c.latitude || 13.044266);
    const lng = Number(c.lng || c.longitude || 74.97795);
    const speedVal = Number(c.speed || 0);
    const locName = c.location_name || 'Moodabidri, Karnataka';
    const coordStr = `${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E`;
    const speedStr = speedVal > 0 ? `${speedVal} km/h (Moving)` : '0 km/h (Stationary)';
    const gmapsUrl = c.google_maps_url || `https://www.google.com/maps?q=${lat},${lng}`;

    setText('ovGpsLocation', locName);
    setText('ovGpsCoords', coordStr);
    setText('ovVehicleSpeed', speedStr);
    setText('survGpsLocation', locName);
    setText('survGpsCoords', coordStr);
    setText('ctrlGpsLocation', locName);
    setText('ctrlGpsCoords', coordStr);

    const survLink = document.getElementById('survGoogleMapsLink');
    const ctrlLink = document.getElementById('ctrlGoogleMapsLink');
    if (survLink) survLink.href = gmapsUrl;
    if (ctrlLink) ctrlLink.href = gmapsUrl;

    // Security Mode Pills
    let modeLabel = 'PERIMETER ARMED';
    let badgeClass = 'vg-badge armed';
    if (alarm) {
      modeLabel = 'INTRUSION ALARM';
      badgeClass = 'vg-badge alarm';
    } else if (mode === 'TRUSTED_DRIVER') {
      modeLabel = 'TRUSTED DRIVER';
      badgeClass = 'vg-badge trusted';
    } else if (mode === 'DISARMED') {
      modeLabel = 'DISARMED';
      badgeClass = 'vg-badge disarmed';
    }

    setText('sidebarVehMode', modeLabel);
    ['ovSecurityBadge', 'ctrlSecurityBadge', 'ovControlModeLabel'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.textContent = modeLabel;
        el.className = badgeClass;
      }
    });
    document.querySelectorAll('.js-fs-mode-badge').forEach((el) => {
      el.textContent = modeLabel;
      el.className = `${badgeClass} js-fs-mode-badge`;
    });

    // Global Alarm Banner + Warning Details + Fullscreen Alert
    const alarmBanner = document.getElementById('globalAlarmBanner');
    if (alarmBanner) alarmBanner.style.display = alarm ? 'flex' : 'none';
    setText('globalAlarmLocation', `Location: ${locName} (${coordStr})`);
    const alarmMapLink = document.getElementById('globalAlarmMapsLink');
    if (alarmMapLink) alarmMapLink.href = gmapsUrl;
    document.querySelectorAll('.vg-fs-alert-banner').forEach((el) => el.classList.toggle('active', alarm));
    document.querySelectorAll('.js-fs-alert-text').forEach((el) => {
      el.textContent = `WARNING: Unauthorized intruder detected! Location: ${locName} (${coordStr})`;
    });

    // Control Center, Overview & Fullscreen Live Mode Buttons
    const isArmed = mode === 'ARMED' && !alarm;
    const isTrusted = mode === 'TRUSTED_DRIVER';
    const isDisarmed = mode === 'DISARMED';
    ['ctrlBtnArm', 'ovBtnArm'].forEach((id) => document.getElementById(id)?.classList.toggle('active', isArmed));
    ['ctrlBtnTrusted', 'ovBtnTrusted'].forEach((id) => document.getElementById(id)?.classList.toggle('active', isTrusted));
    ['ctrlBtnDisarm', 'ovBtnDisarm'].forEach((id) => document.getElementById(id)?.classList.toggle('active', isDisarmed));
    document.querySelectorAll('.js-fs-arm').forEach((b) => b.classList.toggle('active', isArmed));
    document.querySelectorAll('.js-fs-trusted').forEach((b) => b.classList.toggle('active', isTrusted));
    document.querySelectorAll('.js-fs-disarm').forEach((b) => b.classList.toggle('active', isDisarmed));
    document.querySelectorAll('.js-fs-siren').forEach((b) => {
      b.classList.toggle('active', alarm);
      b.textContent = alarm ? 'Silence Siren' : 'Siren';
    });

    const ovBar = document.getElementById('ovAuthStatusBar');
    const survBar = document.getElementById('survAuthStatusBar');
    if (mode === 'TRUSTED_DRIVER') {
      if (ovBar) {
        ovBar.textContent = 'TRUSTED DRIVER ACTIVE — Authorized mobile handover mode';
        ovBar.className = 'vg-auth-status-bar authorized';
      }
      if (survBar) {
        survBar.textContent = 'TRUSTED DRIVER ACTIVE — Authorized driver access enabled';
        survBar.className = 'vg-auth-status-bar authorized';
      }
    } else if (mode === 'DISARMED') {
      if (ovBar) {
        ovBar.textContent = 'SYSTEM DISARMED — Intrusion monitoring & alarms paused';
        ovBar.className = 'vg-auth-status-bar';
      }
      if (survBar) {
        survBar.textContent = 'SYSTEM DISARMED — Surveillance paused by owner/app';
        survBar.className = 'vg-auth-status-bar';
      }
    } else if (alarm) {
      if (ovBar) {
        ovBar.textContent = 'SIREN & ALARM ACTIVE — Emergency deterrent engaged!';
        ovBar.className = 'vg-auth-status-bar unauthorized';
      }
      if (survBar) {
        survBar.textContent = 'SIREN & ALARM ACTIVE — Deterrent sounding!';
        survBar.className = 'vg-auth-status-bar unauthorized';
      }
    }

    // Siren Relay Controls (Overview Quick Button + Control Center Card)
    ['ctrlSirenBadge', 'ovSirenBadge'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.textContent = alarm ? 'SIREN SOUNDING' : 'STANDBY';
        el.className = alarm ? 'vg-badge alarm' : 'vg-badge live';
      }
    });
    ['ctrlSirenBtn', 'ovSirenQuickBtn'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.textContent = alarm ? 'Silence 110dB Siren' : 'Manual Siren Test (110dB)';
        el.className = alarm ? 'btn-primary danger' : 'btn-secondary';
      }
    });
  }

  window.sendCockpitSecurityMode = async function sendCockpitSecurityMode(targetMode) {
    if (targetMode === 'DISARMED') {
      const ok = confirm('Disarming pauses automated theft detection & sirens. Continue?');
      if (!ok) return;
    }
    try {
      const res = await fetch('/api/security/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: targetMode }),
      });
      if (res.ok) {
        const data = await res.json();
        state.securityMode = data.state;
        state.alarmActive = Boolean(data.alarmActive);
        state.unauthorizedSince = null;
        state.intruderAlertedThisVisit = false;
        if (!state.alarmActive && typeof window.stopDealerSiren === 'function') window.stopDealerSiren();
        renderSecurityAndVehicleUI();
        syncMapsForActiveView();
      }
    } catch (err) {
      alert('Command failed: ' + err.message);
    }
  };

  window.toggleCockpitSiren = async function toggleCockpitSiren(forceState) {
    const activate = typeof forceState === 'boolean' ? forceState : !state.alarmActive;
    if (activate) {
      const ok = confirm('Activate 110dB Emergency Siren across Web & Mobile?');
      if (!ok) return;
    }
    try {
      const res = await fetch('/api/security/siren', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: activate ? 'activate' : 'deactivate' }),
      });
      if (res.ok) {
        const data = await res.json();
        state.alarmActive = Boolean(data.alarmActive);
        state.securityMode = data.state;
        if (state.alarmActive && typeof window.startDealerSiren === 'function') window.startDealerSiren();
        else if (!state.alarmActive && typeof window.stopDealerSiren === 'function') window.stopDealerSiren();
        renderSecurityAndVehicleUI();
        syncMapsForActiveView();
      }
    } catch (err) {
      alert('Siren command failed: ' + err.message);
    }
  };

  // =========================================================================
  // SHARED LIVE AI SURVEILLANCE CAMERA (OVERVIEW & SURVEILLANCE VIEWS)
  // =========================================================================
  function getActiveCameraElements() {
    if (state.activeView === 'surveillance') {
      return {
        video: document.getElementById('survAiVideo'),
        canvas: document.getElementById('survAiCanvas'),
        standby: document.getElementById('survCameraStandby'),
        gatewayImg: document.getElementById('survGatewayStreamImg'),
        statusBar: document.getElementById('survAuthStatusBar'),
      };
    }
    return {
      video: document.getElementById('ovAiVideo'),
      canvas: document.getElementById('ovAiCanvas'),
      standby: document.getElementById('ovCameraStandby'),
      gatewayImg: document.getElementById('ovGatewayStreamImg'),
      statusBar: document.getElementById('ovAuthStatusBar'),
    };
  }

  function updateCameraBadges(text, isLive) {
    const isActive = Boolean(state.aiCameraActive || state.aiEngineRunning || state.gatewayStreamActive);
    ['ovCamStatusBadge', 'survCamStatusBadge'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) {
        el.textContent = text;
        el.className = isLive ? 'vg-badge live' : 'vg-badge standby';
      }
    });
    document.querySelectorAll('.js-cam-toggle-btn').forEach((btn) => {
      if (btn.id === 'survToggleBtn') {
        btn.textContent = isActive ? 'Stop Live Monitoring' : 'Start Live Monitoring';
      } else {
        btn.textContent = isActive ? 'Stop AI Camera' : 'Start AI Camera';
      }
      btn.classList.toggle('danger', isActive);
    });
  }

  function attachCameraStreamToVisibleStage() {
    const allVideos = [document.getElementById('ovAiVideo'), document.getElementById('survAiVideo')];
    const allStandbys = [document.getElementById('ovCameraStandby'), document.getElementById('survCameraStandby')];
    const allImgs = [document.getElementById('ovGatewayStreamImg'), document.getElementById('survGatewayStreamImg')];

    if (state.aiCameraActive && aiStream) {
      allStandbys.forEach((el) => { if (el) el.style.display = 'none'; });
      allImgs.forEach((el) => { if (el) el.style.display = 'none'; });
      const active = getActiveCameraElements();
      allVideos.forEach((v) => {
        if (!v) return;
        if (v === active.video) {
          v.style.display = 'block';
          if (v.srcObject !== aiStream) v.srcObject = aiStream;
          v.play().catch(() => {});
        } else {
          v.style.display = 'none';
          v.srcObject = null;
        }
      });
      if (active.canvas) active.canvas.style.display = 'block';
    } else {
      allVideos.forEach((v) => { if (v) v.srcObject = null; });
      updateGatewayStreamFallback();
    }
  }

  window.toggleSharedAiCamera = async function toggleSharedAiCamera(silentOnError = false) {
    // Stop OpenCV AI Engine, active gateway stream, or browser cam when already running
    if (state.aiEngineRunning || state.aiCameraActive || state.gatewayStreamActive) {
      if (silentOnError) return;
      try {
        await fetch('/api/ai-engine/stop', { method: 'POST', credentials: 'same-origin' });
      } catch (e) {}
      state.aiEngineRunning = false;
      state.gatewayStreamActive = false;
      stopSurveillanceCamera();
      updateCameraBadges('STANDBY', false);
      return;
    }

    if (typeof window.stopOnboardCamera === 'function') {
      try { window.stopOnboardCamera(); } catch (e) {}
    }

    // Launch the separate Python OpenCV AI Engine window (never DroidCam browser fallback!)
    try {
      updateCameraBadges('STARTING OPENCV...', true);
      const ovBar = document.getElementById('ovAuthStatusBar');
      const survBar = document.getElementById('survAuthStatusBar');
      if (ovBar) ovBar.textContent = 'Opening OpenCV AI Surveillance Engine window...';
      if (survBar) survBar.textContent = 'Opening OpenCV Live Cabin Feed...';

    const isCloudHost =
      window.location.hostname.includes('onrender.com') ||
      (window.location.protocol === 'https:' && !['localhost', '127.0.0.1'].includes(window.location.hostname));

    const pickRealWebcamId = async () => {
      if (!navigator.mediaDevices?.enumerateDevices) return null;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices.filter((d) => d.kind === 'videoinput');
      const isVirtual = (label = '') => /droidcam|obs|virtual|snap|iriun|epoccam/i.test(label);
      const realCams = cams.filter((d) => d.label && !isVirtual(d.label));
      const preferred =
        realCams.find((d) => /hp|integrated|built-in|webcam|hd|usb|front/i.test(d.label)) ||
        realCams[0];
      return preferred ? preferred.deviceId : null;
    };

    const startBrowserCloudStream = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (!silentOnError) {
          alert('Browser camera access requires HTTPS (open https://vehicleguard-ai-backend.onrender.com/dealer-dashboard.html) and camera permissions.');
        }
        updateCameraBadges('STANDBY', false);
        return false;
      }
      // Call getUserMedia synchronously inside the user tap gesture (no await enumerateDevices before it!)
      try {
        aiStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 360 }, facingMode: 'user' },
          audio: false,
        });
      } catch (constraintErr) {
        if (constraintErr?.name === 'NotAllowedError' || constraintErr?.name === 'PermissionDeniedError') {
          if (!silentOnError) {
            const isInsecureHttp = window.location.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(window.location.hostname);
            alert(
              isInsecureHttp
                ? 'Phone browsers block camera access over HTTP. Please open https://vehicleguard-ai-backend.onrender.com/dealer-dashboard.html instead.'
                : 'Camera permission is blocked in your browser. Tap the Lock/Settings icon next to the address bar -> Permissions -> Camera -> Allow, then tap Start AI Camera again.'
            );
          }
          updateCameraBadges('STANDBY', false);
          return false;
        }
        aiStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      // On desktop, if Chrome defaulted to DroidCam/OBS virtual camera, swap to the real physical webcam
      const activeTrack = aiStream?.getVideoTracks?.()[0];
      if (activeTrack && /droidcam|obs|virtual/i.test(activeTrack.label || '')) {
        const realId = await pickRealWebcamId();
        if (realId) {
          aiStream.getTracks().forEach((t) => t.stop());
          aiStream = await navigator.mediaDevices.getUserMedia({
            video: { deviceId: { exact: realId }, width: { ideal: 640 }, height: { ideal: 360 } },
            audio: false,
          });
        }
      }
      state.aiCameraActive = true;
      attachCameraStreamToVisibleStage();
      startAiRenderLoop();
      updateCameraBadges('LIVE STREAMING', true);
      if (ovBar) {
        ovBar.textContent = 'LIVE — Streaming browser camera to Cloud & Mobile App';
        ovBar.className = 'vg-auth-status-bar authorized';
      }
      if (survBar) {
        survBar.textContent = 'LIVE — Streaming cabin feed to Cloud & Mobile App';
        survBar.className = 'vg-auth-status-bar authorized';
      }
      if (streamPushTimerId) clearInterval(streamPushTimerId);
      streamPushTimerId = setInterval(pushCompositeFrameToGateway, 65);
      return true;
    };

      // On cloud Render host, call getUserMedia directly inside the user click gesture
      if (isCloudHost) {
        await startBrowserCloudStream();
        return;
      }

      const res = await fetch('/api/ai-engine/start', {
        method: 'POST',
        credentials: 'same-origin',
      });
      if (res.status === 401) {
        if (typeof window.lockDealerUI === 'function') window.lockDealerUI('Session expired. Please sign in again.');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        state.aiEngineRunning = true;
        updateGatewayStreamFallback();
        // Fast poll every 700ms until the first HD OpenCV frame arrives
        let tries = 0;
        const fastPoll = setInterval(() => {
          tries += 1;
          syncGatewayCameraStatus();
          if (state.gatewayStreamActive || !state.aiEngineRunning || tries >= 16) {
            clearInterval(fastPoll);
          }
        }, 700);
      } else if (data?.cloudMode) {
        await startBrowserCloudStream();
      } else if (!silentOnError) {
        alert('Could not launch OpenCV AI Engine: ' + (data?.error || 'Server error'));
        updateCameraBadges('STANDBY', false);
      }
    } catch (err) {
      if (!silentOnError) {
        alert('Could not open camera: ' + err.message);
        updateCameraBadges('STANDBY', false);
      }
      updateCameraBadges('STANDBY', false);
    }
  };

  function stopSurveillanceCamera() {
    state.aiCameraActive = false;
    if (verifyTimerId) { clearInterval(verifyTimerId); verifyTimerId = null; }
    if (streamPushTimerId) { clearInterval(streamPushTimerId); streamPushTimerId = null; }
    if (aiRafId) { cancelAnimationFrame(aiRafId); aiRafId = null; }
    if (aiStream) {
      aiStream.getTracks().forEach((t) => t.stop());
      aiStream = null;
    }
    ['ovAiCanvas', 'survAiCanvas'].forEach((id) => {
      const c = document.getElementById(id);
      if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height);
    });
    attachCameraStreamToVisibleStage();
    updateCameraBadges('STANDBY', false);
    const ovBar = document.getElementById('ovAuthStatusBar');
    if (ovBar) {
      ovBar.textContent = 'STANDBY — Start camera to run live facial verification';
      ovBar.className = 'vg-auth-status-bar';
    }
    const survBar = document.getElementById('survAuthStatusBar');
    if (survBar) {
      survBar.textContent = 'STANDBY — Ready to monitor inside the vehicle';
      survBar.className = 'vg-auth-status-bar';
    }
  }
  window.stopSurveillanceCamera = stopSurveillanceCamera;

  function startAiRenderLoop() {
    const draw = () => {
      if (!state.aiCameraActive) return;
      const active = getActiveCameraElements();
      const video = active.video;
      const canvas = active.canvas;
      if (video && canvas && video.videoWidth) {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (canvas.width !== vw || canvas.height !== vh) {
          canvas.width = vw;
          canvas.height = vh;
        }
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, vw, vh);

        const det = state.lastDetection;
        const mode = state.securityMode;

        // On Live Cabin Monitoring view, show clean unobstructed cabin feed
        if (state.activeView === 'surveillance') {
          ctx.fillStyle = 'rgba(3, 8, 5, 0.7)';
          ctx.fillRect(12, 12, 260, 28);
          ctx.font = '700 12px "JetBrains Mono", monospace';
          ctx.fillStyle = '#2df895';
          ctx.fillText(`LIVE CABIN • ${new Date().toLocaleTimeString()}`, 22, 30);
          aiRafId = requestAnimationFrame(draw);
          return;
        }

        // Top HUD bar (Overview AI Verification)
        ctx.fillStyle = 'rgba(3, 8, 5, 0.72)';
        ctx.fillRect(0, 0, vw, 34);
        ctx.font = '700 12px "JetBrains Mono", monospace';
        ctx.fillStyle = '#2df895';
        ctx.fillText(`VEHICLEGUARD AI CAM | MODE: ${mode} | MODELS: ${state.trainedModels.length}`, 12, 22);

        if (det && det.faceDetected && Array.isArray(det.faces)) {
          for (const f of det.faces) {
            const [fx, fy, fw, fh] = f.bbox;
            const isAuth = Boolean(f.authorized);
            const color = isAuth ? '#2df895' : '#f43f5e';
            const len = Math.max(14, Math.min(24, Math.round(fw * 0.22)));

            ctx.strokeStyle = color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(fx, fy + len); ctx.lineTo(fx, fy); ctx.lineTo(fx + len, fy);
            ctx.moveTo(fx + fw - len, fy); ctx.lineTo(fx + fw, fy); ctx.lineTo(fx + fw, fy + len);
            ctx.moveTo(fx, fy + fh - len); ctx.lineTo(fx, fy + fh); ctx.lineTo(fx + len, fy + fh);
            ctx.moveTo(fx + fw - len, fy + fh); ctx.lineTo(fx + fw, fy + fh); ctx.lineTo(fx + fw, fy + fh - len);
            ctx.stroke();

            if (Array.isArray(f.landmarks)) {
              ctx.fillStyle = color;
              for (const [lx, ly] of f.landmarks) {
                ctx.beginPath(); ctx.arc(lx, ly, 2.4, 0, Math.PI * 2); ctx.fill();
              }
            }

            const pct = Math.round((f.confidence || 0) * 100);
            const label = isAuth
              ? `AUTHORIZED: ${f.matchedName}${f.matchedPlate ? ' (' + f.matchedPlate + ')' : ''} [${pct}%]`
              : `NON-AUTHORIZED [${pct}%]`;
            ctx.font = '700 12px Inter, sans-serif';
            const textW = ctx.measureText(label).width + 16;
            const labelY = Math.max(38, fy - 26);
            ctx.fillStyle = isAuth ? 'rgba(6, 78, 59, 0.92)' : 'rgba(136, 19, 55, 0.92)';
            ctx.fillRect(fx, labelY, Math.min(textW, vw - fx - 8), 22);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(label, fx + 8, labelY + 15);
          }

          if (!det.authorized && mode === 'ARMED' && state.unauthorizedSince) {
            const elapsed = (Date.now() - state.unauthorizedSince) / 1000;
            const pct = Math.min(1, elapsed / 3.0);
            const barW = Math.round(vw * 0.56);
            const bx = Math.round((vw - barW) / 2);
            const by = vh - 46;
            ctx.fillStyle = 'rgba(0,0,0,0.82)';
            ctx.fillRect(bx - 10, by - 24, barW + 20, 40);
            ctx.fillStyle = '#fda4af';
            ctx.font = '700 11px "JetBrains Mono", monospace';
            ctx.fillText(
              elapsed >= 3.0
                ? 'INTRUDER CONFIRMED — SIREN ENGAGED'
                : `VERIFYING UNAUTHORIZED PRESENCE: ${elapsed.toFixed(1)}s / 3.0s`,
              bx, by - 8
            );
            ctx.fillStyle = '#1f2937';
            ctx.fillRect(bx, by, barW, 8);
            ctx.fillStyle = '#f43f5e';
            ctx.fillRect(bx, by, Math.round(barW * pct), 8);
          }
        }
      }
      aiRafId = requestAnimationFrame(draw);
    };
    aiRafId = requestAnimationFrame(draw);
  }

  async function sendFrameForBiometricCheck() {
    if (!state.aiCameraActive || inFlightVerify) return;
    const { video } = getActiveCameraElements();
    if (!video || video.readyState < 2 || !video.videoWidth) return;

    inFlightVerify = true;
    try {
      const cap = document.createElement('canvas');
      cap.width = video.videoWidth || 640;
      cap.height = video.videoHeight || 480;
      cap.getContext('2d').drawImage(video, 0, 0, cap.width, cap.height);
      const imageBase64 = cap.toDataURL('image/jpeg', 0.78);

      const res = await fetch('/api/biometrics/verify-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ image_base64: imageBase64 }),
      });

      if (res.status === 401) {
        stopSurveillanceCamera();
        if (typeof window.lockDealerUI === 'function') window.lockDealerUI('Session expired. Please sign in again.');
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      if (!data.ok) return;

      state.lastDetection = data;
      updateDetectionStatusBars(data);

      const now = Date.now();
      if (data.faceDetected) {
        state.lastFaceSeenAt = now;
        if (data.authorized) {
          state.unauthorizedSince = null;
          state.intruderAlertedThisVisit = false;
        } else if (state.securityMode === 'ARMED') {
          if (!state.unauthorizedSince) state.unauthorizedSince = now;
          else if (now - state.unauthorizedSince >= 3000 && !state.intruderAlertedThisVisit) {
            state.intruderAlertedThisVisit = true;
            dispatchIntruderIncident(imageBase64, data.faces?.[0]?.confidence || 0.94);
          }
        }
      } else if (now - state.lastFaceSeenAt > 1200) {
        state.unauthorizedSince = null;
        state.intruderAlertedThisVisit = false;
      }
    } catch (e) {
    } finally {
      inFlightVerify = false;
    }
  }

  function updateDetectionStatusBars(det) {
    const ovBar = document.getElementById('ovAuthStatusBar');
    let text = `SCANNING — No face detected (${det?.trainedModelCount || state.trainedModels.length} trained models ready)`;
    let cls = 'vg-auth-status-bar';

    if (det && det.faceDetected) {
      const primary = det.faces?.[0];
      const pct = Math.round((primary?.confidence || 0) * 100);
      if (det.authorized) {
        text = `AUTHORIZED: ${primary?.matchedName || 'Owner'} (${primary?.matchedPlate || 'VERIFIED'}) • ${pct}% Match`;
        cls = 'vg-auth-status-bar authorized';
      } else {
        text = `NON-AUTHORIZED / INTRUDER DETECTED • ${pct}% Match`;
        cls = 'vg-auth-status-bar unauthorized';
      }
    }

    if (ovBar) {
      ovBar.textContent = text;
      ovBar.className = cls;
    }

    const survBar = document.getElementById('survAuthStatusBar');
    if (survBar && state.aiCameraActive) {
      survBar.textContent = `LIVE • Watching inside vehicle (${state.vehicleProfile?.plate || 'CABIN CAM'})`;
      survBar.className = 'vg-auth-status-bar authorized';
    }
  }

  async function dispatchIntruderIncident(snapshotBase64, confidence) {
    try {
      const res = await fetch('/api/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vehicle_id: 'veh_01',
          event_type: 'theft_intruder_web_cam',
          timestamp: new Date().toISOString(),
          confidence: String(confidence || 0.95),
          duration_seconds: '3.0',
          gps: state.coords,
          image_base64: snapshotBase64,
        }),
      });
      if (res.ok) {
        state.alarmActive = true;
        state.securityMode = 'ALARM';
        if (typeof window.startDealerSiren === 'function') window.startDealerSiren();
        renderSecurityAndVehicleUI();
        loadCockpitIncidents();
      }
    } catch (e) {}
  }

  let streamPushInFlight = false;
  async function pushCompositeFrameToGateway() {
    if (!state.aiCameraActive || streamPushInFlight) return;
    const { video, canvas } = getActiveCameraElements();
    if (!video || video.readyState < 2 || !video.videoWidth) return;

    streamPushInFlight = true;
    try {
      const out = document.createElement('canvas');
      out.width = 480;
      out.height = 270;
      const octx = out.getContext('2d');
      octx.drawImage(video, 0, 0, 480, 270);
      if (canvas && canvas.width > 0) octx.drawImage(canvas, 0, 0, 480, 270);
      const b64 = out.toDataURL('image/jpeg', 0.6).split(',')[1];
      await fetch('/api/camera/frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image_base64: b64 }),
      });
    } catch (e) {
    } finally {
      streamPushInFlight = false;
    }
  }

  window.captureWebSnapshot = async function captureWebSnapshot() {
    if (state.aiCameraActive) {
      const { video } = getActiveCameraElements();
      if (video && video.videoWidth) {
        const cap = document.createElement('canvas');
        cap.width = video.videoWidth;
        cap.height = video.videoHeight;
        cap.getContext('2d').drawImage(video, 0, 0);
        await fetch('/api/incidents', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            vehicle_id: 'veh_01',
            event_type: 'manual_web_capture',
            confidence: '1.0',
            duration_seconds: '0.0',
            gps: state.coords,
            image_base64: cap.toDataURL('image/jpeg', 0.88),
          }),
        });
        loadCockpitIncidents();
        alert('Snapshot captured and saved to Alerts & Theft Evidence.');
        return;
      }
    }
    try {
      const res = await fetch('/api/camera/capture', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.success) {
        loadCockpitIncidents();
        alert('Snapshot captured from active gateway stream.');
      } else {
        alert(data?.error || 'Start the AI Camera first to capture a snapshot.');
      }
    } catch (e) {
      alert('Snapshot error: ' + e.message);
    }
  };

  window.requestStageFullscreen = function requestStageFullscreen(containerId) {
    const el = document.getElementById(containerId);
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  window.exitStageFullscreen = function exitStageFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  document.addEventListener('fullscreenchange', () => {
    document.querySelectorAll('.vg-camera-stage').forEach((el) => {
      el.classList.toggle('is-fullscreen', document.fullscreenElement === el);
    });
  });

  // =========================================================================
  // AI FACE TRAINING SECTION
  // =========================================================================
  let pendingTrainPhotoDataUrl = null;

  window.previewTrainingPhoto = function previewTrainingPhoto(event) {
    const file = event.target.files?.[0];
    const preview = document.getElementById('trainPhotoPreview');
    if (!file) {
      pendingTrainPhotoDataUrl = null;
      if (preview) preview.style.display = 'none';
      return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
      pendingTrainPhotoDataUrl = e.target.result;
      if (preview) {
        preview.src = pendingTrainPhotoDataUrl;
        preview.style.display = 'block';
      }
    };
    reader.readAsDataURL(file);
  };

  window.submitQuickFaceTrain = async function submitQuickFaceTrain(e) {
    e.preventDefault();
    const nameEl = document.getElementById('trainPersonName');
    const plateEl = document.getElementById('trainVehiclePlate');
    const feedback = document.getElementById('trainFeedbackMsg');
    const btn = document.getElementById('btnTrainStoreFace');

    const ownerName = (nameEl?.value || '').trim();
    const plate = (plateEl?.value || state.vehicleProfile?.plate || 'KA-19-MG-2026').trim().toUpperCase();
    if (!ownerName) return;

    let poses = [];
    if (pendingTrainPhotoDataUrl) {
      poses.push(pendingTrainPhotoDataUrl);
    } else if (state.aiCameraActive && aiStream) {
      const { video } = getActiveCameraElements();
      if (video && video.videoWidth) {
        for (let i = 0; i < 3; i++) {
          const c = document.createElement('canvas');
          c.width = video.videoWidth;
          c.height = video.videoHeight;
          c.getContext('2d').drawImage(video, 0, 0);
          poses.push(c.toDataURL('image/jpeg', 0.9));
          if (i < 2) await new Promise((r) => setTimeout(r, 200));
        }
      }
    }

    if (poses.length === 0) {
      alert('Please upload a clear face photo or start the AI Camera in Live Surveillance first.');
      return;
    }

    if (btn) { btn.disabled = true; btn.textContent = 'Training Model...'; }
    if (feedback) feedback.textContent = 'Extracting 128-D SFace embeddings and storing model...';

    try {
      const res = await fetch('/api/biometrics/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          ownerName,
          plate,
          role: 'Authorized Driver (Web Trained)',
          poses,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        state.trainedModels = data.models || [];
        renderTrainedModels();
        document.getElementById('aiTrainFaceForm')?.reset();
        pendingTrainPhotoDataUrl = null;
        const preview = document.getElementById('trainPhotoPreview');
        if (preview) preview.style.display = 'none';
        if (feedback) {
          feedback.textContent = `Stored "${ownerName}" (${data.model?.templateCount || 1} SFace vectors). Active in live verification.`;
          feedback.style.color = 'var(--vg-emerald-bright)';
        }
      } else {
        if (feedback) {
          feedback.textContent = data?.error || 'Face detection failed. Try a clearer photo.';
          feedback.style.color = '#fda4af';
        }
      }
    } catch (err) {
      if (feedback) feedback.textContent = 'Training error: ' + err.message;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = 'Train & Store Face'; }
    }
  };

  function renderTrainedModels() {
    const grid = document.getElementById('trainedModelsContainer');
    const countBadge = document.getElementById('trainedModelsCountBadge');
    const navCount = document.getElementById('navModelCountBadge');

    const list = state.trainedModels || [];
    if (countBadge) countBadge.textContent = `${list.length} Model${list.length === 1 ? '' : 's'}`;
    if (navCount) navCount.textContent = String(list.length);

    if (!grid) return;
    if (list.length === 0) {
      grid.innerHTML = `
        <div style="grid-column:1 / -1; text-align:center; padding:34px 20px; border:1px dashed var(--vg-border-strong); border-radius:12px; color:var(--vg-text-secondary);">
          <div style="font-size:1.05rem; font-weight:700; color:#fff; margin-bottom:6px;">No Biometric Face Models Registered</div>
          <div style="font-size:0.86rem; max-width:440px; margin:0 auto;">
            Use the form above to upload a driver photograph or complete a vehicle registration scan to enroll authorized faces.
          </div>
        </div>
      `;
      return;
    }

    grid.innerHTML = list.map((m) => {
      const imgUrl = m.photo ? `/api/authorized-drivers/photo/${encodeURIComponent(m.photo)}` : '';
      const timeStr = m.trainedAt ? new Date(m.trainedAt).toLocaleDateString() : 'Active';
      return `
        <div class="vg-model-card">
          <div class="vg-model-card-top">
            ${imgUrl
              ? `<img src="${imgUrl}" alt="${escapeHtml(m.ownerName)}" class="vg-model-avatar" onerror="this.style.display='none'">`
              : `<div class="vg-model-avatar">ID</div>`}
            <div style="min-width:0; flex:1;">
              <div style="font-weight:700; color:#fff; font-size:0.95rem; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(m.ownerName || 'Owner')}</div>
              <div style="font-size:0.8rem; font-family:var(--vg-font-mono); color:var(--vg-emerald-bright);">${escapeHtml(m.plate || 'ALL VEHICLES')}</div>
              <div style="font-size:0.76rem; color:var(--vg-text-secondary);">${escapeHtml(m.role || 'Authorized')} &bull; ${m.templateCount || 1} vectors</div>
            </div>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; padding-top:10px; border-top:1px solid rgba(255,255,255,0.06);">
            <span style="font-size:0.76rem; color:var(--vg-text-muted);">Stored ${escapeHtml(timeStr)}</span>
            <button type="button" onclick="deleteTrainedModel('${escapeHtml(m.modelId)}')" class="btn-secondary" style="padding:5px 11px; font-size:0.76rem; min-height:30px;">
              Remove
            </button>
          </div>
        </div>
      `;
    }).join('');
  }

  window.deleteTrainedModel = async function deleteTrainedModel(modelId) {
    if (!confirm('Remove this face model? Unrecognized faces trigger intruder alerts when armed.')) return;
    try {
      const res = await fetch(`/api/biometrics/models/${encodeURIComponent(modelId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (res.ok) {
        const data = await res.json();
        state.trainedModels = data.models || [];
        renderTrainedModels();
      }
    } catch (e) {}
  };

  // =========================================================================
  // RECENT ACTIVITY & ALERTS / THEFT EVIDENCE VAULT
  // =========================================================================
  window.setCockpitIncidentFilter = function setCockpitIncidentFilter(f, btnEl) {
    state.incidentFilter = f;
    document.querySelectorAll('.ev-filter-btn').forEach((b) => b.classList.remove('active'));
    if (btnEl) btnEl.classList.add('active');
    renderEvidenceVault();
  };

  function renderRecentActivity() {
    const container = document.getElementById('ovActivityList');
    const unreviewedCount = (state.incidents || []).filter((i) => !i.acknowledged).length;
    setText('navAlertCountBadge', String(unreviewedCount));

    if (!container) return;
    const recent = (state.incidents || []).slice(0, 5);
    if (recent.length === 0) {
      container.innerHTML = `<div style="padding:18px; text-align:center; color:var(--vg-text-muted); font-size:0.86rem;">No recent security events recorded. System perimeter nominal.</div>`;
      return;
    }

    container.innerHTML = recent.map((item) => {
      const isAck = Boolean(item.acknowledged);
      const timeStr = item.timestamp ? new Date(item.timestamp).toLocaleString() : 'Unknown time';
      const label = (item.event_type === 'manual_web_capture' || item.event_type === 'manual_owner_capture')
        ? 'Manual Camera Snapshot'
        : 'Unauthorized Intrusion Alert';
      return `
        <div class="vg-activity-item">
          <div style="min-width:0;">
            <div style="font-weight:700; font-size:0.88rem; color:#fff;">${label}</div>
            <div style="font-size:0.78rem; color:var(--vg-text-secondary);">${escapeHtml(timeStr)} &bull; Confidence ${Math.round(Number(item.confidence || 0.94) * 100)}%</div>
          </div>
          <span class="vg-badge ${isAck ? 'live' : 'alarm'}">${isAck ? 'RESOLVED' : 'UNREVIEWED'}</span>
        </div>
      `;
    }).join('');
  }

  function renderEvidenceVault() {
    const tbody = document.getElementById('evidenceVaultTableBody');
    const totalBadge = document.getElementById('evidenceTotalBadge');
    const list = state.incidents || [];
    if (totalBadge) totalBadge.textContent = `${list.length} Record${list.length === 1 ? '' : 's'}`;
    if (!tbody) return;

    const filtered = list.filter((item) => {
      if (state.incidentFilter === 'unreviewed') return !item.acknowledged;
      if (state.incidentFilter === 'resolved') return Boolean(item.acknowledged);
      return true;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:32px; color:var(--vg-text-muted);">No intrusion evidence records match this filter.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.slice(0, 25).map((item) => {
      const imgSrc = item.image_id
        ? `/api/evidence/snapshot/${encodeURIComponent(item.image_id)}`
        : (item.image_base64 || '');
      const timeStr = item.timestamp ? new Date(item.timestamp).toLocaleString() : 'Unknown time';
      const isAck = Boolean(item.acknowledged);
      const confPct = Math.round(Number(item.confidence || 0.94) * 100);
      const alertType = (item.event_type === 'manual_web_capture' || item.event_type === 'manual_owner_capture')
        ? 'Manual Snapshot'
        : 'Unauthorized Intruder';

      return `
        <tr>
          <td>
            ${imgSrc
              ? `<img src="${imgSrc}" alt="Evidence" class="vg-evidence-thumb" onclick="window.open('${imgSrc}', '_blank')" title="Open Full Snapshot">`
              : `<span style="color:var(--vg-text-muted); font-size:0.78rem;">No image</span>`}
          </td>
          <td style="font-weight:700; color:#fff;">${alertType}</td>
          <td style="color:var(--vg-text-secondary); font-size:0.84rem;">${escapeHtml(timeStr)}</td>
          <td style="font-family:var(--vg-font-mono); color:var(--vg-emerald-bright); font-weight:700;">${confPct}%</td>
          <td><span class="vg-badge ${isAck ? 'live' : 'alarm'}">${isAck ? 'RESOLVED' : 'UNREVIEWED'}</span></td>
          <td>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              ${!isAck ? `<button type="button" onclick="ackCockpitIncident('${escapeHtml(item._id)}', false)" class="btn-secondary" style="padding:6px 10px; font-size:0.76rem; min-height:32px;">Acknowledge</button>` : ''}
              ${!isAck ? `<button type="button" onclick="ackCockpitIncident('${escapeHtml(item._id)}', true)" class="vg-btn-gold" style="padding:6px 10px; font-size:0.76rem; min-height:32px;">Resolve</button>` : ''}
              ${item.image_id ? `<a href="/api/evidence/download/${encodeURIComponent(item.image_id)}" class="btn-secondary" style="padding:6px 10px; font-size:0.76rem; min-height:32px;">Save</a>` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  window.ackCockpitIncident = async function ackCockpitIncident(id, silenceAlarm) {
    try {
      const res = await fetch(`/api/incidents/${encodeURIComponent(id)}/acknowledge`, { method: 'PATCH' });
      if (silenceAlarm && state.alarmActive) {
        await window.toggleCockpitSiren(false);
      }
      if (res.ok) loadCockpitIncidents();
    } catch (e) {}
  };

  // =========================================================================
  // OPENSTREETMAP LEAFLET RADAR MAPS (ZERO API KEY)
  // =========================================================================
  function syncMapsForActiveView() {
    const viewMap = {
      overview: 'overviewGpsMap',
      surveillance: 'survGpsMap',
      control: 'controlGpsMap',
    };
    const targetId = viewMap[state.activeView];
    if (targetId) initOrUpdateMap(targetId);
  }

  function initOrUpdateMap(mapId) {
    const el = document.getElementById(mapId);
    if (!el || typeof L === 'undefined') return;

    const c = state.coords || {};
    const lat = Number(c.lat || c.latitude || 13.044266);
    const lng = Number(c.lng || c.longitude || 74.97795);
    const pinColor = state.alarmActive ? '#f43f5e' : '#2df895';

    const entry = maps[mapId];
    if (!entry.instance) {
      entry.instance = L.map(mapId, { zoomControl: true }).setView([lat, lng], 15);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(entry.instance);
      entry.marker = L.circleMarker([lat, lng], {
        radius: 10,
        color: pinColor,
        fillColor: pinColor,
        fillOpacity: 0.65,
        weight: 3,
      }).addTo(entry.instance);
    } else {
      entry.marker.setLatLng([lat, lng]);
      entry.marker.setStyle({ color: pinColor, fillColor: pinColor });
      entry.instance.panTo([lat, lng]);
      entry.instance.invalidateSize();
    }
  }

  // =========================================================================
  // POST-REGISTRATION HANDOVER MODAL (QR + WEBSITE CONTROL LINK)
  // =========================================================================
  window.openHandoverModal = async function openHandoverModal(regInfo) {
    const modal = document.getElementById('handoverSuccessModal');
    if (!modal) return;

    setText('handoverPlateText', regInfo?.plate || 'REGISTERED');
    setText('handoverOwnerText', regInfo?.ownerName || 'Vehicle Owner');
    setText('handoverModelText', regInfo?.model || 'Registered Vehicle');
    setText('handoverCredUser', regInfo?.username || regInfo?.ownerPhone || '-');
    setText('handoverCredPhone', regInfo?.ownerPhone || '-');
    setText('handoverCredPass', regInfo?.password || '-');
    const imgEl = document.getElementById('handoverVehImg');
    if (imgEl) imgEl.src = regInfo?.vehicleImage || '/car_suv.jpg';

    const defaultApkUrl = 'https://expo.dev/artifacts/eas/crU6poYy7q7r8wjQmv-pvSt700MA1BzGEZ0SHUrJs28.apk';
    const qrBox = document.getElementById('handoverQrContainer');
    const apkUrlEl = document.getElementById('handoverApkUrl');
    const downloadBtnEl = document.getElementById('handoverDownloadApkBtn');
    const webUrlEl = document.getElementById('handoverWebUrl');
    if (qrBox) qrBox.innerHTML = '<div style="padding:36px; color:#64748b; font-size:0.82rem;">Generating APK QR...</div>';
    if (apkUrlEl) apkUrlEl.textContent = defaultApkUrl;
    if (downloadBtnEl) downloadBtnEl.href = defaultApkUrl;
    if (webUrlEl) webUrlEl.textContent = `${window.location.origin}/dealer-dashboard.html?tab=control`;

    modal.style.display = 'flex';

    try {
      const res = await fetch('/api/mobile/qr');
      const data = await res.json();
      const liveApkUrl = data?.apkDownloadUrl || defaultApkUrl;
      if (apkUrlEl) apkUrlEl.textContent = liveApkUrl;
      if (downloadBtnEl) downloadBtnEl.href = liveApkUrl;
      if (data && data.svg && qrBox) qrBox.innerHTML = data.svg;
    } catch (e) {
      if (qrBox) qrBox.innerHTML = '<div style="padding:18px; color:#0f172a; font-size:0.8rem;">Use Download button above</div>';
    }
  };

  window.closeHandoverModal = function closeHandoverModal() {
    const modal = document.getElementById('handoverSuccessModal');
    if (modal) modal.style.display = 'none';
  };

  window.openWebsiteControlFromHandover = function openWebsiteControlFromHandover() {
    window.closeHandoverModal();
    window.navigatePlatformView('control');
  };

  window.copyHandoverUrl = function copyHandoverUrl(elementId, btnEl) {
    const el = document.getElementById(elementId);
    if (!el) return;
    navigator.clipboard?.writeText(el.textContent.trim()).then(() => {
      if (btnEl) {
        const orig = btnEl.textContent;
        btnEl.textContent = 'Copied!';
        setTimeout(() => { btnEl.textContent = orig; }, 1500);
      }
    }).catch(() => {});
  };

  window.copyHandoverCredentials = function copyHandoverCredentials(btnEl) {
    const u = document.getElementById('handoverCredUser')?.textContent || '';
    const ph = document.getElementById('handoverCredPhone')?.textContent || '';
    const pw = document.getElementById('handoverCredPass')?.textContent || '';
    const txt = `VehicleGuard AI App Login\nUsername: ${u}\nPhone: ${ph}\nPassword: ${pw}`;
    navigator.clipboard?.writeText(txt).then(() => {
      if (btnEl) {
        const orig = btnEl.textContent;
        btnEl.textContent = 'Copied!';
        setTimeout(() => { btnEl.textContent = orig; }, 1500);
      }
    }).catch(() => {});
  };

  // =========================================================================
  // REAL-TIME WARNING ALERT MODAL (MESSAGE + SNAPSHOT + LOCATION)
  // =========================================================================
  let latestAlertIncident = null;

  window.showWebIntruderAlertModal = function showWebIntruderAlertModal(incident) {
    const modal = document.getElementById('webIntruderAlertModal');
    if (!modal) return;

    latestAlertIncident = incident || latestAlertIncident || {};
    const inc = latestAlertIncident;
    const c = inc.gps || state.coords || {};
    const lat = Number(c.lat || c.latitude || 13.044266);
    const lng = Number(c.lng || c.longitude || 74.97795);
    const locName = c.location_name || 'Solapur-Mangalore Highway Corridor, Moodabidri';
    const coordStr = `${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E`;
    const gmapsUrl = c.google_maps_url || `https://www.google.com/maps?q=${lat},${lng}`;
    const vehPlate = state.vehicleProfile?.plate || 'KA-19-MG-2026';
    const vehName = state.vehicleProfile?.name || state.vehicleProfile?.model || 'Vehicle';
    const confPct = inc.confidence ? Math.round(Number(inc.confidence) * 100) : 95;
    const timeStr = inc.timestamp ? new Date(inc.timestamp).toLocaleString() : new Date().toLocaleString();

    const reasonText = inc.reason || (inc.manual
      ? `Manual emergency warning siren activated for ${vehPlate} (${vehName}).`
      : `WARNING: Unauthorized person remained inside ${vehPlate} (${vehName})! 110dB anti-theft siren engaged and evidence captured.`);

    setText('webAlertSubtitle', inc.manual ? 'Manual Security Warning Activated' : 'Unauthorized occupant detected in driver seat');
    setText('webAlertWarningMessage', reasonText);
    setText('webAlertVehicle', `${vehPlate} • ${vehName}`);
    setText('webAlertTime', timeStr);
    setText('webAlertLocationName', locName);
    setText('webAlertCoords', coordStr);
    setText('webAlertConfBadge', inc.manual ? 'MANUAL SIREN ACTIVE' : `CONFIDENCE ${confPct}% • INTRUDER CONFIRMED`);
    setText('globalAlarmMsg', reasonText);

    const mapsLink = document.getElementById('webAlertMapsLink');
    if (mapsLink) mapsLink.href = gmapsUrl;

    const imgEl = document.getElementById('webAlertImg');
    const noImgEl = document.getElementById('webAlertNoImg');
    const imgSrc = inc.image_base64 || (inc.image_id ? `/api/evidence/snapshot/${encodeURIComponent(inc.image_id)}` : '');
    if (imgEl && imgSrc) {
      imgEl.src = imgSrc;
      imgEl.style.display = 'block';
      if (noImgEl) noImgEl.style.display = 'none';
    } else if (imgEl) {
      imgEl.style.display = 'none';
      if (noImgEl) noImgEl.style.display = 'flex';
    }

    modal.style.display = 'flex';
  };

  window.openLatestAlertModal = function openLatestAlertModal() {
    window.showWebIntruderAlertModal(latestAlertIncident || state.incidents?.[0] || {});
  };

  window.closeWebAlertModal = function closeWebAlertModal() {
    const modal = document.getElementById('webIntruderAlertModal');
    if (modal) modal.style.display = 'none';
  };

  window.silenceFromAlertModal = async function silenceFromAlertModal() {
    await window.toggleCockpitSiren(false);
    window.closeWebAlertModal();
  };

  // =========================================================================
  // SOCKET.IO REAL-TIME SUBSCRIPTIONS
  // =========================================================================
  try {
    const sock = io();
    sock.on('security_state_change', (data) => {
      const prevAlarm = Boolean(state.alarmActive);
      if (data && data.state) state.securityMode = data.state;
      if (data && typeof data.alarmActive === 'boolean') state.alarmActive = data.alarmActive;
      else if (data?.state === 'ALARM') state.alarmActive = true;

      if (state.securityMode === 'TRUSTED_DRIVER' || state.securityMode === 'DISARMED') {
        state.unauthorizedSince = null;
        state.intruderAlertedThisVisit = false;
      }
      if (state.alarmActive && !prevAlarm && typeof window.startDealerSiren === 'function') {
        window.startDealerSiren();
      } else if (!state.alarmActive) {
        if (typeof window.stopDealerSiren === 'function') window.stopDealerSiren();
        if (typeof window.closeWebAlertModal === 'function') window.closeWebAlertModal();
      }
      renderSecurityAndVehicleUI();
      syncMapsForActiveView();
    });
    sock.on('alarm_triggered', (incident) => {
      state.alarmActive = true;
      state.securityMode = 'ALARM';
      if (incident?.gps) state.coords = { ...state.coords, ...incident.gps };
      if (typeof window.startDealerSiren === 'function') window.startDealerSiren();
      renderSecurityAndVehicleUI();
      loadCockpitIncidents();
      syncMapsForActiveView();
      if (document.getElementById('dealerProtectedContent')?.style.display !== 'none') {
        window.showWebIntruderAlertModal(incident);
      }
    });
    sock.on('alarm_silenced', () => {
      state.alarmActive = false;
      if (typeof window.stopDealerSiren === 'function') window.stopDealerSiren();
      window.closeWebAlertModal();
      renderSecurityAndVehicleUI();
      syncMapsForActiveView();
    });
    sock.on('gps_update', (c) => {
      if (c) state.coords = { ...state.coords, ...c };
      renderSecurityAndVehicleUI();
      syncMapsForActiveView();
    });
    sock.on('vehicle_profile_updated', (prof) => {
      if (prof) state.vehicleProfile = { ...state.vehicleProfile, ...prof };
      renderSecurityAndVehicleUI();
    });
    sock.on('biometric_models_updated', (models) => {
      if (Array.isArray(models)) {
        state.trainedModels = models;
        renderTrainedModels();
      } else {
        loadTrainedModels();
      }
    });
    sock.on('ai_engine_status', (payload) => {
      state.aiEngineRunning = Boolean(payload?.running);
      if (!state.aiEngineRunning) state.gatewayStreamActive = false;
      updateGatewayStreamFallback();
    });
    sock.on('camera_frame', (payload) => {
      if (state.aiCameraActive || !payload?.image_base64) return;
      state.gatewayStreamActive = true;
      const src = `data:image/jpeg;base64,${payload.image_base64}`;
      ['ovGatewayStreamImg', 'survGatewayStreamImg'].forEach((id) => {
        const img = document.getElementById(id);
        if (img) { img.src = src; img.style.display = 'block'; }
      });
      ['ovCameraStandby', 'survCameraStandby'].forEach((id) => {
        const st = document.getElementById(id);
        if (st) st.style.display = 'none';
      });
      updateCameraBadges('LIVE (GATEWAY)', true);
    });
  } catch (e) {}

  function setText(id, val) {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
})();
