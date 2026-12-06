# 11. Backend contract

The frontend talks to one REST API through [`src/api/endpoints.ts`](../../src/api/endpoints.ts)
over the single Axios client ([`src/api/client.ts`](../../src/api/client.ts)). The app was built
against **Laravel** and is being ported to **Odoo**; the wire shape is kept identical.

## Conventions

- **Base URL:** `VITE_API_URL` (fallback `http://localhost:8000/api`).
- **Auth:** `Authorization: Bearer <token>` (Sanctum-style personal access token). Obtained from
  `POST /auth/login`, stored by `tokenStore`. Machine-to-machine endpoints instead use
  `X-Api-Key` with an ability (see APK upload).
- **Language:** `Accept-Language` header from the active locale.
- **Resource envelope:** single resources and plain collections come wrapped as `{ data: … }`
  and are **unwrapped** client-side. Paginated bodies keep `{ data, links, meta }`; some bare
  bodies (`{ token, user }`, `{ count }`, `/meta`, notifications) are read as-is.
- **Errors:** non-2xx → `ApiError { message, status, fields, cancelled }`. `422` carries
  `fields` (per-input validation arrays); `401` triggers global sign-out.
- **Cancellation:** requests accept an `AbortSignal` (`CallOptions.signal`); `useRequest` aborts
  superseded calls.

## Endpoint map (by API group)

| Group | Endpoints (method path) |
|---|---|
| `authApi` | `GET /auth/challenge`, `POST /auth/login`, `GET /auth/me`, `POST /auth/logout`, `POST /profile` |
| `metaApi` | `GET /meta` (field names remapped to `Meta`) |
| `usersApi` | `GET /users`, `GET /users/directory`, `POST /users`, `PATCH /users/{id}`, `DELETE /users/{id}`, `GET /users/{id}/entity-impact` |
| `settingsApi` | `GET /settings/access`, `PUT /settings/access` |
| `entitiesApi` | `GET /entities`, `POST /entities`, `PATCH /entities/{id}`, `DELETE /entities/{id}` |
| `projectsApi` | `GET /projects`, `GET /projects/{id}`, `POST /projects`, `PATCH /projects/{id}`, `DELETE /projects/{id}` |
| `boardsApi` | `GET /boards/{id}`, `POST /projects/{pid}/boards`, `PATCH /boards/{id}`, `DELETE /boards/{id}`, statuses: `POST /boards/{id}/statuses`, `PATCH /statuses/{id}`, `PUT /boards/{id}/statuses/order`, `DELETE /statuses/{id}`, `GET /boards/{id}/activity` |
| `tasksApi` | `GET /tasks`, `GET /tasks/mine/count`, `GET /tasks/{id}`, `POST /boards/{bid}/tasks`, `PATCH /tasks/{id}`, `POST /tasks/{id}/move`, `DELETE /tasks/{id}`, `GET /tasks/{id}/activity`, `PUT /tasks/{id}/observers` |
| `commentsApi` | `GET /tasks/{id}/comments`, `POST /tasks/{id}/comments`, `PATCH /comments/{id}`, `DELETE /comments/{id}` |
| `attachmentsApi` | `POST /tasks/{id}/attachments`, `DELETE /attachments/{id}` |
| `labelsApi` | `GET /labels`, `POST /labels`, `PATCH /labels/{id}`, `DELETE /labels/{id}` |
| `uploadsApi` | `POST /uploads/images` (editor images) |
| `activityApi` | `GET /activity` (paginated, filterable) |
| `dashboardApi` | `GET /dashboard`, `GET /dashboard/{bucket}` |
| `analyticsApi` | `GET /analytics` |
| `appApi` | `GET /app/releases/latest` |
| `apiKeysApi` | `GET /api-keys`, `POST /api-keys`, `DELETE /api-keys/{id}` |
| `observerRequestsApi` | `GET /observer-requests/mine`, `GET /observer-requests`, `POST /observer-requests`, `POST /observer-requests/{id}/approve`, `POST /observer-requests/{id}/reject` |
| `notificationsApi` | `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all`, `POST /notifications/test`, `POST /device-tokens`, `DELETE /device-tokens` |

(Also used for APK publishing by CI: `POST /app/releases` with `X-Api-Key` + `apk_upload`.)

## Permissions returned to the client

Each Project/Board/Task/Comment carries a per-user **`can`** object the UI gates on. Semantics and
the Odoo-port checklist: **[`../can-permissions.md`](../can-permissions.md)**.

## Dashboard payload

`GET /dashboard` shape and how it's scoped per role: **[`../dashboard-response.md`](../dashboard-response.md)**.

## Porting to Odoo — what to preserve

1. Same URLs, verbs, and JSON shapes (the client depends on them).
2. The `{ data: … }` envelope rules (single/collection wrapped; paginated `{data,links,meta}`;
   bare `/meta`, `{token,user}`, `{count}`, notifications).
3. Bearer-token auth + `422` field errors + `401` for an invalid token.
4. The `can` objects and the dashboard scoping rules.
5. `/meta` may keep Odoo field names — `metaApi.get` already remaps them; keep that mapping in sync.
