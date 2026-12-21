// app/siren.jsx
import React from 'react';
import { View, StyleSheet, Text, TouchableOpacity, ScrollView, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { colors } from '../utils/theme';
import VectorIcon from '../components/VectorIcon';
import SirenControlCard from '../components/SirenControlCard';
import PermissionRestrictedCard from '../components/PermissionRestrictedCard';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';

export default function SirenScreen() {
  const router = useRouter();
  const { sirenActive, triggerSiren, stopSiren, commandPending, isOwner, permissions } = useVehicleSecurity();

  if (!isOwner && !permissions?.siren) {
    return <PermissionRestrictedCard featureName="Emergency Siren Relay" />;
  }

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
        <Text style={styles.headerTitle}>ACOUSTIC DEFENSE RELAY</Text>
        <View style={styles.headerSpacer} />
      </View>

      {/* Primary Siren Hardware Control Card */}
      <SirenControlCard
        sirenActive={sirenActive}
        onTrigger={triggerSiren}
        onStop={stopSiren}
        disabled={commandPending}
      />

      {/* Safety & Protocol Guide */}
      <View style={styles.infoCard}>
        <Text style={styles.infoTitle}>SIREN RELAY OPERATING PROTOCOL</Text>
        <View style={styles.infoBox}>
          <Text style={styles.infoSubTitle}>Autonomous Theft Trigger</Text>
          <Text style={styles.infoText}>
            When an unauthorized person occupies the driver seat continuously for 3.0 seconds, the AI vision engine automatically engages the ESP32 hardware relay, sounding the 110dB siren independently.
          </Text>
        </View>

        <View style={styles.infoBox}>
          <Text style={styles.infoSubTitle}>Manual Emergency Activation</Text>
          <Text style={styles.infoText}>
            The manual test button above allows the owner to test the horn relay remotely. Stopping the vehicle siren does not disarm the AI vision perimeter.
          </Text>
        </View>
      </View>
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
    marginBottom: 6,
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
  infoCard: {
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
    gap: 12,
  },
  infoTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textSecondary,
    letterSpacing: 1,
  },
  infoBox: {
    gap: 4,
  },
  infoSubTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  infoText: {
    fontSize: 11,
    color: colors.textSecondary,
    lineHeight: 16,
  },
});
