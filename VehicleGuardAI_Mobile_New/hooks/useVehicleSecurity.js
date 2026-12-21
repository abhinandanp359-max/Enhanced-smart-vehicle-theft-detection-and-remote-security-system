// hooks/useVehicleSecurity.js
import { useState, useEffect, useCallback, useRef } from 'react';
import { useSocketClient, reconnectSocketWithAuth } from './useSocketClient';
import {
  getSecurityState,
  postSecurityCommand,
  postSirenCommand,
  getCameraStatus,
  postGpsCoords,
  getVehicleProfile,
  fetchSessionMe,
  fetchMyVehicles,
} from '../utils/api';
import {
  hydrateAuthStorage,
  persistSession,
  persistActiveVehicleId,
  clearStoredSession,
  getStoredTokenSync,
} from '../utils/authStorage';
import { registerForPushNotificationsAsync } from '../utils/pushNotifications';
import { EVENTS } from '../utils/socketEvents';
import { playHighPriorityAlarmSound, stopAlarmSound } from '../utils/soundPlayer';

const FULL_PERMISSIONS = {
  arm: true,
  disarm: true,
  trustedDriver: true,
  liveLocation: true,
  liveCamera: true,
  securityAlerts: true,
  siren: true,
};

let globalSecurityState = {
  authReady: false,
  isAuthenticated: false,
  user: null,
  vehicles: [],
  activeVehicleId: null,
  activeVehicle: null,
  permissions: FULL_PERMISSIONS,
  isOwner: false,
  vehicleProfile: {
    plate: 'KA-19-MG-2026',
    name: 'Modern Luxury SUV',
    model: 'Modern Luxury SUV',
    ownerName: 'Registered Owner',
    image: null,
    id: 'veh_01',
  },
  securityMode: 'ARMED',
  alarmActive: false,
  sirenActive: false,
  gpsCoords: {
    lat: 12.9716,
    lng: 77.5946,
    speed: 0,
    heading: 270,
    location_name: 'College Campus - Main Parking Bay',
    google_maps_url: 'https://www.google.com/maps?q=12.9716,77.5946',
    lastUpdated: null,
  },
  cameraConnected: false,
  cameraFps: 0,
  lastIncident: null,
  connectionStatus: 'connecting',
  commandPending: false,
  commandError: null,
};

const listeners = new Set();
let lastUserActionTime = 0;
let bootstrapPromise = null;

function notifyListeners() {
  for (const listener of listeners) {
    try {
      listener({ ...globalSecurityState });
    } catch (e) { }
  }
}

function resolveVehicleDerived(vehicles = [], preferredId = null) {
  const list = Array.isArray(vehicles) ? vehicles : [];
  const active =
    (preferredId && list.find((v) => v.id === preferredId)) ||
    list[0] ||
    null;

  if (!active) {
    return {
      activeVehicleId: null,
      activeVehicle: null,
      permissions: { ...FULL_PERMISSIONS },
      isOwner: globalSecurityState.user?.role === 'owner',
    };
  }

  const isOwner = active.accessRole === 'owner' || globalSecurityState.user?.role === 'owner';
  const permissions = isOwner ? { ...FULL_PERMISSIONS } : { ...(active.permissions || {}) };

  return {
    activeVehicleId: active.id,
    activeVehicle: active,
    permissions,
    isOwner,
    vehicleProfile: {
      ...globalSecurityState.vehicleProfile,
      id: active.id,
      plate: active.plate || globalSecurityState.vehicleProfile.plate,
      name: active.name || active.model || globalSecurityState.vehicleProfile.name,
      model: active.model || active.name || globalSecurityState.vehicleProfile.model,
      ownerName: active.ownerName || 'Registered Owner',
      image: active.vehicleImage || globalSecurityState.vehicleProfile.image,
    },
    ...(active.securityState ? { securityMode: active.securityState } : {}),
  };
}

function updateGlobalState(patch) {
  const next = typeof patch === 'function' ? patch(globalSecurityState) : patch;
  globalSecurityState = { ...globalSecurityState, ...next };
  notifyListeners();
}

