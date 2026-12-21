// utils/theme.js — Luxury Dark Forest-Emerald SaaS Palette
export const colors = {
  // Deep Forest-Obsidian Surfaces
  bgDeep: '#040B07',
  bgApp: '#040B07',
  bgCard: '#0B1A12',
  bgCardElevated: '#102419',
  bgInput: '#06120C',
  border: 'rgba(45, 248, 149, 0.16)',
  borderSubtle: 'rgba(45, 248, 149, 0.14)',
  borderStrong: 'rgba(45, 248, 149, 0.38)',

  // Brand Emeralds
  primaryGreen: '#10B981',
  primaryGreenDark: '#064E3B',
  primaryGreenBright: '#2DF895',
  primaryGreenLight: 'rgba(16, 185, 129, 0.16)',
  greenText: '#2DF895',

  // Status Alerts & Accents
  amber: '#F59E0B',
  amberLight: 'rgba(245, 158, 11, 0.16)',
  amberBorder: 'rgba(245, 158, 11, 0.35)',
  crimson: '#F43F5E',
  crimsonLight: 'rgba(244, 63, 94, 0.16)',
  crimsonBorder: 'rgba(244, 63, 94, 0.42)',
  cyan: '#2DF895',
  cyanLight: 'rgba(45, 248, 149, 0.14)',

  // Status Mappings
  statusSafe: '#2DF895',
  statusSafeBg: 'rgba(16, 185, 129, 0.15)',
  statusSafeBorder: 'rgba(45, 248, 149, 0.35)',
  statusWarning: '#F59E0B',
  statusWarningBg: 'rgba(245, 158, 11, 0.15)',
  statusWarningBorder: 'rgba(245, 158, 11, 0.35)',
  statusAlert: '#F43F5E',
  statusAlertBg: 'rgba(244, 63, 94, 0.16)',
  statusAlertBorder: 'rgba(244, 63, 94, 0.42)',
  statusInfo: '#34D399',
  statusInfoBg: 'rgba(16, 185, 129, 0.15)',
  statusInfoBorder: 'rgba(45, 248, 149, 0.3)',

  // Typography
  textPrimary: '#F9FAFB',
  textSecondary: '#9CA3AF',
  textMuted: '#6B7280',
  textLight: '#FFFFFF',
};

export const shadows = {
  card: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 14,
    elevation: 6,
  },
  glowSafe: {
    shadowColor: '#2DF895',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 5,
  },
  glowGreen: {
    shadowColor: '#2DF895',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 5,
  },
  glowAlert: {
    shadowColor: '#F43F5E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  glowCrimson: {
    shadowColor: '#F43F5E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
};
