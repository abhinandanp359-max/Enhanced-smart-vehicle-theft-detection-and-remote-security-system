// app/register-owner.jsx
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
import { registerOwner } from '../utils/api';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';

export default function RegisterOwnerScreen({ onClose } = {}) {
  const router = useRouter();
  const { applyAuthSession } = useVehicleSecurity();

  const handleBack = () => {
    if (typeof onClose === 'function') onClose();
    else router.back();
  };

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [plate, setPlate] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    setError('');
    if (!name.trim() || !password || (!email.trim() && !phone.trim())) {
      setError('Full name, password, and at least email or phone number are required.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    try {
      setLoading(true);
      const res = await registerOwner({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        plate: plate.trim(),
        vehicleModel: vehicleModel.trim(),
      });
      await applyAuthSession(res);
      if (typeof onClose === 'function') onClose();
      else router.replace('/');
    } catch (err) {
      setError(err.message || 'Could not create owner account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bgApp }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={handleBack} style={styles.backBtn}>
          <Text style={styles.backText}>‹ Back to Sign In</Text>
        </TouchableOpacity>

        <View style={styles.card}>
          <Text style={styles.title}>Create Owner Account</Text>
          <Text style={styles.sub}>
            Register as a vehicle owner. Any vehicle registered with your mobile number or plate is linked automatically.
          </Text>

          {Boolean(error) && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <Text style={styles.label}>OWNER FULL NAME *</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="e.g. Abhinav"
            placeholderTextColor={colors.textMuted}
          />

          <Text style={styles.label}>EMAIL ADDRESS</Text>
          <TextInput
            style={styles.input}
            value={email}
            onChangeText={setEmail}
            placeholder="owner@example.com"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
          />

          <Text style={styles.label}>MOBILE PHONE NUMBER *</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            placeholder="+91 9876543210"
            placeholderTextColor={colors.textMuted}
            keyboardType="phone-pad"
          />

          <Text style={styles.label}>PASSWORD (MIN 6 CHARS) *</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="Create strong password"
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            autoCapitalize="none"
          />

          <View style={styles.sectionDivider}>
            <Text style={styles.sectionLabel}>VEHICLE LINK OR NEW REGISTRATION</Text>
          </View>

          <Text style={styles.label}>VEHICLE REGISTRATION NUMBER (PLATE)</Text>
          <TextInput
            style={styles.input}
            value={plate}
            onChangeText={setPlate}
            placeholder="e.g. KA-19-MG-2026"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="characters"
          />

          <Text style={styles.label}>VEHICLE NAME / MODEL</Text>
          <TextInput
            style={styles.input}
            value={vehicleModel}
            onChangeText={setVehicleModel}
            placeholder="e.g. Modern Luxury SUV"
            placeholderTextColor={colors.textMuted}
          />

          <TouchableOpacity
            style={[styles.primaryBtn, loading && { opacity: 0.7 }]}
            onPress={handleSubmit}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryBtnText}>Register & Continue</Text>}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 20,
    paddingTop: Platform.OS === 'web' ? 28 : 48,
    paddingBottom: 48,
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
    gap: 12,
  },
  backBtn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.bgCard,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  backText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primaryGreenBright,
  },
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    ...shadows.card,
  },
  title: {
    fontSize: 20,
    fontWeight: '900',
    color: colors.textPrimary,
  },
  sub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 4,
    marginBottom: 16,
    lineHeight: 18,
  },
  errorBox: {
    backgroundColor: colors.crimsonLight,
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.statusAlertBorder,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.crimson,
  },
  label: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.textMuted,
    letterSpacing: 0.7,
    marginBottom: 6,
  },
  input: {
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 12,
  },
  sectionDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    paddingTop: 14,
    marginTop: 4,
    marginBottom: 10,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '900',
    color: colors.primaryGreenBright,
    letterSpacing: 1,
  },
  primaryBtn: {
    backgroundColor: colors.primaryGreen,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 6,
    ...shadows.glowSafe,
  },
  primaryBtnText: {
    color: '#03120B',
    fontSize: 15,
    fontWeight: '900',
  },
});
