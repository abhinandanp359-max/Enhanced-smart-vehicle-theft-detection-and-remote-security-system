// utils/api.js
import axios from 'axios';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import {
  getStoredTokenSync,
  getActiveVehicleIdSync,
  getStoredBackendUrlSync,
  persistCustomBackendUrl,
} from './authStorage';

// Fallback URLs for development (Production builds use EXPO_PUBLIC_API_URL or saved Gateway URL)
export const LAN_BACKEND_URL = 'http://10.203.78.170:5000';
const PROD_ENV_URL = (process.env.EXPO_PUBLIC_API_URL || '').trim().replace(/\/$/, '');

let customBackendUrl = null;

function resolveDynamicBackendUrl() {
  const savedOverride = getStoredBackendUrlSync();
  if (savedOverride) return savedOverride;
  if (customBackendUrl) return customBackendUrl;
  if (PROD_ENV_URL) return PROD_ENV_URL;

  try {
    const hostUri =
      Constants.expoConfig?.hostUri ||
      Constants.manifest2?.extra?.expoGo?.debuggerHost ||
      Constants.manifest?.debuggerHost;

    if (hostUri) {
      const ip = hostUri.split(':')[0];
      if (ip && ip !== 'localhost' && ip !== '127.0.0.1' && !ip.includes('exp.direct')) {
        return `http://${ip}:5000`;
      }
    }
  } catch (e) {}

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
    const host = window.location.hostname || 'localhost';
    if (host === 'localhost' || host === '127.0.0.1') {
      return `http://${host}:5000`;
    }
    return LAN_BACKEND_URL;
  }

  return LAN_BACKEND_URL;
}

export const getBackendUrl = () => resolveDynamicBackendUrl();

export const setBackendUrl = async (url) => {
  if (url && typeof url === 'string') {
    const clean = url.trim().replace(/\/$/, '');
    customBackendUrl = clean;
    await persistCustomBackendUrl(clean);
  } else {
    customBackendUrl = null;
    await persistCustomBackendUrl(null);
  }
};

export const setCustomBackendUrl = setBackendUrl;

const createApiClient = () => {
  const headers = {
    'x-vg-client': 'mobile',
  };
  const token = getStoredTokenSync();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const activeVehId = getActiveVehicleIdSync();
  if (activeVehId) {
    headers['x-vehicle-id'] = activeVehId;
  }
  return axios.create({
    baseURL: getBackendUrl(),
    timeout: 25000,
    headers,
  });
};

