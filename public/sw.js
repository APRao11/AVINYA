/* AVINYA service worker: shows emergency alerts when the app is closed or the screen is off.
   It deliberately does no offline caching, so a stale copy of the app can never be served. */

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'AVINYA alert', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'New emergency nearby';
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const visible = windows.filter((client) => client.visibilityState === 'visible');
      // The open page already plays the in-app alert (sound + pop-up), so avoid a duplicate notification.
      if (visible.length && !data.test) {
        visible.forEach((client) => client.postMessage({ type: 'push-alert', emergencyId: data.emergencyId ?? null }));
        return;
      }
      await self.registration.showNotification(title, {
        body: data.body || 'Open AVINYA to respond.',
        tag: data.tag || 'avinya-alert',
        renotify: true,
        requireInteraction: !data.test,
        vibrate: [400, 150, 400, 150, 400, 150, 700],
        icon: '/icon-192.png',
        badge: '/badge-96.png',
        data: { url: data.url || '/responder', emergencyId: data.emergencyId ?? null },
      });
      windows.forEach((client) => client.postMessage({ type: 'push-alert', emergencyId: data.emergencyId ?? null }));
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/responder', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (existing) {
        await existing.focus();
        if ('navigate' in existing && !existing.url.startsWith(target)) await existing.navigate(target).catch(() => {});
        existing.postMessage({ type: 'push-open', emergencyId: event.notification.data?.emergencyId ?? null });
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});

// The browser rotated this device's subscription: ask any open page to register the new one.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      windows.forEach((client) => client.postMessage({ type: 'push-resubscribe' }));
    }),
  );
});
