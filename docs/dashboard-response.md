# Dashboard response (`GET /dashboard`) — by role

The managers'/viewers' home. **The JSON shape is identical for every role that can reach it;
only the *scope* of the data differs.** Source: `DashboardController`, `TaskResource`,
`ProjectPolicy`/`scopeVisibleTo`, and the `view-analytics` gate.

## Access — who gets a response at all

Both `GET /dashboard` and `GET /dashboard/{bucket}` call `Gate::authorize('view-analytics')`,
which is `hasOverview()`:

| Role | `hasOverview()` | Result |
|---|---|---|
| **super_admin** | always (Gate::before short-circuits) | **200** |
| **admin** | true (`seesWorkspace`) | **200** |
| **viewer** | true (`seesWorkspace`) | **200** |
| **user** that manages ≥1 project (project manager) | true (`managedProjectIds ≠ []`) | **200** |
| **user** that manages no project | false | **403 Forbidden** |

The frontend mirrors this with `session.hasOverview`; simple non-manager users are never routed
here (the route has `meta.workspace`/overview guards), so in practice only the four 200 rows hit it.

## Data scope — what the numbers cover (the real "by role" difference)

Every query runs through `tasks($user)` / `Project::visibleTo($user)`, then narrows:

| Role | Entities in scope | Projects/tasks counted |
|---|---|---|
| **super_admin** | all (global) | **everything** — all projects/tasks in the whole instance |
| **admin** (global, i.e. no entities assigned) | all | everything (same as super_admin scope) |
| **admin** (scoped to entities) | only `entityIds()` | all projects/tasks in **their entities** |
| **viewer** | only `entityIds()` (or all if global) | all projects/tasks in their entities — same scope as an admin, read-only |
| **user / project manager** | n/a | **only the projects they manage** (`whereIn managedProjectIds`) + their visible tasks |

So `counts`, `lists`, `projects`, `team`, `health`, `trend` are all computed over that scoped set.
`seesWorkspace()` (super_admin, admin, viewer) = entity-wide; otherwise = managed-projects-only.

## Response body (same shape for all 200 roles)

`GET /dashboard` → `DashboardOverview`:

```json
{
  "health": {
    "on_track": 82,        // % of open work neither late nor stalled (100 if no open work)
    "done_week": 31        // tasks completed in the last 7 days (today incl.)
  },
  "trend": [               // last 14 days, oldest first
    { "date": "2026-11-23", "created": 4, "completed": 2 }
    // … 14 entries
  ],
  "counts": {
    "overdue": 5,          // open, due_at < now
    "due_soon": 3,         // open, due within next 48h
    "unassigned": 2,       // open, no assignee
    "stalled": 4,          // open, not updated in 7 days
    "open": 40,            // all open tasks in live (non-archived) projects
    "done_today": 6        // completed since midnight
  },
  "lists": {               // top 8 per bucket, most-pressing first (TaskResource "card" shape)
    "overdue":    [ /* Task[] */ ],
    "due_soon":   [ /* Task[] */ ],
    "unassigned": [ /* Task[] */ ],
    "stalled":    [ /* Task[] */ ]
  },
  "projects": [            // at-risk projects, worst first, max 6; [] if none at risk
    {
      "id": 12, "name": "Integration ODOO", "color": "#2563eb", "icon": "rocket",
      "ends_on": "2026-06-30", "days_left": 41,
      "total": 80, "done": 52, "overdue": 3, "progress": 65,
      "risk": "overdue"    // "late" | "overdue" | "tight"  (never null — null-risk filtered out)
    }
  ],
  "team": [                // open work per assignee, most overdue/loaded first, max 8
    {
      "user": { "id": 5, "name": "Sara", "avatar_url": "https://…" },
      "open": 12, "overdue": 3, "due_soon": 2
    }
  ],
  "thresholds": { "stall_days": 7, "soon_hours": 48 }
}
```

### Task "card" shape inside `lists[*]`
`TaskResource` with only `status`, `assignees`, `board` eager-loaded (`self::CARD`). The route is
not `tasks.show`, so **`description` is omitted**. Each task still carries its own per-user
`can: { update, move, delete, comment, observers }` (see `can-permissions.md`). Example:

```json
{
  "id": 301, "board_id": 7, "status_id": 15, "title": "…",
  "priority": "high", "color": null,
  "start_at": null, "due_at": "2026-11-20T09:00:00.000000Z",
  "completed_at": null, "progress": 40, "position": 2, "archived_at": null,
  "is_overdue": true, "created_at": "…", "updated_at": "…",
  "status": { "id": 15, "name": "Doing", "color": "…", "category": "in_progress", "is_default": false },
  "assignees": [ { "id": 5, "name": "Sara", "avatar_url": "…" } ],
  "board": { "id": 7, "name": "Backlog", "color": null, "project_id": 12 },
  "can": { "update": true, "move": true, "delete": true, "comment": true, "observers": true }
}
```

### Possible values
- `health.on_track` / `project.progress`: integer 0–100.
- `priority`: `"urgent" | "high" | "medium" | "low"`.
- `status.category`: `"todo" | "in_progress" | "done" | "canceled"` (or `null`).
- `project.risk`: `"late"` (past end date, <100% done) · `"overdue"` (has overdue tasks) ·
  `"tight"` (≤14 days left and <70% done). Never `null` in the array (null-risk projects dropped).
- `project.days_left`: integer, negative when past `ends_on`; `null` when no `ends_on`.
- `team[*].avatar_url`: string URL or `null`.

## "See all" — `GET /dashboard/{bucket}`

`bucket` ∈ `overdue | due_soon | unassigned | stalled`. Same gate/scope as above. Returns a
**paginated** list (20/page) of the card-shaped tasks for that one tile:

```json
{
  "data": [ /* Task card[] */ ],
  "links": { "first": "…", "last": "…", "prev": null, "next": "…?page=2" },
  "meta": { "current_page": 1, "from": 1, "to": 20, "per_page": 20, "total": 37, "last_page": 2, "path": "…", "links": [ … ] }
}
```
Frontend: `tasksApi`/`dashboardApi.bucket(bucket, page)` → `Paginated<Task>`.

## Odoo port notes
- Gate the endpoint on `hasOverview()` → 403 otherwise.
- Scope by `seesWorkspace()`: entity-wide for super_admin/admin/viewer (all entities when global),
  else restrict tasks/projects to the user's **managed project ids**.
- Keep the exact keys/shape above; the frontend `DashboardOverview` type (`api/endpoints.ts`) is the contract.
