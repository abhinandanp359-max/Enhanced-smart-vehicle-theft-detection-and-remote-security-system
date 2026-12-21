// app/evidence.jsx
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { colors } from '../utils/theme';
import VectorIcon from '../components/VectorIcon';
import IncidentItemCard from '../components/IncidentItemCard';
import EvidenceViewerModal from '../components/EvidenceViewerModal';
import PermissionRestrictedCard from '../components/PermissionRestrictedCard';
import { useVehicleSecurity } from '../hooks/useVehicleSecurity';
import { getIncidents, acknowledgeIncident } from '../utils/api';

export default function EvidenceVaultScreen() {
  const router = useRouter();
  const { isOwner, permissions, activeVehicleId } = useVehicleSecurity();
  const [incidents, setIncidents] = useState([]);
  const [filter, setFilter] = useState('all'); // 'all' | 'unreviewed' | 'resolved'
  const [refreshing, setRefreshing] = useState(false);
  const [selectedIncident, setSelectedIncident] = useState(null);

  const canViewAlerts = isOwner || permissions?.securityAlerts !== false;

  const fetchIncidents = async () => {
    if (!canViewAlerts) {
      setIncidents([]);
      return;
    }
    const list = await getIncidents();
    setIncidents(list);
  };

  useEffect(() => {
    fetchIncidents();
  }, [activeVehicleId, canViewAlerts]);

  if (!canViewAlerts) {
    return <PermissionRestrictedCard featureName="Security Alerts & Evidence" />;
  }

  const onRefresh = async () => {
    setRefreshing(true);
    await fetchIncidents();
    setRefreshing(false);
  };

  const handleAcknowledge = async (id) => {
    try {
      await acknowledgeIncident(id);
      fetchIncidents();
    } catch (e) { }
  };

  const filteredList = incidents.filter((item) => {
    if (filter === 'unreviewed') return !item.acknowledged;
    if (filter === 'resolved') return Boolean(item.acknowledged);
    return true;
  });

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.statusSafe} />}
    >
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          activeOpacity={0.8}
        >
          <Text style={styles.backBtnText}>‹ Dashboard</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>CRITICAL EVIDENCE VAULT</Text>
        <View style={styles.headerSpacer} />
      </View>

      {/* Filter Tabs */}
      <View style={styles.filterRow}>
        <TouchableOpacity
          style={[styles.filterBtn, filter === 'all' && styles.filterBtnActive]}
          onPress={() => setFilter('all')}
          activeOpacity={0.8}
        >
          <Text style={[styles.filterText, filter === 'all' && styles.filterTextActive]}>
            All ({incidents.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.filterBtn, filter === 'unreviewed' && styles.filterBtnActive]}
          onPress={() => setFilter('unreviewed')}
          activeOpacity={0.8}
        >
          <Text style={[styles.filterText, filter === 'unreviewed' && styles.filterTextActive]}>
            Unreviewed ({incidents.filter(i => !i.acknowledged).length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.filterBtn, filter === 'resolved' && styles.filterBtnActive]}
          onPress={() => setFilter('resolved')}
          activeOpacity={0.8}
        >
          <Text style={[styles.filterText, filter === 'resolved' && styles.filterTextActive]}>
            Resolved ({incidents.filter(i => i.acknowledged).length})
          </Text>
        </TouchableOpacity>
      </View>

      {/* Incidents List */}
      {filteredList.length === 0 ? (
        <View style={styles.emptyCard}>
          <VectorIcon name="shield" size={40} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>No Evidence Records</Text>
          <Text style={styles.emptySub}>
            {filter === 'unreviewed'
              ? 'All intrusion events have been reviewed and acknowledged.'
              : 'No theft detections have been logged by the AI Vision Engine.'}
          </Text>
        </View>
      ) : (
        filteredList.map((item) => (
          <IncidentItemCard
            key={item._id || item.timestamp}
            incident={item}
            onSelect={setSelectedIncident}
            onAcknowledge={handleAcknowledge}
          />
        ))
      )}

      {/* Full Evidence Modal */}
      <EvidenceViewerModal
        incident={selectedIncident}
        visible={Boolean(selectedIncident)}
        onClose={() => setSelectedIncident(null)}
      />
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
    marginBottom: 4,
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
  filterRow: {
    flexDirection: 'row',
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
    gap: 6,
  },
  filterBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 10,
  },
  filterBtnActive: {
    backgroundColor: colors.primaryGreenLight,
    borderColor: colors.statusSafeBorder,
    borderWidth: 1,
  },
  filterText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
  },
  filterTextActive: {
    color: colors.greenText,
    fontWeight: '800',
  },
  emptyCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 18,
    padding: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    gap: 10,
    marginTop: 20,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  emptySub: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 280,
  },
});
