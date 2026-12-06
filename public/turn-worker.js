self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    const payload = event.data?.json();
    let count = payload?.count ?? 0;
    try {
      const response = await fetch("/api/turn-count", { cache: "no-store", signal: AbortSignal.timeout(2500) });
      if (response.ok) count = (await response.json()).count;
    } catch {
      // The push carries the last count from the server when the app is offline.
    }

    const body = count === 0 ? "You’re caught up." :
      count === 1 ? "It’s your turn in 1 game." : `It’s your turn in ${count} games.`;
    await Promise.all([
      self.registration.showNotification("WarTable", {
        body, tag: "wartable-turns", icon: "/wartable-192.png",
      }),
      (async () => {
        if (count === 0) await navigator.clearAppBadge?.();
        else await navigator.setAppBadge?.(count);
      })().catch(() => {}),
    ]);
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow("/games"));
});
