# Odoo backend — frontend adaptability evaluation

**Date:** 2026-12-02
**New backend:** `API Pilotask (Odoo)` v20.0.1.5.0 — OpenAPI 3.0.3
**Docs:** http://192.168.2.25:8020/api/pilotask/docs#/ · spec: `…/api/pilotask/swagger.json`
**API base URL:** `http://192.168.2.25:8020/api` (the `/api/pilotask/` prefix serves the docs only)
**Frontend client:** `src/api/endpoints.ts` + `src/api/client.ts` + `src/types/models.ts`

The frontend was built against a Laravel backend (`src/types/models.ts` header: *"Shapes returned by the Pilotask API (Laravel resources)"*). The Odoo API keeps the **same URL structure** — path-for-path it is almost 1:1 with the existing client — so adaptation is about **contract details** (response envelope, a few field names, the `/tasks` query + pagination change), not rewiring routes.

> ⚠️ All endpoints require `Authorization: Bearer <token>` and return `{"message":"Unauthenticated."}` without it, so the response-body shapes below are read from the OpenAPI spec. The items flagged **VERIFY** should be confirmed with one authenticated smoke-test call before we lock the changes in.

---

## Verdict

- **~85% drop-in.** Routes, HTTP verbs, auth, and the error shape all match the current client.
- **3 systematic changes** carry most of the work:
  1. **`{data}` response envelope** on nearly every resource response.
  2. **`GET /api/tasks`** is now **paginated** and uses **renamed filter params**.
  3. **`GET /api/meta`** uses **different field names** than the `Meta` type.
- A handful of **model field renames** (`done_tasks_count`, observer request `user`/`decided_by`, api-key `key`, notification `unread_count`) and **behavioural shifts** (entities are read-only from Odoo; `/auth/challenge` not implemented yet).

---

## Cross-cutting findings

### 1. Response envelope `{ data: … }` — **biggest item**
Odoo wraps resource payloads the Laravel-Resource way:
- Single resource → `{ "data": {…} }`
- Collection → `{ "data": [...] }` (non-paginated) or `{ "data": [...], "links": {…}, "meta": {…} }` (paginated)
- Ad-hoc endpoints stay **bare**: `/auth/login` → `{token,user}`, `/meta` → `{…}`, `/tasks/mine/count` → `{count}`, `/uploads/images` → `{url}`, `/notifications/test` → `{devices,mail}`.

The current `data()` helper returns the raw body. Only the `Paginated<T>` callers expect a wrapper; every bare-typed call (`http.get<User>`, `http.get<Project[]>`, …) would now receive `{data: …}` instead of the object/array.

**Fix (one place):** make `data()` unwrap a lone `data` key while leaving paginated bodies intact:
```ts
const unwrap = (b: any) =>
  b && typeof b === "object" && "data" in b && !("meta" in b) && !("links" in b) ? b.data : b;
const data = <T>(p: Promise<{ data: any }>) => p.then(r => unwrap(r.data) as T);
```
This transparently fixes every single-resource and non-paginated-collection call (`/projects`, `/labels`, `/entities`, `/users/directory`, `/auth/me`, `/dashboard`, `/analytics`, detail/create/update of every resource) and leaves `Paginated<T>` endpoints (`/users`, `/notifications`, `/activity`, `/dashboard/{bucket}`) untouched. **(VERIFY the envelope on a live call first.)**

### 2. Auth — ✅ compatible
`bearerAuth` (HTTP bearer). Login returns bare `{token, user}`; API keys (`pk_…`) use the same header. `client.ts` already sends `Bearer <token>`. No change.

### 3. Errors — ✅ compatible
`Error = {message}`, `ValidationError = {message, errors:{}}`. `client.ts` reads exactly `data.message` / `data.errors`. No change.

### 4. Pagination meta — ✅ compatible
`Meta = {current_page, from, last_page, path, per_page, to, total}`, `Links = {first,last,prev,next}`, plus `CursorMeta = {path, per_page, next_cursor, prev_cursor}` for the activity log. The `Paginated<T>` type reads `current_page/last_page/total/next_cursor` — all present.

### 5. Base URL — change `.env`
`VITE_API_URL` is `http://192.168.3.131:8000/api` → set to `http://192.168.2.25:8020/api`.

---

## Per-endpoint evaluation

Legend: ✅ ready · 🟡 adapt (small) · 🔴 breaking (needs work) · ➖ not used by app

