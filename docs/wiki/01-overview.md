# 1. Overview

## What Pilotask is

Pilotask organizes work as **Projects → Tables → Tasks**:

- **Entity** — a company / branch / department. Users and admins belong to entities and only
  reach the projects of their entities. A user with *no* entity is **global** (sees all).
- **Project** — belongs to an entity, has managers, a color/icon, optional start/end dates.
- **Table** (called `Board` in code) — a Kanban board inside a project, with ordered **statuses**.
- **Status** — a column (e.g. To do / Doing / Done). Four defaults map to categories
  (`todo`, `in_progress`, `done`, `canceled`); custom statuses are free-form.
- **Task** — lives in a table under a status; has priority, dates, assignees, labels, progress,
  comments (with @mentions & attachments), and optional read-only **observers**.

## Who uses it (roles)

Defined in [`src/types/models.ts`](../../src/types/models.ts) as `Role` and enforced on both
the client (`session` store) and server (policies).

| Role | Sees | Can do |
|---|---|---|
| **super_admin** | everything, all entities | everything; admin screens (users, entities, activity log, settings) |
| **admin** | all projects/tasks in their entities (all if global) | manage projects, tables, tasks, labels; analytics |
| **viewer** | all projects/tasks & analytics in their entities | **read-only** |
| **user** (simple) | their own tasks; team tasks where visibility is on | work their assigned tasks; comment |
| **user + project manager** | adds full oversight of the projects they manage | manage those projects' tables & tasks; analytics scoped to them |

"Project manager" is not a separate role — it's a simple **user** named as manager on specific
projects (`managed_project_ids`). See [Data model & permissions](06-data-model.md).

Client-side role helpers live in [`src/stores/session.ts`](../../src/stores/session.ts):
`isSuperAdmin`, `canManage` (super_admin|admin), `isViewer`, `seesWorkspace`,
`isGlobal`, `isProjectManager`, `hasOverview`, `canCreate`, `managesProject(id)`.

## Platforms

One codebase, three targets:

- **Web / PWA** — served from `dist/`; installable, with a service worker (`/sw.js`) in production.
- **Android** — Capacitor wrapper (`@capacitor/android`), distributed as a signed APK
  (Firebase App Distribution + in-app download), **not** via the Play Store.
- **iOS** — Capacitor wrapper (`@capacitor/ios`).

Platform differences (token storage, push, haptics, back button, file opening) are isolated in
`src/services/*` and branch on `Capacitor.isNativePlatform()`. See [Mobile & Capacitor](10-mobile-capacitor.md).

## Languages

French (default), English, Arabic. Arabic switches the whole UI to **RTL**. Language is picked
per user (persisted) and sent to the API as `Accept-Language`. See [Styling & i18n](09-styling-i18n.md).

## Glossary (code ↔ product)

| Product term | Code term |
|---|---|
| Table | `Board` / `boards` |
| Column | `Status` |
| Workspace view (managers see whole projects) | `seesWorkspace` / `hasOverview` |
| Read-only share of a single task | `observer` / `ObserverRequest` |
| Reference lists (palette, icons, priorities…) | `Meta` / `meta` store |
