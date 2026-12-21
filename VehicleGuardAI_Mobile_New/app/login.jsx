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
  Modal,
  Image,
  Alert,
  StatusBar,
} from 'react-native';
import { useRouter } from 'expo-router';
import { colors, shadows } from '../utils/theme';
import VectorIcon from '../components/VectorIcon';
import RegisterOwnerScreen from './register-owner';
import RegisterFamilyScreen from './register-family';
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

  const [showOwnerRegModal, setShowOwnerRegModal] = useState(false);
  const [showFamilyJoinModal, setShowFamilyJoinModal] = useState(false);
  const [showServerModal, setShowServerModal] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(getBackendUrl());
  const [serverStatusMsg, setServerStatusMsg] = useState('');

  const handleSaveServerUrl = async () => {
    setServerStatusMsg('Testing connection...');
    await setBackendUrl(serverUrlInput);
    const res = await getHealth();
    setServerStatusMsg(res.ok ? `Connected (${res.data?.dbMode || 'online'})` : `Offline: ${res.error}`);
  };

  const handleLogin = async () => {
    setError('');
    if (!identifier.trim() || !password) {
      setError('Enter your registered username, email, or phone number and password.');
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

  const handleForgotPassword = () => {
    Alert.alert(
      'Password Recovery',
      'Vehicle Owners can reset credentials via the Dealership Fleet Portal. Invited Family Members can ask their Vehicle Owner for a new invite code.'
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar barStyle="light-content" backgroundColor="#040B07" />
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Top Luxury Car & Shield Hero Artwork (no top-bar icons) */}
        <View style={styles.heroWrapper}>
          <Image
            source={require('../assets/login_hero.jpg')}
            style={styles.heroImage}
            resizeMode="cover"
          />
          <View style={styles.heroBottomFade} />
        </View>

        {/* Brand Wordmark & Flanking Emerald Lines (long-press opens Gateway URL editor without clutter) */}
        <TouchableOpacity
          style={styles.brandBlock}
          activeOpacity={1}
          onLongPress={() => {
            setServerUrlInput(getBackendUrl());
            setServerStatusMsg('');
            setShowServerModal(true);
          }}
        >
          <Text style={styles.brandTitle}>
            <Text style={styles.brandWhite}>VEHICLE</Text>
            <Text style={styles.brandEmerald}>GUARD AI</Text>
          </Text>
          <View style={styles.subtitleRow}>
            <View style={styles.sideLine} />
            <Text style={styles.subtitle}>Smart Vehicle Protection & Family Access Control</Text>
            <View style={styles.sideLine} />
          </View>
        </TouchableOpacity>

        {/* Main Glowing Emerald Sign-In Card */}
        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.userBadge}>
              <VectorIcon name="user" size={18} color="#2DF895" />
            </View>
            <Text style={styles.cardTitle}>Account Sign In</Text>
          </View>

          {Boolean(error) && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View style={styles.inputBox}>
            <VectorIcon name="mail" size={18} color="#9CA3AF" />
            <TextInput
              style={styles.inputField}
              value={identifier}
              onChangeText={setIdentifier}
              placeholder="Username, Email, or Phone Number"
              placeholderTextColor="#9CA3AF"
              autoCapitalize="none"
              keyboardType="default"
            />
          </View>

          <View style={styles.inputBox}>
            <VectorIcon name="lock" size={18} color="#9CA3AF" />
            <TextInput
              style={styles.inputField}
              value={password}
              onChangeText={setPassword}
              placeholder="Enter Password"
              placeholderTextColor="#9CA3AF"
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity
              onPress={() => setShowPassword(!showPassword)}
              style={styles.eyeBtn}
              activeOpacity={0.7}
            >
              <VectorIcon
                name={showPassword ? 'eye' : 'eye-off'}
                size={18}
                color="#9CA3AF"
              />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.forgotWrap}
            onPress={handleForgotPassword}
            activeOpacity={0.75}
          >
            <Text style={styles.forgotText}>Forgot Password?</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.primaryBtn, loading && { opacity: 0.72 }]}
            onPress={handleLogin}
            disabled={loading}
            activeOpacity={0.88}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <View style={styles.btnArrowCircle}>
                  <VectorIcon name="arrow-right" size={14} color="#2DF895" />
                </View>
                <Text style={styles.primaryBtnText}>Sign In to VehicleGuard</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* OR Divider */}
        <Text style={styles.orText}>OR</Text>

        {/* Onboarding Action Pills */}
        <View style={styles.actionsList}>
          <TouchableOpacity
            style={styles.actionPill}
            onPress={() => setShowOwnerRegModal(true)}
            activeOpacity={0.82}
          >
            <View style={styles.ownerIconCircle}>
              <VectorIcon name="car" size={20} color="#2DF895" />
            </View>
            <View style={styles.actionTextCol}>
              <Text style={styles.actionTitle}>Vehicle Owner Registration</Text>
              <Text style={styles.actionSub}>
                Create an owner account & link or register your vehicle
              </Text>
            </View>
            <VectorIcon name="chevron-right" size={16} color="#9CA3AF" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionPill}
            onPress={() => setShowFamilyJoinModal(true)}
            activeOpacity={0.82}
          >
            <View style={styles.familyIconCircle}>
              <VectorIcon name="users" size={20} color="#F59E0B" />
            </View>
            <View style={styles.actionTextCol}>
              <Text style={styles.actionTitle}>Join as Invited Family Member</Text>
              <Text style={styles.actionSub}>
                Enter invited email/phone & 6-digit code to open as family member
              </Text>
            </View>
            <VectorIcon name="chevron-right" size={16} color="#9CA3AF" />
          </TouchableOpacity>
        </View>

        <Modal
          visible={showOwnerRegModal}
          animationType="slide"
          onRequestClose={() => setShowOwnerRegModal(false)}
        >
          <RegisterOwnerScreen onClose={() => setShowOwnerRegModal(false)} />
        </Modal>

        <Modal
          visible={showFamilyJoinModal}
          animationType="slide"
          onRequestClose={() => setShowFamilyJoinModal(false)}
        >
          <RegisterFamilyScreen onClose={() => setShowFamilyJoinModal(false)} />
        </Modal>

        {/* Discreet Gateway URL Modal (opened by long-pressing VEHICLEGUARD AI title) */}
        <Modal
          visible={showServerModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowServerModal(false)}
        >
          <View style={styles.srvOverlay}>
            <View style={styles.srvCard}>
              <Text style={styles.srvTitle}>Gateway Server URL</Text>
              <Text style={styles.srvSub}>Update if your laptop Wi-Fi IP changed or you deployed to cloud HTTPS.</Text>
              <TextInput
                style={styles.srvInput}
                value={serverUrlInput}
                onChangeText={setServerUrlInput}
                placeholder="http://10.203.78.170:5000"
                placeholderTextColor="#6B7280"
                autoCapitalize="none"
                autoCorrect={false}
              />
              {Boolean(serverStatusMsg) && <Text style={styles.srvStatus}>{serverStatusMsg}</Text>}
              <View style={styles.srvRow}>
                <TouchableOpacity style={styles.srvCancel} onPress={() => setShowServerModal(false)}>
                  <Text style={styles.srvCancelText}>Close</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.srvSave} onPress={handleSaveServerUrl}>
                  <Text style={styles.srvSaveText}>Save & Test</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#040B07',
  },
  container: {
    flexGrow: 1,
    paddingBottom: 34,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  heroWrapper: {
    width: '100%',
    height: 205,
    position: 'relative',
    backgroundColor: '#040B07',
    overflow: 'hidden',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroBottomFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 36,
    backgroundColor: 'rgba(4, 11, 7, 0.58)',
  },
  brandBlock: {
    alignItems: 'center',
    paddingHorizontal: 16,
    marginTop: -12,
    marginBottom: 14,
  },
  brandTitle: {
    fontSize: 25,
    fontWeight: '900',
    letterSpacing: 1.4,
    textAlign: 'center',
  },
  brandWhite: {
    color: '#FFFFFF',
  },
  brandEmerald: {
    color: '#2DF895',
  },
  subtitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 5,
    width: '100%',
    justifyContent: 'center',
  },
  sideLine: {
    flex: 1,
    height: 1,
    maxWidth: 28,
    backgroundColor: 'rgba(45, 248, 149, 0.4)',
  },
  subtitle: {
    fontSize: 11,
    color: '#D1D5DB',
    fontWeight: '600',
    textAlign: 'center',
  },
  card: {
    marginHorizontal: 16,
    backgroundColor: '#081B12',
    borderRadius: 24,
    padding: 18,
    borderWidth: 1.4,
    borderColor: 'rgba(45, 248, 149, 0.5)',
    gap: 12,
    shadowColor: '#2DF895',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 18,
    elevation: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 2,
  },
  userBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(45, 248, 149, 0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#F9FAFB',
  },
  errorBox: {
    backgroundColor: colors.crimsonLight,
    borderWidth: 1,
    borderColor: colors.statusAlertBorder,
    borderRadius: 12,
    padding: 10,
  },
  errorText: {
    color: colors.crimson,
    fontSize: 12,
    fontWeight: '700',
  },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0B1D14',
    borderWidth: 1,
    borderColor: 'rgba(45, 248, 149, 0.22)',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 13 : 4,
    gap: 10,
    minHeight: 50,
  },
  inputField: {
    flex: 1,
    fontSize: 14,
    color: '#F9FAFB',
    paddingVertical: 8,
  },
  eyeBtn: {
    padding: 6,
  },
  forgotWrap: {
    alignSelf: 'flex-end',
    marginTop: -2,
    marginBottom: 2,
  },
  forgotText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2DF895',
  },
  primaryBtn: {
    backgroundColor: '#10B981',
    borderRadius: 28,
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(45, 248, 149, 0.65)',
    ...shadows.glowGreen,
  },
  btnArrowCircle: {
    position: 'absolute',
    left: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#043922',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  orText: {
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '900',
    color: '#D1D5DB',
    marginVertical: 14,
    letterSpacing: 1,
  },
  actionsList: {
    marginHorizontal: 16,
    gap: 12,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#081710',
    borderRadius: 24,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: 'rgba(45, 248, 149, 0.22)',
    gap: 12,
    ...shadows.card,
  },
  ownerIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(45, 248, 149, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  familyIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(245, 158, 11, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTextCol: {
    flex: 1,
    gap: 2,
  },
  actionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#F9FAFB',
  },
  actionSub: {
    fontSize: 11,
    color: '#9CA3AF',
    lineHeight: 15,
  },
  srvOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.75)',
    justifyContent: 'center',
    padding: 20,
  },
  srvCard: {
    backgroundColor: '#0B1A12',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(45, 248, 149, 0.35)',
    gap: 10,
  },
  srvTitle: { fontSize: 16, fontWeight: '900', color: '#F9FAFB' },
  srvSub: { fontSize: 12, color: '#9CA3AF' },
  srvInput: {
    backgroundColor: '#06120C',
    borderWidth: 1,
    borderColor: 'rgba(45, 248, 149, 0.25)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#F9FAFB',
    fontSize: 13,
  },
  srvStatus: { fontSize: 12, fontWeight: '700', color: '#2DF895' },
  srvRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  srvCancel: { flex: 1, backgroundColor: '#06120C', paddingVertical: 11, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(45, 248, 149, 0.2)' },
  srvCancelText: { color: '#9CA3AF', fontWeight: '700' },
  srvSave: { flex: 1, backgroundColor: '#10B981', paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
  srvSaveText: { color: '#03120B', fontWeight: '900' },
});
