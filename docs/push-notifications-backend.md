# Push notifications — backend configuration

What any backend must provide so the Pilotask frontend (web PWA + Capacitor Android/iOS) receives push notifications. Everything here is derived from the app code: `src/services/push.ts`, `public/firebase-messaging-sw.js`, `src/api/endpoints.ts` (`notificationsApi`), `src/types/models.ts` (`AppNotification`), `capacitor.config.ts`, and `android/app/google-services.json`.

The app sends **all** push through **Firebase Cloud Messaging (FCM)** — web (Firebase JS messaging + VAPID), Android (FCM), and iOS (FCM → APNs). So a new backend needs **FCM server credentials for the same Firebase project** plus a few HTTP endpoints and a fixed message payload.

---

## 1. Firebase project (must be the same one)

Device tokens the app generates are bound to **one** Firebase project. To push to existing installs, the new backend must send through that same project:

| Field | Value |
|---|---|
| Firebase `project_id` | `bessa-pilotask` |
| Project number / FCM **senderId** | `847459185254` |
| Android package names | `com.bessapilotask.app`, `dz.bessa.pilotask` |
| Android app id | `1:847459185254:android:dd468ca92ea0e1148573a7` |
| Storage bucket | `bessa-pilotask.firebasestorage.app` |

> Using a *different* Firebase project means every client must ship a new `google-services.json` / web config / VAPID key and re-register, and all current tokens become invalid. Keep the same project unless you intend a full re-provision.

### Server credentials the backend needs (NOT in this repo)
- **FCM HTTP v1 (recommended):** a **service-account JSON** — Firebase console → *Project settings → Service accounts → Generate new private key*. The backend uses it to mint OAuth tokens and call
  `POST https://fcm.googleapis.com/v1/projects/bessa-pilotask/messages:send`.
- **(Legacy HTTP, deprecated):** a server key — avoid; Google is retiring it.
- **iOS only:** an **APNs auth key (.p8)** uploaded in Firebase console → *Cloud Messaging → Apple app configuration*. Without it, iOS pushes fail even though FCM accepts them.

### Client-side keys (already in the app, for reference)
These live in the frontend `.env` (`VITE_FIREBASE_*`) and come from the same project. The web push token additionally needs a **VAPID key** (Firebase console → *Cloud Messaging → Web Push certificates*) set as `VITE_FIREBASE_VAPID_KEY`. Leaving VAPID empty disables browser push (the in-app inbox still works); native Android/iOS push is unaffected.

---

## 2. HTTP endpoints the backend must expose

The frontend calls these (base URL = `VITE_API_URL`, all `Bearer`-authenticated):

| Method | Path | Body | Response | Purpose |
|---|---|---|---|---|
| `POST` | `/device-tokens` | `{ "token": string, "platform": "web"\|"android"\|"ios" }` | `201` | Register/renew this device's FCM token for the signed-in user. Called on every FCM `registration` event and on web `getToken`. |
| `DELETE` | `/device-tokens` | `{ "token": string }` *(in the request body)* | `204` | Unregister on sign-out so the next user doesn't get the previous one's alerts. |
| `GET` | `/notifications?page=&unread=` | — | inbox page (see §4) | In-app inbox (works with or without push). |
| `POST` | `/notifications/{id}/read` | — | `204` | Mark one read. |
| `POST` | `/notifications/read-all` | — | `204` | Mark all read. |
| `POST` | `/notifications/test` | — | `{ devices, mail }` | Send the signed-in user a test alert on every channel. |

**Token storage / lifecycle the backend should implement**
- Store `(user_id, token, platform, created/last_seen)`; upsert on register (a token can move between users — reassign it).
- Send to **all** of a user's stored tokens.
- On an FCM send error of `UNREGISTERED` / `INVALID_ARGUMENT` (HTTP v1) — prune that token.
- `DELETE /device-tokens` removes just the one token.

---

## 3. FCM message the backend must send

Send a message that has **both** a `notification` block (so the OS/service worker displays it when the app is backgrounded) **and** a `data` block (routing the app reads on tap). Fields consumed by the client:

