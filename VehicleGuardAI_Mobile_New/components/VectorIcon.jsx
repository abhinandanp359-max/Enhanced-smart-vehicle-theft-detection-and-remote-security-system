// components/VectorIcon.jsx
import React from 'react';
import { View, StyleSheet, Text } from 'react-native';

/**
 * Geometric Vector Icon Component
 * Provides clean, crisp, scalable vector icons without emoji dependency
 */
export default function VectorIcon({ name, size = 20, color = '#F9FAFB', style }) {
  const s = size;

  switch (name) {
    case 'shield':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View
            style={{
              width: s * 0.8,
              height: s * 0.9,
              borderColor: color,
              borderWidth: 2,
              borderTopLeftRadius: s * 0.4,
              borderTopRightRadius: s * 0.4,
              borderBottomLeftRadius: s * 0.45,
              borderBottomRightRadius: s * 0.45,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: s * 0.25,
                height: s * 0.45,
                borderColor: color,
                borderBottomWidth: 2,
                borderRightWidth: 2,
                transform: [{ rotate: '45deg' }, { translateY: -1 }],
              }}
            />
          </View>
        </View>
      );

    case 'map-pin':
    case 'location':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View style={{ width: s * 0.72, height: s * 0.94, alignItems: 'center', justifyContent: 'flex-start' }}>
            <View
              style={{
                width: s * 0.72,
                height: s * 0.72,
                borderRadius: (s * 0.72) / 2,
                backgroundColor: color,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  width: s * 0.28,
                  height: s * 0.28,
                  borderRadius: (s * 0.28) / 2,
                  backgroundColor: '#FFFFFF',
                }}
              />
            </View>
            <View
              style={{
                width: 0,
                height: 0,
                borderTopWidth: s * 0.32,
                borderLeftWidth: s * 0.22,
                borderRightWidth: s * 0.22,
                borderTopColor: color,
                borderLeftColor: 'transparent',
                borderRightColor: 'transparent',
                marginTop: -1,
              }}
            />
          </View>
        </View>
      );

    case 'crosshair':
    case 'locate-fixed':
    case 'gps':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View
            style={{
              width: s * 0.75,
              height: s * 0.75,
              borderRadius: (s * 0.75) / 2,
              borderWidth: 2,
              borderColor: color,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: s * 0.24,
                height: s * 0.24,
                borderRadius: (s * 0.24) / 2,
                backgroundColor: color,
              }}
            />
          </View>
          <View style={{ position: 'absolute', top: s * 0.04, width: 2, height: s * 0.18, backgroundColor: color }} />
          <View style={{ position: 'absolute', bottom: s * 0.04, width: 2, height: s * 0.18, backgroundColor: color }} />
          <View style={{ position: 'absolute', left: s * 0.04, height: 2, width: s * 0.18, backgroundColor: color }} />
          <View style={{ position: 'absolute', right: s * 0.04, height: 2, width: s * 0.18, backgroundColor: color }} />
        </View>
      );

    case 'camera':
    case 'videocam':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View
            style={{
              width: s * 0.85,
              height: s * 0.62,
              borderColor: color,
              borderWidth: 2,
              borderRadius: 4,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: s * 0.3,
                height: s * 0.3,
                borderRadius: (s * 0.3) / 2,
                borderColor: color,
                borderWidth: 1.5,
              }}
            />
          </View>
          <View
            style={{
              position: 'absolute',
              top: s * 0.12,
              left: s * 0.3,
              width: s * 0.2,
              height: s * 0.1,
              backgroundColor: color,
              borderTopLeftRadius: 2,
              borderTopRightRadius: 2,
            }}
          />
        </View>
      );

    case 'siren':
    case 'bell':
    case 'alarm':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          {/* Siren Dome */}
          <View
            style={{
              width: s * 0.65,
              height: s * 0.65,
              borderColor: color,
              borderWidth: 2,
              borderTopLeftRadius: s * 0.35,
              borderTopRightRadius: s * 0.35,
              borderBottomWidth: 0,
            }}
          />
          {/* Base */}
          <View
            style={{
              width: s * 0.85,
              height: s * 0.18,
              backgroundColor: color,
              borderRadius: 2,
            }}
          />
          {/* Strobe Beam */}
          <View
            style={{
              position: 'absolute',
              top: s * 0.25,
              width: s * 0.18,
              height: s * 0.18,
              borderRadius: s * 0.09,
              backgroundColor: color,
            }}
          />
        </View>
      );

    case 'car':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          {/* Car Cabin Roof */}
          <View
            style={{
              width: s * 0.55,
              height: s * 0.3,
              borderColor: color,
              borderWidth: 1.5,
              borderTopLeftRadius: 5,
              borderTopRightRadius: 5,
              borderBottomWidth: 0,
            }}
          />
          {/* Car Body */}
          <View
            style={{
              width: s * 0.9,
              height: s * 0.35,
              backgroundColor: color,
              borderRadius: 3,
            }}
          />
          {/* Wheels */}
          <View style={{ flexDirection: 'row', width: s * 0.75, justifyContent: 'space-between', marginTop: -2 }}>
            <View style={{ width: s * 0.2, height: s * 0.2, borderRadius: s * 0.1, backgroundColor: '#040B07', borderWidth: 1.5, borderColor: color }} />
            <View style={{ width: s * 0.2, height: s * 0.2, borderRadius: s * 0.1, backgroundColor: '#040B07', borderWidth: 1.5, borderColor: color }} />
          </View>
        </View>
      );

    case 'lock':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View
            style={{
              width: s * 0.45,
              height: s * 0.38,
              borderColor: color,
              borderWidth: 2,
              borderTopLeftRadius: s * 0.25,
              borderTopRightRadius: s * 0.25,
              borderBottomWidth: 0,
            }}
          />
          <View
            style={{
              width: s * 0.7,
              height: s * 0.45,
              backgroundColor: color,
              borderRadius: 3,
            }}
          />
        </View>
      );

    case 'unlock':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View
            style={{
              width: s * 0.45,
              height: s * 0.38,
              borderColor: color,
              borderWidth: 2,
              borderTopLeftRadius: s * 0.25,
              borderTopRightRadius: s * 0.25,
              borderBottomWidth: 0,
              marginLeft: -s * 0.2,
            }}
          />
          <View
            style={{
              width: s * 0.7,
              height: s * 0.45,
              backgroundColor: color,
              borderRadius: 3,
            }}
          />
        </View>
      );

    case 'settings':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View
            style={{
              width: s * 0.7,
              height: s * 0.7,
              borderColor: color,
              borderWidth: 2.5,
              borderRadius: s * 0.35,
              borderStyle: 'dashed',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View style={{ width: s * 0.25, height: s * 0.25, borderRadius: s * 0.125, backgroundColor: color }} />
          </View>
        </View>
      );

    case 'warning':
    case 'alert':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <Text style={{ fontSize: s * 0.85, fontWeight: '900', color }}>▲</Text>
        </View>
      );

    case 'refresh':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View
            style={{
              width: s * 0.7,
              height: s * 0.7,
              borderColor: color,
              borderWidth: 2,
              borderRadius: s * 0.35,
              borderRightColor: 'transparent',
            }}
          />
        </View>
      );

    case 'chevron-right':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View
            style={{
              width: s * 0.35,
              height: s * 0.35,
              borderRightWidth: 2,
              borderTopWidth: 2,
              borderColor: color,
              transform: [{ rotate: '45deg' }, { translateX: -1 }],
            }}
          />
        </View>
      );

    case 'chevron-left':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View
            style={{
              width: s * 0.35,
              height: s * 0.35,
              borderLeftWidth: 2,
              borderBottomWidth: 2,
              borderColor: color,
              transform: [{ rotate: '45deg' }, { translateX: 1 }],
            }}
          />
        </View>
      );

    case 'user':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View style={{ width: s * 0.34, height: s * 0.34, borderRadius: s * 0.17, borderWidth: 1.8, borderColor: color, marginBottom: 2 }} />
          <View style={{ width: s * 0.62, height: s * 0.28, borderTopLeftRadius: s * 0.31, borderTopRightRadius: s * 0.31, borderWidth: 1.8, borderColor: color, borderBottomWidth: 0 }} />
        </View>
      );

    case 'mail':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View style={{ width: s * 0.82, height: s * 0.58, borderRadius: 3, borderWidth: 1.7, borderColor: color, alignItems: 'center', justifyContent: 'flex-start', overflow: 'hidden' }}>
            <View style={{ width: s * 0.58, height: s * 0.58, borderRightWidth: 1.7, borderBottomWidth: 1.7, borderColor: color, transform: [{ rotate: '45deg' }, { translateY: -s * 0.28 }] }} />
          </View>
        </View>
      );

    case 'eye':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View style={{ width: s * 0.82, height: s * 0.48, borderRadius: s * 0.24, borderWidth: 1.7, borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: s * 0.24, height: s * 0.24, borderRadius: s * 0.12, backgroundColor: color }} />
          </View>
        </View>
      );

    case 'eye-off':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View style={{ width: s * 0.82, height: s * 0.48, borderRadius: s * 0.24, borderWidth: 1.7, borderColor: color, alignItems: 'center', justifyContent: 'center', opacity: 0.7 }}>
            <View style={{ width: s * 0.22, height: s * 0.22, borderRadius: s * 0.11, borderWidth: 1.5, borderColor: color }} />
          </View>
          <View style={{ position: 'absolute', width: s * 0.86, height: 1.8, backgroundColor: color, transform: [{ rotate: '-35deg' }] }} />
        </View>
      );

    case 'arrow-right':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View style={{ width: s * 0.52, height: 2, backgroundColor: color }} />
          <View style={{ position: 'absolute', right: s * 0.2, width: s * 0.3, height: s * 0.3, borderRightWidth: 2, borderTopWidth: 2, borderColor: color, transform: [{ rotate: '45deg' }] }} />
        </View>
      );

    case 'users':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}>
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: s * 0.24, height: s * 0.24, borderRadius: s * 0.12, backgroundColor: color, marginBottom: 1.5 }} />
              <View style={{ width: s * 0.36, height: s * 0.22, borderTopLeftRadius: s * 0.18, borderTopRightRadius: s * 0.18, backgroundColor: color }} />
            </View>
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: s * 0.2, height: s * 0.2, borderRadius: s * 0.1, backgroundColor: color, opacity: 0.7, marginBottom: 1.5 }} />
              <View style={{ width: s * 0.3, height: s * 0.18, borderTopLeftRadius: s * 0.15, borderTopRightRadius: s * 0.15, backgroundColor: color, opacity: 0.7 }} />
            </View>
          </View>
        </View>
      );

    case 'pulse':
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View style={{ width: s * 0.5, height: s * 0.5, borderRadius: s * 0.25, backgroundColor: color }} />
        </View>
      );

    default:
      return (
        <View style={[{ width: s, height: s, alignItems: 'center', justifyContent: 'center' }, style]}>
          <View style={{ width: s * 0.4, height: s * 0.4, borderRadius: s * 0.2, backgroundColor: color }} />
        </View>
      );
  }
}
