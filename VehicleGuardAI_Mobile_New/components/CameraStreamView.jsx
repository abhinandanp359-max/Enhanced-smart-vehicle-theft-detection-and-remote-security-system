// components/CameraStreamView.jsx
import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity, ActivityIndicator, Alert, Platform } from 'react-native';
import { useIsFocused } from 'expo-router';
import { colors, shadows } from '../utils/theme';
import VectorIcon from './VectorIcon';
import { captureEvidenceSnapshot, getBackendUrl, getCameraStatus, getLatestCameraUrl, getStreamUrl } from '../utils/api';
import { useSocketClient } from '../hooks/useSocketClient';
import { EVENTS } from '../utils/socketEvents';

let NativeWebView = null;
try {
  NativeWebView = require('react-native-webview').WebView;
} catch (e) {
  NativeWebView = null;
}

// Native hardware-accelerated MJPEG renderer (WebView) with direct-Image fallback — zero blinking
const LiveFrameView = React.memo(function LiveFrameView({
  streamUrl,
  baseUrl,
  frameUri,
  style,
  resizeMode,
  onFramePainted,
}) {
  if (Platform.OS !== 'web' && NativeWebView && streamUrl) {
    const objectFit = resizeMode === 'cover' ? 'cover' : 'contain';
    const html = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"/><style>*{margin:0;padding:0;box-sizing:border-box}html,body{width:100%;height:100%;background:#040B07;overflow:hidden;display:flex;align-items:center;justify-content:center}img{width:100%;height:100%;object-fit:${objectFit};display:block;background:#040B07}</style></head><body><img src="${streamUrl}"/></body></html>`;
    return (
      <View style={[style, { overflow: 'hidden', backgroundColor: '#040B07' }]} pointerEvents="none">
        <NativeWebView
          originWhitelist={['*']}
          source={{ html, baseUrl: baseUrl || undefined }}
          style={{ flex: 1, backgroundColor: '#040B07' }}
          scrollEnabled={false}
          bounces={false}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          javaScriptEnabled={true}
          mixedContentMode="always"
          cacheEnabled={false}
          androidLayerType="hardware"
        />
      </View>
    );
  }

  if (!frameUri) return null;
  return (
    <Image
      source={{ uri: frameUri }}
      style={style}
      resizeMode={resizeMode}
      fadeDuration={0}
      progressiveRenderingEnabled={false}
      onLoadEnd={onFramePainted}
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
  onEnterFullScreen,
  securityMode,
  onModeChange,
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
  const isPaintingRef = useRef(false);
  const latestPendingUriRef = useRef(null);
  const paintTimeoutRef = useRef(null);

  const [streamSeed, setStreamSeed] = useState(0);
  const streamStatusRef = useRef('standby');
  streamStatusRef.current = streamStatus;
  const usingNativeMjpeg = Platform.OS !== 'web' && Boolean(NativeWebView);
  const activeStreamUrl = React.useMemo(() => {
    const base = getStreamUrl();
    const sep = base.includes('?') ? '&' : '?';
    return `${base}${sep}v=${streamSeed}`;
  }, [streamSeed, socketConnected, streamStatus]);

  const showFrameNow = React.useCallback((uri) => {
    if (!uri) return;
    if (Platform.OS === 'web' || usingNativeMjpeg) {
      if (streamStatusRef.current !== 'live') {
        setStreamStatus('live');
      }
      return;
    }

    if (isPaintingRef.current) {
      latestPendingUriRef.current = uri;
      return;
    }

    isPaintingRef.current = true;
    if (paintTimeoutRef.current) clearTimeout(paintTimeoutRef.current);
    paintTimeoutRef.current = setTimeout(() => {
      isPaintingRef.current = false;
      if (latestPendingUriRef.current) {
        const next = latestPendingUriRef.current;
        latestPendingUriRef.current = null;
        showFrameNow(next);
      }
    }, 140);

    setLiveFrameBase64(uri);
    setStreamStatus('live');
  }, [usingNativeMjpeg]);

  const handleFramePainted = React.useCallback(() => {
    if (paintTimeoutRef.current) clearTimeout(paintTimeoutRef.current);
    isPaintingRef.current = false;
    if (latestPendingUriRef.current) {
      const next = latestPendingUriRef.current;
      latestPendingUriRef.current = null;
      showFrameNow(next);
    }
  }, [showFrameNow]);

  // Real-Time Camera Stream Handler (only active when screen/tab is focused)
  useEffect(() => {
    if (!socket || !isFocused) {
      return;
    }

    const onFrame = (data) => {
      if (data?.image_base64) {
        const now = Date.now();
        if (!usingNativeMjpeg && now - lastFrameTimeRef.current < 40) {
          return;
        }
        lastFrameTimeRef.current = now;

        showFrameNow(`data:image/jpeg;base64,${data.image_base64}`);

        // Watchdog: If no frame arrives for 4.0s, cleanly transition to standby
        if (watchdogTimerRef.current) clearTimeout(watchdogTimerRef.current);
        watchdogTimerRef.current = setTimeout(() => {
          setLiveFrameBase64(null);
          latestPendingUriRef.current = null;
          isPaintingRef.current = false;
          setStreamStatus('standby');
        }, 4000);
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
      if (paintTimeoutRef.current) clearTimeout(paintTimeoutRef.current);
    };
  }, [socket, isFocused, showFrameNow]);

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
          showFrameNow(freshUrl);
        } else if (active && Date.now() - lastFrameTimeRef.current >= 4000) {
          setStreamStatus('standby');
        }
      } catch (e) { }
    };

    pollOnce();
    const interval = setInterval(pollOnce, 650);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [isFocused, showFrameNow]);

  const handleReconnect = () => {
    setStreamStatus('reconnecting');
    setStreamSeed((s) => s + 1);
    isPaintingRef.current = false;
    latestPendingUriRef.current = null;
    if (socket) {
      socket.emit('request_camera_frame');
    }
    setTimeout(() => {
      if (streamStatusRef.current === 'reconnecting') {
        setStreamStatus('standby');
      }
    }, 2500);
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

  const isLive = streamStatus === 'live' && (usingNativeMjpeg || Platform.OS === 'web' || Boolean(liveFrameBase64));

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
              streamUrl={activeStreamUrl}
              baseUrl={getBackendUrl()}
              frameUri={liveFrameBase64}
              style={styles.previewImage}
              resizeMode="cover"
              onFramePainted={handleFramePainted}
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
                streamUrl={activeStreamUrl}
                baseUrl={getBackendUrl()}
                frameUri={liveFrameBase64}
                style={styles.fullScreenImage}
                resizeMode={fitMode}
                onFramePainted={handleFramePainted}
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
              streamUrl={activeStreamUrl}
              baseUrl={getBackendUrl()}
              frameUri={liveFrameBase64}
              style={styles.fullImage}
              resizeMode="contain"
              onFramePainted={handleFramePainted}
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
            <Text style={styles.watermarkText}>● LIVE • CABIN FRONT</Text>
            <LiveHudClock style={styles.watermarkTimestamp} />
          </View>
        )}

        {Boolean(onEnterFullScreen) && (
          <TouchableOpacity
            style={styles.videoExpandBtn}
            onPress={onEnterFullScreen}
            activeOpacity={0.85}
          >
            <Text style={styles.videoExpandText}>[ ⛶ ]</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* 3 Quick Action Tiles matching Camera Monitoring UI */}
      <View style={styles.camActionGrid}>
        <TouchableOpacity style={styles.camActionTile} onPress={handleReconnect} activeOpacity={0.82}>
          <VectorIcon name="refresh" size={20} color={colors.textPrimary} />
          <Text style={styles.camActionText}>Reconnect</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.camActionTile}
          onPress={() => onEnterFullScreen && onEnterFullScreen()}
          activeOpacity={0.82}
        >
          <VectorIcon name="camera" size={20} color={colors.primaryGreenBright} />
          <Text style={styles.camActionText}>Fullscreen</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.camActionTile, (!isLive || capturing) && { opacity: 0.5 }]}
          onPress={handleCapture}
          disabled={capturing || !isLive}
          activeOpacity={0.82}
        >
          {capturing ? (
            <ActivityIndicator size="small" color={colors.primaryGreenBright} />
          ) : (
            <VectorIcon name="camera" size={20} color={colors.textPrimary} />
          )}
          <Text style={styles.camActionText}>Capture</Text>
        </TouchableOpacity>
      </View>

      {Boolean(lastCaptureMsg) && (
        <View style={styles.feedbackBanner}>
          <Text style={styles.feedbackText}>✓ {lastCaptureMsg}</Text>
        </View>
      )}

      {/* Camera Stream Status Bar Card */}
      <View style={styles.controlsCard}>
        <View style={styles.statusRow}>
          <View style={styles.statusGroup}>
            <View style={[styles.statusDotLg, { backgroundColor: isLive ? colors.statusSafe : colors.statusWarning }]} />
            <View>
              <Text style={styles.statusTitle}>Camera Stream Status</Text>
              <Text style={styles.statusSub}>
                {isLive ? `Streaming at 720p • ${fps || 15} FPS` : 'Standby • Start AI Engine for live feed'}
              </Text>
            </View>
          </View>
          <View style={styles.signalBarsRow}>
            {[10, 14, 18, 22, 26].map((h, idx) => (
              <View
                key={h}
                style={[
                  styles.signalBar,
                  { height: h, backgroundColor: isLive || idx < 2 ? colors.primaryGreenBright : '#1F3A2B' },
                ]}
              />
            ))}
          </View>
        </View>
      </View>

      {/* Surveillance Protection Banner */}
      <View style={styles.surveillanceBanner}>
        <View style={styles.surveillanceIcon}>
          <VectorIcon name="shield" size={20} color={colors.primaryGreenBright} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.surveillanceTitle}>
            {isLive ? 'Your vehicle is under surveillance' : 'Cabin camera monitoring ready'}
          </Text>
          <Text style={styles.surveillanceSub}>
            {isLive ? 'Live monitoring active • AI theft defense armed' : 'Tap Reconnect or start AI Engine'}
          </Text>
        </View>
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
    backgroundColor: '#040B07',
    borderWidth: 1,
    borderColor: colors.borderStrong,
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
    color: colors.textPrimary,
    marginTop: 4,
  },
  standbySub: {
    fontSize: 10,
    color: colors.textMuted,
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
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  indicatorOnline: {
    backgroundColor: 'rgba(11, 26, 18, 0.92)',
    borderColor: colors.borderStrong,
  },
  indicatorStandby: {
    backgroundColor: 'rgba(11, 26, 18, 0.9)',
    borderColor: colors.border,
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
    backgroundColor: 'rgba(11, 26, 18, 0.92)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  expandTagText: {
    fontSize: 9,
    fontWeight: '800',
    color: colors.primaryGreenBright,
    letterSpacing: 0.8,
  },
  fullContainer: {
    gap: 14,
  },
  videoBox: {
    height: 250,
    backgroundColor: '#040B07',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderStrong,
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
    color: colors.textPrimary,
    marginTop: 4,
  },
  disconnectedSub: {
    fontSize: 11,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 16,
    maxWidth: 320,
  },
  reconnectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primaryGreenLight,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    marginTop: 6,
  },
  reconnectBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primaryGreenBright,
  },
  cctvWatermark: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(4, 11, 7, 0.78)',
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  watermarkText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#2DF895',
    letterSpacing: 0.8,
    fontFamily: 'monospace',
  },
  watermarkTimestamp: {
    fontSize: 10,
    fontWeight: '700',
    color: '#F9FAFB',
    fontFamily: 'monospace',
  },
  controlsCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    gap: 14,
    ...shadows.card,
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
    borderColor: colors.borderStrong,
  },
  feedbackText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryGreenBright,
    textAlign: 'center',
  },
  videoExpandBtn: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    backgroundColor: 'rgba(4, 11, 7, 0.85)',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  videoExpandText: {
    color: colors.primaryGreenBright,
    fontSize: 11,
    fontWeight: '900',
  },
  camActionGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  camActionTile: {
    flex: 1,
    backgroundColor: colors.bgCard,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card,
  },
  camActionText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  signalBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
  },
  signalBar: {
    width: 5,
    borderRadius: 2.5,
  },
  surveillanceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#071A11',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    ...shadows.glowGreen,
  },
  surveillanceIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.primaryGreenLight,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  surveillanceTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: colors.primaryGreenBright,
  },
  surveillanceSub: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  captureBtn: {
    backgroundColor: colors.primaryGreen,
    borderRadius: 12,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...shadows.glowGreen,
  },
  captureBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#03120B',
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
    backgroundColor: 'rgba(11, 26, 18, 0.88)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  floatingBackText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#F9FAFB',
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
    backgroundColor: 'rgba(11, 26, 18, 0.9)',
    borderColor: colors.primaryGreenBright,
  },
  badgeStandby: {
    backgroundColor: 'rgba(11, 26, 18, 0.85)',
    borderColor: colors.border,
  },
  floatingDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  floatingLiveText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F9FAFB',
    letterSpacing: 0.8,
  },
  floatingFitBtn: {
    backgroundColor: 'rgba(11, 26, 18, 0.88)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  floatingFitText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#2DF895',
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
    backgroundColor: 'rgba(6, 17, 11, 0.92)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.borderStrong,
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
    color: '#2DF895',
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
    ...shadows.glowGreen,
  },
  floatingCaptureText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#03120B',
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
