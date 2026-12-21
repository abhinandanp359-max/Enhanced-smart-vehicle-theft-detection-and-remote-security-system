// app/index.jsx
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Platform,
  RefreshControl,
  Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { colors } from '../utils/theme';
import VectorIcon from '../components/VectorIcon';
import LocationPin from '../components/LocationPin';
import StatusBadge from '../components/StatusBadge';
import MetricTile from '../components/MetricTile';
import SecurityModeControl from '../components/SecurityModeControl';
import LiveMapEmbed from '../components/LiveMapEmbed';
import CameraStreamView from '../components/CameraStreamView';
import SirenControlCard from '../components/SirenControlCard';
import IncidentItemCard from '../components/IncidentItemCard';
import EvidenceViewerModal from '../components/EvidenceViewerModal';
import VehicleSelectorModal from '../components/VehicleSelectorModal';
import LoginScreen from './login';
import FamilyAccessScreen from './family';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';
import { getIncidents, acknowledgeIncident, getVehicleImageUrl } from '../utils/api';

export default function HomeDashboardScreen() {
  const router = useRouter();
  const {
    authReady,
    isAuthenticated,
    user,
    vehicles,
    activeVehicle,
    activeVehicleId,
    permissions,
    isOwner,
    selectVehicle,
    refreshSession,
    logout,
    securityMode,
    alarmActive,
    sirenActive,
    gpsCoords,
    cameraConnected,
    cameraFps,
    connectionStatus,
    changeSecurityMode,
    triggerSiren,
    stopSiren,
    commandPending,
    vehicleProfile,
  } = useVehicleSecurity();

  const [incidents, setIncidents] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedIncident, setSelectedIncident] = useState(null);
  const [vehicleImgFailed, setVehicleImgFailed] = useState(false);
  const [showVehiclePicker, setShowVehiclePicker] = useState(false);
  const [showFamilyModal, setShowFamilyModal] = useState(false);

  useEffect(() => {
    setVehicleImgFailed(false);
  }, [vehicleProfile?.image]);

  const fetchRecentIncidents = async () => {
    if (!isAuthenticated || (!isOwner && permissions?.securityAlerts === false)) {
      setIncidents([]);
      return;
    }
    const list = await getIncidents();
    setIncidents(list);
  };

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchRecentIncidents();
    const interval = setInterval(fetchRecentIncidents, 4000);
    return () => clearInterval(interval);
  }, [isAuthenticated, activeVehicleId, isOwner, permissions?.securityAlerts]);

  if (!authReady) {
    return null;
  }

  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchRecentIncidents();
    setRefreshing(false);
  };

  const handleAcknowledge = async (id) => {
    try {
      await acknowledgeIncident(id);
      fetchRecentIncidents();
    } catch (e) { }
  };

  const isConnected = connectionStatus === 'connected';

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.statusSafe} />}
    >
      {/* 1. Header & System Gateway Status */}
      <View style={styles.headerRow}>
        <View>
          <View style={styles.brandRow}>
            <VectorIcon name="shield" size={20} color={colors.primaryGreenBright} />
            <Text style={styles.brandTitle}>
              VehicleGuard <Text style={{ color: colors.primaryGreenBright }}>AI</Text>
            </Text>
          </View>
          <Text style={styles.brandSub}>AUTONOMOUS THEFT DEFENSE SYSTEM</Text>
        </View>

        <View style={styles.headerActions}>
          <View style={[styles.connectionBadge, isConnected ? styles.connOnline : styles.connOffline]}>
            <View style={[styles.connDot, { backgroundColor: isConnected ? colors.statusSafe : colors.statusAlert }]} />
            <Text style={[styles.connText, { color: isConnected ? colors.primaryGreen : colors.statusAlert }]}>
              {isConnected ? 'ONLINE' : 'OFFLINE'}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.logoutPill}
            onPress={() => logout()}
            activeOpacity={0.8}
          >
            <Text style={styles.logoutPillText}>Log Out</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* 2. Luxury Hero Status Card */}
      <View style={[
        styles.heroCard,
        alarmActive && { borderColor: colors.statusAlertBorder, backgroundColor: '#1B0B10' },
        securityMode === 'TRUSTED_DRIVER' && { borderColor: colors.statusWarningBorder },
      ]}>
        <View style={styles.heroLeft}>
          <View style={[
            styles.shieldBadge,
            alarmActive && { backgroundColor: colors.crimson },
            securityMode === 'DISARMED' && { backgroundColor: '#4B5563' },
            securityMode === 'TRUSTED_DRIVER' && { backgroundColor: colors.amber }
          ]}>
            <VectorIcon name="shield" size={22} color="#FFFFFF" />
          </View>
          <View style={styles.heroTextContainer}>
            <Text style={styles.heroSubText}>Your Vehicle is</Text>
            <Text style={[
              styles.heroMainText,
              alarmActive && { color: colors.crimson },
              securityMode === 'DISARMED' && { color: colors.textSecondary },
              securityMode === 'TRUSTED_DRIVER' && { color: colors.amber }
            ]}>
              {alarmActive ? 'Breach Alert!' : securityMode === 'ARMED' ? 'Protected' : securityMode === 'DISARMED' ? 'Disarmed' : 'Trusted Mode'}
            </Text>
            <Text style={styles.heroTagline}>Safe • Secure • Always Connected</Text>
          </View>
        </View>
        <Image
          source={vehicleProfile?.image && !vehicleImgFailed ? { uri: getVehicleImageUrl(vehicleProfile.image) } : require('../assets/car_suv.jpg')}
          style={styles.heroCarPreview}
          resizeMode="cover"
        />
      </View>

      {/* 3. Vehicle Registration, Owner & Multi-Vehicle Switcher Card */}
      <TouchableOpacity
        style={styles.vehicleCard}
        onPress={() => setShowVehiclePicker(true)}
        activeOpacity={0.85}
      >
        <View style={styles.vehicleHeader}>
          <View style={styles.carThumbWrapper}>
            {vehicleProfile?.image && !vehicleImgFailed ? (
              <Image
                key={vehicleProfile.image}
                source={{ uri: getVehicleImageUrl(vehicleProfile.image) }}
                style={styles.carThumb}
                resizeMode="cover"
                onError={() => setVehicleImgFailed(true)}
              />
            ) : (
              <Image
                source={require('../assets/car_suv.jpg')}
                style={styles.carThumb}
                resizeMode="contain"
              />
            )}
          </View>
          <View style={styles.vehicleInfo}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <Text style={styles.vehiclePlate}>{activeVehicle?.plate || vehicleProfile?.plate || 'NO VEHICLE'}</Text>
              <StatusBadge mode={securityMode} alarmActive={alarmActive} size="sm" />
            </View>
            <Text style={styles.vehicleName} numberOfLines={1}>
              {activeVehicle?.name || activeVehicle?.model || vehicleProfile?.name || 'Register or Link Vehicle'}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 }}>
              <Text style={styles.ownerNameSub} numberOfLines={1}>
                Owner: {activeVehicle?.ownerName || vehicleProfile?.ownerName || user?.name || 'Owner'}
                {vehicles.length > 1 ? ` • Switch (${vehicles.length})` : isOwner ? ' • Switch / Add' : ''}
              </Text>
              <View style={[styles.rolePill, isOwner ? styles.rolePillOwner : styles.rolePillFamily]}>
                <Text style={styles.rolePillText}>
                  {isOwner ? 'OWNER' : (activeVehicle?.relationship || 'FAMILY').toUpperCase()}
                </Text>
              </View>
            </View>
          </View>
        </View>
      </TouchableOpacity>

      {/* Owner-Only Family Access Quick Banner */}
      {isOwner && (
        <TouchableOpacity
          style={styles.familyBanner}
          onPress={() => setShowFamilyModal(true)}
          activeOpacity={0.85}
        >
          <View style={styles.familyIconGlow}>
            <VectorIcon name="users" size={20} color={colors.primaryGreenBright} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.familyBannerTitle}>Family Access Management</Text>
            <Text style={styles.familyBannerSub}>
              Manage family members & permissions
            </Text>
          </View>
          <View style={styles.familyBannerBtn}>
            <Text style={styles.familyBannerBtnText}>Manage ›</Text>
          </View>
        </TouchableOpacity>
      )}

      {/* 3. Security Overview (1x4 Horizontal Row) */}
      <View style={styles.overviewBlock}>
        <View style={styles.sectionHeaderInline}>
          <View style={styles.sectionTitleWithIcon}>
            <VectorIcon name="shield" size={14} color={colors.primaryGreenBright} />
            <Text style={styles.sectionHeadingText}>Security Overview</Text>
          </View>
          <TouchableOpacity onPress={() => router.push('/evidence')}>
            <Text style={styles.viewAllText}>View All ›</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.metricsGrid}>
          <MetricTile
            icon="shield"
            label="Defense"
            value={alarmActive ? 'BREACH' : securityMode === 'TRUSTED_DRIVER' ? 'TRUSTED' : securityMode}
            status={alarmActive ? 'alert' : securityMode === 'ARMED' ? 'safe' : securityMode === 'TRUSTED_DRIVER' ? 'warning' : 'muted'}
          />
          <MetricTile
            icon="location"
            label="GPS"
            value={gpsCoords?.lat ? 'Live' : 'Search'}
            status={gpsCoords?.lat ? 'info' : 'warning'}
            onPress={() => router.push('/map')}
          />
          <MetricTile
            icon="siren"
            label="Siren"
            value={sirenActive ? 'ACTIVE' : 'Ready'}
            status={sirenActive ? 'alert' : 'safe'}
            onPress={() => router.push('/siren')}
          />
          <MetricTile
            icon="camera"
            label="Cabin Cam"
            value={cameraConnected ? 'Online' : 'Standby'}
            status={cameraConnected ? 'safe' : 'warning'}
            onPress={() => router.push('/camera')}
          />
        </View>
      </View>

      {/* 4. Security Mode Switcher (Arm / Trusted Driver / Disarm) */}
      <SecurityModeControl
        currentMode={securityMode}
        onModeChange={changeSecurityMode}
        disabled={commandPending}
        isOwner={isOwner}
        permissions={permissions}
      />

      {/* 5. Live Satellite Telemetry Map Card */}
      {(isOwner || permissions?.liveLocation !== false) && (
        <View style={styles.sectionCard}>
          <TouchableOpacity
            style={styles.cardHeaderRow}
            onPress={() => router.push('/map')}
            activeOpacity={0.8}
          >
            <View style={styles.cardHeaderTitleGroup}>
              <LocationPin size="xs" alarm={alarmActive} />
              <View style={{ flex: 1 }}>
                <Text style={styles.cardSectionTitle}>VEHICLE LOCATION RADAR</Text>
                <Text style={styles.cardSectionSub} numberOfLines={1}>
                  {gpsCoords?.location_name || 'Vehicle Telemetry Location'}
                </Text>
              </View>
            </View>
            <VectorIcon name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <LiveMapEmbed
            coords={gpsCoords}
            alarmActive={alarmActive}
            isPreview
            onPress={() => router.push('/map')}
          />
        </View>
      )}

      {/* 6. Cabin Camera Monitoring Card */}
      {(isOwner || permissions?.liveCamera !== false) && (
        <View style={styles.sectionCard}>
          <TouchableOpacity
            style={styles.cardHeaderRow}
            onPress={() => router.push('/camera')}
            activeOpacity={0.8}
          >
            <View style={styles.cardHeaderTitleGroup}>
              <VectorIcon name="camera" size={18} color={colors.statusSafe} />
              <View>
                <Text style={styles.cardSectionTitle}>CABIN CCTV MONITORING</Text>
                <Text style={styles.cardSectionSub}>
                  {cameraConnected ? 'Live driver seat optical monitoring' : 'Camera stream in standby'}
                </Text>
              </View>
            </View>
            <VectorIcon name="chevron-right" size={16} color={colors.textMuted} />
          </TouchableOpacity>

          <CameraStreamView
            cameraConnected={cameraConnected}
            fps={cameraFps}
            isPreview
            onPress={() => router.push('/camera')}
          />
        </View>
      )}

      {/* 7. Siren Hardware Relay Control Card */}
      {(isOwner || Boolean(permissions?.siren)) && (
        <SirenControlCard
          sirenActive={sirenActive}
          onTrigger={triggerSiren}
          onStop={stopSiren}
          disabled={commandPending}
        />
      )}

      {/* 8. Recent Security Activity */}
      {(isOwner || permissions?.securityAlerts !== false) && (
        <View style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderTitleGroup}>
              <VectorIcon name="alert" size={18} color={colors.statusAlert} />
              <Text style={styles.cardSectionTitle}>RECENT SECURITY ACTIVITY</Text>
            </View>
            <TouchableOpacity onPress={() => router.push('/evidence')}>
              <Text style={styles.viewAllText}>View all ({incidents.length}) ›</Text>
            </TouchableOpacity>
          </View>

          {incidents.length === 0 ? (
            <View style={styles.emptyStateBox}>
              <Text style={styles.emptyStateText}>No security breaches recorded</Text>
              <Text style={styles.emptyStateSub}>Vehicle perimeter defenses active and secure.</Text>
            </View>
          ) : (
            incidents.slice(0, 3).map((item) => (
              <IncidentItemCard
                key={item._id || item.timestamp}
                incident={item}
                onSelect={setSelectedIncident}
                onAcknowledge={handleAcknowledge}
              />
            ))
          )}
        </View>
      )}

      {/* Multi-Vehicle Selector & Registration Modal */}
      <VehicleSelectorModal
        visible={showVehiclePicker}
        vehicles={vehicles}
        activeVehicleId={activeVehicleId}
        isOwner={isOwner}
        onSelect={selectVehicle}
        onClose={() => setShowVehiclePicker(false)}
        onVehicleAdded={async (newId) => {
          await refreshSession();
          if (newId) await selectVehicle(newId);
        }}
      />

      {/* Full-size Evidence Viewer Modal */}
      <EvidenceViewerModal
        incident={selectedIncident}
        visible={Boolean(selectedIncident)}
        onClose={() => setSelectedIncident(null)}
      />

      {/* Family Access Management & Activity Audit Modal */}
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
    paddingTop: Platform.OS === 'web' ? 24 : 44,
    paddingBottom: 124,
    gap: 16,
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.textPrimary,
    letterSpacing: 1.2,
  },
  brandSub: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.textMuted,
    letterSpacing: 0.8,
    marginTop: 2,
  },
  connectionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  connOnline: {
    backgroundColor: colors.statusSafeBg,
    borderColor: colors.statusSafeBorder,
    borderWidth: 1,
  },
  connOffline: {
    backgroundColor: colors.statusAlertBg,
    borderColor: colors.statusAlertBorder,
    borderWidth: 1,
  },
  connDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  connText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  logoutPill: {
    backgroundColor: colors.crimsonLight,
    borderColor: colors.statusAlertBorder,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  logoutPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.crimson,
  },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#071911',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(45, 248, 149, 0.28)',
    gap: 10,
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 6,
  },
  heroLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  shieldBadge: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.primaryGreen,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(45, 248, 149, 0.5)',
    shadowColor: colors.primaryGreenBright,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 4,
  },
  heroTextContainer: {
    flex: 1,
    gap: 1,
  },
  heroSubText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#E5E7EB',
  },
  heroMainText: {
    fontSize: 23,
    fontWeight: '900',
    color: colors.primaryGreenBright,
    letterSpacing: 0.3,
  },
  heroTagline: {
    fontSize: 10,
    color: colors.textSecondary,
    fontWeight: '600',
    marginTop: 2,
  },
  heroCarPreview: {
    width: 82,
    height: 54,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(45, 248, 149, 0.24)',
    opacity: 0.92,
  },
  vehicleCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 5,
  },
  vehicleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  carThumbWrapper: {
    width: 96,
    height: 64,
    backgroundColor: colors.bgInput,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  carThumb: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
  },
  vehicleInfo: {
    flex: 1,
    gap: 4,
  },
  vehiclePlate: {
    fontSize: 17,
    fontWeight: '900',
    color: colors.textPrimary,
    letterSpacing: 1,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  vehicleName: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  ownerNameSub: {
    fontSize: 11,
    color: colors.primaryGreenBright,
    fontWeight: '700',
  },
  rolePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  rolePillOwner: {
    backgroundColor: colors.primaryGreenLight,
    borderWidth: 1,
    borderColor: colors.statusSafeBorder,
  },
  rolePillFamily: {
    backgroundColor: colors.amberLight,
    borderWidth: 1,
    borderColor: colors.statusWarningBorder,
  },
  rolePillText: {
    fontSize: 9,
    fontWeight: '900',
    color: colors.textPrimary,
  },
  familyBanner: {
    backgroundColor: '#071A11',
    borderRadius: 16,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.statusSafeBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  familyIconGlow: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(45, 248, 149, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  familyBannerTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.textPrimary,
  },
  familyBannerSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  familyBannerBtn: {
    backgroundColor: colors.primaryGreen,
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 10,
  },
  familyBannerBtnText: {
    color: '#03120B',
    fontSize: 12,
    fontWeight: '900',
  },
  overviewBlock: {
    gap: 10,
  },
  sectionHeaderInline: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionHeadingText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  metricsGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  sectionCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 5,
    gap: 12,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardHeaderTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  cardSectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: 0.8,
  },
  cardSectionSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  viewAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.statusSafe,
  },
  emptyStateBox: {
    paddingVertical: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  emptyStateText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  emptyStateSub: {
    fontSize: 11,
    color: colors.textMuted,
  },
});
