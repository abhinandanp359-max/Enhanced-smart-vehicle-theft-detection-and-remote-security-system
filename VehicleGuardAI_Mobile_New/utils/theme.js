// utils/theme.js
export const colors = {
  // Light Backgrounds & Cards
  bgDeep: '#F4F6F8', // clean light grey/cream background
  bgApp: '#F4F6F8',  // alias for screen background
  bgCard: '#FFFFFF', // pure white card background
  bgCardElevated: '#FFFFFF',
  bgInput: '#F9FAFB',
  border: 'rgba(0, 0, 0, 0.06)',
  borderSubtle: 'rgba(0, 0, 0, 0.06)',

  // Brand Emeralds
  primaryGreen: '#136F48', // deep emerald green
  primaryGreenDark: '#0F5132',
  primaryGreenLight: '#E8F5E9', // soft mint pill
  greenText: '#0F5132',

  // Status Alerts & Accents
  amber: '#D97706', // warning/standby amber
  amberLight: '#FEF3C7',
  crimson: '#DC2626', // alarm active red
  crimsonLight: '#FEE2E2',
  cyan: '#059669', // live GPS emerald
  cyanLight: '#E6F4EA',

  // Status mappings
  statusSafe: '#136F48',
  statusSafeBg: '#E8F5E9',
  statusSafeBorder: '#A7F3D0',
  statusWarning: '#D97706',
  statusWarningBg: '#FEF3C7',
  statusWarningBorder: '#FDE68A',
  statusAlert: '#DC2626',
  statusAlertBg: '#FEE2E2',
  statusAlertBorder: '#FECACA',
  statusInfo: '#059669',
  statusInfoBg: '#E6F4EA',
  statusInfoBorder: '#A7F3D0',

  // Typography
  textPrimary: '#111827', // dark slate heading
  textSecondary: '#6B7280', // cool grey
  textMuted: '#9CA3AF',
  textLight: '#FFFFFF',
};

export const shadows = {
  card: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 3,
  },
  glowSafe: {
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  glowAlert: {
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 5,
  },
};