async function ensureBootstrapped() {
  if (bootstrapPromise) return bootstrapPromise;
  bootstrapPromise = (async () => {
    try {
      const stored = await hydrateAuthStorage();
      if (stored.token && stored.user) {
        const derived = resolveVehicleDerived(stored.vehicles, stored.activeVehicleId);
        updateGlobalState({
          authReady: true,
          isAuthenticated: true,
          user: stored.user,
          vehicles: stored.vehicles || [],
          ...derived,
        });

        // Refresh live permissions & vehicles from server silently
        try {
          const me = await fetchSessionMe();
          if (me?.user) {
            await persistSession({ user: me.user, vehicles: me.vehicles });
            const freshDerived = resolveVehicleDerived(me.vehicles, stored.activeVehicleId);
            updateGlobalState({
              isAuthenticated: true,
              user: me.user,
              vehicles: me.vehicles || [],
              ...freshDerived,
            });
            reconnectSocketWithAuth();
            registerForPushNotificationsAsync().catch(() => { });
          }
        } catch (err) {
          if (err?.response?.status === 401) {
            await clearStoredSession();
            updateGlobalState({
              isAuthenticated: false,
              user: null,
              vehicles: [],
              activeVehicle: null,
              activeVehicleId: null,
            });
          }
        }
      } else {
        updateGlobalState({ authReady: true, isAuthenticated: false });
      }
    } catch (e) {
      updateGlobalState({ authReady: true, isAuthenticated: false });
    }
  })();
  return bootstrapPromise;
}

