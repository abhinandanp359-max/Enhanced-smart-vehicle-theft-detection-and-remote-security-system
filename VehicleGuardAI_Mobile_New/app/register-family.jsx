// app/register-family.jsx
import React, { useState, useEffect } from 'react';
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
import { useRouter, useLocalSearchParams } from 'expo-router';
import { colors, shadows } from '../utils/theme';
import { verifyFamilyInvite, registerFamilyMember } from '../utils/api';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';

export default function RegisterFamilyScreen({ onClose } = {}) {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { applyAuthSession } = useVehicleSecurity();

  const [contact, setContact] = useState(String(params?.contact || ''));
  const [inviteCode, setInviteCode] = useState(String(params?.code || params?.inviteCode || ''));
  const [verifiedInvite, setVerifiedInvite] = useState(null);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (params?.contact) setContact(String(params.contact));
    if (params?.code || params?.inviteCode) setInviteCode(String(params.code || params.inviteCode));
  }, [params?.contact, params?.code, params?.inviteCode]);

  // Auto-verify invitation live when contact + 6-digit code are typed
  useEffect(() => {
    const cleanContact = contact.trim();
    const cleanCode = inviteCode.trim();
    if (!cleanContact || cleanCode.length !== 6) {
      setVerifiedInvite(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await verifyFamilyInvite(cleanContact, cleanCode);
        if (!cancelled && res?.invite) {
          setVerifiedInvite(res.invite);
          if (!name) setName(res.invite.name || '');
          setError('');
        }
      } catch (e) {
        if (!cancelled) setVerifiedInvite(null);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [contact, inviteCode]);

  const handleBack = () => {
    if (typeof onClose === 'function') onClose();
    else router.back();
  };

  const handleActivateAndOpen = async () => {
    setError('');
    if (!contact.trim() || !inviteCode.trim()) {
      setError('Enter your invited email/phone (username) and 6-digit invite code.');
      return;
    }
    if (password.trim() && password.trim().length < 6) {
      setError('Custom password must be at least 6 characters (or leave blank to use invite code).');
      return;
    }
    try {
      setLoading(true);
      const res = await registerFamilyMember({
        contact: contact.trim(),
        inviteCode: inviteCode.trim(),
        password: password.trim() || inviteCode.trim(),
        name: name.trim(),
      });
      await applyAuthSession(res);
      if (typeof onClose === 'function') onClose();
      else router.replace('/');
    } catch (err) {
      setError(err.message || 'Could not verify invitation. Check email/phone and 6-digit code.');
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
          <Text style={styles.title}>Join as Invited Family Member</Text>
          <Text style={styles.sub}>
            Enter your invited Email or Phone as Username and the 6-digit Invitation Code sent by the owner to open the app as a family member.
          </Text>

          {Boolean(error) && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <Text style={styles.label}>USERNAME (INVITED EMAIL OR PHONE) *</Text>
          <TextInput
            style={styles.input}
            value={contact}
            onChangeText={setContact}
            placeholder="family@email.com or +91 9876543210"
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            keyboardType="email-address"
          />

          <Text style={styles.label}>GENERATED 6-DIGIT INVITATION CODE *</Text>
          <TextInput
            style={[styles.input, { letterSpacing: 4, fontWeight: '800', fontSize: 18 }]}
            value={inviteCode}
            onChangeText={setInviteCode}
            placeholder="123456"
            placeholderTextColor={colors.textMuted}
            keyboardType="number-pad"
            maxLength={6}
          />

          {Boolean(verifiedInvite) && (
            <View style={styles.verifiedBanner}>
              <Text style={styles.verifiedTitle}>✓ Invitation Verified ({verifiedInvite.relationship})</Text>
              <Text style={styles.verifiedDetail}>
                Vehicle: {verifiedInvite.vehiclePlate} ({verifiedInvite.vehicleName})
              </Text>
              <Text style={styles.verifiedDetail}>
                Owner: {verifiedInvite.ownerName}
              </Text>
            </View>
          )}

          <Text style={styles.label}>SET YOUR PASSWORD (OPTIONAL — DEFAULTS TO INVITE CODE)</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            placeholder="Create password (min 6 chars) or leave blank"
            placeholderTextColor={colors.textMuted}
            secureTextEntry
            autoCapitalize="none"
          />

          <TouchableOpacity
            style={[styles.primaryBtn, loading && { opacity: 0.7 }]}
            onPress={handleActivateAndOpen}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Open App as Family Member</Text>
            )}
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
    paddingTop: Platform.OS === 'web' ? 36 : 52,
    paddingBottom: 48,
    maxWidth: 480,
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
    marginBottom: 14,
    gap: 4,
  },
  verifiedTitle: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.primaryGreenBright,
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
    color: '#03120B',
    fontSize: 15,
    fontWeight: '900',
  },
});
