// app/camera.jsx
import React, { useState } from 'react';
import { View, Text, StyleSheet, StatusBar, ScrollView, TouchableOpacity, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, shadows } from '../utils/theme';
import VectorIcon from '../components/VectorIcon';
import CameraStreamView from '../components/CameraStreamView';
import PermissionRestrictedCard from '../components/PermissionRestrictedCard';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';

export default function CameraScreen() {
  const router = useRouter();
  const { cameraConnected, cameraFps, isOwner, permissions } = useVehicleSecurity();
  const [fullScreenMode, setFullScreenMode] = useState(false);

  if (!isOwner && permissions?.liveCamera === false) {
    return <PermissionRestrictedCard featureName="Live Cabin Camera" />;
  }

  if (fullScreenMode) {
    return (
      <View style={styles.fullScreen}>
        <StatusBar barStyle="light-content" backgroundColor="#000000" />
        <CameraStreamView
          cameraConnected={cameraConnected}
          fps={cameraFps}
          isFullScreen={true}
          onBack={() => setFullScreenMode(false)}
        />
      </View>
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={colors.bgApp} />

      {/* Top Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.back()} activeOpacity={0.8}>
          <VectorIcon name="chevron-left" size={18} color={colors.textPrimary} />
        </TouchableOpacity>
        <View style={styles.titleRow}>
          <VectorIcon name="camera" size={18} color={colors.primaryGreenBright} />
          <Text style={styles.headerTitle}>Camera Monitoring</Text>
        </View>
        <TouchableOpacity style={styles.iconBtn} onPress={() => router.push('/settings')} activeOpacity={0.8}>
          <VectorIcon name="settings" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Live Status Bar */}
      <View style={styles.statusStrip}>
        <View style={styles.statusLeft}>
          <View style={[styles.dot, { backgroundColor: cameraConnected ? colors.primaryGreenBright : colors.amber }]} />
          <Text style={styles.statusStripText}>
            {cameraConnected ? 'Camera Connected' : 'Camera in Standby'}
          </Text>
        </View>
        <View style={[styles.livePill, cameraConnected ? styles.livePillOn : styles.livePillOff]}>
          <Text style={[styles.livePillText, { color: cameraConnected ? colors.primaryGreenBright : colors.amber }]}>
            {cameraConnected ? '||| LIVE' : 'STANDBY'}
          </Text>
        </View>
      </View>

      <CameraStreamView
        cameraConnected={cameraConnected}
        fps={cameraFps}
        isFullScreen={false}
        onEnterFullScreen={() => setFullScreenMode(true)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fullScreen: {
    flex: 1,
    backgroundColor: '#000000',
    width: '100%',
    height: '100%',
  },
  screen: {
    flex: 1,
    backgroundColor: colors.bgApp,
  },
  container: {
    padding: 16,
    paddingTop: Platform.OS === 'web' ? 20 : 46,
    paddingBottom: 110,
    gap: 14,
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: colors.textPrimary,
  },
  statusStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  statusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusStripText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  livePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  livePillOn: {
    backgroundColor: colors.primaryGreenLight,
    borderColor: colors.borderStrong,
  },
  livePillOff: {
    backgroundColor: colors.amberLight,
    borderColor: colors.amberBorder,
  },
  livePillText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
});
