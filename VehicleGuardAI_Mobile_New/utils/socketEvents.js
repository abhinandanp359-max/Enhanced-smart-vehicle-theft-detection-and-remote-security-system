// utils/socketEvents.js
export const EVENTS = {
  // Server -> Mobile App
  ALARM_TRIGGERED: 'alarm_triggered',
  ALARM_SILENCED: 'alarm_silenced',
  SECURITY_STATE_CHANGE: 'security_state_change',
  INCIDENT_ALERT: 'incident_alert',
  GPS_UPDATE: 'gps_update',
  CAMERA_FRAME: 'camera_frame',
  FAMILY_UPDATED: 'family_updated',
  FAMILY_PERMISSIONS_UPDATED: 'family_permissions_updated',
  FAMILY_ACCESS_REVOKED: 'family_access_revoked',
  ACTIVITY_LOGGED: 'activity_logged',

  // Mobile App -> Server
  OWNER_COMMAND: 'owner_command',
  JOIN_ROOM: 'join_room',
  LEAVE_ROOM: 'leave_room',
};
