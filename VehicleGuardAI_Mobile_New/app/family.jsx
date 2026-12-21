// app/family.jsx
import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Switch,
  Alert,
  Modal,
  RefreshControl,
  ActivityIndicator,
  Platform,
  Share,
} from 'react-native';
import { useRouter } from 'expo-router';
import { colors, shadows } from '../utils/theme';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';
import {
  fetchFamilyMembers,
  inviteFamilyMember,
  revokeFamilyInvite,
  updateFamilyMemberPermissions,
  removeFamilyMember,
  fetchFamilyActivity,
  getBackendUrl,
} from '../utils/api';

const RELATIONSHIPS = ['Wife', 'Husband', 'Son', 'Daughter', 'Father', 'Mother', 'Brother', 'Sister', 'Driver'];

const PERMISSION_OPTIONS = [
  { key: 'arm', label: 'Arm Vehicle', desc: 'Enable anti-theft armed mode' },
  { key: 'disarm', label: 'Disarm System', desc: 'Pause alarms & monitoring' },
  { key: 'trustedDriver', label: 'Trusted Driver Mode', desc: 'Allow biometric driver verification' },
  { key: 'liveLocation', label: 'Live GPS Location', desc: 'Track real-time map coordinates' },
  { key: 'liveCamera', label: 'Live Cabin Camera', desc: 'View live optical stream' },
  { key: 'securityAlerts', label: 'Security Alerts', desc: 'Receive theft notifications & evidence' },
  { key: 'siren', label: 'Emergency Siren Relay', desc: 'Trigger or silence 110dB horn' },
];

const DEFAULT_PERMS = {
  arm: true,
  disarm: false,
  trustedDriver: false,
  liveLocation: true,
  liveCamera: true,
  securityAlerts: true,
  siren: false,
};

