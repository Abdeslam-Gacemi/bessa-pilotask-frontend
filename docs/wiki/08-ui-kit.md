# 8. UI kit, composables & helpers

## The `Pt*` component kit — `src/components/ui/`

Reusable, design-token-driven building blocks used across every screen. Prefer these over raw
HTML so styling, theming, RTL, and a11y stay consistent.

| Component | Purpose |
|---|---|
| `PtButton`, `PtIconButton` | Primary/secondary/ghost buttons; icon-only variant |
| `PtIcon` | Renders a HugeIcon by name (registry in `plugins/icons.ts`) |
| `PtSheet` | Bottom sheet / side panel (the app's main modal surface) |
| `PtPopover` | Anchored popover menu |
| `PtConfirmDialog` | Confirm/destructive dialog (driven by `useConfirm`) |
| `PtField` | Labeled form field wrapper with error slot |
| `PtPasswordInput` | Password field with reveal toggle |
| `PtSelectChip`, `PtSegmented`, `PtSwitch` | Choice controls |
| `PtColorPicker`, `PtIconPicker` | Pick a palette color / table icon (from `meta`) |
| `PtUserPicker`, `PtLabelPicker` | Assignee / label selection |
| `PtAvatar`, `PtAvatarStack` | **Generated** initials avatars (name → stable color); `src` accepted but ignored |
| `PtProgress`, `PtRing` | Linear / circular progress |
| `PtSkeleton` | Loading placeholders |
| `PtEmpty` | Empty-state illustration + message |
| `PtMenuItem`, `PtBackButton`, `PtToaster` | Menu row, back nav, toast host |

> **Avatars:** `PtAvatar` always renders initials + a per-name color; it no longer loads remote
> images. See [Data model](06-data-model.md) and the commit history for the rationale.

## Composables — `src/composables/`

Reusable composition functions (all `use*`). Key ones:

| Composable | What it does |
|---|---|
| `useRequest` | "Latest wins" requests — a new call aborts the previous one via `AbortSignal` |
| `useApiError` | Turns a failed request into a human message (localized) |
| `useFormLock` | Tracks a pending request + scrolls to the first field error |
| `useOverlay` | One stack for every sheet/dialog/popover; `closeAllOverlays()` on navigation |
| `useConfirm` | Promise-based confirm dialogs (`PtConfirmDialog`) |
| `useToast` | Transient toasts (`PtToaster`) |
| `useAccess` | What the signed-in person can reach, for shaping screens/filters |
| `useBoardTasks` | Tasks of one table grouped by status; optimistic moves with rollback |
| `useTaskUi` | One global task drawer + task form, openable from any view |
| `useTaskBusy` | Tasks with a save in flight (drag, checkbox, menu) |
| `useTaskFilters` | Filter state for cross-project task lists (my tasks, calendar) |
| `useTaskSort` | Per-device remembered sort order |
| `useDates` | Locale-aware date helpers; recompute on language change |
| `useAttachmentUploads` | Comment attachment upload state |
| `useProfileSave` | Background-saves profile fields (theme, language, toggles) |
| `useNotificationTarget` | Resolves what an inbox row / tapped push points at |
| `useShake` | Fires `onShake` when the phone is shaken (a few sharp jolts) |

## Directives — `src/directives/`

- **`v-stagger="index"`** — list items rise in one after another on first render.
- **`v-media`** — on read-only rich text (`v-html`), images show a shimmer while they load.

Both registered globally in `main.ts`.

## Domain helpers — `src/domain/`

Pure, framework-free logic (easy to reason about and reuse):

- `calendar.ts` — week math (week starts Sunday).
- `filters.ts` — inclusive day ranges as `YYYY-MM-DD` (`""` = open end).
- `sort.ts` — task list ordering ("manual" keeps the board's drag order).
- `statusName.ts` — localized default status names.
- `tasks.ts` — per-priority chip colors (soft bg + strong fg).
- `timeline.ts` — layout math for the board timeline/Gantt view.

## Plugins — `src/plugins/`

- `i18n.ts` — vue-i18n setup; loads `locales/*`, sets document `lang`/`dir`.
- `dayjs.ts` — dayjs locales + plugins.
- `icons.ts` — registers the HugeIcons used by `PtIcon`.
