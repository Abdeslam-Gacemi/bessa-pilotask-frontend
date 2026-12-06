# Move / Copy endpoints — spec for the Odoo backend

The frontend adds "move" and "copy" for **tasks** and **tables (boards)**, including
**bulk** actions on several tasks at once. These endpoints must exist on the Odoo backend
with the exact URLs, payloads and responses below (ported from the reference backend).

Conventions (same as the rest of the API):
- Auth: `Authorization: Bearer <token>`; language via `Accept-Language`.
- Single resources come back in the `{ "data": … }` envelope and are unwrapped client-side.
- Errors: non-2xx → `{ message, status, fields }`; `422` carries per-field validation arrays.
- A returned **Task** / **Board** must be the **same shape** as `GET /tasks/{id}` / `GET /boards/{id}`
  (including its `can` object). See [`can-permissions.md`](can-permissions.md).
- "Move" = **transfer** (the original is relocated; same id). "Copy" = **duplicate** (a new row; new id).

---

## 1. Move a task to another table

```
POST /tasks/{id}/transfer
Body: { "board_id": <int> }
→ 200 { "data": <Task> }     // the SAME task (same id), now on board_id
```
- Reassign the task to `board_id`. Put it in that board's default/first status (or keep an
  equivalent status by category if one matches). Preserve assignees, labels, dates, comments,
  attachments, observers, progress.
- `403` if the caller can't manage the source or destination; `422 { board_id }` if invalid.

## 2. Copy a task into a table

```
POST /tasks/{id}/copy
Body: {
  "board_id": <int>,          // destination table (may be the same one)
  "title":    <string>,       // title for the copy (required; UI pre-fills "<name>")
  "dates":     <bool>,        // include start_at / due_at
  "labels":    <bool>,        // include labels
  "assignees": <bool>,        // include assignees
  "observers": <bool>         // include observers
}
→ 201 { "data": <Task> }      // a NEW task (new id)
```
- Always copies: title, description, priority, color. Copies dates/labels/assignees/observers
  **only when the matching flag is true**. Never copies comments, attachments or activity history.
- New task lands in the destination board's default/first status, progress reset to 0.

## 3. Move a table to another project

```
POST /boards/{id}/transfer
Body: { "project_id": <int> }
→ 200 { "data": <Board> }     // the SAME board (same id), now under project_id
```
- Reassign the board (and all its tasks/statuses) to `project_id`. Keep everything else.
- `403` if the caller can't manage source or destination project; `422 { project_id }` if invalid.

## 4. Copy a table into a project

```
POST /boards/{id}/copy
Body: {
  "project_id": <int>,        // destination project (may be the same one)
  "name":       <string>,     // name for the new table (required; UI pre-fills "<name>")
  "tasks":      <bool>,       // also duplicate the board's tasks
  "dates":      <bool>,       // (when tasks=true) include task dates
  "assignees":  <bool>,       // (when tasks=true) include task assignees
  "observers":  <bool>        // (when tasks=true) include task observers
}
→ 201 { "data": <Board> }     // a NEW board (new id), with its statuses duplicated
```
- Always duplicates the board's **statuses** (names/categories/colors/order), color and icon.
- Duplicates tasks only when `tasks=true`; for each copied task honor `dates`/`assignees`/`observers`
  (labels follow the board). Never copies comments/attachments/activity. `name` is required.

## 5. Bulk move tasks

```
POST /tasks/bulk/transfer
Body: { "task_ids": [<int>, …], "board_id": <int> }
→ 200 { "count": <int> }      // how many were moved (bare body, NOT enveloped)
```
- Same semantics as (1) applied to each task. Skip ids the caller can't move; `count` = actually moved.

## 6. Bulk copy tasks

```
POST /tasks/bulk/copy
Body: {
  "task_ids":  [<int>, …],
  "board_id":  <int>,         // one destination table for all
  "prefix":    <string|null>, // optional; prepended to each copy's title (e.g. "Copy ")
  "dates":     <bool>,
  "labels":    <bool>,
  "assignees": <bool>,
  "observers": <bool>
}
→ 201 { "count": <int> }      // how many copies were created (bare body, NOT enveloped)
```
- Same per-task copy rules as (2). Each new title = `prefix + original_title` (prefix optional).

---

## Response shapes

- Endpoints 1–4 return the full **Task** / **Board** resource in `{ "data": … }` — identical to
  `GET /tasks/{id}` / `GET /boards/{id}`, **including the per-user `can` object** (the UI re-gates
  actions on it after the move/copy).
- Endpoints 5–6 return a **bare** `{ "count": <int> }` (no `data` wrapper), matching other
  count endpoints (`/tasks/mine/count`).

## Permissions

- All six require the caller to be able to **manage** the relevant project(s)/board(s)
  (super_admin / admin, or a manager of the project). A task move/copy also needs manage rights
  on the **destination** board's project.
- Reject disallowed items with `403` (single) or silently skip them in bulk (reflected in `count`).

---

## Related requirements these flows depend on

These two gaps currently break the pickers used by move/copy (and ordinary creation). Fixing them
is part of making the feature work end-to-end:

### A. `GET /projects` must embed each project's `boards[]`
The destination **table** dropdown (and the "new task" table picker) is built from
`project.boards`. If `/projects` returns projects without a nested `boards` array, the dropdown is
empty / unselectable. Each project in the list must include:
```jsonc
{ "id": 3, "name": "…", /* … */, "boards": [ { "id": 7, "name": "Backlog", "color": "#2F7FD0", "icon": "folder-01", "project_id": 3 /* … */ } ] }
```

### B. `GET /meta` must return a non-empty `colors` map
Color pickers (project / table / task / status) render from `meta.colors`. If it's empty, no
swatches appear and creation can be blocked. Return a map of named hex colors, e.g.:
```jsonc
{ "colors": { "blue": "#2F7FD0", "green": "#22A06B", "amber": "#E8962E", "red": "#D1495B", "violet": "#8B6CF0", "teal": "#0EA5A4", "slate": "#64748B", "navy": "#326899" } }
```
(The frontend now ships a fallback palette so pickers aren't empty, but the backend should still
return the canonical set so saved colors match the brand.)

See also [`can-permissions.md`](can-permissions.md), [`dashboard-response.md`](dashboard-response.md),
and [`analytics-response.md`](analytics-response.md) for the other contracts the client depends on.
