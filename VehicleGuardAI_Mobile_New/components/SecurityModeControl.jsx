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
      activeColor: colors.primaryGreenDark,
      activeBg: colors.primaryGreenLight,
      activeBorder: 'rgba(19, 111, 72, 0.3)',
    },
    {
      id: 'TRUSTED_DRIVER',
      label: 'Trusted Driver',
      sub: 'Biometric link',
      icon: 'car',
      activeColor: colors.amber,
      activeBg: colors.amberLight,
      activeBorder: 'rgba(217, 119, 6, 0.3)',
    },
    {
      id: 'DISARMED',
      label: 'Disarm System',
      sub: 'Monitoring paused',
      icon: 'unlock',
      activeColor: '#4B5563',
      activeBg: '#F3F4F6',
      activeBorder: '#D1D5DB',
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
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 6,
    elevation: 2,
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
