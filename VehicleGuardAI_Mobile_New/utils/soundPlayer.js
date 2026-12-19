// utils/soundPlayer.js
import { Platform, Vibration } from 'react-native';

let audioContext = null;
let soundOscillator = null;
let isAlarmSounding = false;
let soundInterval = null;

export const playHighPriorityAlarmSound = async () => {
  if (isAlarmSounding) return;
  isAlarmSounding = true;

  // 1. High-priority device vibration pattern
  try {
    if (Platform.OS !== 'web') {
      Vibration.vibrate([0, 600, 200, 600, 200, 600], true);
    }
  } catch (e) {}

  // 2. Synthesize dual-tone emergency police/security siren audio
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        audioContext = new AudioCtx();
        let highFreq = true;

        const beep = () => {
          if (!isAlarmSounding || !audioContext) return;
          const osc = audioContext.createOscillator();
          const gain = audioContext.createGain();

          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(highFreq ? 960 : 750, audioContext.currentTime);
          highFreq = !highFreq;

          gain.gain.setValueAtTime(0.3, audioContext.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.35);

          osc.connect(gain);
          gain.connect(audioContext.destination);

          osc.start();
          osc.stop(audioContext.currentTime + 0.35);
        };

        beep();
        soundInterval = setInterval(beep, 400);
      }
    } catch (e) {
      console.warn('[AlarmSound] Web Audio initialization warning:', e);
    }
  }
};

export const stopAlarmSound = () => {
  isAlarmSounding = false;

  try {
    Vibration.cancel();
  } catch (e) {}

  if (soundInterval) {
    clearInterval(soundInterval);
    soundInterval = null;
  }

  if (audioContext) {
    try {
      audioContext.close();
    } catch (e) {}
    audioContext = null;
  }
};