function withVehicleQuery(path) {
  const vehId = getActiveVehicleIdSync();
  if (!vehId) return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}vehicleId=${encodeURIComponent(vehId)}`;
}

// --- Authentication & Multi-User Onboarding ---
export const registerOwner = async (payload) => {
  try {
    const res = await createApiClient().post('/api/auth/register-owner', payload);
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Owner registration failed');
  }
};

export const loginUser = async (identifier, password) => {
  try {
    const res = await createApiClient().post('/api/auth/login', { identifier, password });
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Login failed');
  }
};

export const fetchSessionMe = async () => {
  const res = await createApiClient().get('/api/auth/me');
  return res.data;
};

export const registerPushToken = async (token) => {
  const res = await createApiClient().post('/api/auth/push-token', { token });
  return res.data;
};

export const verifyFamilyInvite = async (contact, inviteCode) => {
  try {
    const res = await createApiClient().post('/api/auth/verify-invite', { contact, inviteCode });
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Invalid invitation code');
  }
};

export const registerFamilyMember = async (payload) => {
  try {
    const res = await createApiClient().post('/api/auth/register-family', payload);
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Family registration failed');
  }
};

// --- Vehicles & Family Access Management ---
export const fetchMyVehicles = async () => {
  const res = await createApiClient().get('/api/vehicles/my');
  return res.data?.vehicles || [];
};

export const registerVehicleInApp = async ({ plate, name, model }) => {
  try {
    const res = await createApiClient().post('/api/vehicles/register', { plate, name, model });
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Vehicle registration failed');
  }
};

export const fetchFamilyMembers = async (vehicleId) => {
  try {
    const q = vehicleId ? `?vehicleId=${encodeURIComponent(vehicleId)}` : '';
    const res = await createApiClient().get(`/api/family/members${q}`);
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Failed to load family access list');
  }
};

export const inviteFamilyMember = async (payload) => {
  try {
    const res = await createApiClient().post('/api/family/invite', payload);
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Could not create family invitation');
  }
};

export const revokeFamilyInvite = async (inviteId) => {
  try {
    const res = await createApiClient().delete(`/api/family/invite/${encodeURIComponent(inviteId)}`);
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Could not cancel invite');
  }
};

export const updateFamilyMemberPermissions = async (accessId, permissions, relationship) => {
  try {
    const res = await createApiClient().patch(`/api/family/member/${encodeURIComponent(accessId)}`, {
      permissions,
      relationship,
    });
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Permission update failed');
  }
};

export const removeFamilyMember = async (accessId) => {
  try {
    const res = await createApiClient().delete(`/api/family/member/${encodeURIComponent(accessId)}`);
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Could not remove family member');
  }
};

export const fetchFamilyActivity = async (vehicleId) => {
  try {
    const q = vehicleId ? `?vehicleId=${encodeURIComponent(vehicleId)}` : '';
    const res = await createApiClient().get(`/api/family/activity${q}`);
    return res.data?.activity || [];
  } catch (err) {
    return [];
  }
};

// --- Existing Shared Vehicle Telemetry & Controls (RBAC-Protected) ---
export const getHealth = async () => {
  try {
    const res = await createApiClient().get('/api/health');
    return { ok: true, data: res.data };
  } catch (err) {
    return { ok: false, error: err.message || 'Gateway unreachable' };
  }
};

export const getSecurityState = async () => {
  const res = await createApiClient().get(withVehicleQuery('/api/security/state'));
  return res.data;
};

export const postSecurityCommand = async (command, vehicleId) => {
  try {
    const targetVehId = vehicleId || getActiveVehicleIdSync();
    const res = await createApiClient().post('/api/security/command', { command, vehicleId: targetVehId });
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Failed to execute security command');
  }
};

export const postSirenCommand = async (action, vehicleId) => {
  try {
    const targetVehId = vehicleId || getActiveVehicleIdSync();
    const res = await createApiClient().post('/api/security/siren', { action, vehicleId: targetVehId });
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Failed to toggle siren relay');
  }
};

export const getIncidents = async () => {
  try {
    const res = await createApiClient().get(withVehicleQuery('/api/incidents'));
    return Array.isArray(res.data) ? res.data : [];
  } catch (err) {
    return [];
  }
};

export const getIncidentById = async (id) => {
  try {
    const res = await createApiClient().get(withVehicleQuery(`/api/incidents/${id}`));
    return res.data;
  } catch (err) {
    return null;
  }
};

export const acknowledgeIncident = async (id) => {
  try {
    const res = await createApiClient().patch(withVehicleQuery(`/api/incidents/${id}/acknowledge`));
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Failed to acknowledge incident');
  }
};

export const getAuthorizedDrivers = async () => {
  try {
    const res = await createApiClient().get('/api/authorized-drivers');
    return Array.isArray(res.data) ? res.data : [];
  } catch (err) {
    return [];
  }
};

export const getCameraStatus = async () => {
  try {
    const res = await createApiClient().get(withVehicleQuery('/api/camera/status'));
    return res.data;
  } catch (err) {
    return { connected: false, fps: 0, error: err.response?.data?.error || err.message };
  }
};

export const captureEvidenceSnapshot = async () => {
  try {
    const res = await createApiClient().post('/api/camera/capture', {
      vehicleId: getActiveVehicleIdSync(),
    });
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Snapshot trigger failed');
  }
};

export const getGpsCoords = async () => {
  try {
    const res = await createApiClient().get(withVehicleQuery('/api/gps'));
    return res.data?.coords || null;
  } catch (err) {
    return null;
  }
};

export const postGpsCoords = async (coords) => {
  try {
    const res = await createApiClient().post('/api/gps', {
      ...coords,
      vehicleId: getActiveVehicleIdSync(),
    });
    return res.data;
  } catch (err) {
    return null;
  }
};

export const getVehicleProfile = async () => {
  try {
    const res = await createApiClient().get(withVehicleQuery('/api/vehicle/profile'));
    return res.data;
  } catch (err) {
    return null;
  }
};

export const updateVehicleProfile = async (profile) => {
  try {
    const res = await createApiClient().post('/api/vehicle/profile', profile);
    return res.data;
  } catch (err) {
    throw new Error(err.response?.data?.error || err.message || 'Profile update failed');
  }
};

// Asset & Stream URLs (includes Bearer query token when authenticated for RBAC)
function buildMediaQuery(baseUrl) {
  const token = getStoredTokenSync();
  const vehId = getActiveVehicleIdSync();
  const params = [];
  if (token) params.push(`token=${encodeURIComponent(token)}`);
  if (vehId) params.push(`vehicleId=${encodeURIComponent(vehId)}`);
  if (params.length === 0) return baseUrl;
  const sep = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${sep}${params.join('&')}`;
}

export const getSnapshotUrl = (filename) => `${getBackendUrl()}/api/evidence/snapshot/${filename}`;
export const getVideoUrl = (filename) => `${getBackendUrl()}/api/evidence/video/${filename}`;
export const getDownloadUrl = (filename) => `${getBackendUrl()}/api/evidence/download/${filename}`;
export const getStreamUrl = () => buildMediaQuery(`${getBackendUrl()}/api/camera/stream`);
export const getLatestCameraUrl = () => buildMediaQuery(`${getBackendUrl()}/api/camera/latest?t=${Date.now()}`);

export const getVehicleImageUrl = (imagePath) => {
  if (!imagePath) return null;
  if (imagePath.startsWith('http://') || imagePath.startsWith('https://') || imagePath.startsWith('data:')) {
    return imagePath;
  }
  const clean = imagePath.startsWith('/') ? imagePath : `/${imagePath}`;
  return `${getBackendUrl()}${clean}`;
};