### Auth / Session
| Endpoint | Client | Status | Note |
|---|---|---|---|
| POST `/auth/login` | `authApi.login` | ✅ | Payload + bare `{token,user}` match. |
| GET `/auth/challenge` | `authApi.challenge` | 🔴 | Spec says *"lot 4, pas encore disponible"* — not implemented. Captcha PoW (`services/captcha`) must degrade gracefully. |
| GET `/auth/me` | `authApi.me` | 🟡 | `{data:User}` → envelope shim. |
| POST `/auth/logout` | `authApi.logout` | ✅ | 204. |
| POST `/profile` | `authApi.updateProfile` | 🟡 | Envelope. VERIFY `notification_preferences`/`report_preferences` accepted as JSON strings in multipart. |
| GET `/meta` | `metaApi.get` | 🔴 | **Field renames:** `icons`→`table_icons`, `categories`→`status_categories`, `topics`→`notification_topics`, `deadline_hours`→`deadline_warning_hours`, `upload`→`uploads`. Bare (no envelope). Feeds colors/icons/priorities app-wide — must be mapped. |

### Users / Entities / Settings
| Endpoint | Client | Status | Note |
|---|---|---|---|
| GET `/users` | `usersApi.list` | ✅ | Paginated `{data,links,meta}` = `Paginated<User>`. |
| POST `/users` | `usersApi.create` | 🟡 | Envelope. |
| GET `/users/directory` | `usersApi.directory` | 🟡 | `{data:UserBrief[]}` → envelope. UserBrief has no `role` (fine for mentions/assignees). |
| GET `/users/{id}` · PATCH · DELETE | `usersApi.*` | 🟡 | Envelope (GET/PATCH); DELETE 204. |
| GET `/users/{id}/entity-impact` | `usersApi.entityImpact` | 🟡 | Envelope. Param is `entity_ids[]` — VERIFY axios array serialization matches. |
| GET `/entities` | `entitiesApi.list` | 🟡 | `{data}` → envelope. |
| POST `/entities` · DELETE `/entities/{id}` | `entitiesApi.create/remove` | 🔴 | **Refused with 422** — companies are managed in Odoo. Hide/disable entity create + delete UI. |
| PATCH `/entities/{id}` | `entitiesApi.update` | 🟡 | Allowed (name/color/icon/description/visibility). Envelope. |
| GET `/settings/access` · PUT | `settingsApi.*` | 🟡 | Envelope. Payload `{users_see_team_tasks}` matches. |

### Projects / Boards / Statuses
| Endpoint | Client | Status | Note |
|---|---|---|---|
| GET `/projects` | `projectsApi.list` | 🟡 | Non-paginated `{data}` → envelope shim returns the array. |
| GET `/projects/{id}` · POST · PATCH · DELETE | `projectsApi.*` | 🟡 | Envelope. **`Project.done_count` → backend `done_tasks_count`** (rename). No `can{}` in schema (see Permissions note). |
| POST `/projects/{id}/boards` | `boardsApi.create` | 🟡 | Envelope. |
| GET `/boards/{id}` · PATCH · DELETE | `boardsApi.*` | 🟡 | Envelope. Board schema has no `tasks_count`/`done_count`/`team_tasks_visible`/`can` (VERIFY whether these are added on single-board responses). |
| POST `/boards/{id}/statuses` | `boardsApi.addStatus` | 🟡 | Envelope. |
| PUT `/boards/{id}/statuses/order` | `boardsApi.reorderStatuses` | 🟡 | `{ids}` matches; envelope. |
| PATCH `/statuses/{id}` · DELETE (`?move_to=`) | `boardsApi.updateStatus/removeStatus` | 🟡 | Envelope / 204. `category` enum is non-null in spec (frontend allows null for custom) — VERIFY custom statuses. |

### Tasks
| Endpoint | Client | Status | Note |
|---|---|---|---|
| **GET `/tasks`** | `tasksApi.list` | 🔴 | **Now paginated** `{data,links,meta}` but client expects bare `Task[]`. **Param renames:** client `from`/`to`→`due_from`/`due_to` (+ new `start_from`/`start_to`), client `dated` has no equivalent, client `assignee_id="me"` vs backend `mine=true`, client `category`/`priority` sent as arrays vs backend single-string. Add `direction`. Board/calendar/list views all depend on this — the single largest change. |
| GET `/tasks/mine/count` | `tasksApi.mineCount` | ✅ | Bare `{count}`. |
| POST `/boards/{id}/tasks` | `tasksApi.create` | 🟡 | Payload matches `TaskInput`; envelope. |
| GET `/tasks/{id}` · PATCH · DELETE | `tasksApi.*` | 🟡 | Envelope / 204. `setProgress` is a PATCH — fine. |
| POST `/tasks/{id}/move` | `tasksApi.move` | 🟡 | `{status_id,position}` matches; envelope. |
| PUT `/tasks/{id}/observers` | `tasksApi.setObservers` | 🟡 | `{user_ids}` matches; envelope. |
| Task model | — | 🟡 | `assignees` is `UserBrief[]` (name/avatar only). `can{}`, `is_observer` not in schema — VERIFY (drives edit/move/delete buttons). |

