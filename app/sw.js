/* 番の知らせの通知だけを扱う（Android は service worker からしか通知を出せない）。ファイルは覚えない＝いつも最新の版を読む */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const url = e.notification.data && e.notification.data.url;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => { const c = cs.find((x) => x.url === url) || cs[0]; return c ? c.focus() : url ? self.clients.openWindow(url) : null; }));
});
