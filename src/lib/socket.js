import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

let socket;

export function getSocket() {
  if (!socket) socket = io({ path: '/socket.io', autoConnect: true });
  return socket;
}

/**
 * Joins a room while `id` is set and calls `onUpdate` for every "emergency:update".
 * Rooms are re-joined after reconnects (Socket.IO forgets rooms when a connection drops).
 */
export function useEmergencySocket({ joinEvent, leaveEvent, id, enabled = true, onUpdate }) {
  const handlerRef = useRef(onUpdate);
  handlerRef.current = onUpdate;

  useEffect(() => {
    if (!enabled || !id) return undefined;
    const client = getSocket();
    const join = () => client.emit(joinEvent, id);
    const handle = (payload) => handlerRef.current?.(payload);
    if (client.connected) join();
    client.on('connect', join);
    client.on('emergency:update', handle);
    return () => {
      client.emit(leaveEvent, id);
      client.off('connect', join);
      client.off('emergency:update', handle);
    };
  }, [joinEvent, leaveEvent, id, enabled]);
}

/** Live connection state for a small "live updates" indicator. */
export function useSocketConnected() {
  const [connected, setConnected] = useState(() => getSocket().connected);
  useEffect(() => {
    const client = getSocket();
    const on = () => setConnected(true);
    const off = () => setConnected(false);
    client.on('connect', on);
    client.on('disconnect', off);
    setConnected(client.connected);
    return () => {
      client.off('connect', on);
      client.off('disconnect', off);
    };
  }, []);
  return connected;
}