### Comments / Attachments / Uploads
| Endpoint | Client | Status | Note |
|---|---|---|---|
| GET `/tasks/{id}/comments` | `commentsApi.list` | 🟡 | `{data:Comment[]}` → envelope. **`Comment.can{update,delete}` not in schema** — VERIFY, else edit/delete gating breaks. |
| POST `/tasks/{id}/comments` · PATCH `/comments/{id}` · DELETE | `commentsApi.*` | 🟡 | `attachment_ids` is `[integer]` in spec; client sends `string[]` — VERIFY id type. Envelope. |
| POST `/tasks/{id}/attachments` | `attachmentsApi.upload` | 🟡 | multipart `file`; envelope. **Attachment:** backend `id:integer` + separate `uuid`; client `Attachment.id:string` and expects `download_url`/`opens_inline` (not in schema; schema has `url`/`preview_url`). Reconcile id type + URL fields. |
| DELETE `/attachments/{id}` | `attachmentsApi.remove` | 🟡 | 204. |
| GET `/attachments/{id}/{variant}` (signed) | ➖ | ➖ | App uses the signed `url`/`preview_url` directly. |
| POST `/uploads/images` | `uploadsApi.image` | ✅ | Bare `{url}`. |

### Labels / Observer requests / Notifications / Activity
| Endpoint | Client | Status | Note |
|---|---|---|---|
| GET/POST/PATCH/DELETE `/labels…` | `labelsApi.*` | 🟡 | Envelope / 204. |
| GET `/observer-requests` · `/mine` · POST · approve · reject | `observerRequestsApi.*` | 🟡 | Envelope. **Model renames:** backend `user`/`decided_by` vs client `requester`/`decider`; `tasks` object array. Map fields. |
| GET `/notifications` | `notificationsApi.list` | 🔴 | Paginated, but **meta is `unread_count`** (client reads `meta.unread`), and `meta.last_page` present. Page size 30. Rename in client/store. |
| POST `/notifications/{id}/read` · read-all · test | `notificationsApi.*` | ✅ | 204 / bare `{devices,mail}`. Note: notification `id` is integer in spec, `AppNotification.id` is string — VERIFY. |
| POST/DELETE `/device-tokens` | `notificationsApi.register/unregister` | ✅ | Payloads match. |
| GET `/activity` · `/boards/{id}/activity` · `/tasks/{id}/activity` | `activityApi.list` / `boardsApi.activity` / `tasksApi.activity` | ✅ | Paginated with `CursorMeta`; `ActivityQuery` has `cursor`/`per_page`. `ActivityLog` matches `Activity`. |

### Dashboard / Analytics / App releases / API keys
| Endpoint | Client | Status | Note |
|---|---|---|---|
| GET `/dashboard` | `dashboardApi.overview` | 🟡 | `{data}` → envelope. `DashboardOverview` shape not in spec components — VERIFY fields match. |
| GET `/dashboard/{bucket}` | `dashboardApi.bucket` | ✅ | Paginated. |
| GET `/analytics` | `analyticsApi.report` | 🟡 | `{data}` → envelope. `AnalyticsReport` shape not in spec — VERIFY fields. |
| GET `/app/releases/latest` | `appApi.latest` | 🟡 | `{data:Release}`. **Shape differs:** client `AppRelease` expects an `available` flag; backend `Release` = `{id,app,platform,version_name,version_code,size,sha256,notes,created_at,download_url}`. Map (derive `available` from presence). New `app` query param available. |
| POST `/app/releases` · GET `/app/releases/{id}/download` | ➖ | ➖ | CI/APK upload + signed download — not in app. |
| GET/POST/DELETE `/api-keys…` | `apiKeysApi.*` | 🟡 | Envelope. **Renames:** plaintext field is `key` (client `token`); `active` not in schema (derive from `revoked_at`/`expires_at`); `created_by` is integer (client expects `User`). |
| GET `/media/{folder}/{path}` | ➖ | ➖ | Avatars/editor images via URL. |

---

## Recommended action order

1. **Point `.env` / `.env.example`** `VITE_API_URL` → `http://192.168.2.25:8020/api`.
2. **Smoke-test one authenticated call** (login, then `GET /meta`, `GET /projects`, `GET /tasks`, `GET /tasks/{id}`) to confirm the `{data}` envelope and the `can{}`/shape questions flagged **VERIFY**.
3. **Add the envelope unwrap** in `data()` (`src/api/client.ts`/`endpoints.ts`). Clears most 🟡 items at once.
4. **Fix `/meta`** field mapping (🔴) — unblocks colors/icons/priorities everywhere.
5. **Rework `tasksApi.list`** (🔴): read paginated `data`, rename date filters, map `assignee_id="me"`→`mine`, decide array vs single on `category`/`priority`.
6. **Fix `/notifications`** meta (`unread_count`) and the notifications store.
7. **Map renamed model fields:** project `done_tasks_count`, observer `user`/`decided_by`, api-key `key`/`active`, app release shape, attachment id/urls.
8. **Behaviour:** hide entity create/delete UI (Odoo-managed); confirm `can{}` permission objects exist or derive gating from role.
9. Full regression pass over board, calendar, task sheet, comments, dashboard, analytics, settings.
