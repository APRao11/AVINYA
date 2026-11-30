import { startServer } from './app.js';

const server = await startServer().catch((error) => {
  if (error?.code === 'EADDRINUSE') {
    console.error(`[avinya] Port ${error.port ?? process.env.PORT ?? 3001} is already in use. Stop the other process or set PORT.`);
  } else {
    console.error('[avinya] Failed to start:', error);
  }
  process.exit(1);
});

const { config, port } = server;
console.log(`[avinya] API and realtime server listening on http://localhost:${port}`);
console.log(`[avinya] Database: ${config.databasePath}`);
console.log(
  `[avinya] AI guidance: ${config.geminiApiKey ? `enabled (${config.geminiModel})` : 'not configured (fallback steps will be shown)'}`,
);

console.log(
  `[avinya] Push alerts: ${server.services.push.publicConfig().enabled ? 'enabled' : 'off (run "npm install" to add web-push, or set PUSH_ENABLED=false to silence)'}`,
);

let shuttingDown = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    await server.close().catch(() => {});
    process.exit(0);
  });
}
