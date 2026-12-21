// components/IncidentItemCard.jsx
import React from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity, Linking, Platform } from 'react-native';
import { colors } from '../utils/theme';
import VectorIcon from './VectorIcon';
import { getSnapshotUrl } from '../utils/api';

export default function IncidentItemCard({ incident, onSelect, onAcknowledge }) {
  if (!incident) return null;

  const conf = incident.confidence ? `${(parseFloat(incident.confidence) * 100).toFixed(0)}%` : '94%';
  const duration = incident.duration_seconds ? `${incident.duration_seconds}s` : '3.0s';
  const timestamp = incident.timestamp ? incident.timestamp.replace('T', ' ').slice(0, 19) : 'Just now';
  const isAck = Boolean(incident.acknowledged);

  const gps = incident.gps || {};
  const lat = parseFloat(gps.latitude || gps.lat || 12.9716);
  const lng = parseFloat(gps.longitude || gps.lng || 77.5946);
  const locationName = gps.location_name || 'Vehicle Telemetry Location';
  const mapsUrl = gps.google_maps_url || `https://www.google.com/maps?q=${lat},${lng}`;

  const imageUrl = incident.image_base64 || (incident.image_id ? getSnapshotUrl(incident.image_id) : null);

  return (
    <View style={styles.card}>
      <TouchableOpacity
        style={styles.mainTouchable}
        onPress={() => onSelect && onSelect(incident)}
        activeOpacity={0.8}
      >
        {/* Snapshot Thumbnail */}
        <View style={styles.thumbWrapper}>
          {imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.thumbnail}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.noImage}>
              <VectorIcon name="camera" size={20} color={colors.textMuted} />
            </View>
          )}
          <View style={styles.threatPill}>
            <Text style={styles.threatPillText}>INTRUDER</Text>
          </View>
        </View>

        {/* Incident Summary */}
        <View style={styles.details}>
          <View style={styles.topRow}>
            <Text style={styles.timeText}>{timestamp}</Text>
            <View style={[styles.ackBadge, isAck ? styles.ackYes : styles.ackNo]}>
              <Text style={[styles.ackText, isAck ? styles.ackTextYes : styles.ackTextNo]}>
                {isAck ? 'RESOLVED' : 'UNREVIEWED'}
              </Text>
            </View>
          </View>

          <Text style={styles.title} numberOfLines={1}>
            Cabin Breach Confirmed
          </Text>

          <View style={styles.metricChipsRow}>
            <View style={styles.chip}>
              <Text style={styles.chipLabel}>CONF:</Text>
              <Text style={styles.chipValue}>{conf}</Text>
            </View>
            <View style={styles.chip}>
              <Text style={styles.chipLabel}>DUR:</Text>
              <Text style={styles.chipValue}>{duration}</Text>
            </View>
          </View>

          <View style={styles.locationRow}>
            <VectorIcon name="map-pin" size={12} color={colors.statusSafe} />
            <Text style={styles.locationText} numberOfLines={1}>
              {locationName}
            </Text>
          </View>
        </View>
      </TouchableOpacity>

      {/* Action Footer */}
      <View style={styles.footerRow}>
        <TouchableOpacity
          style={styles.mapsBtn}
          onPress={() => Linking.openURL(mapsUrl).catch(() => { })}
          activeOpacity={0.8}
        >
          <VectorIcon name="location" size={13} color={colors.statusSafe} />
          <Text style={styles.mapsBtnText}>Open Location</Text>
        </TouchableOpacity>

        {!isAck && onAcknowledge && (
          <TouchableOpacity
            style={styles.ackBtn}
            onPress={() => onAcknowledge(incident._id)}
            activeOpacity={0.8}
          >
            <Text style={styles.ackBtnText}>Mark Resolved</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    overflow: 'hidden',
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  mainTouchable: {
    flexDirection: 'row',
    padding: 12,
    gap: 12,
  },
  thumbWrapper: {
    width: 88,
    height: 88,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: colors.bgInput,
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  noImage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  threatPill: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: colors.crimson,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  threatPillText: {
    fontSize: 8,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  details: {
    flex: 1,
    gap: 4,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  timeText: {
    fontSize: 10,
    color: colors.textMuted,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  ackBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  ackYes: {
    backgroundColor: colors.primaryGreenLight,
  },
  ackNo: {
    backgroundColor: colors.crimsonLight,
  },
  ackText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  ackTextYes: {
    color: colors.greenText,
  },
  ackTextNo: {
    color: colors.crimson,
  },
  title: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  metricChipsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  chip: {
    flexDirection: 'row',
    backgroundColor: colors.bgInput,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 4,
  },
  chipLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: colors.textSecondary,
  },
  chipValue: {
    fontSize: 9,
    fontWeight: '800',
    color: colors.textPrimary,
    fontFamily: Platform.OS === 'web' ? 'monospace' : undefined,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  locationText: {
    fontSize: 10,
    color: colors.textSecondary,
    flex: 1,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    backgroundColor: 'rgba(6, 17, 11, 0.8)',
  },
  mapsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  mapsBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryGreenBright,
  },
  ackBtn: {
    backgroundColor: colors.primaryGreenLight,
    borderWidth: 1,
    borderColor: colors.statusSafeBorder,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
  },
  ackBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textPrimary,
  },
});
