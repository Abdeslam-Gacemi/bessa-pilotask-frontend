# 2. Tech stack

Versions are from [`package.json`](../../package.json). `^` = minor-compatible.

## Core framework

| Package | Ver | Role |
|---|---|---|
| `vue` | ^3.5.24 | UI framework — all components use `<script setup lang="ts">` |
| `vue-router` | ^4.6.4 | Routing + navigation guards (auth/role gating) |
| `pinia` | ^3.0.3 | State stores (session, projects, meta, notifications, …) |
| `typescript` | ~5.9.3 | Types throughout; `vue-tsc` type-checks `.vue` files |
| `vite` | ^7.2.4 | Dev server + bundler |
| `@vitejs/plugin-vue` | ^6.0.0 | Vue SFC support in Vite |

## Styling

| Package | Ver | Role |
|---|---|---|
| `tailwindcss` | ^4.1.0 | Utility CSS (v4 — config lives in CSS, not `tailwind.config.js`) |
| `@tailwindcss/vite` | ^4.1.0 | Tailwind v4 Vite plugin |
| `@fontsource-variable/plus-jakarta-sans` | ^5.2.7 | Latin UI font |
| `@fontsource-variable/cairo` | ^5.2.7 | Arabic UI font |

## Icons

| Package | Ver | Role |
|---|---|---|
| `@hugeicons/vue` | ^1.0.7 | Icon component |
| `@hugeicons/core-free-icons` | ^4.2.2 | Icon set (registered in `src/plugins/icons.ts`, used via `PtIcon`) |

## Internationalization & dates

| Package | Ver | Role |
|---|---|---|
| `vue-i18n` | ^11.1.0 | Translations (`src/locales/{fr,en,ar}.json`), RTL for Arabic |
| `dayjs` | ^1.11.13 | Date formatting/math (locale-aware; set up in `src/plugins/dayjs.ts`) |

## Rich text & editor

| Package | Ver | Role |
|---|---|---|
| `@tiptap/vue-3`, `@tiptap/starter-kit`, `@tiptap/pm`, `@tiptap/extensions` | ^3.0.0 | Rich text editor (task/comment bodies) |
| `@tiptap/extension-mention`, `@tiptap/suggestion` | ^3.0.0 | `@mention` of users in comments |

Bundled as a separate `editor` chunk (see `vite.config.ts` `manualChunks`).

## Charts & export

| Package | Ver | Role |
|---|---|---|
| `echarts` + `vue-echarts` | ^6 / ^8 | Analytics charts (throughput, distributions). Separate `charts` chunk |
| `html-to-image` | ^1.11.13 | Renders the analytics DOM to an image for PDF |
| `jspdf` | ^4.2.1 | Builds the exported analytics PDF (`services/reportExport.ts`) |

## Native (Capacitor 8)

All `^8.x`: `@capacitor/core`, `/cli`, `/android`, `/ios`, plus plugins `app`, `filesystem`,
`haptics`, `preferences`, `push-notifications`, `share`, `splash-screen`, `status-bar`.
See [Mobile & Capacitor](10-mobile-capacitor.md).

## Networking, utils, misc

| Package | Ver | Role |
|---|---|---|
| `axios` | ^1.13.2 | The one HTTP client (`src/api/client.ts`) |
| `@vueuse/core` | ^14.1.0 | Composition utilities |
| `lodash-es` | ^4.17.21 | Small helpers (tree-shakeable) |
| `firebase` | ^11.10.0 | Web push (FCM) + native push config |
| `vue-draggable-plus` | ^0.6.0 | Drag & drop for Kanban columns/cards and status ordering |

## Tooling notes

- **No ESLint/Prettier config in `package.json`** — type safety is enforced via `vue-tsc`
  (`npm run typecheck`). Keep code `tsc`-clean.
- **Path alias:** `@` → `src` (`vite.config.ts` + `tsconfig`).
- **Manual chunks:** `charts` and `editor` are split out to keep the main bundle small
  (`chunkSizeWarningLimit: 900`).
