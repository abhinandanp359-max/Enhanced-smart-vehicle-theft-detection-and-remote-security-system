// components/MetricTile.jsx
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { colors } from '../utils/theme';
import VectorIcon from './VectorIcon';

export default function MetricTile({ icon, label, value, status = 'safe', onPress }) {
  const statusColor = {
    safe: colors.primaryGreen,
    alert: colors.crimson,
    warning: colors.amber,
    info: colors.cyan,
    muted: colors.textSecondary,
  }[status] || colors.primaryGreen;

  const statusBg = {
    safe: colors.cyanLight,
    alert: colors.crimsonLight,
    warning: colors.amberLight,
    info: colors.cyanLight,
    muted: '#F3F4F6',
  }[status] || colors.cyanLight;

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={onPress ? 0.75 : 1}
      disabled={!onPress}
    >
      <View style={[styles.iconWrap, { backgroundColor: statusBg }]}>
        <VectorIcon name={icon} size={16} color={statusColor} />
      </View>
      <Text style={styles.label}>{label}</Text>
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
    minWidth: '45%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 2,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  statusMiniDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  value: {
    fontSize: 13,
    fontWeight: '800',
  },
});
