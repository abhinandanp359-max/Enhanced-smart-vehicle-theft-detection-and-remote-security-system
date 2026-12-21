// components/VehicleSelectorModal.jsx
import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { colors, shadows } from '../utils/theme';
import { registerVehicleInApp } from '../utils/api';

export default function VehicleSelectorModal({
  visible,
  vehicles = [],
  activeVehicleId,
  isOwner,
  onSelect,
  onClose,
  onVehicleAdded,
}) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [plate, setPlate] = useState('');
  const [model, setModel] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleAddVehicle = async () => {
    setError('');
    if (!plate.trim()) {
      setError('Vehicle plate number is required.');
      return;
    }
    try {
      setSaving(true);
      const res = await registerVehicleInApp({
        plate: plate.trim(),
        model: model.trim() || 'Protected Vehicle',
        name: model.trim() || 'Protected Vehicle',
      });
      setPlate('');
      setModel('');
      setShowAddForm(false);
      if (onVehicleAdded) await onVehicleAdded(res.vehicle?.id);
    } catch (err) {
      setError(err.message || 'Could not add vehicle.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>YOUR AUTHORIZED VEHICLES</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 10 }}>
            {vehicles.length === 0 ? (
              <Text style={styles.emptyText}>No vehicles assigned yet.</Text>
            ) : (
              vehicles.map((v) => {
                const selected = v.id === activeVehicleId;
                return (
                  <TouchableOpacity
                    key={v.id}
                    style={[styles.vehItem, selected && styles.vehItemActive]}
                    onPress={() => {
                      onSelect(v.id);
                      onClose();
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.vehPlate}>{v.plate}</Text>
                      <Text style={styles.vehMeta}>
                        {v.name || v.model} • Owner: {v.ownerName || 'Owner'}
                      </Text>
                    </View>
                    <View style={styles.badgeCol}>
                      <View style={[styles.roleBadge, v.accessRole === 'owner' ? styles.roleOwner : styles.roleFamily]}>
                        <Text style={styles.roleText}>
                          {v.accessRole === 'owner' ? 'OWNER' : (v.relationship || 'FAMILY').toUpperCase()}
                        </Text>
                      </View>
                      <Text style={styles.stateText}>{v.securityState || 'ARMED'}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}

            {isOwner && !showAddForm && (
              <TouchableOpacity style={styles.addTrigger} onPress={() => setShowAddForm(true)}>
                <Text style={styles.addTriggerText}>+ Register / Link Another Vehicle</Text>
              </TouchableOpacity>
            )}

            {isOwner && showAddForm && (
              <View style={styles.addBox}>
                <Text style={styles.addTitle}>REGISTER VEHICLE</Text>
                {Boolean(error) && <Text style={styles.errText}>{error}</Text>}
                <TextInput
                  style={styles.input}
                  value={plate}
                  onChangeText={setPlate}
                  placeholder="Plate Number (e.g. KA-19-AB-1234)"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="characters"
                />
                <TextInput
                  style={styles.input}
                  value={model}
                  onChangeText={setModel}
                  placeholder="Vehicle Name / Model"
                  placeholderTextColor={colors.textMuted}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowAddForm(false)}>
                    <Text style={styles.cancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.saveBtn} onPress={handleAddVehicle} disabled={saving}>
                    {saving ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.saveText}>Add Vehicle</Text>}
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: colors.bgCardElevated,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '80%',
    borderTopWidth: 1,
    borderColor: colors.borderStrong,
    ...shadows.card,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.textPrimary,
    letterSpacing: 1,
  },
  closeBtn: {
    padding: 6,
  },
  closeText: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textSecondary,
  },
  emptyText: {
    textAlign: 'center',
    color: colors.textSecondary,
    paddingVertical: 20,
  },
  vehItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  vehItemActive: {
    backgroundColor: colors.primaryGreenLight,
    borderColor: colors.primaryGreenBright,
  },
  vehPlate: {
    fontSize: 16,
    fontWeight: '900',
    color: colors.textPrimary,
  },
  vehMeta: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  badgeCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  roleOwner: {
    backgroundColor: colors.primaryGreen,
  },
  roleFamily: {
    backgroundColor: colors.amber,
  },
  roleText: {
    color: '#03120B',
    fontSize: 9,
    fontWeight: '900',
  },
  stateText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.textSecondary,
  },
  addTrigger: {
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primaryGreenBright,
    alignItems: 'center',
    marginTop: 4,
  },
  addTriggerText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primaryGreenBright,
  },
  addBox: {
    backgroundColor: colors.bgInput,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  addTitle: {
    fontSize: 11,
    fontWeight: '900',
    color: colors.primaryGreenBright,
  },
  errText: {
    fontSize: 12,
    color: colors.crimson,
    fontWeight: '700',
  },
  input: {
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: colors.textPrimary,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  cancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  saveBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: colors.primaryGreen,
    alignItems: 'center',
  },
  saveText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#03120B',
  },
});
