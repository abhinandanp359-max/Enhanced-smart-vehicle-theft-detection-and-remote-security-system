// app/login.jsx
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { colors, shadows } from '../utils/theme';
import VectorIcon from '../components/VectorIcon';
import { loginUser, getBackendUrl, setBackendUrl, getHealth } from '../utils/api';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';

export default function LoginScreen() {
  const router = useRouter();
  const { applyAuthSession } = useVehicleSecurity();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrl, setServerUrl] = useState(getBackendUrl());
  const [serverStatus, setServerStatus] = useState('');

  const handleLogin = async () => {
    setError('');
    if (!identifier.trim() || !password) {
      setError('Enter your registered email or phone number and password.');
      return;
    }
    try {
      setLoading(true);
      const data = await loginUser(identifier.trim(), password);
      await applyAuthSession(data);
      router.replace('/');
    } catch (err) {
      setError(err.message || 'Sign in failed. Please check credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleTestServer = async () => {
    setServerStatus('Checking...');
    await setBackendUrl(serverUrl);
    const res = await getHealth();
    setServerStatus(res.ok ? `Connected (${res.data?.dbMode || 'online'})` : `Offline: ${res.error}`);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bgApp }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        {/* Brand Header */}
        <View style={styles.hero}>
          <View style={styles.logoBadge}>
            <VectorIcon name="shield" size={30} color="#FFFFFF" />
          </View>
          <Text style={styles.brand}>VEHICLEGUARD AI</Text>
          <Text style={styles.subtitle}>Smart Vehicle Protection & Family Access Control</Text>
        </View>

        {/* Sign-In Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Account Sign In</Text>
          <Text style={styles.cardSub}>Sign in with your Vehicle Owner or Family Member account.</Text>

          {Boolean(error) && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <Text style={styles.label}>EMAIL OR PHONE NUMBER</Text>
          <TextInput
            style={styles.input}
            value={identifier}
            onChangeText={setIdentifier}
            placeholder="owner@email.com or +91 9876543210"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
          />

          <Text style={styles.label}>PASSWORD</Text>
          <View style={styles.passwordRow}>
            <TextInput
              style={[styles.input, { flex: 1, borderWidth: 0, marginBottom: 0 }]}
              value={password}
              onChangeText={setPassword}
              placeholder="Enter password"
              placeholderTextColor={colors.textMuted}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.showBtn}>
              <Text style={styles.showBtnText}>{showPassword ? 'HIDE' : 'SHOW'}</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, loading && { opacity: 0.7 }]}
            onPress={handleLogin}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Sign In to VehicleGuard</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Onboarding Links */}
        <View style={styles.linksCard}>
          <TouchableOpacity
            style={styles.altBtn}
            onPress={() => router.push('/register-owner')}
            activeOpacity={0.8}
          >
            <Text style={styles.altBtnTitle}>Vehicle Owner Registration</Text>
            <Text style={styles.altBtnSub}>Create an owner account & link or register your vehicle</Text>
          </TouchableOpacity>

          <View style={styles.divider} />

          <TouchableOpacity
            style={styles.altBtn}
            onPress={() => router.push('/register-family')}
            activeOpacity={0.8}
          >
            <Text style={[styles.altBtnTitle, { color: colors.amber }]}>Join as Invited Family Member</Text>
            <Text style={styles.altBtnSub}>Verify your 6-digit invite code & set your personal password</Text>
          </TouchableOpacity>
        </View>

        {/* Optional Gateway URL Switcher */}
        <TouchableOpacity onPress={() => setShowServerConfig(!showServerConfig)} style={styles.serverToggle}>
          <Text style={styles.serverToggleText}>
            {showServerConfig ? 'Hide Server URL Settings' : `Server: ${getBackendUrl()} (Change)`}
          </Text>
        </TouchableOpacity>

        {showServerConfig && (
          <View style={styles.serverBox}>
            <Text style={styles.label}>CLOUD / GATEWAY HTTPS API URL</Text>
            <TextInput
              style={styles.input}
              value={serverUrl}
              onChangeText={setServerUrl}
              placeholder="https://your-backend.onrender.com"
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TouchableOpacity style={styles.testServerBtn} onPress={handleTestServer}>
              <Text style={styles.testServerBtnText}>Save & Verify Server</Text>
            </TouchableOpacity>
            {Boolean(serverStatus) && <Text style={styles.serverStatusText}>{serverStatus}</Text>}
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 20,
    paddingTop: Platform.OS === 'web' ? 36 : 56,
    paddingBottom: 48,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  hero: {
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  logoBadge: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: colors.primaryGreen,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.glowSafe,
  },
  brand: {
    fontSize: 22,
    fontWeight: '900',
    color: colors.textPrimary,
    letterSpacing: 1.4,
    marginTop: 4,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '600',
    textAlign: 'center',
  },
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  cardSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 4,
    marginBottom: 16,
  },
  errorBox: {
    backgroundColor: colors.crimsonLight,
    borderWidth: 1,
    borderColor: colors.statusAlertBorder,
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  errorText: {
    color: colors.crimson,
    fontSize: 12,
    fontWeight: '700',
  },
  label: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.textMuted,
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  input: {
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 14,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 12,
    marginBottom: 16,
    paddingRight: 10,
  },
  showBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.primaryGreenLight,
    borderRadius: 8,
  },
  showBtnText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.primaryGreen,
  },
  primaryBtn: {
    backgroundColor: colors.primaryGreen,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    ...shadows.glowSafe,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  linksCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    ...shadows.card,
  },
  altBtn: {
    padding: 16,
  },
  altBtnTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primaryGreen,
  },
  altBtnSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: '#F3F4F6',
  },
  serverToggle: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  serverToggleText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  serverBox: {
    backgroundColor: colors.bgCard,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  testServerBtn: {
    backgroundColor: '#111827',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  testServerBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  serverStatusText: {
    marginTop: 8,
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryGreen,
    textAlign: 'center',
  },
});
