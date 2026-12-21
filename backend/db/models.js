/**
 * backend/db/models.js
 * Production Mongoose Schemas for VehicleGuard AI (MongoDB Atlas Ready)
 */
const mongoose = require('mongoose');

const PermissionsSchema = new mongoose.Schema({
  arm: { type: Boolean, default: true },
  disarm: { type: Boolean, default: false },
  trustedDriver: { type: Boolean, default: false },
  liveLocation: { type: Boolean, default: true },
  liveCamera: { type: Boolean, default: true },
  securityAlerts: { type: Boolean, default: true },
  siren: { type: Boolean, default: false },
}, { _id: false });

const UserSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true },
  username: { type: String, trim: true, lowercase: true, sparse: true, index: true },
  email: { type: String, trim: true, lowercase: true, sparse: true, index: true },
  phone: { type: String, trim: true, sparse: true, index: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['owner', 'family'], default: 'owner' },
  pushTokens: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now },
});

const VehicleSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  plate: { type: String, required: true, trim: true, index: true },
  name: { type: String, default: 'VehicleGuard Protected Vehicle' },
  model: { type: String, default: 'Modern SUV' },
  ownerUserId: { type: String, index: true },
  ownerName: { type: String, required: true },
  ownerPhone: { type: String, default: '' },
  ownerUsername: { type: String, default: '' },
  ownerEmail: { type: String, default: '' },
  ownerLoginPassword: { type: String, default: '' },
  securityState: { type: String, default: 'ARMED' },
  alarmActive: { type: Boolean, default: false },
  batteryLevel: { type: String, default: '98%' },
  biometricStatus: { type: String, default: 'VERIFIED_OWNER' },
  location: { type: String, default: 'Moodabidri, Karnataka' },
  latitude: { type: Number, default: 13.044266 },
  longitude: { type: Number, default: 74.977950 },
  immobilized: { type: Boolean, default: false },
  vehicleImage: { type: String, default: '/car_suv.jpg' },
  registeredAt: { type: Date, default: Date.now },
});

const VehicleAccessSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  vehicleId: { type: String, required: true, index: true },
  userId: { type: String, required: true, index: true },
  role: { type: String, enum: ['owner', 'family'], default: 'family' },
  relationship: { type: String, default: 'Family Member' },
  status: { type: String, enum: ['active', 'revoked'], default: 'active' },
  permissions: { type: PermissionsSchema, default: () => ({}) },
  grantedBy: { type: String },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});
VehicleAccessSchema.index({ vehicleId: 1, userId: 1 }, { unique: true });

const FamilyInviteSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true, index: true },
  vehicleId: { type: String, required: true, index: true },
  ownerUserId: { type: String, required: true },
  inviteCode: { type: String, required: true, index: true },
  name: { type: String, required: true },
  email: { type: String, trim: true, lowercase: true, default: '' },
  phone: { type: String, trim: true, default: '' },
  relationship: { type: String, default: 'Family' },
  permissions: { type: PermissionsSchema, default: () => ({}) },
  status: { type: String, enum: ['pending', 'accepted', 'revoked', 'expired'], default: 'pending' },
  acceptedUserId: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
});

const ActivityLogSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true },
  vehicleId: { type: String, required: true, index: true },
  plate: { type: String, default: '' },
  vehicleName: { type: String, default: '' },
  actorUserId: { type: String, default: 'system' },
  actorName: { type: String, default: 'System' },
  actorRole: { type: String, default: 'system' },
  actorRelationship: { type: String, default: 'Owner' },
  action: { type: String, required: true },
  details: { type: String, default: '' },
  timestamp: { type: Date, default: Date.now, index: true },
});

const IncidentSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  vehicle_id: { type: String, default: 'veh_01', index: true },
  event_type: { type: String, default: 'theft_intruder' },
  security_state: { type: String, default: 'ALARM' },
  timestamp: { type: String },
  confidence: { type: String, default: '0.95' },
  duration_seconds: { type: String, default: '3.0' },
  image_id: { type: String, default: '' },
  image_base64: { type: String, default: '' },
  video_id: { type: String, default: '' },
  gps: { type: mongoose.Schema.Types.Mixed, default: {} },
  acknowledged: { type: Boolean, default: false },
  acknowledgedBy: { type: String, default: null },
  acknowledgedAt: { type: Date, default: null },
});

module.exports = {
  User: mongoose.models.User || mongoose.model('User', UserSchema),
  Vehicle: mongoose.models.Vehicle || mongoose.model('Vehicle', VehicleSchema),
  VehicleAccess: mongoose.models.VehicleAccess || mongoose.model('VehicleAccess', VehicleAccessSchema),
  FamilyInvite: mongoose.models.FamilyInvite || mongoose.model('FamilyInvite', FamilyInviteSchema),
  ActivityLog: mongoose.models.ActivityLog || mongoose.model('ActivityLog', ActivityLogSchema),
  Incident: mongoose.models.Incident || mongoose.model('Incident', IncidentSchema),
};
