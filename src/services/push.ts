import { ref } from "vue";
import { Capacitor } from "@capacitor/core";
import { PushNotifications, type PushNotificationSchema } from "@capacitor/push-notifications";
import { LocalNotifications } from "@capacitor/local-notifications";
import { notificationsApi } from "@/api/endpoints";

/**
 * Push registration for phones (Capacitor → FCM/APNs) and browsers (Firebase
 * web messaging). Without Firebase web keys the browser keeps the in-app inbox.
 */
type OpenTarget = { task_id?: string | number | null; path?: string | null };
type Handlers = { onMessage: () => void; onOpen: (target: OpenTarget) => void };

const env = import.meta.env;
const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  messagingSenderId: env.VITE_FIREBASE_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};
const vapidKey = env.VITE_FIREBASE_VAPID_KEY;
const native = Capacitor.isNativePlatform();
const android = Capacitor.getPlatform() === "android";
const CHANNEL_ID = "pilotask_tasks";

export const webPushSupported =
  !native &&
  typeof window !== "undefined" &&
  window.isSecureContext &&
  "serviceWorker" in navigator &&
  "PushManager" in window &&
  Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId && vapidKey);

export const pushEnabled = ref(false);
let currentToken: string | null = null;

// Current handlers, plus a buffer for a tap that lands before the app is ready
// (a cold start from a notification tap, or a web service-worker click).
let openHandler: Handlers["onOpen"] | null = null;
let messageHandler: Handlers["onMessage"] | null = null;
let pendingOpen: OpenTarget | null = null;
let tapListenerBound = false;
let coreListenersBound = false;

/** Deliver a tapped notification's target now, or buffer it until a handler is ready. */
function deliverOpen(target: OpenTarget): void {
  if (openHandler) openHandler(target);
  else pendingOpen = target;
}

function setHandlers(handlers: Handlers): void {
  openHandler = handlers.onOpen;
  messageHandler = handlers.onMessage;
  if (pendingOpen) {
    const target = pendingOpen;
    pendingOpen = null;
    openHandler(target);
  }
}

/**
 * Bind the tap listener as early as possible (app bootstrap), independent of
 * sign-in or any view mounting. A cold start launched by tapping a notification
 * fires `pushNotificationActionPerformed` during bridge startup; if no listener
 * is attached yet the event is lost and the app opens on the home screen. We
 * buffer the target here and flush it once the real handler is set.
 */
export async function initPushDeepLink(): Promise<void> {
  if (!native || tapListenerBound) return;
  try {
    await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
      deliverOpen({ task_id: notification.data?.task_id ?? null, path: notification.data?.path ?? null });
    });
    // Taps on the notifications we show ourselves while the app is open (Android).
    if (android) {
      await LocalNotifications.addListener("localNotificationActionPerformed", ({ notification }) => {
        deliverOpen({ task_id: notification.extra?.task_id ?? null, path: notification.extra?.path ?? null });
      });
    }
    tapListenerBound = true;
  } catch {
    // Plugin not available on this platform; ignore.
  }
}

/** A stable positive 31-bit id for a string, so the same task's notification replaces the previous one. */
function notificationId(key: string): number {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (Math.imul(31, hash) + key.charCodeAt(i)) | 0;
  return (hash & 0x7fffffff) || 1;
}

/**
 * Android shows nothing for a push that arrives while the app is open, so we
 * post it ourselves: one notification per task (`tag`), in the server's group,
 * under a summary so they stack like the ones the system shows. iOS already
 * shows foreground pushes through `presentationOptions` and groups them by
 * thread-id.
 */
async function showForeground(notification: PushNotificationSchema): Promise<void> {
  if (!android) return;
  const data = notification.data ?? {};
  const group: string = data.group_id || "pilotask";
  const tag: string = data.tag || `pilotask-notification-${data.notification_id ?? Date.now()}`;
  const title: string = data.title || notification.title || "Pilotask";
  const body: string = data.body || notification.body || "";
  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          id: notificationId(tag),
          title,
          body,
          group,
          channelId: CHANNEL_ID,
          extra: { task_id: data.task_id ?? null, path: data.path ?? null },
        },
        {
          id: notificationId(`${group}-summary`),
          title: "Pilotask",
          body: title,
          group,
          groupSummary: true,
          channelId: CHANNEL_ID,
          extra: { path: "/notifications" },
        },
      ],
    });
  } catch (error) {
    console.warn("Could not show the notification", error);
  }
}

async function registerNative(handlers: Handlers): Promise<void> {
  setHandlers(handlers);
  await initPushDeepLink();

  const permission = await PushNotifications.checkPermissions();
  const granted = permission.receive === "granted" || (await PushNotifications.requestPermissions()).receive === "granted";
  if (!granted) return;

  if (!coreListenersBound) {
    await PushNotifications.addListener("registration", async ({ value }) => {
      currentToken = value;
      await notificationsApi.registerDevice(value, Capacitor.getPlatform() === "ios" ? "ios" : "android");
      pushEnabled.value = true;
    });
    await PushNotifications.addListener("pushNotificationReceived", (notification) => {
      messageHandler?.();
      void showForeground(notification);
    });
    coreListenersBound = true;
  }
  await PushNotifications.createChannel?.({ id: CHANNEL_ID, name: "Pilotask", importance: 4 }).catch(() => undefined);
  await PushNotifications.register();
}

let swMessageBound = false;

/** The service worker posts the tapped notification's target here (see firebase-messaging-sw.js). */
function bindServiceWorkerClicks(): void {
  if (swMessageBound || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
    const data = event.data;
    if (data?.type === "pilotask-open") deliverOpen({ task_id: data.task_id ?? null, path: data.path ?? null });
  });
  swMessageBound = true;
}

async function registerWeb(handlers: Handlers, ask: boolean): Promise<void> {
  setHandlers(handlers);
  bindServiceWorkerClicks();
  if (!webPushSupported) return;
  if (Notification.permission !== "granted") {
    if (!ask || (await Notification.requestPermission()) !== "granted") return;
  }

  const [{ initializeApp, getApps }, { getMessaging, getToken, onMessage, isSupported }] = await Promise.all([
    import("firebase/app"),
    import("firebase/messaging"),
  ]);
  if (!(await isSupported())) return;

  const app = getApps()[0] ?? initializeApp(firebaseConfig);
  const query = new URLSearchParams(firebaseConfig as Record<string, string>).toString();
  const registration = await navigator.serviceWorker.register(`/firebase-messaging-sw.js?${query}`, {
    scope: "/firebase-cloud-messaging-push-scope",
  });
  const messaging = getMessaging(app);
  currentToken = await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration });
  if (!currentToken) return;

  await notificationsApi.registerDevice(currentToken, "web");
  pushEnabled.value = true;
  onMessage(messaging, () => handlers.onMessage());
}

/** Starts push for the signed-in person. `ask` shows the browser prompt (only after a user gesture). */
export async function startPush(handlers: Handlers, ask = false): Promise<void> {
  try {
    if (native) await registerNative(handlers);
    else await registerWeb(handlers, ask);
  } catch (error) {
    console.warn("Push registration failed", error);
  }
}

/** Unlinks this device before signing out, so the next person does not get the previous one's alerts. */
export async function stopPush(): Promise<void> {
  if (!currentToken) return;
  await notificationsApi.unregisterDevice(currentToken).catch(() => undefined);
  currentToken = null;
  pushEnabled.value = false;
}
