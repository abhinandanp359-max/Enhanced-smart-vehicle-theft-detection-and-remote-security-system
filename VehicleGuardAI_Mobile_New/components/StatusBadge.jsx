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
    border: 'rgba(19, 111, 72, 0.15)',
    color: colors.greenText,
    text: '🛡️ Protection armed',
  };

  if (isAlarm) {
    config = {
      bg: colors.crimsonLight,
      border: 'rgba(220, 38, 38, 0.25)',
      color: colors.crimson,
      text: '🚨 Intruder alert!',
    };
  } else if (isTrusted) {
    config = {
      bg: colors.amberLight,
      border: 'rgba(217, 119, 6, 0.25)',
      color: colors.amber,
      text: '👤 Trusted driver active',
    };
  } else if (isDisarmed) {
    config = {
      bg: '#F3F4F6',
      border: '#E5E7EB',
      color: '#4B5563',
      text: '🔓 Protection disarmed',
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
