# 4. Project structure

```
frontend/
├─ capacitor.config.ts      # native app id, scheme, splash/push plugin config
├─ vite.config.ts           # Vite + Tailwind, @ alias, manual chunks (charts, editor)
├─ package.json             # deps + scripts
├─ android/ | ios/          # Capacitor native projects
├─ docs/                    # these docs (wiki + reference docs)
├─ public/                  # static assets, sw.js
└─ src/
   ├─ main.ts               # app bootstrap (see Architecture)
   ├─ App.vue               # root component
   ├─ api/                  # HTTP layer
   ├─ components/           # feature + UI components (by domain)
   ├─ composables/          # reusable composition functions (use*)
   ├─ directives/           # custom v-directives (v-stagger, v-media)
   ├─ domain/               # pure logic helpers (dates, filters, sort, task colors…)
   ├─ help/                 # in-app help content (per locale)
   ├─ layouts/              # AppShell (nav + chrome around routed views)
   ├─ locales/              # i18n JSON (fr, en, ar)
   ├─ plugins/              # i18n, dayjs, icons registration
   ├─ router/               # routes + navigation guards
   ├─ services/             # platform/integration side-effects (token, push, pwa…)
   ├─ stores/               # Pinia stores
   ├─ styles/               # Tailwind entry + design tokens (main.css)
   ├─ types/                # shared TypeScript types (models.ts)
   └─ views/                # route-level screens (by domain)
```

## `src/api/` — HTTP layer
- **`client.ts`** — the single Axios instance: bearer token, `Accept-Language`, error → `ApiError`, write-locking, 401 handling.
- **`endpoints.ts`** — typed API surface grouped by resource (`authApi`, `projectsApi`, `boardsApi`, `tasksApi`, `commentsApi`, `analyticsApi`, `notificationsApi`, …). Unwraps the `{ data: … }` envelope.

## `src/stores/` — Pinia state
| Store | Purpose |
|---|---|
| `session.ts` | signed-in user, role helpers, login/logout/init |
| `projects.ts` | cached projects + their boards; `load/upsert/remove/reset` |
| `meta.ts` | reference data fetched once per session (palette, icons, labels) |
| `notifications.ts` | the inbox: polled every minute, refreshed on push |
| `myTasks.ts` | count of my open tasks (badge on "My tasks") |
| `preferences.ts` | device-local UI prefs (sidebar, etc.) |
| `entities.ts` | entities the signed-in manager can see |

## `src/views/` — screens (one folder per domain)
`Auth`, `Home` (`DashboardView`/`ManagerHome`/`HomeView`), `Project`, `Board`, `Task`,
`Calendar`, `Analytics` (+ `MyPerformanceView`), `Observer`, `Activity`, `User`, `Entity`,
`Label`, `Notification`, `Settings`, `Help`, `NotFoundView`.

## `src/components/` — grouped by feature
`Activity`, `Analytics`, `App`, `Attachment`, `Auth`, `Board`, `Brand`, `Editor/RichEditor`,
`Entity`, `Filter`, `Help`, `Home`, `Observer`, `Project`, `Settings`, `Task` (+ `TaskDrawer`),
and **`ui/`** — the reusable `Pt*` kit (buttons, sheets, popovers, pickers, avatars…).

## `src/composables/`, `src/domain/`, `src/directives/`
Reusable logic: see [UI kit, composables & helpers](08-ui-kit.md) for the full catalogue.

## `src/services/` — side-effects & platform bridges
`tokenStore`, `requests`, `pendingWrites`, `push`, `pwa`, `backButton`, `captcha`, `haptics`,
`reportExport`, `fileOpen`, `uploads`, `appUpdate`, `downloadUrl`. See [Architecture](05-architecture.md)
and [Mobile & Capacitor](10-mobile-capacitor.md).
