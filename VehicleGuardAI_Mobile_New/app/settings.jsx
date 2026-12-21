// app/settings.jsx
import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
  Platform,
  Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { colors } from '../utils/theme';
import VectorIcon from '../components/VectorIcon';
import FamilyAccessScreen from './family';
import { getBackendUrl, setCustomBackendUrl, getHealth } from '../utils/api';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';
import { playHighPriorityAlarmSound, stopAlarmSound } from '../utils/soundPlayer';

export default function SettingsScreen() {
  const router = useRouter();
  const {
    user,
    activeVehicle,
    isOwner,
    logout,
    gpsCoords,
    connectionStatus,
    syncCurrentGps,
    vehicleProfile,
  } = useVehicleSecurity();
  const [gatewayInput, setGatewayInput] = useState(getBackendUrl());
  const [testingConn, setTestingConn] = useState(false);
  const [testStatusMsg, setTestStatusMsg] = useState('');
  const [syncingGps, setSyncingGps] = useState(false);
  const [showFamilyModal, setShowFamilyModal] = useState(false);

  const handleSaveGateway = async () => {
    try {
      setTestingConn(true);
      await setCustomBackendUrl(gatewayInput);
      const health = await getHealth();
      if (health && (health.ok || health.status === 'online')) {
        Alert.alert('Connection Successful', `Connected to ${health.data?.service || 'VehicleGuard Gateway'}!`);
      } else {
        Alert.alert('Connection Warning', 'Saved URL, but gateway did not respond. Verify your URL and connectivity.');
      }
    } catch (err) {
      Alert.alert('Gateway Error', err.message || 'Could not verify server.');
    } finally {
      setTestingConn(false);
    }
  };

  const handleTestAlertAudio = async () => {
    try {
      setTestStatusMsg('Sounding alarm audio & vibration...');
      playHighPriorityAlarmSound();
      setTimeout(() => {
        stopAlarmSound();
        setTestStatusMsg('');
      }, 3500);
    } catch (e) {
      setTestStatusMsg('Audio warning: ' + e.message);
    }
  };

  const handleSyncGps = async () => {
    try {
      setSyncingGps(true);
      const res = await syncCurrentGps();
      Alert.alert('GPS Updated', `Location synced to: ${res.location_name || `${res.lat}, ${res.lng}`}`);
    } catch (err) {
      Alert.alert('GPS Error', err.message || 'Could not fetch device location.');
    } finally {
      setSyncingGps(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          activeOpacity={0.8}
        >
          <Text style={styles.backBtnText}>‹ Dashboard</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>SYSTEM CONFIGURATION</Text>
        <View style={styles.headerSpacer} />
      </View>

      {/* 0. Account Profile & Family Management */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>ACCOUNT & ACCESS ROLE</Text>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Signed In As:</Text>
          <Text style={styles.rowValue}>{user?.name || 'User'} ({isOwner ? 'Owner' : activeVehicle?.relationship || 'Family'})</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Contact:</Text>
          <Text style={styles.rowValue}>{user?.email || user?.phone || 'Verified'}</Text>
        </View>
        {isOwner && (
          <TouchableOpacity
            style={styles.saveBtn}
            onPress={() => setShowFamilyModal(true)}
            activeOpacity={0.85}
          >
            <Text style={styles.saveBtnText}>Open Family Access & Activity History</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={[styles.testBtn, { backgroundColor: colors.crimsonLight }]}
          onPress={async () => {
            await logout();
            router.replace('/');
          }}
          activeOpacity={0.85}
        >
          <Text style={[styles.testBtnText, { color: colors.crimson }]}>Sign Out of Account</Text>
        </TouchableOpacity>
      </View>

      {/* 1. Vehicle Registration Card */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>VEHICLE REGISTRATION</Text>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Plate Number:</Text>
          <Text style={styles.rowValueHighlight}>{activeVehicle?.plate || vehicleProfile?.plate || 'KA-19-MG-2026'}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Owner Name:</Text>
          <Text style={styles.rowValue}>{activeVehicle?.ownerName || vehicleProfile?.ownerName || 'Registered Owner'}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Vehicle Name / Model:</Text>
          <Text style={styles.rowValue}>{activeVehicle?.name || vehicleProfile?.name || vehicleProfile?.model || 'Modern Luxury SUV'}</Text>
        </View>
      </View>

      {/* 2. Gateway API & Remote Monitoring Config */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>REMOTE GATEWAY & SERVER LINK</Text>
        <Text style={styles.cardDescription}>
          For local testing, enter your PC Wi-Fi IP (e.g. http://192.168.1.50:5000). For remote monitoring up to 1km+ away, enter your cloud/tunnel server URL.
        </Text>

        <View style={styles.inputWrapper}>
          <TextInput
            style={styles.textInput}
            value={gatewayInput}
            onChangeText={setGatewayInput}
            placeholder="http://192.168.x.x:5000"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>

        <TouchableOpacity
          style={styles.saveBtn}
          onPress={handleSaveGateway}
          disabled={testingConn}
          activeOpacity={0.8}
        >
          <Text style={styles.saveBtnText}>
            {testingConn ? 'Testing Connection...' : 'Save & Test Gateway Link'}
          </Text>
        </TouchableOpacity>

        <View style={styles.connectionStatusRow}>
          <Text style={styles.statusLabel}>WebSocket Link:</Text>
          <Text style={[styles.statusVal, connectionStatus === 'connected' ? styles.statusOnline : styles.statusOffline]}>
            {connectionStatus === 'connected' ? 'CONNECTED (Socket.io)' : 'OFFLINE'}
          </Text>
        </View>
      </View>

      {/* 3. GPS Coordinates & Sync */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>SATELLITE TELEMETRY CONFIG</Text>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Active Location:</Text>
          <Text style={styles.rowValue} numberOfLines={2}>
            {gpsCoords?.location_name || 'Vehicle Telemetry Location'}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Coordinates:</Text>
          <Text style={styles.rowValueHighlight}>
            {gpsCoords?.lat ? Number(gpsCoords.lat).toFixed(6) : '12.971600'}, {gpsCoords?.lng ? Number(gpsCoords.lng).toFixed(6) : '77.594600'}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.syncBtn}
          onPress={handleSyncGps}
          disabled={syncingGps}
          activeOpacity={0.8}
        >
          <Text style={styles.syncBtnText}>
            {syncingGps ? 'Detecting GPS...' : '🎯  Detect & Sync My Current Device GPS'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* 4. Diagnostics & Sound Test */}
      <View style={styles.card}>
        <Text style={styles.cardLabel}>DIAGNOSTICS & HARDWARE TEST</Text>
        <Text style={styles.cardDescription}>
          Verify that phone notification sound and emergency vibration patterns execute properly on this Android handset.
        </Text>

        {Boolean(testStatusMsg) && (
          <View style={styles.testAlertBox}>
            <Text style={styles.testAlertText}>{testStatusMsg}</Text>
          </View>
        )}

        <TouchableOpacity
          style={styles.testBtn}
          onPress={handleTestAlertAudio}
          activeOpacity={0.8}
        >
          <Text style={styles.testBtnText}>🔊  Test Mobile Theft Alarm Sound & Vibration</Text>
        </TouchableOpacity>
      </View>

      {/* 5. 1KM Remote Monitoring Architecture Guide */}
      <View style={styles.infoGuideCard}>
        <Text style={styles.guideTitle}>REMOTE 1KM+ MONITORING ARCHITECTURE</Text>
        <Text style={styles.guideText}>
          To monitor your vehicle when parked far away (e.g. 1 km across campus or city):
          {'\n\n'}
          1. <Text style={{ fontWeight: '800', color: colors.textPrimary }}>Vehicle Connectivity:</Text> The vehicle's onboard processing unit (laptop or Raspberry Pi) connects to a 4G/5G mobile hotspot or vehicle SIM router.
          {'\n\n'}
          2. <Text style={{ fontWeight: '800', color: colors.textPrimary }}>Cloud / Tunnel Gateway:</Text> Expose port 5000 using Ngrok (<Text style={{ fontFamily: 'monospace', color: colors.statusSafe }}>ngrok http 5000</Text>) or a cloud VPS. Enter that public HTTPS URL in the Gateway setting above.
          {'\n\n'}
          3. <Text style={{ fontWeight: '800', color: colors.textPrimary }}>Autonomous Standalone Safety:</Text> If vehicle internet is ever lost, the AI engine and 110dB hardware siren continue to monitor and protect the vehicle locally with zero interruption.
        </Text>
      </View>

      <Modal
        visible={showFamilyModal}
        animationType="slide"
        onRequestClose={() => setShowFamilyModal(false)}
      >
        <FamilyAccessScreen onClose={() => setShowFamilyModal(false)} />
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bgApp,
  },
  container: {
    padding: 16,
    paddingTop: Platform.OS === 'web' ? 20 : 44,
    paddingBottom: 120,
    gap: 16,
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  backBtn: {
    backgroundColor: colors.bgCard,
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
  headerSpacer: {
    width: 60,
  },
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    gap: 10,
  },
  cardLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 1,
  },
  cardDescription: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowLabel: {
    fontSize: 12,
    color: colors.textMuted,
  },
  rowValue: {
    fontSize: 12,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  rowValueHighlight: {
    fontSize: 12,
    color: colors.primaryGreenBright,
    fontWeight: '800',
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  inputWrapper: {
    backgroundColor: colors.bgInput,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  textInput: {
    color: colors.textPrimary,
    fontSize: 13,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
    outlineWidth: 0,
  },
  saveBtn: {
    backgroundColor: colors.primaryGreen,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    shadowColor: colors.primaryGreen,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  saveBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  connectionStatusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 4,
  },
  statusLabel: {
    fontSize: 11,
    color: colors.textMuted,
  },
  statusVal: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  statusOnline: {
    color: colors.primaryGreen,
  },
  statusOffline: {
    color: colors.statusAlert,
  },
  syncBtn: {
    backgroundColor: colors.primaryGreenLight,
    borderWidth: 1,
    borderColor: colors.statusSafeBorder,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  syncBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.greenText,
  },
  testAlertBox: {
    backgroundColor: colors.statusAlertBg,
    borderRadius: 10,
    padding: 10,
    alignItems: 'center',
  },
  testAlertText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.statusAlert,
  },
  testBtn: {
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  testBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  infoGuideCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    gap: 8,
  },
  guideTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primaryGreen,
    letterSpacing: 1,
  },
  guideText: {
    fontSize: 11,
    color: colors.textSecondary,
    lineHeight: 18,
  },
});