- Native (`src/services/push.ts`): reads `data.task_id` and `data.path` on tap.
- Web SW (`public/firebase-messaging-sw.js`): Firebase auto-displays the `notification` block.
- In-app inbox mirrors the same fields in `AppNotification.data` (§4).

All `data` values must be **strings** (FCM requires string values).

### FCM HTTP v1 example
```jsonc
POST https://fcm.googleapis.com/v1/projects/bessa-pilotask/messages:send
{
  "message": {
    "token": "<device FCM token>",
    "notification": { "title": "New task assigned", "body": "Ahmed assigned you \"Ship v2\"" },
    "data": {
      "kind": "task_assigned",      // one of the topics in §5
      "title": "New task assigned",
      "body": "Ahmed assigned you \"Ship v2\"",
      "path": "/tasks/123",          // app route to open (preferred)
      "task_id": "123",              // used by native tap handler if no path
      "board_id": "7",
      "project_id": "4",
      "actor_id": "19",
      "actor_name": "Ahmed",
      "actor_avatar_url": "https://…"
    },
    "android": { "notification": { "channel_id": "pilotask_tasks" }, "priority": "high" },
    "apns": { "payload": { "aps": { "sound": "default" } } },
    "webpush": { "fcm_options": { "link": "/tasks/123" } }
  }
}
```

Notes:
- **Android channel:** the app creates a channel `pilotask_tasks` (importance 4 / high). Send `android.notification.channel_id = "pilotask_tasks"` so alerts show as heads-up.
- **Web:** `webpush.fcm_options.link` sets where a click lands; keep it consistent with `data.path`.
- `actor` is optional (the inbox shows a default "Pilotask" avatar when absent).

---

## 4. In-app inbox shape (`GET /notifications`)

The store (`src/stores/notifications.ts`) accepts either a bare array or an envelope. The canonical page shape:
```jsonc
{
  "data": [
    {
      "id": 101,                     // string or number
      "type": "task_assigned",       // = a topic (§5)
      "read_at": null,               // ISO datetime or null
      "created_at": "2026-12-02T09:00:00Z",
      "data": {
        "kind": "task_assigned",
        "title": "New task assigned",
        "body": "Ahmed assigned you \"Ship v2\"",
        "path": "/tasks/123",
        "task_id": 123, "board_id": 7, "project_id": 4,
        "actor": { "id": 19, "name": "Ahmed", "avatar_url": "https://…" }
      }
    }
  ],
  "meta": { "unread_count": 3, "current_page": 1, "last_page": 2 }
}
```
The client reads `meta.unread_count` (falls back to `unread`, then to counting unread on the page) and `meta.last_page` for the "load more" button. Page size in the old backend was 30.

---

## 5. Notification topics & per-user preferences

The app has per-topic **mail/push** switches (`User.notification_preferences`, a `Record<topic, { mail?: boolean; push?: boolean }>`). The backend should honor them: for each event, only push to a user whose preference for that topic has `push !== false`.

Topics (`NotificationTopic` in `src/types/models.ts`):
```
task_created · task_assigned · deadline_approaching · task_completed
status_changed · mentioned · commented · item_changed · observed
```
These are the values to put in `data.kind` / inbox `type`.

---

## 6. Minimum checklist for a new backend

1. Obtain the **FCM service-account JSON** for project `bessa-pilotask` (+ APNs key for iOS).
2. Implement `POST`/`DELETE /device-tokens` and persist `(user, token, platform)`.
3. Implement the `/notifications` inbox + `read` / `read-all` / `test` endpoints (§2, §4).
4. On each domain event, resolve recipients → their tokens → send the FCM v1 message (§3), respecting per-topic push preferences (§5); write the matching inbox row.
5. Prune tokens FCM reports as unregistered/invalid.
6. Frontend `.env`: keep the same `VITE_FIREBASE_*` + `VITE_FIREBASE_VAPID_KEY` (web push) pointing at the same project.
