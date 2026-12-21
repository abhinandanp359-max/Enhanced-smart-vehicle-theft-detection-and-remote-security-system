/**
 * backend/routes/authAndFamily.js
 * Authentication, Multi-Vehicle RBAC, Family Invitations & Activity Audit Routes
 */
const crypto = require('crypto');
const express = require('express');
const store = require('../db/store');
const { sendExpoPushNotifications } = require('../services/pushNotifications');

const USER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days persistent mobile session

function getUserAuthSecret() {
  return (
    process.env.USER_AUTH_SECRET ||
    process.env.ADMIN_AUTH_SECRET ||
    crypto
      .createHash('sha256')
      .update(`${process.env.ADMIN_PASSWORD || 'VehicleGuard@2026'}:VG_USER_JWT_SECRET`)
      .digest('hex')
  );
}

function signUserToken(user) {
  const payloadObj = {
    userId: user.id,
    role: user.role,
    exp: Date.now() + USER_SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', getUserAuthSecret()).update(payloadB64).digest('base64url');
  return `vg_u.${payloadB64}.${sig}`;
}

function verifyUserTokenString(token) {
  try {
    if (!token || typeof token !== 'string' || !token.startsWith('vg_u.')) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [, payloadB64, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', getUserAuthSecret()).update(payloadB64).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!parsed || !parsed.userId || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch (e) {
    return null;
  }
}

async function resolveUserFromToken(token) {
  const parsed = verifyUserTokenString(token);
  if (!parsed) return null;
  const user = await store.getUserById(parsed.userId);
  if (!user) return null;
  const safe = { ...user };
  delete safe.passwordHash;
  delete safe._id;
  delete safe.__v;
  return safe;
}

function extractBearerHeader(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

async function requireUserAuth(req, res, next) {
  const token = extractBearerHeader(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }
  const user = await resolveUserFromToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
  }
  req.user = user;
  next();
}

async function attachOptionalUser(req, res, next) {
  const token = extractBearerHeader(req);
  if (token) {
    const user = await resolveUserFromToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
    }
    req.user = user;
  } else if (req.headers['x-vg-client'] === 'mobile') {
    return res.status(401).json({ error: 'Mobile authentication token required.' });
  }
  next();
}

/**
 * Resolves the requested vehicleId for the authenticated user and verifies active access + permission.
 */
async function authorizeVehiclePermission(user, requestedVehicleId, permissionKey = null) {
  const vehicles = await store.getUserVehicleList(user.id);
  if (vehicles.length === 0) {
    return { ok: false, status: 403, error: 'No vehicles assigned to this account.' };
  }

  let target = vehicles[0];
  if (requestedVehicleId) {
    const found = vehicles.find(
      (v) => v.id === requestedVehicleId || store.normalizePlate(v.plate) === store.normalizePlate(requestedVehicleId)
    );
    if (!found) {
      return { ok: false, status: 403, error: 'You do not have access to this vehicle.' };
    }
    target = found;
  }

  if (target.accessRole === 'owner') {
    return { ok: true, vehicle: target, access: { role: 'owner', relationship: 'Owner', permissions: store.FULL_OWNER_PERMISSIONS } };
  }

  if (permissionKey && !target.permissions?.[permissionKey]) {
    return {
      ok: false,
      status: 403,
      error: `Access denied: "${permissionKey}" permission is not enabled for your account.`,
    };
  }

  return {
    ok: true,
    vehicle: target,
    access: { role: target.accessRole, relationship: target.relationship, permissions: target.permissions },
  };
}

/**
 * Auto-links any dealer-registered vehicles whose ownerPhone matches this owner user.
 */
async function syncOwnerVehiclesByPhone(ownerUser, getDealerFleetFn) {
  if (!ownerUser || ownerUser.role !== 'owner') return;
  const userPhoneNorm = store.normalizePhone(ownerUser.phone);
  if (!userPhoneNorm || userPhoneNorm.length < 6) return;

  const fleet = typeof getDealerFleetFn === 'function' ? getDealerFleetFn() : [];
  const storeVehicles = await store.listAllVehicles();
  const candidates = [...fleet, ...storeVehicles];

  for (const veh of candidates) {
    if (!veh || !veh.id) continue;
    const vehPhoneNorm = store.normalizePhone(veh.ownerPhone);
    if (vehPhoneNorm && vehPhoneNorm === userPhoneNorm) {
      const upserted = await store.upsertVehicle({ ...veh, ownerUserId: ownerUser.id });
      const existingAcc = await store.getAccessForVehicleUser(upserted.id, ownerUser.id, false);
      if (!existingAcc) {
        await store.grantVehicleAccess({
          vehicleId: upserted.id,
          userId: ownerUser.id,
          role: 'owner',
          relationship: 'Owner',
          permissions: store.FULL_OWNER_PERMISSIONS,
          grantedBy: ownerUser.id,
        });
      }
    }
  }
}

function createAuthAndFamilyRouter({ io, getDealerFleet, addVehicleToFleet, getSecurityState, getCoords }) {
  const router = express.Router();

  // 1. Register Vehicle Owner
  router.post('/auth/register-owner', async (req, res) => {
    try {
      const { name, email, phone, password, plate, vehicleName, vehicleModel } = req.body || {};
      if (!name || !password || (!email && !phone)) {
        return res.status(400).json({ error: 'Name, password, and email or phone are required.' });
      }
      if (String(password).length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }

      if (email) {
        const existingEmail = await store.findUserByIdentifier(email);
        if (existingEmail) return res.status(409).json({ error: 'An account with this email already exists.' });
      }
      if (phone) {
        const existingPhone = await store.findUserByIdentifier(phone);
        if (existingPhone) return res.status(409).json({ error: 'An account with this phone number already exists.' });
      }

      const user = await store.createUser({ name, email, phone, password, role: 'owner' });

      // Link matching vehicle by plate or phone, or register new vehicle if plate given
      let linkedVehicle = null;
      if (plate && String(plate).trim()) {
        const existingVeh = await store.findVehicleByIdOrPlate(null, plate);
        if (existingVeh && existingVeh.ownerUserId && existingVeh.ownerUserId !== user.id) {
          return res.status(409).json({ error: 'This vehicle plate is already claimed by another owner.' });
        }
        if (existingVeh) {
          linkedVehicle = await store.upsertVehicle({
            ...existingVeh,
            ownerUserId: user.id,
            ownerName: user.name,
            ownerPhone: user.phone || existingVeh.ownerPhone,
          });
        } else {
          const coords = typeof getCoords === 'function' ? getCoords() : {};
          const newVeh = {
            id: `veh_${Date.now()}`,
            plate: String(plate).trim().toUpperCase(),
            name: (vehicleName || vehicleModel || 'Protected Vehicle').trim(),
            model: (vehicleModel || vehicleName || 'Protected Vehicle').trim(),
            ownerUserId: user.id,
            ownerName: user.name,
            ownerPhone: user.phone || '',
            securityState: getSecurityState ? getSecurityState() : 'ARMED',
            alarmActive: false,
            location: coords.location_name || 'Moodabidri, Karnataka',
            latitude: coords.latitude || 13.044266,
            longitude: coords.longitude || 74.977950,
            vehicleImage: '/car_suv.jpg',
          };
          linkedVehicle = await store.upsertVehicle(newVeh);
          if (typeof addVehicleToFleet === 'function') addVehicleToFleet(linkedVehicle);
        }
        await store.grantVehicleAccess({
          vehicleId: linkedVehicle.id,
          userId: user.id,
          role: 'owner',
          relationship: 'Owner',
          permissions: store.FULL_OWNER_PERMISSIONS,
          grantedBy: user.id,
        });
      }

      // Also auto-link any dealer fleet vehicle matching ownerPhone
      await syncOwnerVehiclesByPhone(user, getDealerFleet);

      const vehicles = await store.getUserVehicleList(user.id);
      const token = signUserToken(user);

      res.status(201).json({ success: true, token, user, vehicles });
    } catch (err) {
      console.error('[Auth] Owner register error:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 2. Unified Login (Owner OR Family Member)
  router.post('/auth/login', async (req, res) => {
    try {
      const { identifier, email, phone, password } = req.body || {};
      const loginId = (identifier || email || phone || '').trim();
      if (!loginId || !password) {
        return res.status(400).json({ error: 'Email/phone and password are required.' });
      }

      const rawUser = await store.findUserByIdentifier(loginId);
      if (!rawUser || !store.verifyPassword(password, rawUser.passwordHash)) {
        return res.status(401).json({ error: 'Invalid credentials. Please verify your email/phone and password.' });
      }

      const user = { ...rawUser };
      delete user.passwordHash;
      delete user._id;
      delete user.__v;

      if (user.role === 'owner') {
        await syncOwnerVehiclesByPhone(user, getDealerFleet);
      }

      const vehicles = await store.getUserVehicleList(user.id);
      const token = signUserToken(user);

      res.json({ success: true, token, user, vehicles });
    } catch (err) {
      console.error('[Auth] Login error:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 3. Get Current Session Profile & Vehicles
  router.get('/auth/me', requireUserAuth, async (req, res) => {
    if (req.user.role === 'owner') {
      await syncOwnerVehiclesByPhone(req.user, getDealerFleet);
    }
    const vehicles = await store.getUserVehicleList(req.user.id);
    res.json({ success: true, user: req.user, vehicles, dbMode: store.getDbMode() });
  });

  // 4. Register Expo Remote Push Notification Token
  router.post('/auth/push-token', requireUserAuth, async (req, res) => {
    const { token } = req.body || {};
    if (!token) return res.status(400).json({ error: 'Push token required.' });
    await store.registerUserPushToken(req.user.id, token);
    res.json({ success: true });
  });

  // 5. Verify Family Invitation (Step before creating password)
  router.post('/auth/verify-invite', async (req, res) => {
    try {
      const { contact, email, phone, inviteCode } = req.body || {};
      const loginContact = (contact || email || phone || '').trim();
      if (!loginContact || !inviteCode) {
        return res.status(400).json({ error: 'Email or phone and 6-digit invite code are required.' });
      }

      const invite = await store.findMatchingInvite(inviteCode, loginContact);
      if (!invite) {
        return res.status(404).json({ error: 'Invalid, mismatched, or expired invitation code.' });
      }

      const vehicle = await store.getVehicleById(invite.vehicleId);
      res.json({
        success: true,
        invite: {
          id: invite.id,
          name: invite.name,
          email: invite.email,
          phone: invite.phone,
          relationship: invite.relationship,
          permissions: invite.permissions,
          vehicleId: invite.vehicleId,
          vehiclePlate: vehicle?.plate || 'Unknown',
          vehicleName: vehicle?.name || vehicle?.model || 'Vehicle',
          ownerName: vehicle?.ownerName || 'Vehicle Owner',
        },
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 6. Complete Family Member Registration (Verifies Invite + Sets Password or Quick-Joins with Code)
  router.post('/auth/register-family', async (req, res) => {
    try {
      const { contact, email, phone, inviteCode, password, name } = req.body || {};
      const loginContact = (contact || email || phone || '').trim();
      const cleanCode = String(inviteCode || '').trim();
      const effectivePassword = (password && String(password).trim()) ? String(password).trim() : cleanCode;

      if (!loginContact || !cleanCode) {
        return res.status(400).json({ error: 'Invited email/phone and 6-digit invite code are required.' });
      }
      if (effectivePassword.length < 6) {
        return res.status(400).json({ error: 'Password or invite code must be at least 6 characters.' });
      }

      let invite = await store.findMatchingInvite(cleanCode, loginContact);
      if (!invite) {
        // Also allow direct sign-in if the exact same user already activated this invite code previously
        const anyInvite = await store.findInviteByCodeOrId(cleanCode);
        const existingUser = await store.findUserByIdentifier(loginContact);
        if (
          anyInvite &&
          anyInvite.status === 'accepted' &&
          existingUser &&
          anyInvite.acceptedUserId === existingUser.id &&
          store.verifyPassword(effectivePassword, existingUser.passwordHash)
        ) {
          const safeUser = { ...existingUser };
          delete safeUser.passwordHash;
          delete safeUser._id;
          delete safeUser.__v;
          const vehicles = await store.getUserVehicleList(existingUser.id);
          const token = signUserToken(safeUser);
          return res.json({ success: true, token, user: safeUser, vehicles });
        }
        return res.status(404).json({ error: 'Invalid, mismatched, or expired invitation code.' });
      }

      let user = await store.findUserByIdentifier(loginContact);
      if (user) {
        if (!store.verifyPassword(effectivePassword, user.passwordHash)) {
          return res.status(409).json({
            error: 'An account already exists for this email/phone. Enter your existing password to link this vehicle.',
          });
        }
        const safe = { ...user };
        delete safe.passwordHash;
        user = safe;
      } else {
        user = await store.createUser({
          name: (name || invite.name || 'Family Member').trim(),
          email: invite.email || (loginContact.includes('@') ? loginContact : ''),
          phone: invite.phone || (!loginContact.includes('@') ? loginContact : ''),
          password: effectivePassword,
          role: 'family',
        });
      }

      await store.grantVehicleAccess({
        vehicleId: invite.vehicleId,
        userId: user.id,
        role: 'family',
        relationship: invite.relationship,
        permissions: invite.permissions,
        grantedBy: invite.ownerUserId,
      });

      await store.markInviteAccepted(invite.id, user.id);

      const vehicle = await store.getVehicleById(invite.vehicleId);
      const logEntry = await store.appendActivityLog({
        vehicleId: invite.vehicleId,
        plate: vehicle?.plate || '',
        vehicleName: vehicle?.name || '',
        actorUserId: user.id,
        actorName: user.name,
        actorRole: 'family',
        actorRelationship: invite.relationship,
        action: 'FAMILY_JOINED',
        details: `${user.name} (${invite.relationship}) verified invite and joined vehicle access.`,
      });

      io.emit('family_updated', { vehicleId: invite.vehicleId });
      io.emit('activity_logged', logEntry);

      // Push notify owner
      if (vehicle?.ownerUserId) {
        const owner = await store.getUserById(vehicle.ownerUserId);
        if (owner?.pushTokens?.length) {
          sendExpoPushNotifications(owner.pushTokens, {
            title: `Family Access Activated (${vehicle.plate})`,
            body: `${user.name} (${invite.relationship}) has joined VehicleGuard for ${vehicle.name}.`,
            data: { vehicleId: vehicle.id, type: 'family_joined' },
          });
        }
      }

      const vehicles = await store.getUserVehicleList(user.id);
      const token = signUserToken(user);

      res.status(201).json({ success: true, token, user, vehicles });
    } catch (err) {
      console.error('[Auth] Family register error:', err);
      res.status(500).json({ error: err.message });
    }
  });

  // 7. Get Vehicles Associated with Logged-in Account (Owner or Family)
  router.get('/vehicles/my', requireUserAuth, async (req, res) => {
    if (req.user.role === 'owner') {
      await syncOwnerVehiclesByPhone(req.user, getDealerFleet);
    }
    const vehicles = await store.getUserVehicleList(req.user.id);
    const liveState = getSecurityState ? getSecurityState() : 'ARMED';
    const enriched = vehicles.map((v, idx) =>
      idx === 0 ? { ...v, securityState: liveState } : v
    );
    res.json({ success: true, vehicles: enriched });
  });

  // 8. Owner Registers Additional/New Vehicle Directly in App
  router.post('/vehicles/register', requireUserAuth, async (req, res) => {
    try {
      if (req.user.role !== 'owner') {
        return res.status(403).json({ error: 'Only vehicle owners can register vehicles.' });
      }
      const { plate, name, model } = req.body || {};
      if (!plate || !String(plate).trim()) {
        return res.status(400).json({ error: 'Vehicle registration number (plate) is required.' });
      }
      const cleanPlate = String(plate).trim().toUpperCase();
      const existing = await store.findVehicleByIdOrPlate(null, cleanPlate);
      if (existing && existing.ownerUserId && existing.ownerUserId !== req.user.id) {
        return res.status(409).json({ error: 'This vehicle is already registered to another owner account.' });
      }

      const coords = typeof getCoords === 'function' ? getCoords() : {};
      const veh = await store.upsertVehicle({
        id: existing?.id || `veh_${Date.now()}`,
        plate: cleanPlate,
        name: (name || model || existing?.name || 'Protected Vehicle').trim(),
        model: (model || name || existing?.model || 'Modern Vehicle').trim(),
        ownerUserId: req.user.id,
        ownerName: req.user.name,
        ownerPhone: req.user.phone || existing?.ownerPhone || '',
        securityState: existing?.securityState || (getSecurityState ? getSecurityState() : 'ARMED'),
        location: existing?.location || coords.location_name || 'Moodabidri, Karnataka',
        latitude: existing?.latitude || coords.latitude || 13.044266,
        longitude: existing?.longitude || coords.longitude || 74.977950,
        vehicleImage: existing?.vehicleImage || '/car_suv.jpg',
      });

      if (typeof addVehicleToFleet === 'function') addVehicleToFleet(veh);

      await store.grantVehicleAccess({
        vehicleId: veh.id,
        userId: req.user.id,
        role: 'owner',
        relationship: 'Owner',
        permissions: store.FULL_OWNER_PERMISSIONS,
        grantedBy: req.user.id,
      });

      await store.appendActivityLog({
        vehicleId: veh.id,
        plate: veh.plate,
        vehicleName: veh.name,
        actorUserId: req.user.id,
        actorName: req.user.name,
        actorRole: 'owner',
        actorRelationship: 'Owner',
        action: 'VEHICLE_REGISTERED',
        details: `Vehicle ${veh.plate} (${veh.name}) registered by owner.`,
      });

      const vehicles = await store.getUserVehicleList(req.user.id);
      res.status(201).json({ success: true, vehicle: veh, vehicles });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 9. Family Access Management: List Members & Pending Invites (Owner Only)
  router.get('/family/members', requireUserAuth, async (req, res) => {
    try {
      const { vehicleId } = req.query;
      const auth = await authorizeVehiclePermission(req.user, vehicleId);
      if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
      if (auth.access.role !== 'owner') {
        return res.status(403).json({ error: 'Only the vehicle owner can manage family members.' });
      }

      const members = await store.getFamilyMembersForVehicle(auth.vehicle.id);
      const pendingInvites = await store.getPendingInvitesForVehicle(auth.vehicle.id);

      res.json({
        success: true,
        vehicle: auth.vehicle,
        members,
        pendingInvites,
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 10. Invite Family Member (Owner Only)
  router.post('/family/invite', requireUserAuth, async (req, res) => {
    try {
      const { vehicleId, name, email, phone, relationship, permissions } = req.body || {};
      if (!name || (!email && !phone)) {
        return res.status(400).json({ error: 'Family member name and email or phone number are required.' });
      }

      const auth = await authorizeVehiclePermission(req.user, vehicleId);
      if (!auth.ok) return res.status(auth.status).json({ error: auth.error });
      if (auth.access.role !== 'owner') {
        return res.status(403).json({ error: 'Only the vehicle owner can invite family members.' });
      }

      const invite = await store.createFamilyInvite({
        vehicleId: auth.vehicle.id,
        ownerUserId: req.user.id,
        name,
        email,
        phone,
        relationship: relationship || 'Family',
        permissions: permissions || store.DEFAULT_FAMILY_PERMISSIONS,
      });

      const logEntry = await store.appendActivityLog({
        vehicleId: auth.vehicle.id,
        plate: auth.vehicle.plate,
        vehicleName: auth.vehicle.name,
        actorUserId: req.user.id,
        actorName: req.user.name,
        actorRole: 'owner',
        actorRelationship: 'Owner',
        action: 'FAMILY_INVITED',
        details: `Invited ${invite.name} (${invite.relationship}) to ${auth.vehicle.plate}.`,
      });

      io.emit('family_updated', { vehicleId: auth.vehicle.id });
      io.emit('activity_logged', logEntry);

      res.status(201).json({ success: true, invite });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 11. Cancel Pending Invite (Owner Only)
  router.delete('/family/invite/:inviteId', requireUserAuth, async (req, res) => {
    try {
      if (req.user.role !== 'owner') {
        return res.status(403).json({ error: 'Only the vehicle owner can revoke invitations.' });
      }
      const updated = await store.revokeInvite(req.params.inviteId);
      if (!updated) return res.status(404).json({ error: 'Invitation not found.' });
      io.emit('family_updated', { vehicleId: updated.vehicleId });
      res.json({ success: true, invite: updated });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 12. Update Family Member Permissions (Owner Only)
  router.patch('/family/member/:accessId', requireUserAuth, async (req, res) => {
    try {
      const access = await store.getAccessById(req.params.accessId);
      if (!access) return res.status(404).json({ error: 'Family access record not found.' });

      const ownerAuth = await authorizeVehiclePermission(req.user, access.vehicleId);
      if (!ownerAuth.ok || ownerAuth.access.role !== 'owner') {
        return res.status(403).json({ error: 'Only the vehicle owner can modify family permissions.' });
      }
      if (access.role === 'owner') {
        return res.status(400).json({ error: 'Owner permissions cannot be restricted.' });
      }

      const { permissions, relationship } = req.body || {};
      const updated = await store.updateVehicleAccessPermissions(access.id, permissions, relationship);
      const memberUser = await store.getUserById(access.userId);

      const logEntry = await store.appendActivityLog({
        vehicleId: access.vehicleId,
        plate: ownerAuth.vehicle.plate,
        vehicleName: ownerAuth.vehicle.name,
        actorUserId: req.user.id,
        actorName: req.user.name,
        actorRole: 'owner',
        actorRelationship: 'Owner',
        action: 'PERMISSIONS_UPDATED',
        details: `Updated permissions for ${memberUser?.name || 'Family Member'} (${updated.relationship}).`,
      });

      io.emit('family_permissions_updated', {
        vehicleId: access.vehicleId,
        userId: access.userId,
        permissions: updated.permissions,
        relationship: updated.relationship,
      });
      io.emit('family_updated', { vehicleId: access.vehicleId });
      io.emit('activity_logged', logEntry);

      res.json({ success: true, access: updated });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 13. Remove Family Member (Owner Only)
  router.delete('/family/member/:accessId', requireUserAuth, async (req, res) => {
    try {
      const access = await store.getAccessById(req.params.accessId);
      if (!access) return res.status(404).json({ error: 'Family access record not found.' });

      const ownerAuth = await authorizeVehiclePermission(req.user, access.vehicleId);
      if (!ownerAuth.ok || ownerAuth.access.role !== 'owner') {
        return res.status(403).json({ error: 'Only the vehicle owner can remove family members.' });
      }
      if (access.role === 'owner') {
        return res.status(400).json({ error: 'Cannot remove the vehicle owner.' });
      }

      await store.revokeVehicleAccess(access.id);
      const memberUser = await store.getUserById(access.userId);

      const logEntry = await store.appendActivityLog({
        vehicleId: access.vehicleId,
        plate: ownerAuth.vehicle.plate,
        vehicleName: ownerAuth.vehicle.name,
        actorUserId: req.user.id,
        actorName: req.user.name,
        actorRole: 'owner',
        actorRelationship: 'Owner',
        action: 'FAMILY_REMOVED',
        details: `Removed ${memberUser?.name || 'Family Member'} from ${ownerAuth.vehicle.plate}.`,
      });

      io.emit('family_access_revoked', { vehicleId: access.vehicleId, userId: access.userId });
      io.emit('family_updated', { vehicleId: access.vehicleId });
      io.emit('activity_logged', logEntry);

      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // 14. Owner Activity Audit History
  router.get('/family/activity', requireUserAuth, async (req, res) => {
    try {
      const { vehicleId } = req.query;
      const myVehicles = await store.getUserVehicleList(req.user.id);
      const ownedIds = myVehicles.filter((v) => v.accessRole === 'owner').map((v) => v.id);

      if (ownedIds.length === 0) {
        return res.status(403).json({ error: 'Only vehicle owners can view full family activity history.' });
      }
      if (vehicleId && !ownedIds.includes(vehicleId)) {
        return res.status(403).json({ error: 'You do not own the requested vehicle.' });
      }

      const logs = await store.getActivityLogsForVehicles(vehicleId ? [vehicleId] : ownedIds, 80);
      res.json({ success: true, activity: logs });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}

module.exports = {
  createAuthAndFamilyRouter,
  requireUserAuth,
  attachOptionalUser,
  authorizeVehiclePermission,
  resolveUserFromToken,
  signUserToken,
};
