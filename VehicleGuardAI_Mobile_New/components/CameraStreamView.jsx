// components/CameraStreamView.jsx
import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity, ActivityIndicator, Alert, Platform } from 'react-native';
import { useIsFocused } from 'expo-router';
import { colors } from '../utils/theme';
import VectorIcon from './VectorIcon';
import { captureEvidenceSnapshot, getCameraStatus, getLatestCameraUrl, getStreamUrl } from '../utils/api';
import { useSocketClient } from '../hooks/useSocketClient';
import { EVENTS } from '../utils/socketEvents';

// Isolated zero-flicker frame renderer for native Android/iOS
const LiveFrameView = React.memo(function LiveFrameView({ frameUri, style, resizeMode }) {
  if (!frameUri) return null;
  return (
    <Image
      source={{ uri: frameUri }}
      style={style}
      resizeMode={resizeMode}
      fadeDuration={0}
      progressiveRenderingEnabled={false}
    />
  );
});

const LiveHudClock = React.memo(function LiveHudClock({ style }) {
  const [timeStr, setTimeStr] = useState(() => new Date().toLocaleTimeString());
  useEffect(() => {
    const id = setInterval(() => setTimeStr(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(id);
  }, []);
  return <Text style={style}>{timeStr}</Text>;
});

export default function CameraStreamView({
  cameraConnected = false,
  fps = 0,
  isPreview = false,
  isFullScreen = false,
  onPress,
  onBack,
}) {
  const isFocused = useIsFocused();
  const { socket, connected: socketConnected } = useSocketClient();
  const [liveFrameBase64, setLiveFrameBase64] = useState(null);
  const [streamStatus, setStreamStatus] = useState('standby'); // 'live' | 'standby' | 'reconnecting'
  const [capturing, setCapturing] = useState(false);
  const [lastCaptureMsg, setLastCaptureMsg] = useState('');
  const [fitMode, setFitMode] = useState('contain');

  const lastFrameTimeRef = useRef(0);
  const watchdogTimerRef = useRef(null);

  // Real-Time Camera Stream Handler (only active when screen/tab is focused)
  useEffect(() => {
    if (!socket || !isFocused) {
      return;
    }

    const onFrame = (data) => {
      if (data?.image_base64) {
        const now = Date.now();
        // Pace frame renders (~28 FPS max) without dropping live 20 FPS stream
        if (now - lastFrameTimeRef.current < 30) {
          return;
        }
        lastFrameTimeRef.current = now;

        setLiveFrameBase64(`data:image/jpeg;base64,${data.image_base64}`);
        setStreamStatus('live');

        // Watchdog: If no frame arrives for 3.5s, cleanly transition to standby
        if (watchdogTimerRef.current) clearTimeout(watchdogTimerRef.current);
        watchdogTimerRef.current = setTimeout(() => {
          setLiveFrameBase64(null);
          setStreamStatus('standby');
        }, 3500);
      }
    };

    const onConnect = () => {
      socket.emit('request_camera_frame');
    };

    socket.on(EVENTS.CAMERA_FRAME, onFrame);
    socket.on('connect', onConnect);

    // Request active frame on mount / focus
    if (socket.connected) {
      socket.emit('request_camera_frame');
    }

    return () => {
      socket.off(EVENTS.CAMERA_FRAME, onFrame);
      socket.off('connect', onConnect);
      if (watchdogTimerRef.current) clearTimeout(watchdogTimerRef.current);
    };
  }, [socket, isFocused]);

  // Resilient Fallback Polling (only when focused and WebSocket silent > 2.0s)
  useEffect(() => {
    if (!isFocused) return;
    let active = true;

    const pollOnce = async () => {
      if (Date.now() - lastFrameTimeRef.current < 2000) {
        return;
      }
      try {
        const camStatus = await getCameraStatus();
        if (camStatus?.connected && active) {
          const freshUrl = getLatestCameraUrl();
          setLiveFrameBase64(freshUrl);
          setStreamStatus('live');
        } else if (active && Date.now() - lastFrameTimeRef.current >= 3500) {
          setStreamStatus('standby');
        }
      } catch (e) {}
    };

    pollOnce();
    const interval = setInterval(pollOnce, 450);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [isFocused]);

  const handleReconnect = () => {
    setStreamStatus('reconnecting');
    if (socket) {
      socket.emit('request_camera_frame');
    }
    setTimeout(() => {
      if (!liveFrameBase64) {
        setStreamStatus('standby');
      }
    }, 2000);
  };

  const handleCapture = async () => {
    try {
      setCapturing(true);
      await captureEvidenceSnapshot();
      setLastCaptureMsg('Snapshot recorded in evidence vault');
      setTimeout(() => setLastCaptureMsg(''), 4000);
    } catch (err) {
      Alert.alert('Capture Warning', err.message || 'Camera is currently in standby mode.');
    } finally {
      setCapturing(false);
    }
  };

  const isLive = Boolean(liveFrameBase64) && streamStatus === 'live';

  // 1. Dashboard Mini Preview Mode
  if (isPreview) {
    return (
      <TouchableOpacity
        style={styles.previewContainer}
        onPress={onPress}
        activeOpacity={0.85}
      >
        {isLive ? (
          Platform.OS === 'web' ? (
            <img
              src={getStreamUrl()}
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              alt="Live Cabin CCTV"
            />
          ) : (
            <LiveFrameView
              frameUri={liveFrameBase64}
              style={styles.previewImage}
              resizeMode="cover"
            />
          )
        ) : (
          <View style={styles.standbyOverlay}>
            <VectorIcon name="camera" size={28} color={colors.textMuted} />
            <Text style={styles.standbyText}>Camera Stream in Standby</Text>
            <Text style={styles.standbySub}>Tap to open CCTV • Start AI Engine for live feed</Text>
          </View>
        )}

        <View style={styles.previewStatusRow}>
          <View style={[styles.statusIndicator, isLive ? styles.indicatorOnline : styles.indicatorStandby]}>
            <View style={[styles.statusDot, { backgroundColor: isLive ? colors.statusSafe : colors.statusWarning }]} />
            <Text style={styles.indicatorText}>
              {isLive ? `LIVE • ${fps || 15} FPS` : 'STANDBY'}
            </Text>
          </View>
          <View style={styles.expandTag}>
            <Text style={styles.expandTagText}>VIEW CCTV ›</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  }

  // 2. Immersive Full-Screen CCTV Monitor Mode (Edge-to-Edge)
  if (isFullScreen) {
    return (
      <View style={styles.fullScreenContainer}>
        {/* Fullscreen Video Stream */}
        <View style={styles.fullScreenVideoWrapper}>
          {isLive ? (
            Platform.OS === 'web' ? (
              <img
                src={getStreamUrl()}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: fitMode,
                  backgroundColor: '#000000',
                }}
                alt="Live Cabin CCTV Fullscreen"
              />
            ) : (
              <LiveFrameView
                frameUri={liveFrameBase64}
                style={styles.fullScreenImage}
                resizeMode={fitMode}
              />
            )
          ) : (
            <View style={styles.fullScreenStandby}>
              <View style={styles.standbyReticle}>
                <VectorIcon name="camera" size={52} color="#64748B" />
              </View>
              <Text style={styles.fullScreenStandbyTitle}>
                {streamStatus === 'reconnecting' ? 'Reconnecting Camera Stream...' : 'Cabin Camera in Standby'}
              </Text>
              <Text style={styles.fullScreenStandbySub}>
                {socketConnected
                  ? 'Vehicle gateway active. Waiting for AI Surveillance Engine live feed.'
                  : 'Connecting to VehicleGuard AI Gateway...'}
              </Text>
              <TouchableOpacity style={styles.fullScreenReconnectBtn} onPress={handleReconnect} activeOpacity={0.8}>
                <VectorIcon name="refresh" size={14} color="#10B981" />
                <Text style={styles.fullScreenReconnectText}>Reconnect Camera Stream</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Floating Top HUD Bar */}
        <View style={styles.floatingTopBar}>
          {Boolean(onBack) && (
            <TouchableOpacity style={styles.floatingBackBtn} onPress={onBack} activeOpacity={0.8}>
              <VectorIcon name="chevron-left" size={18} color="#FFFFFF" />
              <Text style={styles.floatingBackText}>Dashboard</Text>
            </TouchableOpacity>
          )}

          <View style={[styles.floatingLiveBadge, isLive ? styles.badgeLive : styles.badgeStandby]}>
            <View style={[styles.floatingDot, { backgroundColor: isLive ? '#10B981' : '#F59E0B' }]} />
            <Text style={styles.floatingLiveText}>
              {isLive ? `LIVE CCTV • ${fps || 15} FPS` : 'STANDBY'}
            </Text>
          </View>

          <TouchableOpacity
            style={styles.floatingFitBtn}
            onPress={() => setFitMode(f => f === 'contain' ? 'cover' : 'contain')}
            activeOpacity={0.8}
          >
            <Text style={styles.floatingFitText}>{fitMode === 'cover' ? 'FIT' : 'FILL'}</Text>
          </TouchableOpacity>
        </View>

        {/* Floating Bottom HUD Overlay */}
        <View style={styles.floatingBottomBar}>
          <View style={styles.bottomMetaCol}>
            <View style={styles.hudMetaTag}>
              <Text style={styles.hudMetaTitle}>CABIN SENSOR 01</Text>
              <Text style={styles.hudMetaSub}>DRIVER SEAT OPTICAL STREAM</Text>
            </View>
            <LiveHudClock style={styles.hudTimestamp} />
          </View>

          <TouchableOpacity
            style={[styles.floatingCaptureBtn, (!isLive || capturing) && styles.btnDisabled]}
            onPress={handleCapture}
            disabled={capturing || !isLive}
            activeOpacity={0.85}
          >
            {capturing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <VectorIcon name="camera" size={16} color="#FFFFFF" />
                <Text style={styles.floatingCaptureText}>SNAPSHOT</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {/* Snapshot Feedback Toast */}
        {Boolean(lastCaptureMsg) && (
          <View style={styles.floatingToast}>
            <Text style={styles.floatingToastText}>✓ {lastCaptureMsg}</Text>
          </View>
        )}
      </View>
    );
  }

  // 3. Card Live CCTV Mode
  return (
    <View style={styles.fullContainer}>
      <View style={styles.videoBox}>
        {isLive ? (
          Platform.OS === 'web' ? (
            <img
              src={getStreamUrl()}
              style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              alt="Live Cabin CCTV"
            />
          ) : (
            <LiveFrameView
              frameUri={liveFrameBase64}
              style={styles.fullImage}
              resizeMode="contain"
            />
          )
        ) : (
          <View style={styles.disconnectedPlaceholder}>
            <VectorIcon name="camera" size={44} color={colors.textMuted} />
            <Text style={styles.disconnectedTitle}>
              {streamStatus === 'reconnecting' ? 'Reconnecting Camera Stream...' : 'Cabin Camera in Standby'}
            </Text>
            <Text style={styles.disconnectedSub}>
              {socketConnected
                ? 'Gateway connected. Waiting for active live frames from the AI surveillance engine (python -m ai_engine.main).'
                : 'Vehicle gateway offline. Reconnecting to gateway server...'}
            </Text>
            <TouchableOpacity style={styles.reconnectBtn} onPress={handleReconnect} activeOpacity={0.8}>
              <VectorIcon name="refresh" size={13} color={colors.primaryGreen} />
              <Text style={styles.reconnectBtnText}>Reconnect Stream</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Live HUD Watermark (shown only when live) */}
        {isLive && (
          <View style={styles.cctvWatermark}>
            <Text style={styles.watermarkText}>CAM_01 • CABIN FRONT • LIVE</Text>
            <LiveHudClock style={styles.watermarkTimestamp} />
          </View>
        )}
      </View>

      {/* Camera Status & Controls */}
      <View style={styles.controlsCard}>
        <View style={styles.statusRow}>
          <View style={styles.statusGroup}>
            <View style={[styles.statusDotLg, { backgroundColor: isLive ? colors.statusSafe : colors.statusWarning }]} />
            <View>
              <Text style={styles.statusTitle}>
                {isLive ? 'CABIN SENSOR ONLINE' : 'SENSOR STANDBY'}
              </Text>
              <Text style={styles.statusSub}>
                {isLive ? `Active stream at ${fps || 15} FPS (Direct Stream Pipe)` : 'Waiting for AI Engine live capture'}
              </Text>
            </View>
          </View>
        </View>

        {Boolean(lastCaptureMsg) && (
          <View style={styles.feedbackBanner}>
            <Text style={styles.feedbackText}>{lastCaptureMsg}</Text>
          </View>
        )}

        <TouchableOpacity
          style={styles.captureBtn}
          onPress={handleCapture}
          disabled={capturing || !isLive}
          activeOpacity={0.8}
        >
          {capturing ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <VectorIcon name="camera" size={18} color="#FFFFFF" />
              <Text style={styles.captureBtnText}>CAPTURE MANUAL SNAPSHOT</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  previewContainer: {
    height: 124,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewImage: {
    ...StyleSheet.absoluteFillObject,
  },
  standbyOverlay: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 20,
  },
  standbyText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#94A3B8',
    marginTop: 4,
  },
  standbySub: {
    fontSize: 10,
    color: '#64748B',
    textAlign: 'center',
  },
  previewStatusRow: {
    position: 'absolute',
    bottom: 8,
    left: 10,
    right: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  indicatorOnline: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderColor: '#E5E7EB',
  },
  indicatorStandby: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  indicatorText: {
    fontSize: 9,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: 0.6,
  },
  expandTag: {
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  expandTagText: {
    fontSize: 9,
    fontWeight: '800',
    color: colors.primaryGreen,
    letterSpacing: 0.8,
  },
  fullContainer: {
    gap: 14,
  },
  videoBox: {
    height: 250,
    backgroundColor: '#0F172A',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullImage: {
    width: '100%',
    height: '100%',
  },
  disconnectedPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  disconnectedTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#E2E8F0',
    marginTop: 4,
  },
  disconnectedSub: {
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 16,
    maxWidth: 320,
  },
  reconnectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    marginTop: 6,
  },
  reconnectBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryGreen,
  },
  cctvWatermark: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  watermarkText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#00E676',
    letterSpacing: 0.8,
    fontFamily: 'monospace',
  },
  watermarkTimestamp: {
    fontSize: 10,
    fontWeight: '700',
    color: '#FFFFFF',
    fontFamily: 'monospace',
  },
  controlsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  statusRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  statusDotLg: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  statusTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textPrimary,
    letterSpacing: 0.5,
  },
  statusSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  feedbackBanner: {
    backgroundColor: colors.primaryGreenLight,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(19, 111, 72, 0.2)',
  },
  feedbackText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryGreen,
    textAlign: 'center',
  },
  captureBtn: {
    backgroundColor: colors.primaryGreen,
    borderRadius: 12,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: colors.primaryGreen,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
  },
  captureBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  // Fullscreen Immersive CCTV Styles
  fullScreenContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    position: 'relative',
  },
  fullScreenVideoWrapper: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullScreenImage: {
    width: '100%',
    height: '100%',
  },
  fullScreenStandby: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    gap: 12,
  },
  standbyReticle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  fullScreenStandbyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#F1F5F9',
    marginTop: 6,
  },
  fullScreenStandbySub: {
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    maxWidth: 320,
    lineHeight: 18,
  },
  fullScreenReconnectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.4)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    marginTop: 10,
  },
  fullScreenReconnectText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#10B981',
  },
  floatingTopBar: {
    position: 'absolute',
    top: Platform.OS === 'web' ? 20 : 50,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 30,
  },
  floatingBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  floatingBackText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  floatingLiveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
  },
  badgeLive: {
    backgroundColor: 'rgba(6, 78, 59, 0.85)',
    borderColor: 'rgba(16, 185, 129, 0.4)',
  },
  badgeStandby: {
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  floatingDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  floatingLiveText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.8,
  },
  floatingFitBtn: {
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  floatingFitText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#10B981',
    letterSpacing: 0.8,
  },
  floatingBottomBar: {
    position: 'absolute',
    bottom: Platform.OS === 'web' ? 24 : 40,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    zIndex: 30,
  },
  bottomMetaCol: {
    gap: 2,
  },
  hudMetaTag: {
    gap: 1,
  },
  hudMetaTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F1F5F9',
    letterSpacing: 0.8,
  },
  hudMetaSub: {
    fontSize: 9,
    fontWeight: '600',
    color: '#94A3B8',
    letterSpacing: 0.5,
  },
  hudTimestamp: {
    fontSize: 10,
    fontWeight: '700',
    color: '#10B981',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    marginTop: 2,
  },
  floatingCaptureBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#10B981',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    shadowColor: '#10B981',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  floatingCaptureText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  btnDisabled: {
    opacity: 0.5,
  },
  floatingToast: {
    position: 'absolute',
    bottom: Platform.OS === 'web' ? 95 : 115,
    alignSelf: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.95)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    zIndex: 40,
  },
  floatingToastText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
