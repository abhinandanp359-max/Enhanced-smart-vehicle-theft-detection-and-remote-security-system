// components/StatusBadge.jsx
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '../utils/theme';

export default function StatusBadge({ mode = 'ARMED', alarmActive = false, size = 'md' }) {
  const isAlarm = mode === 'ALARM' || alarmActive;
  const isDisarmed = mode === 'DISARMED';
  const isTrusted = mode === 'TRUSTED_DRIVER' || mode === 'TRUSTED';

  let config = {
    bg: colors.primaryGreenLight,
    border: colors.statusSafeBorder,
    color: colors.primaryGreenBright,
    text: 'ARMED',
  };

  if (isAlarm) {
    config = {
      bg: colors.crimsonLight,
      border: colors.statusAlertBorder,
      color: colors.crimson,
      text: 'INTRUDER ALERT',
    };
  } else if (isTrusted) {
    config = {
      bg: colors.amberLight,
      border: colors.statusWarningBorder,
      color: colors.amber,
      text: 'TRUSTED DRIVER',
    };
  } else if (isDisarmed) {
    config = {
      bg: 'rgba(156, 163, 175, 0.14)',
      border: 'rgba(156, 163, 175, 0.3)',
      color: colors.textSecondary,
      text: 'DISARMED',
    };
  }

  const isSmall = size === 'sm';

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: config.bg,
          borderColor: config.border,
          paddingVertical: isSmall ? 4 : 6,
          paddingHorizontal: isSmall ? 10 : 14,
        },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: config.color }]} />
      <Text style={[styles.text, { color: config.color, fontSize: isSmall ? 11 : 12 }]}>
        {config.text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    gap: 6,
    alignSelf: 'flex-start',
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});
