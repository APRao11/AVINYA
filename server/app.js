import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { Server as SocketServer } from 'socket.io';
import { loadConfig } from './config.js';
import { JSON_BODY_LIMIT } from './constants.js';
import { openDatabase } from './db.js';
import { HttpError } from './lib/errors.js';
import { createFileStore } from './lib/files.js';
import { createRealtime } from './realtime.js';
import { aiRoutes } from './routes/ai.js';
import { emergencyRoutes } from './routes/emergencies.js';
import { pushRoutes } from './routes/push.js';
import { responderRoutes } from './routes/responders.js';
import { createAiService } from './services/aiService.js';
import { createCleanupService } from './services/cleanupService.js';
import { createEmergencyService } from './services/emergencyService.js';
import { createPushService } from './services/pushService.js';
import { createRecordService } from './services/recordService.js';
import { createResponderService } from './services/responderService.js';

function errorHandler(config) {
  // eslint-disable-next-line no-unused-vars
  return (error, req, res, _next) => {
    if (res.headersSent) return;
    if (error?.type === 'entity.too.large') {
      res.status(413).json({ error: 'The photo is too large. Please upload a smaller image.', code: 'PAYLOAD_TOO_LARGE' });
      return;
    }
    if (error?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'The request could not be read. Please try again.', code: 'INVALID_JSON' });
      return;
    }
    if (error instanceof HttpError) {
      res.status(error.status).json({ error: error.message, ...(error.code ? { code: error.code } : {}), ...error.extra });
      return;
    }
    console.error(`[api] ${req.method} ${req.originalUrl} failed:`, error);
    res.status(500).json({
      error: 'Something went wrong on our side. Please try again.',
      ...(config.isProduction ? {} : { detail: String(error?.message ?? error) }),
    });
  };
}

export function createApp({ config, emergencies, responders, ai, files, push, records }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');

  app.use((_req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'same-origin');
    next();
  });
  app.use('/api', cors({ origin: config.clientOrigin }));
  app.use('/api', express.json({ limit: JSON_BODY_LIMIT }));
  if (config.logRequests) {
    app.use('/api', (req, res, next) => {
      const started = Date.now();
      res.on('finish', () => {
        if (req.method !== 'GET' || res.statusCode >= 400) {
          console.log(`[api] ${req.method} ${req.originalUrl.split('?')[0]} ${res.statusCode} ${Date.now() - started}ms`);
        }
      });
      next();
    });
  }

  app.get('/api/health', (_req, res) => res.json({ ok: true, ai_configured: Boolean(config.geminiApiKey) }));
  app.use('/api', emergencyRoutes({ emergencies }));
  app.use('/api', responderRoutes({ responders, files, records }));
  app.use('/api', aiRoutes({ ai }));
  if (push) app.use('/api', pushRoutes({ push }));
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

  // Serve the built client in production (`npm run build && npm start`).
  const distDir = path.join(config.rootDir, 'dist');
  if (config.serveClient && fs.existsSync(path.join(distDir, 'index.html'))) {
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/socket.io')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use(errorHandler(config));
  return app;
}

/** Boots the API + Socket.IO server. Overrides are used by tests for isolated instances. */
export async function startServer(overrides = {}) {
  const config = loadConfig(overrides);
  const db = openDatabase(config.databasePath);
  const files = createFileStore(config.uploadDir);

  // The request handler must be registered before Socket.IO attaches: Socket.IO wraps existing
  // listeners so /socket.io requests never reach Express (otherwise both respond and Node throws).
  let app = null;
  const httpServer = http.createServer((req, res) => app(req, res));
  const io = new SocketServer(httpServer, { cors: { origin: config.clientOrigin } });
  const logger = overrides.logger ?? console;

  // Web Push follows the same events as Socket.IO, so a responder is reached even when the page is closed.
  const push = createPushService({ db, config, logger, sender: overrides.pushSender });
  const realtime = createRealtime(io, {
    onEmit: (emergencyId, reason, responderIds, extra = {}) => {
      if (reason === 'accepted') {
        // A new primary: everyone else still deciding is asked to accept as backup instead.
        push.notifyPrimaryAssigned(emergencyId, responderIds, extra).catch((error) => logger.warn?.(`[push] ${error.message}`));
        // Tell the primary responder (even with the app closed) that a backup has joined them.
        push.notifyBackupJoined(emergencyId, extra).catch((error) => logger.warn?.(`[push] ${error.message}`));
        return;
      }
      if (reason !== 'created' && reason !== 'radius-expanded') return;
      push.notifyNewEmergency(emergencyId, responderIds).catch((error) => logger.warn?.(`[push] ${error.message}`));
    },
  });

  const emergencies = createEmergencyService({ db, realtime, photoStore: files });
  const responders = createResponderService({ db, config, files, realtime });
  const records = createRecordService({ db });
  const ai = createAiService(config, overrides.aiClientFactory ? { clientFactory: overrides.aiClientFactory } : {});
  const cleanup = createCleanupService({ db, files, realtime, logger });

  app = createApp({ config, emergencies, responders, ai, files, push, records });
  await push.init();

  cleanup.run();
  const cleanupTimer = setInterval(() => {
    try {
      cleanup.run();
    } catch (error) {
      console.error('[cleanup] Failed:', error);
    }
  }, config.cleanupIntervalMs);
  cleanupTimer.unref();

  await new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(config.port, () => {
      httpServer.off('error', reject);
      resolve();
    });
  });

  const address = httpServer.address();
  const port = typeof address === 'object' && address ? address.port : config.port;

  async function close() {
    clearInterval(cleanupTimer);
    await new Promise((resolve) => io.close(() => resolve()));
    if (httpServer.listening) await new Promise((resolve) => httpServer.close(() => resolve()));
    db.close();
  }

  return { app, httpServer, io, db, config, port, services: { emergencies, responders, ai, cleanup, push, records }, close };
}
