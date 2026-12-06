# `GET /analytics` — response contract (what the frontend requires)

This is the exact shape the Analytics screen expects. The Odoo backend must return
**this** structure (the current flat response — `created`, `completed`, `by_status[]`,
`by_priority[]`, `by_assignee[]`, `trend[]` — does not match and crashes the UI).

Source of truth: `AnalyticsReport` in `src/types/models.ts`, consumed by
`src/views/Analytics/AnalyticsView.vue` via `analyticsApi.report` (`src/api/endpoints.ts`).

---

## Request

```
GET /analytics?scope=<scope>&id=<id>&from=<YYYY-MM-DD>&to=<YYYY-MM-DD>&entity_id=<id>
Authorization: Bearer <token>
Accept-Language: fr|en|ar
```

| Param | Type | Notes |
|---|---|---|
| `scope` | `"global" \| "project" \| "board" \| "user"` | Required. `global` = everything in view. |
| `id` | integer \| null | The project / board / user id when `scope` ≠ `global`; `null` for `global`. |
| `from` | date `YYYY-MM-DD` | Start of the period (inclusive). |
| `to` | date `YYYY-MM-DD` | End of the period (inclusive). |
| `entity_id` | integer \| null | Optional. Super admins narrow to one entity; omit/`null` = all permitted entities. |

