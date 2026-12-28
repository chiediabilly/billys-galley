// Billy's messages, when the page is closed. Every push is shown: an iPhone takes the permission back otherwise.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let message = null;
  try { message = e.data?.json(); } catch {}
  e.waitUntil(self.registration.showNotification(message?.title || "Billy", {
    body: message?.body || "Get in here. What're you eatin'?", tag: "billy-bell", renotify: true, icon: "icon-192.png",
  }));
});

// A tap opens him asking: the open page is told, else a new one is started with ?call.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (open) => {
    if (!open.length) return self.clients.openWindow("/?call");
    open[0].postMessage({ billy: "call" });
    await open[0].focus();
  }));
});
