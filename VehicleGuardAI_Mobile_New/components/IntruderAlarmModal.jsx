// components/IntruderAlarmModal.jsx
import React, { useState } from 'react';
import { View, Text, StyleSheet, Modal, Image, TouchableOpacity, Linking, Platform } from 'react-native';
import { colors, shadows } from '../utils/theme';
import VectorIcon from './VectorIcon';
import { getSnapshotUrl } from '../utils/api';

export default function IntruderAlarmModal({
  visible,
  incident,
  onStopPhoneAlarm,
  onStopVehicleSiren,
  onNavigateToMap,
}) {
  if (!visible) return null;

  const [phoneSilenced, setPhoneSilenced] = useState(false);
  const [imgLoadFailed, setImgLoadFailed] = useState(false);

  const conf = incident?.confidence ? `${(parseFloat(incident.confidence) * 100).toFixed(0)}%` : '95%';
  const timestamp = incident?.timestamp ? incident.timestamp.replace('T', ' ').slice(0, 19) : new Date().toLocaleTimeString();
  const base64Uri = incident?.image_base64;
  const primaryUrl = incident?.image_id ? getSnapshotUrl(incident.image_id) : null;
  const fallbackUrl = getSnapshotUrl('theft_intruder_veh_01_20261024_191029.jpg');
  const imageUrl = base64Uri || (imgLoadFailed ? fallbackUrl : (primaryUrl || fallbackUrl));

  const gps = incident?.gps || {};
  const lat = parseFloat(gps.latitude || gps.lat || 12.9716);
  const lng = parseFloat(gps.longitude || gps.lng || 77.5946);
  const locationName = gps.location_name || 'Vehicle Telemetry Location';
  const mapsUrl = gps.google_maps_url || `https://www.google.com/maps?q=${lat},${lng}`;

  const handleSilencePhone = () => {
    setPhoneSilenced(true);
    if (onStopPhoneAlarm) onStopPhoneAlarm();
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={handleSilencePhone}>
      <View style={styles.backdrop}>
        <View style={styles.alertCard}>
          {/* Header Banner */}
          <View style={styles.alertHeader}>
            <View style={styles.sirenIconWrapper}>
              <VectorIcon name="siren" size={24} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.alertTitle}>CRITICAL THEFT BREACH</Text>
              <Text style={styles.alertSub}>Unauthorized occupant confirmed in driver seat</Text>
            </View>
          </View>

          {/* Snapshot Container */}
          <View style={styles.snapshotWrapper}>
            {imageUrl ? (
              <Image
                source={{ uri: imageUrl }}
                style={styles.snapshotImage}
                resizeMode="cover"
                onError={() => {
                  if (!imgLoadFailed) setImgLoadFailed(true);
                }}
              />
            ) : (
              <View style={styles.placeholderBox}>
                <VectorIcon name="camera" size={32} color={colors.textMuted} />
                <Text style={styles.placeholderText}>Capturing intrusion evidence...</Text>
              </View>
            )}
            <View style={styles.breachTag}>
              <Text style={styles.breachTagText}>CONFIDENCE {conf} • INTRUDER CONFIRMED</Text>
            </View>
          </View>

          {/* Telemetry Summary */}
          <View style={styles.metaRow}>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>TIME OF BREACH</Text>
              <Text style={styles.metaValue}>{timestamp}</Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>HARDWARE RELAY</Text>
              <Text style={styles.metaValueAlert}>110dB SIREN ACTIVE</Text>
            </View>
          </View>

          <View style={styles.locationBox}>
            <VectorIcon name="map-pin" size={14} color={colors.statusSafe} />
            <Text style={styles.locationText} numberOfLines={1}>{locationName}</Text>
          </View>

          {/* Action Buttons */}
          <View style={styles.actionColumn}>
            {/* Primary Action: Stop Phone Alarm Locally */}
            <TouchableOpacity
              style={styles.silencePhoneBtn}
              onPress={handleSilencePhone}
              activeOpacity={0.8}
            >
              <Text style={styles.silencePhoneText}>
                {phoneSilenced ? '✓ Phone Sound Silenced' : '🔇 Mute Phone Alarm Only'}
              </Text>
            </TouchableOpacity>

            <View style={styles.secondaryRow}>
              <TouchableOpacity
                style={styles.mapBtn}
                onPress={() => {
                  handleSilencePhone();
                  if (onNavigateToMap) onNavigateToMap();
                  else Linking.openURL(mapsUrl).catch(() => { });
                }}
                activeOpacity={0.8}
              >
                <VectorIcon name="location" size={14} color={colors.statusSafe} />
                <Text style={styles.mapBtnText}>Track on Map</Text>
              </TouchableOpacity>

              {onStopVehicleSiren && (
                <TouchableOpacity
                  style={styles.stopSirenBtn}
                  onPress={() => {
                    handleSilencePhone();
                    onStopVehicleSiren();
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={styles.stopSirenText}>Stop Vehicle Siren</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  alertCard: {
    backgroundColor: colors.bgCardElevated,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: colors.crimson,
    width: '100%',
    maxWidth: 480,
    padding: 18,
    gap: 12,
    ...shadows.glowCrimson,
  },
  alertHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.crimsonBorder,
    paddingBottom: 10,
  },
  sirenIconWrapper: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.crimson,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.crimson,
    letterSpacing: 1,
  },
  alertSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  snapshotWrapper: {
    height: 200,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#030805',
    borderWidth: 1,
    borderColor: colors.crimsonBorder,
    justifyContent: 'center',
  },
  snapshotImage: {
    width: '100%',
    height: '100%',
  },
  placeholderBox: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  placeholderText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  breachTag: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    backgroundColor: colors.crimson,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  breachTagText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    borderRadius: 12,
  },
  metaItem: {
    gap: 2,
  },
  metaLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: colors.textMuted,
    letterSpacing: 0.8,
  },
  metaValue: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  metaValueAlert: {
    fontSize: 11,
    fontWeight: '900',
    color: colors.crimson,
    letterSpacing: 0.5,
  },
  locationBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primaryGreenLight,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 8,
    borderRadius: 10,
  },
  locationText: {
    fontSize: 11,
    color: colors.primaryGreenBright,
    flex: 1,
    fontWeight: '600',
  },
  actionColumn: {
    gap: 8,
    marginTop: 4,
  },
  silencePhoneBtn: {
    backgroundColor: colors.bgInput,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  silencePhoneText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  mapBtn: {
    flex: 1,
    backgroundColor: colors.primaryGreenLight,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  mapBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primaryGreenBright,
  },
  stopSirenBtn: {
    flex: 1,
    backgroundColor: colors.crimsonLight,
    borderWidth: 1,
    borderColor: colors.crimsonBorder,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopSirenText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.crimson,
  },
});