export function useVehicleSecurity() {
  const [state, setState] = useState({ ...globalSecurityState });
  const authKey = `${state.isAuthenticated ? 'in' : 'out'}_${state.activeVehicleId || 'none'}`;
  const { socket, connected } = useSocketClient(authKey);
  const stateRef = useRef(globalSecurityState);
  stateRef.current = globalSecurityState;

  useEffect(() => {
    listeners.add(setState);
    ensureBootstrapped();
    return () => {
      listeners.delete(setState);
    };
  }, []);

  useEffect(() => {
    if (connected) {
      updateGlobalState({ connectionStatus: 'connected' });
    }
  }, [connected]);

  const applyAuthSession = useCallback(async ({ token, user, vehicles }) => {
    await persistSession({ token, user, vehicles });
    const derived = resolveVehicleDerived(vehicles, vehicles?.[0]?.id || null);
    if (derived.activeVehicleId) {
      await persistActiveVehicleId(derived.activeVehicleId);
    }
    updateGlobalState({
      authReady: true,
      isAuthenticated: true,
      user,
      vehicles: vehicles || [],
      ...derived,
    });
    reconnectSocketWithAuth();
    registerForPushNotificationsAsync().catch(() => { });
  }, []);

  const refreshSession = useCallback(async () => {
    if (!getStoredTokenSync()) return;
    try {
      const vehicles = await fetchMyVehicles();
      await persistSession({ vehicles });
      const derived = resolveVehicleDerived(vehicles, stateRef.current.activeVehicleId);
      updateGlobalState({
        vehicles,
        ...derived,
      });
    } catch (e) { }
  }, []);

  const selectVehicle = useCallback(async (vehicleId) => {
    await persistActiveVehicleId(vehicleId);
    const derived = resolveVehicleDerived(stateRef.current.vehicles, vehicleId);
    updateGlobalState({ ...derived });
    reconnectSocketWithAuth();
  }, []);

  const logout = useCallback(async () => {
    await clearStoredSession();
    stopAlarmSound();
    updateGlobalState({
      isAuthenticated: false,
      user: null,
      vehicles: [],
      activeVehicleId: null,
      activeVehicle: null,
      permissions: FULL_PERMISSIONS,
      isOwner: false,
    });
    reconnectSocketWithAuth();
  }, []);

  // Background Telemetry & State Polling (every 2.5s when authenticated)
  useEffect(() => {
    if (!state.isAuthenticated) return;
    let mounted = true;

    const syncTelemetry = async () => {
      if (!getStoredTokenSync()) return;
      try {
        const canCam = stateRef.current.isOwner || stateRef.current.permissions?.liveCamera !== false;
        const [secData, camData, vehData] = await Promise.all([
          getSecurityState(),
          canCam ? getCameraStatus() : Promise.resolve(null),
          getVehicleProfile(),
        ]);

        if (!mounted) return;
        const isRecentUserAction = Date.now() - lastUserActionTime < 4000;

        if (vehData && !stateRef.current.activeVehicle) {
          updateGlobalState((s) => ({
            ...s,
            vehicleProfile: {
              ...s.vehicleProfile,
              ...vehData,
              plate: vehData.plate || s.vehicleProfile?.plate,
              name: vehData.name || vehData.model || s.vehicleProfile?.name,
              model: vehData.model || s.vehicleProfile?.model,
              image: vehData.image !== undefined ? vehData.image : s.vehicleProfile?.image,
              id: vehData.id || s.vehicleProfile?.id,
            },
          }));
        }

        if (secData) {
          const isAlarm = secData.state === 'ALARM' || Boolean(secData.alarmActive);
          const currentMode = isRecentUserAction
            ? globalSecurityState.securityMode
            : secData.state || 'ARMED';

          const serverPerms = secData.permissions
            ? stateRef.current.isOwner
              ? { ...FULL_PERMISSIONS }
              : { ...secData.permissions }
            : stateRef.current.permissions;

          updateGlobalState((s) => ({
            ...s,
            securityMode: currentMode,
            alarmActive: isAlarm,
            sirenActive: isAlarm || s.sirenActive,
            connectionStatus: 'connected',
            permissions: serverPerms,
            ...(secData.vehicle ? { activeVehicle: secData.vehicle } : {}),
            gpsCoords: secData.coords
              ? {
                ...s.gpsCoords,
                ...secData.coords,
                lat: parseFloat(secData.coords.lat || secData.coords.latitude || s.gpsCoords.lat),
                lng: parseFloat(secData.coords.lng || secData.coords.longitude || s.gpsCoords.lng),
                lastUpdated: Date.now(),
              }
              : s.gpsCoords,
          }));
        }

        if (camData) {
          updateGlobalState({
            cameraConnected: Boolean(camData.connected),
            cameraFps: camData.fps || 0,
          });
        }
      } catch (err) {
        if (!mounted) return;
        const msg = String(err?.response?.data?.error || err?.message || '');
        if (err?.response?.status === 401) {
          logout();
          return;
        }
        if (err?.response?.status === 403) {
          refreshSession();
          return;
        }
        if (!msg.includes('Access denied')) {
          updateGlobalState({ connectionStatus: 'disconnected' });
        }
      }
    };

    syncTelemetry();
    const timer = setInterval(syncTelemetry, 2500);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [state.isAuthenticated, state.activeVehicleId, logout, refreshSession]);

  // Real-time WebSocket Event Subscriptions
  useEffect(() => {
    if (!socket) return;

    const onAlarmTriggered = (data) => {
      if (!stateRef.current.isAuthenticated) return;
      if (!stateRef.current.isOwner && stateRef.current.permissions?.securityAlerts === false) return;

      const gps = data.gps
        ? {
          lat: parseFloat(data.gps.latitude || data.gps.lat || 12.9716),
          lng: parseFloat(data.gps.longitude || data.gps.lng || 77.5946),
          speed: data.gps.speed || 0,
          heading: data.gps.heading || 0,
          location_name: data.gps.location_name || '',
          google_maps_url: data.gps.google_maps_url || '',
          lastUpdated: Date.now(),
        }
        : null;

      updateGlobalState((s) => ({
        ...s,
        alarmActive: true,
        sirenActive: true,
        securityMode: 'ALARM',
        lastIncident: data,
        ...(gps ? { gpsCoords: { ...s.gpsCoords, ...gps } } : {}),
      }));

      playHighPriorityAlarmSound();
    };

    const onAlarmSilenced = () => {
      updateGlobalState({ alarmActive: false, sirenActive: false, securityMode: 'ARMED' });
      stopAlarmSound();
    };

    const onSecurityStateChange = (data) => {
      const mode = data.state || data.mode;
      if (!mode) return;
      if (mode === 'ALARM') {
        updateGlobalState({ securityMode: 'ALARM', alarmActive: true, sirenActive: true });
      } else {
        updateGlobalState({ securityMode: mode, alarmActive: false, sirenActive: false });
        stopAlarmSound();
      }
    };

    const onGpsUpdate = (coords) => {
      if (!coords) return;
      if (!stateRef.current.isOwner && stateRef.current.permissions?.liveLocation === false) return;
      updateGlobalState((s) => ({
        ...s,
        gpsCoords: {
          ...s.gpsCoords,
          ...coords,
          lat: parseFloat(coords.lat || coords.latitude || s.gpsCoords.lat),
          lng: parseFloat(coords.lng || coords.longitude || s.gpsCoords.lng),
          lastUpdated: Date.now(),
        },
      }));
    };

    const onPermissionsUpdated = (payload) => {
      if (!payload || !stateRef.current.user) return;
      if (payload.userId === stateRef.current.user.id) {
        refreshSession();
      }
    };

    const onAccessRevoked = (payload) => {
      if (!payload || !stateRef.current.user) return;
      if (payload.userId === stateRef.current.user.id) {
        refreshSession();
      }
    };

    const onVehicleProfileUpdated = (profile) => {
      if (!profile) return;
      updateGlobalState((s) => ({
        ...s,
        vehicleProfile: {
          ...s.vehicleProfile,
          ...profile,
          plate: profile.plate || s.vehicleProfile?.plate,
          name: profile.name || profile.model || s.vehicleProfile?.name,
          model: profile.model || s.vehicleProfile?.model,
          image: profile.image !== undefined ? profile.image : s.vehicleProfile?.image,
          id: profile.id || s.vehicleProfile?.id,
        },
      }));
    };

    socket.on(EVENTS.ALARM_TRIGGERED, onAlarmTriggered);
    socket.on(EVENTS.ALARM_SILENCED, onAlarmSilenced);
    socket.on(EVENTS.SECURITY_STATE_CHANGE, onSecurityStateChange);
    socket.on(EVENTS.GPS_UPDATE, onGpsUpdate);
    socket.on(EVENTS.FAMILY_PERMISSIONS_UPDATED, onPermissionsUpdated);
    socket.on(EVENTS.FAMILY_ACCESS_REVOKED, onAccessRevoked);
    socket.on('vehicle_profile_updated', onVehicleProfileUpdated);

    return () => {
      socket.off(EVENTS.ALARM_TRIGGERED, onAlarmTriggered);
      socket.off(EVENTS.ALARM_SILENCED, onAlarmSilenced);
      socket.off(EVENTS.SECURITY_STATE_CHANGE, onSecurityStateChange);
      socket.off(EVENTS.GPS_UPDATE, onGpsUpdate);
      socket.off(EVENTS.FAMILY_PERMISSIONS_UPDATED, onPermissionsUpdated);
      socket.off(EVENTS.FAMILY_ACCESS_REVOKED, onAccessRevoked);
      socket.off('vehicle_profile_updated', onVehicleProfileUpdated);
    };
  }, [socket, refreshSession]);

  // Security Mode Switcher with Backend RBAC + Optimistic Rollback
  const changeSecurityMode = useCallback(
    async (targetMode) => {
      if (stateRef.current.commandPending) return;

      const previousMode = stateRef.current.securityMode;
      const previousAlarm = stateRef.current.alarmActive;
      lastUserActionTime = Date.now();

      updateGlobalState({
        securityMode: targetMode,
        alarmActive: targetMode === 'ALARM',
        commandPending: true,
        commandError: null,
      });

      try {
        await postSecurityCommand(targetMode, stateRef.current.activeVehicleId);
        updateGlobalState({ commandPending: false });
      } catch (err) {
        updateGlobalState({
          securityMode: previousMode,
          alarmActive: previousAlarm,
          commandPending: false,
          commandError: err.message || 'Mode switch failed',
        });
        throw err;
      }
    },
    []
  );

  // Siren Control
  const triggerSiren = useCallback(async () => {
    updateGlobalState({ sirenActive: true, commandPending: true, commandError: null });
    try {
      await postSirenCommand('activate', stateRef.current.activeVehicleId);
      updateGlobalState({ commandPending: false });
    } catch (err) {
      updateGlobalState({ sirenActive: false, commandPending: false, commandError: err.message });
      throw err;
    }
  }, []);

  const stopSiren = useCallback(async () => {
    updateGlobalState({ sirenActive: false, alarmActive: false, commandPending: true, commandError: null });
    try {
      await postSirenCommand('stop', stateRef.current.activeVehicleId);
      stopAlarmSound();
      updateGlobalState({ commandPending: false });
    } catch (err) {
      updateGlobalState({ commandPending: false, commandError: err.message });
      throw err;
    }
  }, []);

  const stopPhoneAlarmOnly = useCallback(() => {
    stopAlarmSound();
  }, []);

  const syncCurrentGps = useCallback(async () => {
    return new Promise((resolve, reject) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        return reject(new Error('Geolocation not available on this device'));
      }

      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const lat = parseFloat(pos.coords.latitude.toFixed(6));
            const lng = parseFloat(pos.coords.longitude.toFixed(6));
            const speed = Math.round(pos.coords.speed || 0);
            const heading = Math.round(pos.coords.heading || 0);

            let locName = 'Live Device Location';
            try {
              const res = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`,
                { headers: { 'User-Agent': 'VehicleGuardApp/2.0' } }
              );
              if (res.ok) {
                const geo = await res.json();
                const a = geo.address || {};
                const parts = [a.road || a.suburb, a.city || a.town || a.village, a.state].filter(Boolean);
                if (parts.length > 0) locName = parts.join(', ');
              }
            } catch (e) { }

            const updatedGps = {
              lat,
              lng,
              latitude: lat,
              longitude: lng,
              speed,
              heading,
              location_name: locName,
              google_maps_url: `https://www.google.com/maps?q=${lat},${lng}`,
              lastUpdated: Date.now(),
            };

            updateGlobalState({ gpsCoords: updatedGps });
            await postGpsCoords(updatedGps);
            resolve(updatedGps);
          } catch (e) {
            reject(e);
          }
        },
        (err) => reject(err),
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  }, []);

  return {
    ...state,
    applyAuthSession,
    refreshSession,
    selectVehicle,
    logout,
    changeSecurityMode,
    triggerSiren,
    stopSiren,
    stopPhoneAlarmOnly,
    syncCurrentGps,
  };
}
