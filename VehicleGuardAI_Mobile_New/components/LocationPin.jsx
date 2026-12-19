// components/LocationPin.jsx
import React from 'react';
import { View, Image, StyleSheet } from 'react-native';

const PIN_ASPECT = 565 / 647; // Exact aspect ratio of cropped target pin

/**
 * 3D High-Fidelity Neon-Emerald Location Pin & Ground Radar Target Rings
 * Uses the exact reference asset uploaded by the user with emerald pin, circular cutout,
 * and dual concentric ground radar target rings with ambient shadow.
 */
export default function LocationPin({ size = 'md', alarm = false, style }) {
  const pinSource = alarm
    ? require('../assets/location_pin_target_alert.png')
    : require('../assets/location_pin_target.png');

  const heights = {
    xs: 26,
    sm: 36,
    md: 52,
    lg: 72,
    xl: 96,
  };

  const h = heights[size] || (typeof size === 'number' ? size : 52);
  const w = Math.round(h * PIN_ASPECT);

  return (
    <View style={[styles.container, { width: w, height: h }, style]} pointerEvents="none">
      <Image
        source={pinSource}
        style={{ width: w, height: h }}
        resizeMode="contain"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
