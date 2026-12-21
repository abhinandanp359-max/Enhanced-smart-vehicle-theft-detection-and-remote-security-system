// hooks/useSocketClient.js
import { useState, useEffect, useRef } from 'react';
import io from 'socket.io-client';
import { getBackendUrl } from '../utils/api';
import { getStoredTokenSync, getActiveVehicleIdSync } from '../utils/authStorage';

let sharedSocket = null;
let currentSocketKey = null;
let isConnected = false;
const connectionSubscribers = new Set();

function notifySubscribers(status) {
  isConnected = status;
  connectionSubscribers.forEach((fn) => {
    try {
      fn(status);
    } catch (e) {}
  });
}

function getOrInitSocket(forceReconnect = false) {
  const targetUrl = getBackendUrl();
  const token = getStoredTokenSync() || '';
  const vehicleId = getActiveVehicleIdSync() || '';
  const socketKey = `${targetUrl}|${token.slice(-16)}|${vehicleId}`;

  if (forceReconnect || !sharedSocket || currentSocketKey !== socketKey) {
    if (sharedSocket) {
      try {
        sharedSocket.disconnect();
      } catch (e) {}
    }

    currentSocketKey = socketKey;
    sharedSocket = io(targetUrl, {
      auth: token ? { token, vehicleId } : undefined,
      transports: ['websocket', 'polling'],
      rememberUpgrade: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      timeout: 10000,
      autoConnect: true,
    });

    sharedSocket.on('connect', () => {
      notifySubscribers(true);
    });

    sharedSocket.on('disconnect', () => {
      notifySubscribers(false);
    });

    sharedSocket.on('connect_error', () => {
      notifySubscribers(false);
    });
  }

  return sharedSocket;
}

export function reconnectSocketWithAuth() {
  return getOrInitSocket(true);
}

export function useSocketClient(authKey = '') {
  const socket = getOrInitSocket(false);
  const [connected, setConnected] = useState(Boolean(socket?.connected || isConnected));
  const socketRef = useRef(socket);

  useEffect(() => {
    const s = getOrInitSocket(false);
    socketRef.current = s;

    const currentStatus = Boolean(s?.connected);
    setConnected(currentStatus);
    if (currentStatus !== isConnected) {
      notifySubscribers(currentStatus);
    }

    const handler = (status) => {
      setConnected(status);
    };

    connectionSubscribers.add(handler);
    return () => {
      connectionSubscribers.delete(handler);
    };
  }, [authKey]);

  return {
    socket: sharedSocket,
    connected,
  };
}
