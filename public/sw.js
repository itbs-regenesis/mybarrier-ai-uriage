/* Retired service worker (online only, DECISIONS.md D081).
 * Tablets that installed the earlier offline worker fetch this file on their next visit: it deletes
 * every cache it created, unregisters itself, and reloads open pages so they load fresh from the network.
 */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) await caches.delete(key);
      await self.registration.unregister();
      for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
    })(),
  );
});
