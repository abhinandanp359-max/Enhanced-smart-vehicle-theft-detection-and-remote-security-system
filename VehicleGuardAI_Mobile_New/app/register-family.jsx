// app/register-family.jsx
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
import { verifyFamilyInvite, registerFamilyMember } from '../utils/api';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';

export default function RegisterFamilyScreen() {
  const router = useRouter();
  const { applyAuthSession } = useVehicleSecurity();

  const [contact, setContact] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [verifiedInvite, setVerifiedInvite] = useState(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleVerify = async () => {
    setError('');
    if (!contact.trim() || !inviteCode.trim()) {
      setError('Enter the invited email/phone and the 6-digit invite code.');
      return;
    }
    try {
      setLoading(true);
      const res = await verifyFamilyInvite(contact.trim(), inviteCode.trim());
      setVerifiedInvite(res.invite);
      setName(res.invite?.name || '');
    } catch (err) {
      setError(err.message || 'Verification failed. Check code and email/phone.');
    } finally {
      setLoading(false);
    }
  };

  const handleComplete = async () => {
    setError('');
    if (!password || password.length < 6) {
      setError('Create a password with at least 6 characters.');
      return;
    }
    try {
      setLoading(true);
      const res = await registerFamilyMember({
        contact: contact.trim(),
        inviteCode: inviteCode.trim(),
        password,
        name: name.trim(),
      });
      await applyAuthSession(res);
      router.replace('/');
    } catch (err) {
      setError(err.message || 'Could not complete registration.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bgApp }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>‹ Back to Sign In</Text>
        </TouchableOpacity>

        <View style={styles.card}>
          <Text style={styles.title}>Family Member Activation</Text>
          <Text style={styles.sub}>
            Verify the invitation sent by the vehicle owner and create your own personal login password.
          </Text>

          {Boolean(error) && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {!verifiedInvite ? (
            <>
              <Text style={styles.label}>INVITED EMAIL OR PHONE *</Text>
              <TextInput
                style={styles.input}
                value={contact}
                onChangeText={setContact}
                placeholder="Email or phone invited by owner"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
              />

              <Text style={styles.label}>6-DIGIT INVITATION CODE *</Text>
              <TextInput
                style={[styles.input, { letterSpacing: 4, fontWeight: '800', fontSize: 18 }]}
                value={inviteCode}
                onChangeText={setInviteCode}
                placeholder="123456"
                placeholderTextColor={colors.textMuted}
                keyboardType="number-pad"
                maxLength={6}
              />

              <TouchableOpacity
                style={[styles.primaryBtn, loading && { opacity: 0.7 }]}
                onPress={handleVerify}
                disabled={loading}
              >
                {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryBtnText}>Verify Invitation</Text>}
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={styles.verifiedBanner}>
                <Text style={styles.verifiedTitle}>Invitation Verified</Text>
                <Text style={styles.verifiedDetail}>
                  Vehicle: {verifiedInvite.vehiclePlate} ({verifiedInvite.vehicleName})
                </Text>
                <Text style={styles.verifiedDetail}>
                  Owner: {verifiedInvite.ownerName} • Relationship: {verifiedInvite.relationship}
                </Text>
              </View>

              <Text style={styles.label}>YOUR DISPLAY NAME</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="Full Name"
                placeholderTextColor={colors.textMuted}
              />

              <Text style={styles.label}>CREATE YOUR LOGIN PASSWORD *</Text>
              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder="Minimum 6 characters"
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                autoCapitalize="none"
              />

              <TouchableOpacity
                style={[styles.primaryBtn, loading && { opacity: 0.7 }]}
                onPress={handleComplete}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Activate Account & Enter App</Text>
                )}
              </TouchableOpacity>
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 20,
    paddingTop: Platform.OS === 'web' ? 36 : 52,
    paddingBottom: 48,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
    gap: 12,
  },
  backBtn: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  backText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryGreen,
  },
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.border,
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
    borderColor: '#E5E7EB',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: colors.textPrimary,
    marginBottom: 14,
  },
  verifiedBanner: {
    backgroundColor: colors.primaryGreenLight,
    borderWidth: 1,
    borderColor: colors.statusSafeBorder,
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
    gap: 4,
  },
  verifiedTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.primaryGreenDark,
  },
  verifiedDetail: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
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
});
