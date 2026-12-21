// components/SirenControlCard.jsx
import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { colors } from '../utils/theme';
import VectorIcon from './VectorIcon';

export default function SirenControlCard({
  sirenActive = false,
  onTrigger,
  onStop,
  disabled = false,
}) {
  const [loading, setLoading] = useState(false);

  const handleActivate = () => {
    Alert.alert(
      'Activate Emergency Siren',
      'This will sound the 110dB high-decibel anti-theft horn on the vehicle to deter intruders. Use only in security emergencies.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: '🚨 Activate Siren Now',
          style: 'destructive',
          onPress: async () => {
            try {
              setLoading(true);
              await onTrigger();
            } catch (err) {
              Alert.alert('Siren Command Error', err.message || 'Could not communicate with vehicle hardware relay.');
            } finally {
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  const handleStop = async () => {
    try {
      setLoading(true);
      await onStop();
    } catch (err) {
      Alert.alert('Stop Failed', err.message || 'Could not send stop command.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.titleGroup}>
          <View style={[styles.iconCircle, { backgroundColor: sirenActive ? colors.crimsonLight : colors.amberLight }]}>
            <VectorIcon name="siren" size={16} color={sirenActive ? colors.crimson : colors.amber} />
          </View>
          <Text style={styles.title}>VEHICLE SIREN RELAY</Text>
        </View>
        <View style={[styles.statusBadge, sirenActive ? styles.statusBadgeActive : styles.statusBadgeSilent]}>
          <View style={[styles.statusDot, { backgroundColor: sirenActive ? colors.crimson : colors.amber }]} />
          <Text style={[styles.statusBadgeText, { color: sirenActive ? colors.crimson : colors.amber }]}>
            {sirenActive ? 'SIREN SOUNDING' : 'STANDBY'}
          </Text>
        </View>
      </View>

      <Text style={styles.description}>
        Direct hardware relay controls 110dB siren audio. Manual triggering operates independently of automated AI intruder detection.
      </Text>

      <View style={styles.actionsRow}>
        {sirenActive ? (
          <TouchableOpacity
            style={styles.stopButton}
            onPress={handleStop}
            disabled={disabled || loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <>
                <VectorIcon name="siren" size={16} color="#FFFFFF" />
                <Text style={styles.stopButtonText}>STOP SIREN AUDIO</Text>
              </>
            )}
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.triggerButton}
            onPress={handleActivate}
            disabled={disabled || loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color={colors.crimson} size="small" />
            ) : (
              <>
                <VectorIcon name="siren" size={16} color={colors.crimson} />
                <Text style={styles.triggerButtonText}>MANUAL SIREN TEST</Text>
              </>
            )}
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 5,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  titleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: 0.8,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeSilent: {
    backgroundColor: colors.amberLight,
  },
  statusBadgeActive: {
    backgroundColor: colors.crimsonLight,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  description: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  actionsRow: {
    marginTop: 2,
  },
  triggerButton: {
    backgroundColor: colors.crimsonLight,
    borderWidth: 1,
    borderColor: 'rgba(220, 38, 38, 0.25)',
    borderRadius: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  triggerButtonText: {
    color: colors.crimson,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  stopButton: {
    backgroundColor: colors.crimson,
    borderRadius: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  stopButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
