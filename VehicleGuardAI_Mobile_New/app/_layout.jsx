// app/_layout.jsx
import React from 'react';
import { View, StyleSheet, Platform, ActivityIndicator, Text } from 'react-native';
import { Tabs, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../utils/theme';
import VectorIcon from '../components/VectorIcon';
import LocationPin from '../components/LocationPin';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';
import IntruderAlarmModal from '../components/IntruderAlarmModal';

function TabsNavigator() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    authReady,
    isAuthenticated,
    alarmActive,
    lastIncident,
    stopPhoneAlarmOnly,
    stopSiren,
  } = useVehicleSecurity();

  // Elevate navigation items comfortably above Android system 3-button/gesture bar
  // On Android, 44px ensures the tab bar clears the Back/Home/Recent apps buttons cleanly
  const bottomInset = Math.max(
    insets.bottom,
    Platform.OS === 'android' ? 44 : (Platform.OS === 'ios' ? 24 : 12)
  );
  const tabHeight = 62 + bottomInset;

  return (
    <View style={styles.container}>
      <StatusBar style="light" backgroundColor="#040B07" />

      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarStyle: isAuthenticated ? {
            backgroundColor: '#06110B',
            borderTopWidth: 1,
            borderTopColor: 'rgba(45, 248, 149, 0.16)',
            height: tabHeight,
            paddingBottom: bottomInset,
            paddingTop: 0,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: -6 },
            shadowOpacity: 0.45,
            shadowRadius: 12,
            elevation: 25,
            zIndex: 999,
          } : { display: 'none' },
          tabBarItemStyle: {
            flex: 1,
            height: '100%',
            justifyContent: 'flex-start',
            alignItems: 'center',
            paddingTop: 8,
          },
          tabBarActiveTintColor: colors.primaryGreenBright,
          tabBarInactiveTintColor: colors.textMuted,
          tabBarLabelStyle: styles.tabLabel,
        }}
      >
        {/* 1. Home Dashboard */}
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: ({ color, focused }) => (
              <View style={styles.tabIconWrapper} pointerEvents="none">
                <VectorIcon name="shield" size={focused ? 20 : 18} color={color} />
                {focused && <View style={styles.activeDot} />}
              </View>
            ),
          }}
        />

        {/* 2. Live Map & Telemetry */}
        <Tabs.Screen
          name="map"
          options={{
            title: 'Live Map',
            tabBarIcon: ({ color, focused }) => (
              <View style={styles.tabIconWrapper} pointerEvents="none">
                <LocationPin size="xs" alarm={alarmActive} />
                {focused && <View style={styles.activeDot} />}
              </View>
            ),
          }}
        />

        {/* 3. Cabin CCTV Surveillance */}
        <Tabs.Screen
          name="camera"
          options={{
            title: 'Camera',
            tabBarIcon: ({ color, focused }) => (
              <View style={styles.tabIconWrapper} pointerEvents="none">
                <VectorIcon name="camera" size={focused ? 20 : 18} color={color} />
                {focused && <View style={styles.activeDot} />}
              </View>
            ),
          }}
        />

        {/* 4. Siren Defense Relay */}
        <Tabs.Screen
          name="siren"
          options={{
            title: 'Siren',
            tabBarIcon: ({ color, focused }) => (
              <View style={styles.tabIconWrapper} pointerEvents="none">
                <VectorIcon name="siren" size={focused ? 20 : 18} color={color} />
                {focused && <View style={styles.activeDot} />}
              </View>
            ),
          }}
        />

        {/* 5. Evidence Vault */}
        <Tabs.Screen
          name="evidence"
          options={{
            title: 'Evidence',
            tabBarIcon: ({ color, focused }) => (
              <View style={styles.tabIconWrapper} pointerEvents="none">
                <VectorIcon name="car" size={focused ? 20 : 18} color={color} />
                {focused && <View style={styles.activeDot} />}
              </View>
            ),
          }}
        />

        {/* 6. Settings & Diagnostics */}
        <Tabs.Screen
          name="settings"
          options={{
            title: 'Settings',
            tabBarIcon: ({ color, focused }) => (
              <View style={styles.tabIconWrapper} pointerEvents="none">
                <VectorIcon name="settings" size={focused ? 20 : 18} color={color} />
                {focused && <View style={styles.activeDot} />}
              </View>
            ),
          }}
        />

        {/* Hidden Auth & Family Screens */}
        <Tabs.Screen name="login" options={{ href: null, tabBarItemStyle: { display: 'none' } }} />
        <Tabs.Screen name="register-owner" options={{ href: null, tabBarItemStyle: { display: 'none' } }} />
        <Tabs.Screen name="register-family" options={{ href: null, tabBarItemStyle: { display: 'none' } }} />
        <Tabs.Screen name="family" options={{ tabBarItemStyle: { display: 'none' } }} />
      </Tabs>

      {/* Global Intruder Alert Modal with High-Priority Audio Alarm */}
      <IntruderAlarmModal
        visible={Boolean(alarmActive)}
        incident={lastIncident}
        onStopPhoneAlarm={stopPhoneAlarmOnly}
        onStopVehicleSiren={stopSiren}
        onNavigateToMap={() => {
          stopPhoneAlarmOnly();
          router.push('/map');
        }}
      />

      {/* Non-blocking Session Restoration Overlay (keeps Tabs mounted!) */}
      {!authReady && (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bgDeep, alignItems: 'center', justifyContent: 'center', gap: 12, zIndex: 2000 }]}>
          <ActivityIndicator size="large" color={colors.primaryGreen} />
          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textSecondary }}>
            Starting VehicleGuard AI...
          </Text>
        </View>
      )}
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <TabsNavigator />
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <View style={{ flex: 1, backgroundColor: colors.bgApp, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.crimson, marginBottom: 8 }}>
            Startup Notice
          </Text>
          <Text style={{ fontSize: 12, color: colors.textSecondary, textAlign: 'center' }}>
            {String(this.state.error?.message || this.state.error)}
          </Text>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgDeep,
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.1,
    marginTop: 2,
    marginBottom: 0,
  },
  tabIconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    height: 26,
    width: 32,
  },
  activeDot: {
    position: 'absolute',
    bottom: -3,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primaryGreenBright,
  },
});
