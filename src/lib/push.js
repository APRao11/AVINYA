import { api } from './api.js';

/** Everything the browser needs to receive alerts while AVINYA is closed. All helpers fail soft. */

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  // Needs HTTPS (or localhost). On a plain-http LAN address the browser refuses, and the app still works.
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

export function pushSupported() {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && window.isSecureContext;
}

export function notificationPermission() {
  return 'Notification' in window ? Notification.permission : 'unsupported';
}

/** Installed to the home screen (needed for push on iPhone). */
export function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

export function isIos() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function urlBase64ToUint8Array(base64) {
  const padded = `${base64}${'='.repeat((4 - (base64.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

async function readyRegistration() {
  return navigator.serviceWorker.ready;
}

/** Whether this device currently has an active push subscription. */
export async function currentSubscription() {
  if (!pushSupported()) return null;
  try {
    return await (await readyRegistration()).pushManager.getSubscription();
  } catch {
    return null;
  }
}

/**
 * Asks permission (must run inside a tap), subscribes this device and registers it with the server.
 * Resolves to { ok, reason } where reason is one of: unsupported, denied, disabled, failed.
 */
export async function enablePush(responderId, { askPermission = true } = {}) {
  if (!pushSupported()) return { ok: false, reason: 'unsupported' };
  let permission = Notification.permission;
  if (permission === 'default' && askPermission) permission = await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, reason: 'denied' };

  try {
    const config = await api('/api/push/config');
    if (!config.enabled || !config.public_key) return { ok: false, reason: 'disabled' };
    const registration = await readyRegistration();
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.public_key),
      });
    }
    await api(`/api/responders/${responderId}/push-subscription`, {
      method: 'POST',
      body: { subscription: subscription.toJSON() },
    });
    return { ok: true };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/** Re-sends this device's subscription to the server (cheap; keeps the server copy fresh). */
export async function syncPush(responderId) {
  if (!pushSupported() || Notification.permission !== 'granted') return false;
  return (await enablePush(responderId, { askPermission: false })).ok;
}

export async function disablePush(responderId) {
  const subscription = await currentSubscription();
  if (!subscription) return;
  try {
    await api(`/api/responders/${responderId}/push-subscription`, { method: 'DELETE', body: { endpoint: subscription.endpoint } });
  } catch {
    /* the server drops dead subscriptions on its own */
  }
}

export function sendTestPush(responderId) {
  return api(`/api/responders/${responderId}/push-test`, { method: 'POST' });
}

/** Calls `handler` for messages from the service worker ("push-alert", "push-open", "push-resubscribe"). */
export function onServiceWorkerMessage(handler) {
  if (!('serviceWorker' in navigator)) return () => {};
  const listener = (event) => handler(event.data ?? {});
  navigator.serviceWorker.addEventListener('message', listener);
  return () => navigator.serviceWorker.removeEventListener('message', listener);
}

/** Shows a notification from the page itself (used when the page is hidden but push is not set up). */
export async function showLocalAlert(item, label) {
  if (!pushSupported() || Notification.permission !== 'granted') return;
  try {
    const registration = await navigator.serviceWorker.ready;
    await registration.showNotification('New emergency nearby', {
      body: `${label} · ${Number(item.distance_km).toFixed(1)} km away · about ${item.eta_minutes} min`,
      tag: `emergency-${item.id}`,
      renotify: true,
      requireInteraction: true,
      vibrate: [400, 150, 400, 150, 400, 150, 700],
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      data: { url: '/responder', emergencyId: item.id },
    });
  } catch {
    /* the in-page alert still works */
  }
}
