// utils/authStorage.js
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEYS = {
  TOKEN: 'vg_auth_token',
  USER: 'vg_auth_user',
  VEHICLES: 'vg_auth_vehicles',
  ACTIVE_VEHICLE_ID: 'vg_active_vehicle_id',
  BACKEND_URL: 'vg_custom_backend_url',
};

let memToken = null;
let memUser = null;
let memVehicles = [];
let memActiveVehicleId = null;
let memBackendUrl = null;

export async function hydrateAuthStorage() {
  try {
    const entries = await AsyncStorage.multiGet([
      KEYS.TOKEN,
      KEYS.USER,
      KEYS.VEHICLES,
      KEYS.ACTIVE_VEHICLE_ID,
      KEYS.BACKEND_URL,
    ]);
    const map = Object.fromEntries(entries);
    memToken = map[KEYS.TOKEN] || null;
    memUser = map[KEYS.USER] ? JSON.parse(map[KEYS.USER]) : null;
    memVehicles = map[KEYS.VEHICLES] ? JSON.parse(map[KEYS.VEHICLES]) : [];
    memActiveVehicleId = map[KEYS.ACTIVE_VEHICLE_ID] || (memVehicles[0]?.id || null);
    memBackendUrl = map[KEYS.BACKEND_URL] || null;
  } catch (e) {
    console.warn('[AuthStorage] Hydrate warning:', e.message);
  }
  return {
    token: memToken,
    user: memUser,
    vehicles: memVehicles,
    activeVehicleId: memActiveVehicleId,
    backendUrl: memBackendUrl,
  };
}

export async function persistSession({ token, user, vehicles }) {
  if (token !== undefined) memToken = token;
  if (user !== undefined) memUser = user;
  if (Array.isArray(vehicles)) {
    memVehicles = vehicles;
    if (!memActiveVehicleId || !vehicles.some((v) => v.id === memActiveVehicleId)) {
      memActiveVehicleId = vehicles[0]?.id || null;
    }
  }

  try {
    const ops = [];
    if (memToken) ops.push([KEYS.TOKEN, memToken]);
    if (memUser) ops.push([KEYS.USER, JSON.stringify(memUser)]);
    ops.push([KEYS.VEHICLES, JSON.stringify(memVehicles || [])]);
    if (memActiveVehicleId) ops.push([KEYS.ACTIVE_VEHICLE_ID, memActiveVehicleId]);
    if (ops.length > 0) await AsyncStorage.multiSet(ops);
  } catch (e) {
    console.warn('[AuthStorage] Persist warning:', e.message);
  }
}

export async function persistActiveVehicleId(vehicleId) {
  memActiveVehicleId = vehicleId || null;
  try {
    if (memActiveVehicleId) {
      await AsyncStorage.setItem(KEYS.ACTIVE_VEHICLE_ID, memActiveVehicleId);
    } else {
      await AsyncStorage.removeItem(KEYS.ACTIVE_VEHICLE_ID);
    }
  } catch (e) {}
}

export async function persistCustomBackendUrl(url) {
  memBackendUrl = url || null;
  try {
    if (memBackendUrl) {
      await AsyncStorage.setItem(KEYS.BACKEND_URL, memBackendUrl);
    } else {
      await AsyncStorage.removeItem(KEYS.BACKEND_URL);
    }
  } catch (e) {}
}

export async function clearStoredSession() {
  memToken = null;
  memUser = null;
  memVehicles = [];
  memActiveVehicleId = null;
  try {
    await AsyncStorage.multiRemove([
      KEYS.TOKEN,
      KEYS.USER,
      KEYS.VEHICLES,
      KEYS.ACTIVE_VEHICLE_ID,
    ]);
  } catch (e) {}
}

export function getStoredTokenSync() {
  return memToken;
}
export function getStoredUserSync() {
  return memUser;
}
export function getStoredVehiclesSync() {
  return memVehicles;
}
export function getActiveVehicleIdSync() {
  return memActiveVehicleId;
}
export function getStoredBackendUrlSync() {
  return memBackendUrl;
}
