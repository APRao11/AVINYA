import { parsePositiveInt } from './lib/errors.js';

function extractId(payload) {
  if (payload && typeof payload === 'object') {
    return parsePositiveInt(payload.id ?? payload.emergencyId ?? payload.responderId);
  }
  return parsePositiveInt(payload);
}

/**
 * Wires Socket.IO room membership and returns the emitter used by services.
 * `onEmit(emergencyId, reason, responderIds, extra)` lets other channels (Web Push) follow the same events.
 */
export function createRealtime(io, { onEmit } = {}) {
  if (io) {
    io.on('connection', (socket) => {
      const roomHandler = (prefix, action) => (payload) => {
        const id = extractId(payload);
        if (!id) return;
        if (action === 'join') socket.join(`${prefix}:${id}`);
        else socket.leave(`${prefix}:${id}`);
      };
      socket.on('joinEmergency', roomHandler('emergency', 'join'));
      socket.on('leaveEmergency', roomHandler('emergency', 'leave'));
      socket.on('joinResponder', roomHandler('responder', 'join'));
      socket.on('leaveResponder', roomHandler('responder', 'leave'));
    });
  }

  return {
    /**
     * Sends "emergency:update" to the emergency room and to the given responder rooms only.
     * Socket.IO de-duplicates sockets that are in more than one of the target rooms.
     */
    emitEmergencyUpdate(emergencyId, reason, responderIds = [], extra = {}) {
      if (io) {
        const rooms = [
          `emergency:${emergencyId}`,
          ...[...new Set(responderIds)].filter(Boolean).map((responderId) => `responder:${responderId}`),
        ];
        io.to(rooms).emit('emergency:update', { emergencyId, reason, ...extra });
      }
      try {
        onEmit?.(emergencyId, reason, responderIds, extra);
      } catch (error) {
        console.error('[realtime] onEmit failed:', error);
      }
    },
  };
}
