// components/MetricTile.jsx
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { colors, shadows } from '../utils/theme';
import VectorIcon from './VectorIcon';

export default function MetricTile({ icon, label, value, status = 'safe', onPress }) {
  const statusColor = {
    safe: colors.primaryGreenBright,
    alert: colors.crimson,
    warning: colors.amber,
    info: colors.primaryGreenBright,
    muted: colors.textSecondary,
  }[status] || colors.primaryGreenBright;

  const statusBg = {
    safe: colors.cyanLight,
    alert: colors.crimsonLight,
    warning: colors.amberLight,
    info: colors.cyanLight,
    muted: 'rgba(156, 163, 175, 0.12)',
  }[status] || colors.cyanLight;

  const borderGlow = {
    safe: colors.border,
    alert: colors.crimsonBorder,
    warning: colors.amberBorder,
    info: colors.border,
    muted: 'rgba(156, 163, 175, 0.18)',
  }[status] || colors.border;

  return (
    <TouchableOpacity
      style={[styles.card, { borderColor: borderGlow }]}
      onPress={onPress}
      activeOpacity={onPress ? 0.75 : 1}
      disabled={!onPress}
    >
      <View style={[styles.iconWrap, { backgroundColor: statusBg, borderColor: borderGlow }]}>
        <VectorIcon name={icon} size={16} color={statusColor} />
      </View>
      <Text style={styles.label} numberOfLines={1}>{label}</Text>
      <View style={styles.statusRow}>
        <View style={[styles.statusMiniDot, { backgroundColor: statusColor }]} />
        <Text style={[styles.value, { color: statusColor }]} numberOfLines={1}>
          {value}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 74,
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    gap: 4,
    ...shadows.card,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  label: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.textSecondary,
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  statusMiniDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  value: {
    fontSize: 10,
    fontWeight: '800',
    textAlign: 'center',
  },
});
