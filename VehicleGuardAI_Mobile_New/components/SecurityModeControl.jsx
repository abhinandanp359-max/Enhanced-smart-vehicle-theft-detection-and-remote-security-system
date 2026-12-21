// components/SecurityModeControl.jsx
import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { colors } from '../utils/theme';
import VectorIcon from './VectorIcon';

export default function SecurityModeControl({
  currentMode,
  onModeChange,
  disabled = false,
  isOwner = true,
  permissions = null,
}) {
  const [pendingMode, setPendingMode] = useState(null);

  const canUseMode = (modeId) => {
    if (isOwner || !permissions) return true;
    if (modeId === 'ARMED') return permissions.arm !== false;
    if (modeId === 'TRUSTED_DRIVER') return Boolean(permissions.trustedDriver);
    if (modeId === 'DISARMED') return Boolean(permissions.disarm);
    return true;
  };

  const handleSelectMode = async (targetMode) => {
    if (!canUseMode(targetMode)) {
      Alert.alert('Permission Restricted', 'Ask the vehicle owner to enable this permission for your family account.');
      return;
    }
    if (disabled || pendingMode || targetMode === currentMode) return;

    if (targetMode === 'DISARMED' || targetMode === 'DISARM') {
      Alert.alert(
        'Confirm Disarm System',
        'Disarming pauses theft detection & intrusion alarms. Only disarm during vehicle maintenance or authorized passenger occupancy.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Disarm Vehicle',
            style: 'destructive',
            onPress: () => executeSwitch(targetMode),
          },
        ]
      );
      return;
    }

    executeSwitch(targetMode);
  };

  const executeSwitch = async (targetMode) => {
    try {
      setPendingMode(targetMode);
      await onModeChange(targetMode);
    } catch (err) {
      Alert.alert('Mode Change Failed', err.message || 'Could not communicate with vehicle security gateway.');
    } finally {
      setPendingMode(null);
    }
  };

  const modes = [
    {
      id: 'ARMED',
      label: 'Arm Vehicle',
      sub: 'Perimeter active',
      icon: 'shield',
      activeColor: colors.primaryGreenBright,
      activeBg: 'rgba(16, 185, 129, 0.22)',
      activeBorder: 'rgba(45, 248, 149, 0.55)',
    },
    {
      id: 'TRUSTED_DRIVER',
      label: 'Trusted Driver',
      sub: 'Biometric link',
      icon: 'car',
      activeColor: colors.amber,
      activeBg: 'rgba(245, 158, 11, 0.18)',
      activeBorder: 'rgba(245, 158, 11, 0.5)',
    },
    {
      id: 'DISARMED',
      label: 'Disarm System',
      sub: 'Monitoring paused',
      icon: 'unlock',
      activeColor: colors.crimson,
      activeBg: 'rgba(244, 63, 94, 0.18)',
      activeBorder: 'rgba(244, 63, 94, 0.5)',
    },
  ];

  return (
    <View style={styles.container}>
      <Text style={styles.sectionHeader}>VEHICLE DEFENSE MODE</Text>
      <View style={styles.buttonRow}>
        {modes.map((m) => {
          const isSelected = currentMode === m.id;
          const isThisPending = pendingMode === m.id;
          const allowed = canUseMode(m.id);

          return (
            <TouchableOpacity
              key={m.id}
              style={[
                styles.modeButton,
                !allowed && { opacity: 0.45 },
                isSelected && {
                  backgroundColor: m.activeBg,
                  borderColor: m.activeBorder,
                },
              ]}
              onPress={() => handleSelectMode(m.id)}
              disabled={disabled || Boolean(pendingMode)}
              activeOpacity={0.8}
            >
              <View style={styles.iconContainer}>
                {isThisPending ? (
                  <ActivityIndicator size="small" color={m.activeColor} />
                ) : (
                  <VectorIcon
                    name={m.icon}
                    size={20}
                    color={isSelected ? m.activeColor : colors.textMuted}
                  />
                )}
              </View>
              <Text
                style={[
                  styles.modeLabel,
                  { color: isSelected ? m.activeColor : colors.textPrimary },
                ]}
              >
                {m.label}
              </Text>
              <Text style={styles.modeSub}>{allowed ? m.sub : 'Owner only'}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  sectionHeader: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 1,
    marginLeft: 2,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modeButton: {
    flex: 1,
    backgroundColor: colors.bgCard,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 4,
  },
  iconContainer: {
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeLabel: {
    fontSize: 12,
    fontWeight: '800',
    textAlign: 'center',
  },
  modeSub: {
    fontSize: 9,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
