/**
 * backend/db/store.js
 * Unified Dual-Mode Data Store (MongoDB Atlas via Mongoose when MONGODB_URI is set,
 * seamless local JSON persistence fallback in backend/data/auth_store.json).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mongoose = require('mongoose');
const models = require('./models');

const DATA_DIR = path.join(__dirname, '..', 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
const AUTH_STORE_FILE = path.join(DATA_DIR, 'auth_store.json');

const FULL_OWNER_PERMISSIONS = {
  arm: true,
  disarm: true,
  trustedDriver: true,
  liveLocation: true,
  liveCamera: true,
  securityAlerts: true,
  siren: true,
};

const DEFAULT_FAMILY_PERMISSIONS = {
  arm: true,
  disarm: false,
  trustedDriver: false,
  liveLocation: true,
  liveCamera: true,
  securityAlerts: true,
  siren: false,
};

function sanitizePermissions(input = {}, isOwner = false) {
  if (isOwner) return { ...FULL_OWNER_PERMISSIONS };
  return {
    arm: input.arm !== undefined ? Boolean(input.arm) : true,
    disarm: Boolean(input.disarm),
    trustedDriver: Boolean(input.trustedDriver),
    liveLocation: input.liveLocation !== undefined ? Boolean(input.liveLocation) : true,
    liveCamera: input.liveCamera !== undefined ? Boolean(input.liveCamera) : true,
    securityAlerts: input.securityAlerts !== undefined ? Boolean(input.securityAlerts) : true,
    siren: Boolean(input.siren),
  };
}

function normalizeEmail(email) {
  return (email || '').toString().trim().toLowerCase();
}

function normalizePhone(phone) {
  const digits = (phone || '').toString().replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function normalizePlate(plate) {
  return (plate || '').toString().replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function generateId(prefix) {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
}

function generateInviteCode() {
  return String(Math.floor(100000 + crypto.randomInt(900000)));
}

let dbMode = 'local_json';
let memoryState = {
  users: [],
  vehicles: [],
  vehicleAccess: [],
  familyInvites: [],
  activityLogs: [],
};

function loadLocalStore() {
  try {
    if (fs.existsSync(AUTH_STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AUTH_STORE_FILE, 'utf8'));
      memoryState = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        vehicles: Array.isArray(parsed.vehicles) ? parsed.vehicles : [],
        vehicleAccess: Array.isArray(parsed.vehicleAccess) ? parsed.vehicleAccess : [],
        familyInvites: Array.isArray(parsed.familyInvites) ? parsed.familyInvites : [],
        activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
      };
    }
  } catch (e) {
    console.warn('[Store] Local store read warning:', e.message);
  }
}

function persistLocalStore() {
  try {
    fs.writeFileSync(AUTH_STORE_FILE, JSON.stringify(memoryState, null, 2));
  } catch (e) {
    console.warn('[Store] Local store write warning:', e.message);
  }
}

async function initStore(initialVehicles = []) {
  loadLocalStore();
  const mongoUri = (process.env.MONGODB_URI || '').trim();
  if (mongoUri) {
    try {
      await mongoose.connect(mongoUri, {
        serverSelectionTimeoutMS: 6000,
      });
      dbMode = 'mongodb';
      console.log('[Store] Connected to MongoDB Atlas production database.');
    } catch (err) {
      if (String(err.message || '').includes('querySrv') || String(err.code || '') === 'ECONNREFUSED') {
        try {
          const dns = require('dns');
          dns.setServers(['8.8.8.8', '1.1.1.1']);
          await mongoose.connect(mongoUri, {
            serverSelectionTimeoutMS: 8000,
          });
          dbMode = 'mongodb';
          console.log('[Store] Connected to MongoDB Atlas production database (via public SRV DNS).');
        } catch (retryErr) {
          dbMode = 'local_json';
          console.warn('[Store] MongoDB connection failed, falling back to local JSON store:', retryErr.message);
        }
      } else {
        dbMode = 'local_json';
        console.warn('[Store] MongoDB connection failed, falling back to local JSON store:', err.message);
      }
    }
  } else {
    dbMode = 'local_json';
    console.log('[Store] Running in local JSON persistence mode (set MONGODB_URI for MongoDB Atlas).');
  }

  // Sync any existing dealer/primary vehicles into the Vehicle collection if not already stored
  for (const veh of initialVehicles) {
    if (!veh || !veh.id) continue;
    const existing = await findVehicleByIdOrPlate(veh.id, veh.plate);
    if (!existing) {
      await upsertVehicle(veh);
    }
  }
  return dbMode;
}

function getDbMode() {
  return dbMode;
}

function stripSensitiveUser(u) {
  if (!u) return null;
  const obj = typeof u.toObject === 'function' ? u.toObject() : { ...u };
  delete obj.passwordHash;
  delete obj._id;
  delete obj.__v;
  return obj;
}

async function findUserByIdentifier(identifier) {
  const raw = (identifier || '').toString().trim().toLowerCase();
  const email = normalizeEmail(identifier);
  const phone = normalizePhone(identifier);
  if (dbMode === 'mongodb') {
    const query = [];
    if (raw) query.push({ username: raw });
    if (email && email.includes('@')) query.push({ email });
    if (phone && phone.length >= 6) query.push({ phone: new RegExp(`${phone}$`) });
    if (query.length === 0) return null;
    const doc = await models.User.findOne({ $or: query }).lean();
    return doc || null;
  }
  return (
    memoryState.users.find((u) => {
      if (raw && u.username && u.username.toLowerCase() === raw) return true;
      if (email && email.includes('@') && normalizeEmail(u.email) === email) return true;
      if (phone && phone.length >= 6 && normalizePhone(u.phone) === phone) return true;
      return false;
    }) || null
  );
}

async function getUserById(userId) {
  if (!userId) return null;
  if (dbMode === 'mongodb') {
    const doc = await models.User.findOne({ id: userId }).lean();
    return doc || null;
  }
  return memoryState.users.find((u) => u.id === userId) || null;
}

async function createUser({ name, username, email, phone, password, role = 'owner' }) {
  const cleanEmail = normalizeEmail(email);
  const cleanPhone = (phone || '').toString().trim();
  const cleanUsername = (username || '').toString().trim().toLowerCase();
  const userDoc = {
    id: generateId('usr'),
    name: (name || 'Vehicle User').trim(),
    username: cleanUsername || undefined,
    email: cleanEmail || undefined,
    phone: cleanPhone || undefined,
    passwordHash: hashPassword(password),
    role: role === 'family' ? 'family' : 'owner',
    pushTokens: [],
    createdAt: new Date().toISOString(),
  };

  if (dbMode === 'mongodb') {
    const created = await models.User.create(userDoc);
    return stripSensitiveUser(created);
  }
  memoryState.users.push(userDoc);
  persistLocalStore();
  return stripSensitiveUser(userDoc);
}

async function updateUserCredentials(userId, { name, username, email, phone, password }) {
  if (!userId) return null;
  const patch = {};
  if (name) patch.name = String(name).trim();
  if (username) patch.username = String(username).trim().toLowerCase();
  if (email) patch.email = normalizeEmail(email);
  if (phone) patch.phone = String(phone).trim();
  if (password) patch.passwordHash = hashPassword(password);

  if (dbMode === 'mongodb') {
    const updated = await models.User.findOneAndUpdate(
      { id: userId },
      { $set: patch },
      { new: true }
    ).lean();
    return stripSensitiveUser(updated);
  }
  const idx = memoryState.users.findIndex((u) => u.id === userId);
  if (idx < 0) return null;
  memoryState.users[idx] = { ...memoryState.users[idx], ...patch };
  persistLocalStore();
  return stripSensitiveUser(memoryState.users[idx]);
}

async function registerUserPushToken(userId, token) {
  const cleanToken = (token || '').toString().trim();
  if (!userId || !cleanToken) return false;
  if (dbMode === 'mongodb') {
    await models.User.updateOne({ id: userId }, { $addToSet: { pushTokens: cleanToken } });
    return true;
  }
  const user = memoryState.users.find((u) => u.id === userId);
  if (!user) return false;
  user.pushTokens = Array.isArray(user.pushTokens) ? user.pushTokens : [];
  if (!user.pushTokens.includes(cleanToken)) {
    user.pushTokens.push(cleanToken);
    persistLocalStore();
  }
  return true;
}

async function findVehicleByIdOrPlate(vehicleId, plate) {
  const normPlate = normalizePlate(plate);
  if (dbMode === 'mongodb') {
    const all = await models.Vehicle.find({}).lean();
    return (
      all.find((v) => (vehicleId && v.id === vehicleId) || (normPlate && normalizePlate(v.plate) === normPlate)) ||
      null
    );
  }
  return (
    memoryState.vehicles.find(
      (v) => (vehicleId && v.id === vehicleId) || (normPlate && normalizePlate(v.plate) === normPlate)
    ) || null
  );
}

async function getVehicleById(vehicleId) {
  if (!vehicleId) return null;
  if (dbMode === 'mongodb') {
    return (await models.Vehicle.findOne({ id: vehicleId }).lean()) || null;
  }
  return memoryState.vehicles.find((v) => v.id === vehicleId) || null;
}

async function listAllVehicles() {
  if (dbMode === 'mongodb') {
    return await models.Vehicle.find({}).lean();
  }
  return [...memoryState.vehicles];
}

async function upsertVehicle(vehData) {
  const id = vehData.id || generateId('veh');
  const existing = await findVehicleByIdOrPlate(id, vehData.plate);
  const record = {
    id: existing ? existing.id : id,
    plate: vehData.plate || existing?.plate || 'KA-19-MG-2026',
    name: vehData.name || vehData.model || existing?.name || 'VehicleGuard Protected Vehicle',
    model: vehData.model || vehData.name || existing?.model || 'Modern SUV',
    ownerUserId: vehData.ownerUserId || existing?.ownerUserId || null,
    ownerName: vehData.ownerName || existing?.ownerName || 'Registered Owner',
    ownerPhone: vehData.ownerPhone || existing?.ownerPhone || '',
    ownerUsername: vehData.ownerUsername !== undefined ? vehData.ownerUsername : existing?.ownerUsername || '',
    ownerEmail: vehData.ownerEmail !== undefined ? vehData.ownerEmail : existing?.ownerEmail || '',
    ownerLoginPassword: vehData.ownerLoginPassword !== undefined ? vehData.ownerLoginPassword : existing?.ownerLoginPassword || '',
    securityState: vehData.securityState || existing?.securityState || 'ARMED',
    alarmActive: vehData.alarmActive !== undefined ? vehData.alarmActive : Boolean(existing?.alarmActive),
    batteryLevel: vehData.batteryLevel || existing?.batteryLevel || '98%',
    biometricStatus: vehData.biometricStatus || existing?.biometricStatus || 'VERIFIED_OWNER',
    location: vehData.location || existing?.location || 'Moodabidri, Karnataka',
    latitude: vehData.latitude !== undefined ? vehData.latitude : existing?.latitude || 13.044266,
    longitude: vehData.longitude !== undefined ? vehData.longitude : existing?.longitude || 74.977950,
    immobilized: vehData.immobilized !== undefined ? vehData.immobilized : Boolean(existing?.immobilized),
    vehicleImage: vehData.vehicleImage || existing?.vehicleImage || '/car_suv.jpg',
    registeredAt: existing?.registeredAt || vehData.registeredAt || new Date().toISOString(),
  };

  if (dbMode === 'mongodb') {
    const updated = await models.Vehicle.findOneAndUpdate(
      { id: record.id },
      { $set: record },
      { upsert: true, new: true }
    ).lean();
    return updated;
  }

  const idx = memoryState.vehicles.findIndex((v) => v.id === record.id);
  if (idx >= 0) memoryState.vehicles[idx] = record;
  else memoryState.vehicles.unshift(record);
  persistLocalStore();
  return record;
}

async function grantVehicleAccess({
  vehicleId,
  userId,
  role = 'family',
  relationship = 'Family Member',
  permissions = {},
  grantedBy = null,
}) {
  const isOwner = role === 'owner';
  const cleanPerms = sanitizePermissions(permissions, isOwner);
  const existing = await getAccessForVehicleUser(vehicleId, userId, true);

  const record = {
    id: existing ? existing.id : generateId('acc'),
    vehicleId,
    userId,
    role: isOwner ? 'owner' : 'family',
    relationship: isOwner ? 'Owner' : relationship || 'Family Member',
    status: 'active',
    permissions: cleanPerms,
    grantedBy: grantedBy || userId,
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  if (dbMode === 'mongodb') {
    const saved = await models.VehicleAccess.findOneAndUpdate(
      { vehicleId, userId },
      { $set: record },
      { upsert: true, new: true }
    ).lean();
    return saved;
  }

  const idx = memoryState.vehicleAccess.findIndex((a) => a.vehicleId === vehicleId && a.userId === userId);
  if (idx >= 0) memoryState.vehicleAccess[idx] = record;
  else memoryState.vehicleAccess.push(record);
  persistLocalStore();
  return record;
}

async function getAccessForVehicleUser(vehicleId, userId, includeRevoked = false) {
  if (!vehicleId || !userId) return null;
  if (dbMode === 'mongodb') {
    const query = { vehicleId, userId };
    if (!includeRevoked) query.status = 'active';
    return (await models.VehicleAccess.findOne(query).lean()) || null;
  }
  return (
    memoryState.vehicleAccess.find(
      (a) => a.vehicleId === vehicleId && a.userId === userId && (includeRevoked || a.status === 'active')
    ) || null
  );
}

async function getAccessById(accessId) {
  if (!accessId) return null;
  if (dbMode === 'mongodb') {
    return (await models.VehicleAccess.findOne({ id: accessId }).lean()) || null;
  }
  return memoryState.vehicleAccess.find((a) => a.id === accessId) || null;
}

async function getUserVehicleList(userId) {
  if (!userId) return [];
  const accessList =
    dbMode === 'mongodb'
      ? await models.VehicleAccess.find({ userId, status: 'active' }).lean()
      : memoryState.vehicleAccess.filter((a) => a.userId === userId && a.status === 'active');

  const results = [];
  for (const acc of accessList) {
    const veh = await getVehicleById(acc.vehicleId);
    if (!veh) continue;
    results.push({
      ...veh,
      accessId: acc.id,
      accessRole: acc.role,
      relationship: acc.relationship,
      permissions: sanitizePermissions(acc.permissions, acc.role === 'owner'),
    });
  }
  return results;
}

async function getFamilyMembersForVehicle(vehicleId) {
  const accesses =
    dbMode === 'mongodb'
      ? await models.VehicleAccess.find({ vehicleId, role: 'family', status: 'active' }).lean()
      : memoryState.vehicleAccess.filter((a) => a.vehicleId === vehicleId && a.role === 'family' && a.status === 'active');

  const members = [];
  for (const acc of accesses) {
    const usr = await getUserById(acc.userId);
    if (!usr) continue;
    members.push({
      accessId: acc.id,
      userId: usr.id,
      vehicleId: acc.vehicleId,
      name: usr.name,
      email: usr.email || '',
      phone: usr.phone || '',
      relationship: acc.relationship,
      permissions: sanitizePermissions(acc.permissions, false),
      status: acc.status,
      joinedAt: acc.createdAt,
    });
  }
  return members;
}

async function updateVehicleAccessPermissions(accessId, permissions, relationship) {
  const existing = await getAccessById(accessId);
  if (!existing) return null;
  const updatedPerms = sanitizePermissions(
    { ...(existing.permissions || {}), ...(permissions || {}) },
    existing.role === 'owner'
  );
  const updatedRel = relationship ? relationship.trim() : existing.relationship;

  if (dbMode === 'mongodb') {
    return await models.VehicleAccess.findOneAndUpdate(
      { id: accessId },
      { $set: { permissions: updatedPerms, relationship: updatedRel, updatedAt: new Date().toISOString() } },
      { new: true }
    ).lean();
  }
  existing.permissions = updatedPerms;
  existing.relationship = updatedRel;
  existing.updatedAt = new Date().toISOString();
  persistLocalStore();
  return existing;
}

async function revokeVehicleAccess(accessId) {
  const existing = await getAccessById(accessId);
  if (!existing) return null;
  if (dbMode === 'mongodb') {
    return await models.VehicleAccess.findOneAndUpdate(
      { id: accessId },
      { $set: { status: 'revoked', updatedAt: new Date().toISOString() } },
      { new: true }
    ).lean();
  }
  existing.status = 'revoked';
  existing.updatedAt = new Date().toISOString();
  persistLocalStore();
  return existing;
}

async function createFamilyInvite({ vehicleId, ownerUserId, name, email, phone, relationship, permissions }) {
  const invite = {
    id: generateId('inv'),
    vehicleId,
    ownerUserId,
    inviteCode: generateInviteCode(),
    name: (name || '').trim(),
    email: normalizeEmail(email),
    phone: (phone || '').toString().trim(),
    relationship: (relationship || 'Family').trim(),
    permissions: sanitizePermissions(permissions, false),
    status: 'pending',
    acceptedUserId: null,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
  };

  if (dbMode === 'mongodb') {
    await models.FamilyInvite.create(invite);
    return invite;
  }
  memoryState.familyInvites.unshift(invite);
  persistLocalStore();
  return invite;
}

async function getPendingInvitesForVehicle(vehicleId) {
  const now = Date.now();
  if (dbMode === 'mongodb') {
    return await models.FamilyInvite.find({
      vehicleId,
      status: 'pending',
      expiresAt: { $gt: new Date(now) },
    })
      .sort({ createdAt: -1 })
      .lean();
  }
  return memoryState.familyInvites.filter(
    (inv) => inv.vehicleId === vehicleId && inv.status === 'pending' && new Date(inv.expiresAt).getTime() > now
  );
}

async function revokeInvite(inviteId) {
  if (dbMode === 'mongodb') {
    return await models.FamilyInvite.findOneAndUpdate(
      { id: inviteId },
      { $set: { status: 'revoked' } },
      { new: true }
    ).lean();
  }
  const inv = memoryState.familyInvites.find((i) => i.id === inviteId);
  if (!inv) return null;
  inv.status = 'revoked';
  persistLocalStore();
  return inv;
}

async function findInviteByCodeOrId(codeOrId) {
  const clean = (codeOrId || '').toString().trim();
  if (!clean) return null;
  const now = Date.now();
  if (dbMode === 'mongodb') {
    const candidates = await models.FamilyInvite.find({
      $or: [{ inviteCode: clean }, { id: clean }],
    })
      .sort({ createdAt: -1 })
      .lean();
    return candidates.find((inv) => new Date(inv.expiresAt).getTime() > now) || null;
  }
  return (
    memoryState.familyInvites.find(
      (inv) => (inv.inviteCode === clean || inv.id === clean) && new Date(inv.expiresAt).getTime() > now
    ) || null
  );
}

async function findMatchingInvite(inviteCode, contact) {
  const cleanCode = (inviteCode || '').toString().trim();
  const cleanEmail = normalizeEmail(contact);
  const cleanPhone = normalizePhone(contact);
  const now = Date.now();

  const matchesContact = (inv) => {
    if (!contact) return true;
    if (cleanEmail && cleanEmail.includes('@') && inv.email && normalizeEmail(inv.email) === cleanEmail) {
      return true;
    }
    if (cleanPhone && cleanPhone.length >= 6 && inv.phone && normalizePhone(inv.phone) === cleanPhone) {
      return true;
    }
    return false;
  };

  if (dbMode === 'mongodb') {
    const candidates = await models.FamilyInvite.find({ inviteCode: cleanCode, status: 'pending' }).lean();
    return candidates.find((inv) => new Date(inv.expiresAt).getTime() > now && matchesContact(inv)) || null;
  }

  return (
    memoryState.familyInvites.find(
      (inv) =>
        inv.inviteCode === cleanCode &&
        inv.status === 'pending' &&
        new Date(inv.expiresAt).getTime() > now &&
        matchesContact(inv)
    ) || null
  );
}

async function markInviteAccepted(inviteId, userId) {
  if (dbMode === 'mongodb') {
    return await models.FamilyInvite.findOneAndUpdate(
      { id: inviteId },
      { $set: { status: 'accepted', acceptedUserId: userId } },
      { new: true }
    ).lean();
  }
  const inv = memoryState.familyInvites.find((i) => i.id === inviteId);
  if (!inv) return null;
  inv.status = 'accepted';
  inv.acceptedUserId = userId;
  persistLocalStore();
  return inv;
}

async function appendActivityLog({
  vehicleId,
  plate,
  vehicleName,
  actorUserId,
  actorName,
  actorRole,
  actorRelationship,
  action,
  details = '',
}) {
  const entry = {
    id: generateId('act'),
    vehicleId: vehicleId || 'veh_01',
    plate: plate || '',
    vehicleName: vehicleName || '',
    actorUserId: actorUserId || 'system',
    actorName: actorName || 'System',
    actorRole: actorRole || 'system',
    actorRelationship: actorRelationship || 'Owner',
    action,
    details,
    timestamp: new Date().toISOString(),
  };

  if (dbMode === 'mongodb') {
    await models.ActivityLog.create(entry);
    return entry;
  }
  memoryState.activityLogs.unshift(entry);
  if (memoryState.activityLogs.length > 500) {
    memoryState.activityLogs = memoryState.activityLogs.slice(0, 500);
  }
  persistLocalStore();
  return entry;
}

async function getActivityLogsForVehicles(vehicleIds = [], limit = 60) {
  const ids = Array.isArray(vehicleIds) ? vehicleIds.filter(Boolean) : [];
  if (ids.length === 0) return [];
  if (dbMode === 'mongodb') {
    return await models.ActivityLog.find({ vehicleId: { $in: ids } })
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();
  }
  return memoryState.activityLogs.filter((l) => ids.includes(l.vehicleId)).slice(0, limit);
}

async function getPushRecipientsForVehicle(vehicleId) {
  const accesses =
    dbMode === 'mongodb'
      ? await models.VehicleAccess.find({ vehicleId, status: 'active' }).lean()
      : memoryState.vehicleAccess.filter((a) => a.vehicleId === vehicleId && a.status === 'active');

  const tokens = new Set();
  for (const acc of accesses) {
    const canReceiveAlerts = acc.role === 'owner' || acc.permissions?.securityAlerts !== false;
    if (!canReceiveAlerts) continue;
    const usr = await getUserById(acc.userId);
    if (usr && Array.isArray(usr.pushTokens)) {
      usr.pushTokens.forEach((t) => t && tokens.add(t));
    }
  }
  return Array.from(tokens);
}

async function syncIncidentToDb(incidentObj) {
  if (dbMode !== 'mongodb' || !incidentObj || !incidentObj._id) return;
  try {
    const copy = { ...incidentObj };
    await models.Incident.findOneAndUpdate({ _id: copy._id }, { $set: copy }, { upsert: true });
  } catch (e) {
    console.warn('[Store] Incident sync notice:', e.message);
  }
}

async function listIncidentsFromDb(limit = 60) {
  if (dbMode !== 'mongodb') return [];
  try {
    return await models.Incident.find({}).sort({ timestamp: -1 }).limit(limit).lean();
  } catch (e) {
    console.warn('[Store] Incident list notice:', e.message);
    return [];
  }
}

async function findIncidentByImageId(filename) {
  if (dbMode !== 'mongodb' || !filename) return null;
  try {
    return await models.Incident.findOne({
      image_id: filename,
      image_base64: { $exists: true, $ne: '' },
    }).lean();
  } catch (e) {
    return null;
  }
}

module.exports = {
  FULL_OWNER_PERMISSIONS,
  DEFAULT_FAMILY_PERMISSIONS,
  sanitizePermissions,
  normalizeEmail,
  normalizePhone,
  normalizePlate,
  hashPassword,
  verifyPassword,
  initStore,
  getDbMode,
  findUserByIdentifier,
  getUserById,
  createUser,
  updateUserCredentials,
  registerUserPushToken,
  findVehicleByIdOrPlate,
  getVehicleById,
  listAllVehicles,
  upsertVehicle,
  grantVehicleAccess,
  getAccessForVehicleUser,
  getAccessById,
  getUserVehicleList,
  getFamilyMembersForVehicle,
  updateVehicleAccessPermissions,
  revokeVehicleAccess,
  createFamilyInvite,
  getPendingInvitesForVehicle,
  revokeInvite,
  findInviteByCodeOrId,
  findMatchingInvite,
  markInviteAccepted,
  appendActivityLog,
  getActivityLogsForVehicles,
  getPushRecipientsForVehicle,
  syncIncidentToDb,
  listIncidentsFromDb,
  findIncidentByImageId,
};
