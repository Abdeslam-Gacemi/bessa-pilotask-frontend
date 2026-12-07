/* Firebase Cloud Messaging service worker: shows pushes while no Pilotask tab is open.
   The Firebase web config arrives in this script's query string (see src/services/push.ts). */
importScripts("https://www.gstatic.com/firebasejs/11.10.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/11.10.0/firebase-messaging-compat.js");

const config = Object.fromEntries(new URL(self.location.href).searchParams.entries());
firebase.initializeApp(config);
firebase.messaging();

/* Where a tapped notification should go. FCM stores the message `data` either
   directly on the notification or under FCM_MSG.data, depending on how it was shown. */
function targetFrom(notification) {
  const data = (notification && (notification.data?.FCM_MSG?.data || notification.data)) || {};
  const path = data.path || (data.task_id ? `/tasks/${data.task_id}` : "/");
  return { path, task_id: data.task_id ?? null };
}

/* Focus an open Pilotask tab and hand it the target (the app opens the task
   without a reload); otherwise open a new window at the target path. */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = targetFrom(event.notification);
  const url = new URL(target.path, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clientList) {
        if ("focus" in client) {
          client.postMessage({ type: "pilotask-open", path: target.path, task_id: target.task_id });
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })(),
  );
});
