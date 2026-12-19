// app/_layout.jsx
import React, { useEffect } from 'react';
import { View, StyleSheet, Platform, ActivityIndicator, Text } from 'react-native';
import { Tabs, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../utils/theme';
import VectorIcon from '../components/VectorIcon';
import LocationPin from '../components/LocationPin';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';
import IntruderAlarmModal from '../components/IntruderAlarmModal';

function TabsNavigator() {
  const router = useRouter();
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const {
    authReady,
    isAuthenticated,
    alarmActive,
    lastIncident,
    stopPhoneAlarmOnly,
    stopSiren,
  } = useVehicleSecurity();

  useEffect(() => {
    if (!authReady) return;
    const activeRoute = segments?.[0] || '';
    const isAuthRoute = ['login', 'register-owner', 'register-family'].includes(activeRoute);
    if (!isAuthenticated && !isAuthRoute) {
      router.replace('/login');
    } else if (isAuthenticated && isAuthRoute) {
      router.replace('/');
    }
  }, [authReady, isAuthenticated, segments, router]);

  // Elevate navigation items comfortably above Android system 3-button/gesture bar
  // On Android, 44px ensures the tab bar clears the Back/Home/Recent apps buttons cleanly
  const bottomInset = Math.max(
    insets.bottom,
    Platform.OS === 'android' ? 44 : (Platform.OS === 'ios' ? 24 : 12)
  );
  const tabHeight = 62 + bottomInset;

  if (!authReady) {
    return (
      <View style={[styles.container, { alignItems: 'center', justifyContent: 'center', gap: 12 }]}>
        <StatusBar style="dark" backgroundColor="#F4F6F8" />
        <ActivityIndicator size="large" color={colors.primaryGreen} />
        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textSecondary }}>
          Restoring VehicleGuard session...
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar style="dark" backgroundColor="#F4F6F8" />

      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarHideOnKeyboard: true,
          tabBarStyle: isAuthenticated ? {
            backgroundColor: '#FFFFFF',
            borderTopWidth: 1,
            borderTopColor: '#E5E7EB',
            height: tabHeight,
            paddingBottom: bottomInset,
            paddingTop: 0,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: -4 },
            shadowOpacity: 0.08,
            shadowRadius: 10,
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
          tabBarActiveTintColor: colors.primaryGreen,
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
        <Tabs.Screen name="login" options={{ href: null }} />
        <Tabs.Screen name="register-owner" options={{ href: null }} />
        <Tabs.Screen name="register-family" options={{ href: null }} />
        <Tabs.Screen name="family" options={{ href: null }} />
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
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <TabsNavigator />
    </SafeAreaProvider>
  );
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
    backgroundColor: colors.primaryGreen,
  },
});