**Scoping by role** (same JSON shape for everyone; only the data set differs):
- **super_admin / global admin** — all entities; may narrow with `entity_id`.
- **entity admin / viewer** — restricted to their entity(ies); `entity_id` ignored outside them.
- **project manager** — only the projects/boards/users they manage.
- Users without the analytics ability get **403** (the screen isn't shown to them).

---

## Response

Wrapped in the standard `{ "data": … }` envelope. All keys are **required** (send
empty arrays / `0` / `null`, never omit a key). Rates are numbers **0–100** or `null`
when not computable (e.g. nothing completed yet). An empty period returns the full
structure with `totals.total = 0` (the UI shows an empty state).

```jsonc
{
  "data": {
    "scope": {
      "type": "global",            // "global" | "project" | "board" | "user"
      "id": null,                  // integer | null (the scoped entity id)
      "from": "2026-11-07",        // echoes the requested period
      "to": "2026-12-06"
    },

    // ── Headline counters (current state within scope, except *_in_period) ──
    "totals": {
      "total": 15,                 // total tasks in scope (todo+in_progress+done+canceled)
      "open": 12,                  // not done and not canceled (todo + in_progress)
      "in_progress": 2,            // current count in the in_progress category
      "done": 3,                   // current count in the done category
      "canceled": 0,               // current count in the canceled category
      "overdue": 11,               // open tasks past due_at
      "created_in_period": 10,     // tasks created between from..to
      "completed_in_period": 3,    // tasks completed between from..to
      "completion_rate": 30,       // number 0..100 | null  (completed/created or similar)
      "on_time_rate": 33,          // number 0..100 | null  (completed on/before due)
      "avg_cycle_hours": 3120      // number | null — HOURS (not days) from create→done.
                                   // e.g. 130 days -> 3120. UI shows days when >= 48h.
    },

    // ── Category breakdown: OBJECT keyed by category, not an array ──
    // Keys: "todo" | "in_progress" | "done" | "canceled" | "custom". Omit a 0 key or send it.
    "by_category": {
      "todo": 10,
      "in_progress": 2,
      "done": 3,
      "canceled": 0
      // "custom": <n>   // optional: tasks in a custom (non-standard) status
    },

    // ── Priority breakdown: OBJECT keyed by priority, not an array ──
    // Keys: "low" | "medium" | "high" | "urgent".
    "by_priority": {
      "urgent": 1,
      "high": 0,
      "medium": 6,
      "low": 5
    },

    // ── Daily throughput for the chart. One entry per day in from..to. ──
    // NOTE the key is `throughput` (not `trend`) and the day key is `date` (single day).
    "throughput": [
      { "date": "2026-11-07", "created": 0, "completed": 0 },
      { "date": "2026-11-22", "created": 6, "completed": 0 },
      { "date": "2026-12-03", "created": 1, "completed": 2 }
      // … every day in the range
    ],

    // ── Per-person workload (the "Team" + "People" table) ──
    // NOTE the key is `people` (not `by_assignee`) and each row needs ALL fields below.
    "people": [
      {
        "user": { "id": 52, "name": "GACEMI", "avatar_url": null },  // or null for "unassigned"
        "assigned": 5,              // total tasks assigned to them in scope
        "open": 3,                  // their open tasks
        "done": 2,                  // their tasks currently done
        "completed_in_period": 2,   // their tasks completed in from..to
        "overdue": 1,               // their open tasks past due        ← MISSING in current Odoo resp.
        "due_soon": 0,              // optional
        "on_time_rate": 50          // number 0..100 | null             ← MISSING in current Odoo resp.
      }
    ],

    // ── Per-board progress (shown only for global/project scope). ──  ← MISSING in current Odoo resp.
    "boards": [
      {
        "board": { "id": 7, "name": "Backlog", "color": "#2F7FD0", "icon": null, "project_id": 3 }, // or null
        "total": 20,
        "done": 8,
        "progress": 40            // number 0..100
      }
    ],

    // ── Soonest upcoming (not-done) tasks by due date. ──             ← MISSING in current Odoo resp.
    "upcoming": [
      {
        "id": 123,
        "title": "Finalize contract",
        "board_id": 7,
        "due_at": "2026-12-10T00:00:00.000000Z",  // ISO 8601 | null
        "priority": "high",
        "assignees": [ { "id": 52, "name": "GACEMI", "avatar_url": null } ],
        "board": { "id": 7, "name": "Backlog", "color": "#2F7FD0" }
      }
    ]
  }
}
```

---

## Field reference

### `totals` (object, all keys required)
| Key | Type | Meaning |
|---|---|---|
| `total` | int | All tasks in scope. Drives the empty-state check — if `0`, the UI shows "no data". |
| `open` | int | Not done, not canceled. |
| `in_progress` | int | Current count in the `in_progress` category. |
| `done` | int | Current count in the `done` category. |
| `canceled` | int | Current count in the `canceled` category. |
| `overdue` | int | Open tasks whose `due_at` is in the past. |
| `created_in_period` | int | Created within `from..to`. |
| `completed_in_period` | int | Completed within `from..to`. |
| `completion_rate` | number 0–100 \| null | Percentage. `null` when undefined. |
| `on_time_rate` | number 0–100 \| null | Percentage completed on/before due. |
| `avg_cycle_hours` | number \| null | **Hours**, not days. Average create→done time. The UI prints days when ≥ 48h. |

### `by_category` (object)
Keys are `StatusCategory`: `todo`, `in_progress`, `done`, `canceled`, plus optional
`custom`. Values are integer counts. **Object map, not an array.** Missing keys are read as `0`.

### `by_priority` (object)
Keys are `Priority`: `low`, `medium`, `high`, `urgent`. Values are integer counts.
**Object map, not an array.** Missing keys are read as `0`.

### `throughput` (array)
One object per day in the range: `{ date: "YYYY-MM-DD", created: int, completed: int }`.
(Current Odoo field `trend` with `from`/`to` per row must become `throughput` with a single `date`.)

### `people` (array)
Per-assignee rows. `user` is `{ id, name, avatar_url }` or `null` (unassigned bucket).
Each row must include `assigned`, `open`, `done`, `completed_in_period`, `overdue`,
`on_time_rate` (and optional `due_soon`). The table sorts on `completed_in_period`,
`open`, `overdue`, `on_time_rate`.
(Current Odoo `by_assignee` only sends `completed`/`open` — it must be renamed to
`people` and add `assigned`, `done`, `completed_in_period`, `overdue`, `on_time_rate`.)

### `boards` (array)
Per-board progress: `board` = `{ id, name, color, icon, project_id }` or `null`,
plus `total`, `done`, `progress` (0–100). Send `[]` for `user` scope. **Not currently returned.**

### `upcoming` (array)
Soonest not-done tasks by `due_at`: `id`, `title`, `board_id`, `due_at` (ISO 8601 | null),
`priority`, `assignees[]` (`{id,name,avatar_url}`), `board` (`{id,name,color}`). **Not currently returned.**

---

## Delta vs the current Odoo response

The response you have now needs these changes to match the contract:

1. **Wrap counters under `totals`** (don't leave `created`/`completed`/`open`/`overdue`/rates at the top level). Add `total`, `in_progress`, `done`, `canceled`, `created_in_period`, `completed_in_period`.
2. **`avg_completion_days` → `totals.avg_cycle_hours`** (multiply by 24; it's hours).
3. **`by_status[] ` → `by_category{}`** — convert the array to an object keyed by category.
4. **`by_priority[]` → `by_priority{}`** — convert the array to an object keyed by priority.
5. **`trend[]` → `throughput[]`** — one row per day, key `date` (drop per-row `from`/`to`).
6. **`by_assignee[]` → `people[]`** — rename, and add `assigned`, `done`, `completed_in_period`, `overdue`, `on_time_rate` per row.
7. **Add `boards[]`** (per-board total/done/progress).
8. **Add `upcoming[]`** (soonest not-done tasks).
9. **Wrap `scope`/`id`/`from`/`to` under a `scope` object** (`{ type, id, from, to }`).
10. Keep the `{ "data": … }` envelope and send every key (empty array / `0` / `null`, never omitted).

See also [`can-permissions.md`](can-permissions.md) and [`dashboard-response.md`](dashboard-response.md)
for the other per-object contracts the client depends on.
