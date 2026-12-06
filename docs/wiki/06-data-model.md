# 6. Data model & permissions

All shapes are in [`src/types/models.ts`](../../src/types/models.ts). They mirror the backend
resources (Laravel/Odoo). Fields marked optional (`?`) are only present when the backend loads or
counts them.

## Enums / unions

```ts
Role            = "super_admin" | "admin" | "user" | "viewer";
Locale          = "fr" | "en" | "ar";
ThemePreference = "light" | "dark" | "system";
Priority        = "low" | "medium" | "high" | "urgent";
StatusCategory  = "todo" | "in_progress" | "done" | "canceled";
NotificationTopic = task_created | task_assigned | deadline_approaching | task_completed
                  | status_changed | mentioned | commented | item_changed | observed;
ReportFrequency = "daily" | "weekly" | "monthly";
ApiAbility      = "read" | "write" | "apk_upload";
```

## Core entities

### Entity
Company / branch / department. `{ id, name, color, icon, description, users_see_team_tasks?,
users_count?, projects_count? }`. Admins/users of an entity only reach its projects.

### User
`{ id, name, avatar_url, job_title, role, deleted?, entity_ids?, entities?, project_role?,
managed_project_ids?, email?, is_active?, locale?, theme?, last_login_at?, created_at?,
notification_preferences?, report_preferences?, allow_mentions? }`.
- `entity_ids: []` (or absent) ⇒ **global** user.
- `managed_project_ids` (self only) ⇒ projects this simple user manages.
- `avatar_url` is sent by the API but the UI now always renders a **generated** initials avatar
  (see `PtAvatar` in [UI kit](08-ui-kit.md)).

### Project
`{ id, name, description, color, icon, starts_on, ends_on, archived_at, created_at, entity_id?,
entity?, managers?, boards?, tasks_count?, done_count?, can? }`.

### Board (table)
`{ id, project_id, name, description, color, icon, users_see_team_tasks?, team_tasks_visible?,
position, archived_at?, created_at, project?, statuses?, tasks_count?, done_count?, can? }`.
- `users_see_team_tasks` — the table's own team-visibility setting (`null` = inherit entity → workspace).
- `team_tasks_visible` — the **effective** value (table > entity > workspace), on single-table responses.

### Status
`{ id, board_id, name, category|null, color, position, is_default, tasks_count? }`.
Four defaults carry a `category`; custom statuses have `category: null`.

### Task
`{ id, board_id, status_id, title, description?, priority, color, start_at, due_at, completed_at,
progress|null, position, archived_at?, is_overdue, created_at, updated_at, status?, board?, creator?,
assignees?, labels?, comments_count?, observers?, is_observer?, can? }`.
- `description` only on show/update/store responses.
- `progress` 0–100 or `null` (not tracked).
- `observers` — people with read-only access to this one task.

### Comment / Attachment
Comment `{ id, body, created_at, author?, mentions?, attachments?, can: { update, delete } }`.
Attachment — file on a comment; URLs are signed and expire after a couple of hours.

## The `can` object (per-user, per-object permissions)

Every Project/Board/Task (and Comment) carries a `can` computed server-side for the current user.
The UI shows/hides controls from it.

- **Project** `{ update, manage, administer }`
- **Board** `{ manage }` (only present when the board's `project` is loaded)
- **Task** `{ update, move, delete, comment, observers? }`
- **Comment** `{ update, delete }`

Full semantics, the manages/administers rules, and the Odoo-port checklist are in
[`../can-permissions.md`](../can-permissions.md).

## Reference data — `Meta`

Fetched once per session into the `meta` store: `colors`, `table_icons`, `priorities`,
`status_categories`, `roles`, `notification_topics`, `locales`, `deadline_warning_hours`,
`access`, `uploads` (allowed image/file extensions & sizes). The Odoo `/meta` field names are
remapped in `metaApi.get` (see [Architecture](05-architecture.md)).

## Pagination & analytics shapes

- **`Paginated<T>`** — `{ data, links, meta }` (used by users, activity, notifications, dashboard "see all").
- **`DashboardOverview`** — managers' home payload; see [`../dashboard-response.md`](../dashboard-response.md).
- **`AnalyticsReport`** — `by_priority`, `throughput` (created/completed per day), `people`
  (per-assignee load), etc.; scoped by `AnalyticsScopeType`.
- **`AppRelease`** — `{ available, platform?, version_name?, version_code?, size?, notes?, created_at?, download_url? }`.
- **`ApiKey` / `ApiAbility`** — machine keys with abilities; `apk_upload` gates APK publishing.
