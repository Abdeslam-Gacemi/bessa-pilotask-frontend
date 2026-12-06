# Pilotask Frontend — Developer Wiki

Pilotask is a project / table / task manager for BPI (Bessa Promotion Immobilier) teams,
delivered as one Vue 3 codebase that runs as a **web app (PWA)**, an **Android app**, and an
**iOS app** (all via Capacitor). This wiki documents the frontend: its stack, structure,
architecture, data model, features, and how it talks to the backend.

> The app was originally built against a **Laravel** API and is being migrated to an **Odoo**
> backend. The `master` branch targets Odoo; the Laravel adaptation lives under `app/laravel-api`.
> The HTTP contract (envelopes, auth, resources) is the same shape — see
> [Backend contract](11-backend-contract.md).

## Table of contents

| # | Page | What's inside |
|---|---|---|
| 1 | [Overview](01-overview.md) | What the product is, roles, platforms, glossary |
| 2 | [Tech stack](02-tech-stack.md) | Every runtime & dev dependency and why it's here |
| 3 | [Getting started](03-getting-started.md) | Install, scripts, env vars, dev/build/preview |
| 4 | [Project structure](04-project-structure.md) | The `src/` tree, folder by folder |
| 5 | [Architecture](05-architecture.md) | Bootstrap, HTTP client, API layer, stores, routing, auth |
| 6 | [Data model & permissions](06-data-model.md) | Entities, roles, the `can` object |
| 7 | [Features](07-features.md) | Each screen/feature and the code behind it |
| 8 | [UI kit, composables & helpers](08-ui-kit.md) | `Pt*` components, composables, directives, domain helpers |
| 9 | [Styling & i18n](09-styling-i18n.md) | Tailwind v4, design tokens, theming, RTL, fonts, icons |
| 10 | [Mobile & Capacitor](10-mobile-capacitor.md) | Native wrappers, push, haptics, back button, PWA |
| 11 | [Backend contract](11-backend-contract.md) | Response envelope, auth, errors, endpoint map |
| 12 | [Build, CI & release](12-build-ci-release.md) | Build pipeline, CI, APK publishing & in-app updates |

## Companion reference docs

Deep-dive docs that predate this wiki and are linked from the relevant pages:

- [`../app-distribution.md`](../app-distribution.md) — Android build → publish → in-app download/update pipeline.
- [`../can-permissions.md`](../can-permissions.md) — the per-object `can` permission object on Project/Board/Task.
- [`../dashboard-response.md`](../dashboard-response.md) — the `GET /dashboard` response shape and how it's scoped by role.

## At a glance

- **Framework:** Vue 3.5 (`<script setup>` + TypeScript), Vite 7, Pinia 3, Vue Router 4.
- **Styling:** Tailwind CSS v4 (via `@tailwindcss/vite`), CSS design tokens, light/dark + RTL.
- **i18n:** vue-i18n with French (default), English, Arabic (RTL).
- **Native:** Capacitor 8 (Android + iOS), Firebase push, PWA service worker on the web.
- **Editor / charts:** TipTap 3 (rich text + @mentions), ECharts via vue-echarts.
- **HTTP:** a single Axios client with a bearer token, error normalization, and write-locking.
