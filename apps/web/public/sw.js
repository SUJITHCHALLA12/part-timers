/* Part-Timers push service worker.
   Payload contract (privacy-safe, from the sender): JSON
   { title, body, data: { type, job_id?, application_id? } }.
   No phone numbers, names or message text ever reach here. */
const TAB_BY_TYPE = {
  message_received: 'messages',
  application_received: 'notifications',
  application_withdrawn: 'notifications',
  application_shortlisted: 'notifications',
  offer_received: 'notifications',
  application_rejected: 'notifications',
  offer_accepted: 'notifications',
  offer_declined: 'notifications',
};

function targetUrl(data) {
  // Only same-origin paths we recognise; anything else falls back to
  // the notifications tab so a payload can never open another site.
  const url = data && typeof data.url === 'string' ? data.url : '';
  if (/^\/?\?tab=(notifications|messages|worker|saved|employer|profile|earnings|payments)$/.test(url)) {
    return url.startsWith('/') ? url : `/${url}`;
  }
  if (/^\/job\/[A-Za-z0-9-]+$/.test(url)) return url;
  const tab = TAB_BY_TYPE[data && data.type] || 'notifications';
  return `/?tab=${tab}`;
}

self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch { payload = {}; }
  const title = payload.title || 'Part-Timers';
  const body = payload.body || 'Open the app for details.';
  const data = payload.data || {};
  event.waitUntil(self.registration.showNotification(title, {
    body,
    icon: '/logo.svg',
    badge: '/favicon.svg',
    tag: data.type || 'part-timers',
    data: { url: targetUrl(data) },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/?tab=notifications';
  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (new URL(client.url).origin === self.location.origin) {
        await client.focus();
        if ('navigate' in client) await client.navigate(url);
        return;
      }
    }
    await clients.openWindow(url);
  })());
});

self.addEventListener('pushsubscriptionchange', (event) => {
  // The browser rotated the subscription: resubscribe with the same
  // options and tell open pages to re-register with the API (only a
  // signed-in page can, it holds the session).
  event.waitUntil((async () => {
    try {
      const options = event.oldSubscription && event.oldSubscription.options;
      if (options) await self.registration.pushManager.subscribe(options);
    } catch { /* page-side sync retries on next sign-in */ }
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    windows.forEach((c) => c.postMessage({ type: 'push-subscription-changed' }));
  })());
});
