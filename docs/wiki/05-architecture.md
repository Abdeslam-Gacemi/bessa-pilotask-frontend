# 5. Architecture

## Bootstrap — `src/main.ts`

```ts
const app = createApp(App).use(createPinia()).use(i18n).use(router);
app.directive("stagger", stagger);
app.directive("media", media);
installBackButton(router);   // Android hardware back → close overlay / go back
app.mount("#app");
registerServiceWorker();     // PWA (no-op inside Capacitor)
```

Order matters: Pinia → i18n → router, then global directives, then the native back-button hook,
then mount, then PWA registration. `dayjs` is imported for its side-effectful locale setup.

## The HTTP client — `src/api/client.ts`

A single Axios instance (`http`) is the only way the app talks to the API.

- **Base URL:** `import.meta.env.VITE_API_URL ?? "http://localhost:8000/api"`, 20s timeout.
- **Request interceptor:**
  - Adds `Authorization: Bearer <token>` from `tokenStore`.
  - Adds `Accept-Language` from `<html lang>` (defaults `fr`).
  - For mutating methods (not GET/HEAD/OPTIONS) that aren't flagged `ptBackground`, calls
    `beginWrite()` → **locks open sheets/dialogs** until the write settles (`pendingWrites`).
- **Response/error interceptor:**
  - Releases the write lock.
  - Wraps failures in **`ApiError`** `{ message, status, fields, cancelled }` so views only deal
    with a message + per-field errors (`firstFieldError(field)`).
  - Cancelled requests become `ApiError(cancelled: true)`.
  - On **401**, notifies `onUnauthorized` listeners → the session store signs out and redirects to `/login`.

### Write-locking (`services/pendingWrites.ts`)
A global counter of in-flight writes. While > 0, sheets/dialogs refuse to close (backdrop, ×,
Escape, Android Back, pull-down) so a save can't be interrupted or land in a closed form.
A 30s safety timer always releases the lock. `ptBackground` writes (e.g. live progress save) skip this.

## The API layer — `src/api/endpoints.ts`

Typed functions grouped by resource. Two helpers shape every call:

- **`unwrap(body)`** — strips the resource envelope `{ data: … }` for single resources and
  non-paginated collections, while leaving **paginated** bodies (`{ data, links, meta }`) and
  **bare** bodies (`{ token, user }`, `{ count }`, `/meta`) untouched.
- **`data(promise)`** — awaits the Axios response and applies `unwrap`.

`CallOptions.signal` lets a view pass an `AbortSignal` (see `useRequest`). Groups:
`authApi`, `uploadsApi`, `metaApi`, `usersApi`, `settingsApi`, `entitiesApi`, `projectsApi`,
`boardsApi`, `tasksApi`, `commentsApi`, `attachmentsApi`, `labelsApi`, `activityApi`,
`dashboardApi`, `analyticsApi`, `appApi`, `apiKeysApi`, `observerRequestsApi`, `notificationsApi`.
See the [Backend contract](11-backend-contract.md) for the endpoint map.

> **Odoo note:** `metaApi.get` maps the Odoo `/meta` field names (`icons`, `categories`, `topics`,
> `deadline_hours`, `upload`) onto the client's `Meta` shape, and `notificationsApi.list` reads
> the body directly to tolerate either `{ data, meta }` or a bare array and the `unread_count` field.

## Request lifecycle — `useRequest` + `services/requests.ts`

- **`services/requests.ts`** tracks every request a view starts so sign-out or a 401 can
  `cancelAllRequests()` (abort in-flight work).
- **`composables/useRequest.ts`** runs requests "latest wins": a new call aborts the previous one
  via `AbortSignal`, so stale responses never overwrite fresh UI.

## Session & auth — `src/stores/session.ts`

- `init()` — on startup, loads a saved token (`tokenStore.load()`) and fetches `authApi.me()`.
  On failure, clears the token. Sets `ready`.
- `login(email, password, device, proof)` — posts credentials (+ hidden-captcha proof), stores
  the token, sets `user`.
- `logout()` / `clear()` — revokes server-side, aborts all requests, clears the token, and
  **resets other stores** (projects, meta, myTasks) so the next sign-in starts clean (the SPA keeps
  stores alive across sign-out → sign-in).
- Role computeds drive UI gating everywhere (see [Overview](01-overview.md)).
- Registers an `onUnauthorized` handler that clears the session and hard-redirects to `/login`.

### Token storage — `services/tokenStore.ts`
In-memory cache for requests, persisted in **localStorage** on the web and in **Capacitor
Preferences** on phones (survives WebView resets). One key: `pt.token`.

## Routing & guards — `src/router/index.ts`

- History mode (`createWebHistory`). All app screens are children of the `AppShell` layout;
  `/login` is standalone (`meta.guest`).
- **`scrollBehavior: () => false`** — the app scrolls inside `#pt-content-scroll`, not the window;
  `AppShell` resets scroll after the old screen fades out.
- **`beforeEach`** guard: initializes the session, then enforces `meta` flags:
  `guest`, `superAdmin`, `manager`, `workspace`, `decider` (redirect home if not allowed).
  Unauthenticated users go to `/login?redirect=…`.
- **`afterEach`**: closes all overlays on a path change (`closeAllOverlays`).
- **Route meta** (augmented `RouteMeta`): `guest`, `manager`, `superAdmin`, `workspace`,
  `decider`, `title`, `fluid` (full-bleed screens like the board drop the content max-width).

## Overlays — `composables/useOverlay.ts`
One stack for every sheet, dialog, and popover, so Back/Escape/backdrop close the top-most one
consistently and `closeAllOverlays()` clears them on navigation.

## State ownership (where data lives)

- **Server truth** → fetched via `endpoints.ts`.
- **Cross-screen cache** → Pinia stores (projects, meta, notifications, myTasks, entities).
- **Per-screen transient** → component state + composables (`useBoardTasks`, `useTaskFilters`,
  `useTaskSort`, `useTaskUi`, …).
- **Device-local** → `preferences` store + `tokenStore` + per-device sort memory.