export default function FamilyAccessScreen({ onClose } = {}) {
  const router = useRouter();
  const handleBack = () => {
    if (typeof onClose === 'function') onClose();
    else router.back();
  };
  const { activeVehicle, activeVehicleId, isOwner } = useVehicleSecurity();

  const [tab, setTab] = useState('members'); // 'members' | 'activity'
  const [members, setMembers] = useState([]);
  const [pendingInvites, setPendingInvites] = useState([]);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Invite Modal State
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [inviteName, setInviteName] = useState('');
  const [inviteContact, setInviteContact] = useState('');
  const [inviteRel, setInviteRel] = useState('Wife');
  const [invitePerms, setInvitePerms] = useState({ ...DEFAULT_PERMS });
  const [submittingInvite, setSubmittingInvite] = useState(false);
  const [createdInvite, setCreatedInvite] = useState(null);

  // Edit Permissions Modal State
  const [editingMember, setEditingMember] = useState(null);
  const [editPerms, setEditPerms] = useState({ ...DEFAULT_PERMS });
  const [editRel, setEditRel] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadData = useCallback(async () => {
    if (!isOwner || !activeVehicleId) {
      setLoading(false);
      return;
    }
    try {
      const [famData, logs] = await Promise.all([
        fetchFamilyMembers(activeVehicleId),
        fetchFamilyActivity(activeVehicleId),
      ]);
      setMembers(famData.members || []);
      setPendingInvites(famData.pendingInvites || []);
      setActivity(logs || []);
    } catch (err) {
      console.warn('[Family] Load error:', err.message);
    } finally {
      setLoading(false);
    }
  }, [isOwner, activeVehicleId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleSendInvite = async () => {
    if (!inviteName.trim() || !inviteContact.trim()) {
      Alert.alert('Missing Details', 'Enter family member name and email or phone number.');
      return;
    }
    const isEmail = inviteContact.includes('@');
    try {
      setSubmittingInvite(true);
      const res = await inviteFamilyMember({
        vehicleId: activeVehicleId,
        name: inviteName.trim(),
        email: isEmail ? inviteContact.trim() : '',
        phone: !isEmail ? inviteContact.trim() : '',
        relationship: inviteRel,
        permissions: invitePerms,
      });
      setCreatedInvite(res.invite);
      setInviteName('');
      setInviteContact('');
      await loadData();
    } catch (err) {
      Alert.alert('Invite Error', err.message);
    } finally {
      setSubmittingInvite(false);
    }
  };

  const buildInviteLink = (inv) => {
    const code = inv?.inviteCode || '';
    return `${getBackendUrl()}/join/${encodeURIComponent(code)}`;
  };

  const handleShareInvite = async (inv) => {
    const contact = inv.email || inv.phone;
    const joinLink = buildInviteLink(inv);
    const message =
      `You are invited to VehicleGuard AI for ${activeVehicle?.plate || 'our vehicle'} (${activeVehicle?.model || 'Vehicle'})!\n\n` +
      `Tap the invitation link below:\n\n` +
      `${joinLink}\n\n` +
      `Or open VehicleGuard App -> Join as Invited Family Member:\n` +
      `Username (Email/Phone): ${contact}\n` +
      `6-Digit Invite Code: ${inv.inviteCode}`;
    try {
      await Share.share({ message, url: joinLink });
    } catch (e) {}
  };

  const handleSaveEdit = async () => {
    if (!editingMember) return;
    try {
      setSavingEdit(true);
      await updateFamilyMemberPermissions(editingMember.accessId, editPerms, editRel);
      setEditingMember(null);
      await loadData();
    } catch (err) {
      Alert.alert('Update Error', err.message);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleRemoveMember = (member) => {
    Alert.alert(
      'Remove Family Access',
      `Revoke vehicle access for ${member.name} (${member.relationship})? They will immediately lose control and notifications.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove Access',
          style: 'destructive',
          onPress: async () => {
            try {
              await removeFamilyMember(member.accessId);
              await loadData();
            } catch (err) {
              Alert.alert('Remove Error', err.message);
            }
          },
        },
      ]
    );
  };

  const handleRevokePending = async (inviteId) => {
    try {
      await revokeFamilyInvite(inviteId);
      await loadData();
    } catch (err) {}
  };

  if (!isOwner) {
    return (
      <View style={styles.lockedScreen}>
        <Text style={styles.lockedTitle}>Owner Privilege Required</Text>
        <Text style={styles.lockedSub}>
          Only the registered vehicle owner can invite family members, change permissions, or view audit history.
        </Text>
        <TouchableOpacity style={styles.backBtn} onPress={handleBack}>
          <Text style={styles.backBtnText}>‹ Back to Dashboard</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primaryGreen} />}
    >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={handleBack} style={styles.backPill}>
          <Text style={styles.backPillText}>‹ Home</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>FAMILY ACCESS MANAGEMENT</Text>
        <View style={{ width: 56 }} />
      </View>

      {/* Active Vehicle Banner */}
      <View style={styles.vehicleBanner}>
        <View style={{ flex: 1 }}>
          <Text style={styles.vehPlate}>{activeVehicle?.plate || 'No Vehicle Selected'}</Text>
          <Text style={styles.vehSub}>{activeVehicle?.name || activeVehicle?.model || 'Register a vehicle first'}</Text>
        </View>
        <TouchableOpacity
          style={styles.inviteCta}
          onPress={() => {
            setCreatedInvite(null);
            setShowInviteModal(true);
          }}
        >
          <Text style={styles.inviteCtaText}>+ Invite Family</Text>
        </TouchableOpacity>
      </View>

      {/* Sub-Tabs */}
      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'members' && styles.tabBtnActive]}
          onPress={() => setTab('members')}
        >
          <Text style={[styles.tabText, tab === 'members' && styles.tabTextActive]}>
            Members ({members.length}) & Invites ({pendingInvites.length})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'activity' && styles.tabBtnActive]}
          onPress={() => setTab('activity')}
        >
          <Text style={[styles.tabText, tab === 'activity' && styles.tabTextActive]}>
            Activity History ({activity.length})
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={colors.primaryGreen} style={{ marginTop: 30 }} />
      ) : tab === 'members' ? (
        <>
          {/* Pending Invitations */}
          {pendingInvites.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>PENDING INVITATIONS</Text>
              {pendingInvites.map((inv) => (
                <View key={inv.id} style={styles.card}>
                  <View style={styles.memberTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.memberName}>{inv.name}</Text>
                      <Text style={styles.memberMeta}>
                        {inv.relationship} • {inv.email || inv.phone}
                      </Text>
                    </View>
                    <View style={styles.codeBadge}>
                      <Text style={styles.codeLabel}>CODE</Text>
                      <Text style={styles.codeVal}>{inv.inviteCode}</Text>
                    </View>
                  </View>
                  <Text style={styles.linkPreview} numberOfLines={2}>
                    Invite Link: {buildInviteLink(inv)}
                  </Text>
                  <View style={styles.actionRow}>
                    <TouchableOpacity style={styles.shareBtn} onPress={() => handleShareInvite(inv)}>
                      <Text style={styles.shareBtnText}>Share Code & Link</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.revokeBtn} onPress={() => handleRevokePending(inv.id)}>
                      <Text style={styles.revokeBtnText}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* Registered Family Members */}
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>REGISTERED FAMILY MEMBERS</Text>
            {members.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyTitle}>No Family Members Added Yet</Text>
                <Text style={styles.emptySub}>
                  Tap "+ Invite Family" above to share access with your spouse, children, or trusted relatives using their own account.
                </Text>
              </View>
            ) : (
              members.map((m) => (
                <View key={m.accessId} style={styles.card}>
                  <View style={styles.memberTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.memberName}>{m.name}</Text>
                      <Text style={styles.memberMeta}>{m.email || m.phone}</Text>
                    </View>
                    <View style={styles.relBadge}>
                      <Text style={styles.relBadgeText}>{m.relationship}</Text>
                    </View>
                  </View>

                  <View style={styles.permChips}>
                    {PERMISSION_OPTIONS.filter((p) => m.permissions?.[p.key]).map((p) => (
                      <View key={p.key} style={styles.permChip}>
                        <Text style={styles.permChipText}>{p.label}</Text>
                      </View>
                    ))}
                  </View>

                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.editBtn}
                      onPress={() => {
                        setEditingMember(m);
                        setEditPerms({ ...DEFAULT_PERMS, ...(m.permissions || {}) });
                        setEditRel(m.relationship || 'Family');
                      }}
                    >
                      <Text style={styles.editBtnText}>Edit Permissions</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.revokeBtn} onPress={() => handleRemoveMember(m)}>
                      <Text style={styles.revokeBtnText}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </View>
        </>
      ) : (
        /* Activity Audit History */
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>VEHICLE ACTION AUDIT LOG</Text>
          {activity.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text style={styles.emptyTitle}>No Activity Recorded Yet</Text>
              <Text style={styles.emptySub}>ARM, DISARM, Siren, and Family actions will appear here with timestamps.</Text>
            </View>
          ) : (
            activity.map((item) => (
              <View key={item.id} style={styles.logItem}>
                <View style={styles.logTop}>
                  <Text style={styles.logAction}>{item.action}</Text>
                  <Text style={styles.logTime}>{new Date(item.timestamp).toLocaleString()}</Text>
                </View>
                <Text style={styles.logActor}>
                  {item.actorName} ({item.actorRelationship || item.actorRole}) • {item.plate}
                </Text>
                {Boolean(item.details) && <Text style={styles.logDetails}>{item.details}</Text>}
              </View>
            ))
          )}
        </View>
      )}

      {/* Invite Family Modal */}
      <Modal visible={showInviteModal} transparent animationType="slide" onRequestClose={() => setShowInviteModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Invite Family Member</Text>
              <TouchableOpacity onPress={() => setShowInviteModal(false)}>
                <Text style={styles.closeX}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
              {createdInvite ? (
                <View style={styles.inviteSuccessBox}>
                  <Text style={styles.inviteSuccessTitle}>Invitation Created!</Text>
                  <Text style={styles.inviteSuccessSub}>
                    Share this 6-digit code with {createdInvite.name} ({createdInvite.email || createdInvite.phone}).
                  </Text>
                  <View style={styles.bigCodeBox}>
                    <Text style={styles.bigCode}>{createdInvite.inviteCode}</Text>
                  </View>
                  <View style={styles.linkBox}>
                    <Text style={styles.linkBoxLabel}>DIRECT APP INVITATION LINK</Text>
                    <Text style={styles.linkBoxUrl} selectable>{buildInviteLink(createdInvite)}</Text>
                  </View>
                  <TouchableOpacity style={styles.primaryBtn} onPress={() => handleShareInvite(createdInvite)}>
                    <Text style={styles.primaryBtnText}>Share Code & Invite Link</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.secondaryBtn, { marginTop: 8 }]}
                    onPress={() => {
                      setCreatedInvite(null);
                      setShowInviteModal(false);
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>Done</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  <Text style={styles.inputLabel}>MEMBER NAME *</Text>
                  <TextInput
                    style={styles.input}
                    value={inviteName}
                    onChangeText={setInviteName}
                    placeholder="e.g. Priya"
                    placeholderTextColor={colors.textMuted}
                  />

                  <Text style={styles.inputLabel}>EMAIL OR PHONE NUMBER *</Text>
                  <TextInput
                    style={styles.input}
                    value={inviteContact}
                    onChangeText={setInviteContact}
                    placeholder="email@example.com or +91 9876543210"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                  />

                  <Text style={styles.inputLabel}>RELATIONSHIP</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {RELATIONSHIPS.map((rel) => (
                        <TouchableOpacity
                          key={rel}
                          style={[styles.relChip, inviteRel === rel && styles.relChipActive]}
                          onPress={() => setInviteRel(rel)}
                        >
                          <Text style={[styles.relChipText, inviteRel === rel && styles.relChipTextActive]}>{rel}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </ScrollView>

                  <Text style={styles.inputLabel}>ASSIGN ACCESS PERMISSIONS</Text>
                  {PERMISSION_OPTIONS.map((opt) => (
                    <View key={opt.key} style={styles.permSwitchRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.permSwitchLabel}>{opt.label}</Text>
                        <Text style={styles.permSwitchDesc}>{opt.desc}</Text>
                      </View>
                      <Switch
                        value={Boolean(invitePerms[opt.key])}
                        onValueChange={(val) => setInvitePerms((p) => ({ ...p, [opt.key]: val }))}
                        trackColor={{ false: '#D1D5DB', true: colors.primaryGreen }}
                        thumbColor="#FFFFFF"
                      />
                    </View>
                  ))}

                  <TouchableOpacity
                    style={[styles.primaryBtn, { marginTop: 14 }, submittingInvite && { opacity: 0.7 }]}
                    onPress={handleSendInvite}
                    disabled={submittingInvite}
                  >
                    {submittingInvite ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.primaryBtnText}>Generate Invite & Save Access</Text>
                    )}
                  </TouchableOpacity>
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Edit Family Member Permissions Modal */}
      <Modal visible={Boolean(editingMember)} transparent animationType="slide" onRequestClose={() => setEditingMember(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Permissions: {editingMember?.name}</Text>
              <TouchableOpacity onPress={() => setEditingMember(null)}>
                <Text style={styles.closeX}>✕</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 420 }}>
              <Text style={styles.inputLabel}>RELATIONSHIP</Text>
              <TextInput
                style={styles.input}
                value={editRel}
                onChangeText={setEditRel}
                placeholder="Relationship"
              />
              {PERMISSION_OPTIONS.map((opt) => (
                <View key={opt.key} style={styles.permSwitchRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.permSwitchLabel}>{opt.label}</Text>
                    <Text style={styles.permSwitchDesc}>{opt.desc}</Text>
                  </View>
                  <Switch
                    value={Boolean(editPerms[opt.key])}
                    onValueChange={(val) => setEditPerms((p) => ({ ...p, [opt.key]: val }))}
                    trackColor={{ false: '#D1D5DB', true: colors.primaryGreen }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              ))}
              <TouchableOpacity
                style={[styles.primaryBtn, { marginTop: 14 }, savingEdit && { opacity: 0.7 }]}
                onPress={handleSaveEdit}
                disabled={savingEdit}
              >
                {savingEdit ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryBtnText}>Save Permission Changes</Text>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgApp },
  container: {
    padding: 16,
    paddingTop: Platform.OS === 'web' ? 20 : 44,
    paddingBottom: 120,
    gap: 14,
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  backPill: { backgroundColor: colors.bgInput, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, borderWidth: 1, borderColor: colors.border },
  backPillText: { fontSize: 12, fontWeight: '800', color: colors.primaryGreenBright },
  headerTitle: { fontSize: 12, fontWeight: '900', color: colors.textPrimary, letterSpacing: 1 },
  vehicleBanner: {
    backgroundColor: colors.bgCard,
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    ...shadows.card,
  },
  vehPlate: { fontSize: 16, fontWeight: '900', color: colors.textPrimary },
  vehSub: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  inviteCta: { backgroundColor: colors.primaryGreen, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, ...shadows.glowGreen },
  inviteCtaText: { color: '#03120B', fontSize: 12, fontWeight: '900' },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabBtn: { flex: 1, backgroundColor: colors.bgCard, paddingVertical: 10, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  tabBtnActive: { backgroundColor: colors.primaryGreenLight, borderColor: colors.primaryGreenBright },
  tabText: { fontSize: 11, fontWeight: '800', color: colors.textSecondary },
  tabTextActive: { color: colors.primaryGreenBright },
  section: { gap: 10 },
  sectionLabel: { fontSize: 10, fontWeight: '900', color: colors.textMuted, letterSpacing: 1 },
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: 16,
    padding: 16,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  memberTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  memberName: { fontSize: 15, fontWeight: '800', color: colors.textPrimary },
  memberMeta: { fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  relBadge: { backgroundColor: colors.amberLight, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, borderWidth: 1, borderColor: colors.amberBorder },
  relBadgeText: { fontSize: 11, fontWeight: '800', color: colors.amber },
  codeBadge: { backgroundColor: colors.primaryGreenLight, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: colors.borderStrong },
  codeLabel: { fontSize: 8, fontWeight: '900', color: colors.primaryGreenBright },
  codeVal: { fontSize: 14, fontWeight: '900', color: colors.primaryGreenBright, letterSpacing: 2 },
  permChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  permChip: { backgroundColor: colors.primaryGreenLight, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  permChipText: { fontSize: 10, fontWeight: '700', color: colors.primaryGreenBright },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  editBtn: { flex: 1, backgroundColor: colors.bgInput, paddingVertical: 10, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  editBtnText: { fontSize: 12, fontWeight: '800', color: colors.textPrimary },
  shareBtn: { flex: 1, backgroundColor: colors.primaryGreenLight, paddingVertical: 10, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: colors.borderStrong },
  shareBtnText: { fontSize: 12, fontWeight: '800', color: colors.primaryGreenBright },
  revokeBtn: { backgroundColor: colors.crimsonLight, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, alignItems: 'center', borderWidth: 1, borderColor: colors.crimsonBorder },
  revokeBtnText: { fontSize: 12, fontWeight: '800', color: colors.crimson },
  emptyBox: { backgroundColor: colors.bgCard, borderRadius: 16, padding: 20, alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.border },
  emptyTitle: { fontSize: 14, fontWeight: '800', color: colors.textPrimary },
  emptySub: { fontSize: 12, color: colors.textSecondary, textAlign: 'center', lineHeight: 18 },
  logItem: { backgroundColor: colors.bgCard, borderRadius: 14, padding: 14, gap: 4, borderWidth: 1, borderColor: colors.border },
  logTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  logAction: { fontSize: 12, fontWeight: '900', color: colors.primaryGreenBright },
  logTime: { fontSize: 10, color: colors.textMuted },
  logActor: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  logDetails: { fontSize: 11, color: colors.textSecondary },
  lockedScreen: { flex: 1, backgroundColor: colors.bgApp, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  lockedTitle: { fontSize: 18, fontWeight: '900', color: colors.textPrimary },
  lockedSub: { fontSize: 13, color: colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  backBtn: { backgroundColor: colors.primaryGreen, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12 },
  backBtnText: { color: '#03120B', fontWeight: '900' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: colors.bgCardElevated, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '88%', borderTopWidth: 1, borderColor: colors.borderStrong },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  modalTitle: { fontSize: 16, fontWeight: '900', color: colors.textPrimary },
  closeX: { fontSize: 18, fontWeight: '800', color: colors.textSecondary, padding: 4 },
  inputLabel: { fontSize: 10, fontWeight: '800', color: colors.textMuted, marginBottom: 6, letterSpacing: 0.7 },
  input: { backgroundColor: colors.bgInput, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, color: colors.textPrimary, marginBottom: 12 },
  relChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 16, backgroundColor: colors.bgInput, borderWidth: 1, borderColor: colors.border },
  relChipActive: { backgroundColor: colors.primaryGreen, borderColor: colors.primaryGreenBright },
  relChipText: { fontSize: 12, fontWeight: '700', color: colors.textSecondary },
  relChipTextActive: { color: '#03120B', fontWeight: '900' },
  permSwitchRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  permSwitchLabel: { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  permSwitchDesc: { fontSize: 11, color: colors.textSecondary },
  primaryBtn: { backgroundColor: colors.primaryGreen, borderRadius: 12, paddingVertical: 14, alignItems: 'center', ...shadows.glowGreen },
  primaryBtnText: { color: '#03120B', fontSize: 14, fontWeight: '900' },
  secondaryBtn: { backgroundColor: colors.bgInput, borderRadius: 12, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  secondaryBtnText: { color: colors.textPrimary, fontSize: 13, fontWeight: '700' },
  inviteSuccessBox: { gap: 10, paddingVertical: 10 },
  inviteSuccessTitle: { fontSize: 18, fontWeight: '900', color: colors.primaryGreenBright, textAlign: 'center' },
  inviteSuccessSub: { fontSize: 12, color: colors.textSecondary, textAlign: 'center' },
  bigCodeBox: { backgroundColor: colors.primaryGreenLight, borderRadius: 16, paddingVertical: 18, alignItems: 'center', marginVertical: 6, borderWidth: 1, borderColor: colors.borderStrong },
  bigCode: { fontSize: 32, fontWeight: '900', color: colors.primaryGreenBright, letterSpacing: 6 },
  linkBox: { backgroundColor: colors.bgInput, borderRadius: 12, padding: 12, borderWidth: 1, borderColor: colors.border, gap: 4 },
  linkBoxLabel: { fontSize: 9, fontWeight: '900', color: colors.textMuted, letterSpacing: 0.8 },
  linkBoxUrl: { fontSize: 11, color: colors.primaryGreenBright, fontWeight: '700' },
  linkPreview: { fontSize: 11, color: colors.primaryGreenBright, fontWeight: '600', backgroundColor: colors.bgInput, padding: 8, borderRadius: 8 },
});
