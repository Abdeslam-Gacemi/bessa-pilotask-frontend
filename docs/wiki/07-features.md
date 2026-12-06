# 7. Features

Each feature maps to a route (`src/router/index.ts`), a view under `src/views/`, and supporting
components/composables. Routes are gated by `meta` flags (see [Architecture](05-architecture.md)).

## Authentication
- **Route:** `/login` (`meta.guest`) → [`views/Auth/LoginView.vue`](../../src/views/Auth/LoginView.vue), form in `components/Auth/LoginForm.vue`.
- Email/password sign-in via `authApi.login`. A **hidden captcha** (`services/captcha.ts`) computes
  a proof-of-work nonce (sha256 with N leading zero bits) sent with the request — no user interaction.
- Token persisted by `tokenStore`; session restored on reload by `session.init()`.
- 401 anywhere → auto sign-out and redirect to `/login?redirect=…`.

## Home / dashboard
- **Route:** `/` → [`views/Home/DashboardView.vue`](../../src/views/Home/DashboardView.vue),
  which shows `ManagerHome.vue` for overview users and `HomeView.vue` otherwise.
- **Managers/viewers/project-managers** get the decision dashboard (`GET /dashboard`): health,
  14-day trend, four decision tiles (overdue / due soon / unassigned / stalled), at-risk projects,
  team load. Tiles expand via `components/Home/DecisionListSheet.vue`; rows are `DecisionTaskRow.vue`.
- Scope by role and the full response shape: [`../dashboard-response.md`](../dashboard-response.md).

## Projects
- **Routes:** `/projects` (list) and `/projects/:id` (detail) → `views/Project/`.
- List cached in the `projects` store (`load/upsert/remove`), with skeletons (`ProjectCardSkeleton.vue`).
- Create/edit via `components/Project/ProjectFormSheet.vue`; tables created via `BoardFormSheet.vue`.
- Controls shown from `project.can` (`update`/`manage`/`administer`).

## Tables (Kanban boards)
- **Route:** `/boards/:id` (`meta.fluid` — full-bleed) → [`views/Board/BoardView.vue`](../../src/views/Board/BoardView.vue).
- Three view modes: **Kanban** (`components/Board/KanbanBoard.vue`), **list** (`TaskListView.vue`),
  **timeline/Gantt** (`TimelineView.vue`, logic in `domain/timeline.ts`).
- Tasks grouped by status via `composables/useBoardTasks.ts`; **optimistic** drag & drop
  (`vue-draggable-plus`) with rollback on error. In-flight saves tracked by `useTaskBusy.ts`.
- Status columns managed in `StatusManagerSheet.vue` (add/rename/recolor/reorder, move tasks on delete).
- Default status names are localized per creator language (`domain/statusName.ts`).

## Tasks
- **Route:** `/tasks/:id` → `views/Task/TaskView.vue`; plus a global **task drawer** and **task form**
  available from any screen via `composables/useTaskUi.ts` (`TaskDrawer/TaskDrawer.vue`, `TaskFormSheet.vue`).
- Fields: title, rich-text description, priority (`PriorityChip`), dates (`DueChip`), assignees
  (`PtUserPicker`), labels (`PtLabelPicker`), progress (`TaskProgress`, background-saved via `ptBackground`).
- **Comments** (`TaskDrawer/CommentThread.vue`): rich text with **@mentions** (`components/Editor/RichEditor`)
  and file attachments (`components/Attachment/*`, uploaded then claimed by a comment).
- **Observers** — read-only share of a single task (`components/Observer/ObserverRequestSheet.vue`),
  gated by `task.can.observers`.
- Priority chip colors: `domain/tasks.ts`.

## My tasks
- **Route:** `/my-tasks` → `views/Task/MyTasksView.vue`. Cross-project list of tasks assigned to or
  shared with me. Open-count badge from the `myTasks` store (`tasksApi.mineCount`).
- Filtering/sorting via `useTaskFilters.ts` / `useTaskSort.ts` and the `Filter/*` components
  (`TaskFilterSheet`, `SortSheet`, `FilterChips`, `DateRangeField`).

## Calendar
- **Route:** `/calendar` → `views/Calendar/CalendarView.vue`. Tasks with dates laid out by week
  (`domain/calendar.ts`, weeks start Sunday). Shares the task filters.

## Analytics
- **Routes:** `/analytics` (`meta.workspace`) → `views/Analytics/AnalyticsView.vue`, and
  `/my-performance` → `MyPerformanceView.vue` (personal).
- `analyticsApi.report({ scope, id?, from?, to?, entity_id? })`. Charts via **ECharts**
  (`ThroughputChart.vue`, `BarList.vue`, `StatTile.vue`), period picker (`StatsPeriodPicker.vue`),
  team load (`TeamLoadList.vue`).
- **PDF export** (`services/reportExport.ts`): the DOM is rendered to an image (so Arabic/colors/charts
  match the screen), sliced into A4 pages, then downloaded or shared.

## Notifications
- **Route:** `/notifications` → `views/Notification/NotificationsView.vue`. Backed by the
  `notifications` store — **polled every minute** and refreshed when a push arrives; unread badge in the shell.
- `notificationsApi`: list (tolerant of envelope/array + `unread_count`), `read`, `readAll`, `test`,
  device-token register/unregister. Tapping a row opens its target via `composables/useNotificationTarget.ts`.

## Observer requests
- **Routes:** `/observer-requests` (`meta.decider` — inbox) and `/my-observer-requests` (mine) → `views/Observer/`.
- A person requests read-only access; a decider approves (picking tasks) or rejects. `observerRequestsApi`.

## Admin screens (super_admin unless noted)
- **Users** `/users` → `views/User/UsersView.vue` — CRUD, roles, entity membership, **entity-impact**
  preview (what a user loses when entities change).
- **Entities** `/entities` → `views/Entity/EntitiesView.vue`.
- **Labels** `/labels` (`meta.manager`) → `views/Label/LabelsView.vue`.
- **Activity log** `/activity` → `views/Activity/ActivityView.vue` — audit feed (`ActivityFeed/*`), filterable.

## Settings
- **Routes:** `/settings` (`views/Settings/SettingsView.vue`) + `/settings/:section` where section ∈
  `notifications | security | reports | access | mentions | apikeys` (`SettingsSectionView.vue`).
- Sections (components under `components/Settings/`):
  - **Profile** — name, job title, locale, theme, avatar; saved in background (`useProfileSave.ts`).
  - **NotificationSettings** — per-topic mail/push toggles.
  - **SecuritySettings** — password change (`PtPasswordInput`).
  - **ReportSettings** — daily/weekly/monthly report opt-ins.
  - **AccessSettings** (super admin) — workspace-wide team-visibility defaults.
  - **MentionSettings** (managers) — whether others may @mention you.
  - **ApiKeySettings** (super admin) — mint/revoke machine keys with abilities (`read`/`write`/`apk_upload`); token shown once.
  - **TeamVisibilityField**, **SidebarPreferences**, **SaveStatus** helpers.
  - **AndroidAppCard** / **InstallAppCard** — download the APK / install the PWA.

## Help
- **Route:** `/help` → `views/Help/HelpView.vue`. In-app articles authored per locale under
  `src/help/{fr,en,ar}.ts` (`HelpIndexList`, `HelpArticleCard`).

## App updates (native)
- `components/App/AppUpdatePrompt.vue` + `services/appUpdate.ts`: the installed Android app checks
  `appApi.latest()`, compares `version_code`, downloads the APK and hands it to the system installer.
  See [`../app-distribution.md`](../app-distribution.md).
