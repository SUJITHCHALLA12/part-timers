import {
  PUSH_TOKEN_KEY, isSignedIn, registerDeviceToken, unregisterDeviceToken,
} from './api.js';

/**
 * Web push client (consent-first).
 *
 * Nothing is requested on page load or sign-in: the browser permission
 * prompt only appears when the user taps "Turn on" in Notifications.
 * After opting in, sign-in silently re-registers the existing
 * subscription (no prompt) and sign-out unregisters it (in api.js).
 *
 * The registered token is the Web Push subscription JSON
 * ({ endpoint, keys: { p256dh, auth } }); the sender needs the VAPID
 * private key matching VITE_VAPID_PUBLIC_KEY to deliver to it. Until
 * that public key is configured this stays honestly "not set up yet"
 * and no token is registered.
 */
const OPTED_IN = 'pt_push_opted_in';
const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY;

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const pushConfigured = () => Boolean(VAPID_PUBLIC_KEY);
export const pushOptedIn = () => localStorage.getItem(OPTED_IN) === '1';

function urlBase64ToUint8Array(base64) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function subscription(create) {
  const registration = await navigator.serviceWorker.register('/sw.js');
  await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  if (existing || !create) return existing;
  return registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
  });
}

async function registerCurrent(create) {
  const sub = await subscription(create);
  if (!sub) return false;
  const token = JSON.stringify(sub.toJSON());
  const previous = localStorage.getItem(PUSH_TOKEN_KEY);
  await registerDeviceToken(token, 'web');
  localStorage.setItem(PUSH_TOKEN_KEY, token);
  if (previous && previous !== token) {
    await unregisterDeviceToken(previous).catch(() => {});
  }
  return true;
}

/** 'unsupported' | 'unconfigured' | 'denied' | 'enabled' | 'off' */
export async function pushState() {
  if (!pushSupported()) return 'unsupported';
  if (!pushConfigured()) return 'unconfigured';
  if (Notification.permission === 'denied') return 'denied';
  if (!pushOptedIn() || Notification.permission !== 'granted') return 'off';
  try {
    return (await subscription(false)) ? 'enabled' : 'off';
  } catch {
    return 'off';
  }
}

/** User tapped "Turn on": this is the only place permission is asked. */
export async function enablePush() {
  if (!pushSupported()) {
    throw new Error('Push notifications are not supported in this browser.');
  }
  if (!pushConfigured()) {
    throw new Error('Push notifications are not set up yet. In-app notifications still work.');
  }
  if (!navigator.onLine) {
    throw new Error('You are offline. Connect and try again.');
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notifications are blocked for this site. Allow them in your browser site settings, then try again.');
  }
  await registerCurrent(true);
  localStorage.setItem(OPTED_IN, '1');
}

/** User tapped "Turn off": unregister server-side and unsubscribe. */
export async function disablePush() {
  localStorage.removeItem(OPTED_IN);
  const token = localStorage.getItem(PUSH_TOKEN_KEY);
  localStorage.removeItem(PUSH_TOKEN_KEY);
  if (token) await unregisterDeviceToken(token).catch(() => {});
  try {
    const sub = await subscription(false);
    await sub?.unsubscribe();
  } catch { /* already gone */ }
}

/**
 * After sign-in: if this browser already opted in and permission is
 * still granted, re-register quietly. Never prompts, never throws.
 */
export async function syncPushRegistration() {
  try {
    if (!isSignedIn() || !pushSupported() || !pushConfigured()) return;
    if (!pushOptedIn() || Notification.permission !== 'granted') return;
    await registerCurrent(true);
  } catch { /* offline or API not configured: retry next sign-in */ }
}

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'push-subscription-changed') syncPushRegistration();
  });
}
