// components/PermissionRestrictedCard.jsx
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useRouter } from 'expo-router';
import { colors, shadows } from '../utils/theme';

export default function PermissionRestrictedCard({ featureName = 'This feature' }) {
  const router = useRouter();
  return (
    <View style={styles.screen}>
      <View style={styles.card}>
        <Text style={styles.badge}>ACCESS RESTRICTED</Text>
        <Text style={styles.title}>{featureName} Not Enabled</Text>
        <Text style={styles.sub}>
          The vehicle owner has not enabled "{featureName}" permission for your family member account. Ask the owner to update your permissions in Family Access Management.
        </Text>
        <TouchableOpacity style={styles.btn} onPress={() => router.replace('/')} activeOpacity={0.85}>
          <Text style={styles.btnText}>Return to Dashboard</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bgApp,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: 20,
    padding: 22,
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    gap: 10,
    ...shadows.card,
  },
  badge: {
    fontSize: 10,
    fontWeight: '900',
    color: colors.amber,
    backgroundColor: colors.amberLight,
    borderWidth: 1,
    borderColor: colors.amberBorder,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    letterSpacing: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.textPrimary,
    textAlign: 'center',
  },
  sub: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  btn: {
    marginTop: 6,
    backgroundColor: colors.primaryGreen,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    ...shadows.glowGreen,
  },
  btnText: {
    color: '#03120B',
    fontSize: 13,
    fontWeight: '900',
  },
});
