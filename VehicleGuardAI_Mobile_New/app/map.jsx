// app/map.jsx
import React, { useState } from 'react';
import { View, StyleSheet, Text, TouchableOpacity, Linking, Platform, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { colors } from '../utils/theme';
import VectorIcon from '../components/VectorIcon';
import LocationPin from '../components/LocationPin';
import LiveMapEmbed from '../components/LiveMapEmbed';
import PermissionRestrictedCard from '../components/PermissionRestrictedCard';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';

export default function LiveMapScreen() {
  const router = useRouter();
  const { gpsCoords, alarmActive, syncCurrentGps, isOwner, permissions } = useVehicleSecurity();
  const [syncing, setSyncing] = useState(false);

  if (!isOwner && permissions?.liveLocation === false) {
    return <PermissionRestrictedCard featureName="Live GPS Location" />;
  }

  const lat = parseFloat(gpsCoords?.lat || 12.9716);
  const lng = parseFloat(gpsCoords?.lng || 77.5946);
  const locationName = gpsCoords?.location_name || 'Vehicle Telemetry Location';
  const mapsUrl = gpsCoords?.google_maps_url || `https://www.google.com/maps?q=${lat},${lng}`;

  const handleSyncGps = async () => {
    try {
      setSyncing(true);
      const res = await syncCurrentGps();
      Alert.alert('GPS Synced', `Location updated to: ${res.location_name || `${res.lat}, ${res.lng}`}`);
    } catch (err) {
      Alert.alert('GPS Sync Error', err.message || 'Could not fetch device GPS coordinates.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <View style={styles.screen}>
      {/* Top Telemetry Header */}
      <View style={styles.headerBanner}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => router.back()}
            activeOpacity={0.8}
          >
            <VectorIcon name="chevron-left" size={16} color={colors.primaryGreenBright} />
          </TouchableOpacity>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <VectorIcon name="location" size={16} color={colors.primaryGreenBright} />
            <Text style={styles.headerTitle}>Live Map</Text>
          </View>
          <TouchableOpacity
            style={styles.openNavBtn}
            onPress={() => Linking.openURL(mapsUrl).catch(() => { })}
            activeOpacity={0.8}
          >
            <Text style={styles.openNavText}>Directions ↗</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.gpsStatusStrip}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: alarmActive ? colors.crimson : colors.primaryGreenBright }} />
            <Text style={styles.gpsStripLabel}>
              {alarmActive ? 'Breach Alert Active' : 'GPS Connected'}
            </Text>
          </View>
          <Text style={styles.gpsStripMeta}>
            SPEED: {gpsCoords?.speed || 0} km/h • {lat.toFixed(4)}, {lng.toFixed(4)}
          </Text>
        </View>
      </View>

      {/* Full Live Map Embed with Satellite Toggle & HUD */}
      <LiveMapEmbed
        coords={gpsCoords}
        alarmActive={alarmActive}
        onSyncGps={handleSyncGps}
        syncingGps={syncing}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bgApp,
  },
  headerBanner: {
    backgroundColor: colors.bgCard,
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'web' ? 20 : 44,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 4,
  },
  headerTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: {
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  backBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryGreenBright,
  },
  headerTitle: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.textPrimary,
    letterSpacing: 1.2,
  },
  openNavBtn: {
    backgroundColor: colors.primaryGreenLight,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  openNavText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primaryGreenBright,
  },
  gpsStatusStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bgInput,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  gpsStripLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primaryGreenBright,
  },
  gpsStripMeta: {
    fontSize: 11,
    color: colors.textSecondary,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
});
