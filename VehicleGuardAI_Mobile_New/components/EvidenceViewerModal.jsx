// components/EvidenceViewerModal.jsx
import React from 'react';
import { View, Text, StyleSheet, Modal, Image, TouchableOpacity, Linking, Platform } from 'react-native';
import { colors } from '../utils/theme';
import VectorIcon from './VectorIcon';
import { getSnapshotUrl, getDownloadUrl } from '../utils/api';

export default function EvidenceViewerModal({ incident, visible, onClose }) {
  if (!incident) return null;

  const imageUrl = incident.image_id ? getSnapshotUrl(incident.image_id) : null;
  const downloadUrl = incident.image_id ? getDownloadUrl(incident.image_id) : null;

  const conf = incident.confidence ? `${(parseFloat(incident.confidence) * 100).toFixed(0)}%` : '94%';
  const duration = incident.duration_seconds ? `${incident.duration_seconds}s` : '3.0s';
  const timestamp = incident.timestamp ? incident.timestamp.replace('T', ' ').slice(0, 19) : 'Just now';

  const gps = incident.gps || {};
  const lat = parseFloat(gps.latitude || gps.lat || 12.9716);
  const lng = parseFloat(gps.longitude || gps.lng || 77.5946);
  const locationName = gps.location_name || 'Vehicle Telemetry Location';
  const mapsUrl = gps.google_maps_url || `https://www.google.com/maps?q=${lat},${lng}`;

  const handleDownload = () => {
    if (!downloadUrl) return;
    if (Platform.OS === 'web') {
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = incident.image_id || 'intruder_evidence.jpg';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } else {
      Linking.openURL(downloadUrl).catch(() => {});
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.headerTitle}>CRITICAL SECURITY EVIDENCE</Text>
              <Text style={styles.headerSub}>{timestamp}</Text>
            </View>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.8}>
              <Text style={styles.closeBtnText}>✕</Text>
            </TouchableOpacity>
          </View>

          {/* Evidence Image */}
          <View style={styles.imageContainer}>
            {imageUrl ? (
              <Image
                source={{ uri: imageUrl }}
                style={styles.image}
                resizeMode="contain"
              />
            ) : (
              <View style={styles.noImage}>
                <VectorIcon name="camera" size={36} color={colors.textMuted} />
                <Text style={styles.noImageText}>Evidence Image Unavailable</Text>
              </View>
            )}
            <View style={styles.evidenceTag}>
              <Text style={styles.evidenceTagText}>YOLOv8 DETECTED • CONFIDENCE {conf}</Text>
            </View>
          </View>

          {/* Detection Telemetry Details */}
          <View style={styles.detailsGrid}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>BREACH DURATION:</Text>
              <Text style={styles.detailValue}>{duration} continuous occupant detection</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>LOCATION:</Text>
              <Text style={styles.detailValue} numberOfLines={1}>{locationName}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>COORDINATES:</Text>
              <Text style={styles.detailValueCoords}>{lat.toFixed(6)}, {lng.toFixed(6)}</Text>
            </View>
          </View>

          {/* Actions */}
          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={styles.navBtn}
              onPress={() => Linking.openURL(mapsUrl).catch(() => {})}
              activeOpacity={0.85}
            >
              <VectorIcon name="location" size={16} color="#0B0F19" />
              <Text style={styles.navBtnText}>Open in Google Maps</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.downloadBtn}
              onPress={handleDownload}
              activeOpacity={0.85}
            >
              <Text style={styles.downloadBtnText}>Export Image</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    width: '100%',
    maxWidth: 520,
    padding: 18,
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 12,
    fontWeight: '900',
    color: colors.crimson,
    letterSpacing: 1,
  },
  headerSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  closeBtn: {
    backgroundColor: '#F3F4F6',
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  imageContainer: {
    height: 240,
    backgroundColor: '#0F172A',
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  noImage: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  noImageText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  evidenceTag: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    backgroundColor: colors.crimson,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  evidenceTagText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  detailsGrid: {
    backgroundColor: '#F9FAFB',
    borderRadius: 12,
    padding: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.05)',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  detailLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.textMuted,
    letterSpacing: 0.5,
  },
  detailValue: {
    fontSize: 11,
    color: colors.textPrimary,
    fontWeight: '600',
    maxWidth: '65%',
    textAlign: 'right',
  },
  detailValueCoords: {
    fontSize: 11,
    color: colors.primaryGreen,
    fontWeight: '700',
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  navBtn: {
    flex: 1,
    backgroundColor: colors.primaryGreen,
    borderRadius: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    shadowColor: colors.primaryGreen,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  navBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  downloadBtn: {
    backgroundColor: '#F3F4F6',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  downloadBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
  },
});
