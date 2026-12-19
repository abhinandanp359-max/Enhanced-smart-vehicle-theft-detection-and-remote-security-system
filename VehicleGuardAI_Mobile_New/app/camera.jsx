// app/camera.jsx
import React from 'react';
import { View, StyleSheet, StatusBar } from 'react-native';
import { useRouter } from 'expo-router';
import CameraStreamView from '../components/CameraStreamView';
import PermissionRestrictedCard from '../components/PermissionRestrictedCard';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';

export default function CameraScreen() {
  const router = useRouter();
  const { cameraConnected, cameraFps, isOwner, permissions } = useVehicleSecurity();

  if (!isOwner && permissions?.liveCamera === false) {
    return <PermissionRestrictedCard featureName="Live Cabin Camera" />;
  }

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      <CameraStreamView
        cameraConnected={cameraConnected}
        fps={cameraFps}
        isFullScreen={true}
        onBack={() => router.back()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#000000',
    width: '100%',
    height: '100%',
  },
});
