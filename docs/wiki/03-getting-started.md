# 3. Getting started

## Prerequisites

- **Node.js 22** (CI uses 22; `@types/node` targets 24).
- **pnpm** is the package manager — the lockfile is `pnpm-lock.yaml` (CI pins pnpm `12.14.0`).
- For native builds: **Android Studio** (+ JDK) and/or **Xcode**, and the Capacitor CLI (installed as a dev dep).

## Install

```bash
pnpm install          # CI uses: pnpm install --frozen-lockfile
```

## Scripts

From [`package.json`](../../package.json) (run with `pnpm run <script>`):

| Script | Command | Purpose |
|---|---|---|
| `dev` | `vite` | Dev server with HMR on `http://localhost:5173` |
| `build` | `vue-tsc -b && vite build` | Type-check, then bundle to `dist/` |
| `typecheck` | `vue-tsc -b` | Type-check only (run before committing) |
| `preview` | `vite preview` | Serve the built `dist/` locally |
| `cap:sync` | `npm run build && cap sync` | Build web, copy into native projects |
| `android` | `npm run cap:sync && cap open android` | Sync + open Android Studio |
| `ios` | `npm run cap:sync && cap open ios` | Sync + open Xcode |

> The `cap:*` scripts shell out with `npm run` internally, but you invoke them via pnpm
> (`pnpm run android`). Both resolve the same scripts.

## Environment variables

Vite env vars (prefix `VITE_`), read via `import.meta.env`:

| Variable | Used in | Meaning |
|---|---|---|
| `VITE_API_URL` | `src/api/client.ts` | API base URL. Falls back to `http://localhost:8000/api`. **Baked into the build** — for an APK it must be a publicly reachable host, not a LAN IP. |

Firebase web-push keys (if browser push is enabled) are read in `src/services/push.ts`; without
them the web app keeps only the in-app inbox. Native push uses `google-services.json` /
`GoogleService-Info.plist` in the native projects.

> Create a `.env` (or `.env.local`) at the frontend root with `VITE_API_URL=…` for local dev.
> See [Build, CI & release](12-build-ci-release.md) for how it's set in CI.

## Typical workflows

**Web dev:**
```bash
pnpm run dev          # code against a running API (VITE_API_URL)
pnpm run typecheck    # keep it tsc-clean
pnpm run build        # verify a production build
```

**Android:**
```bash
pnpm run android      # build web, cap sync, open Android Studio
```
Then run/sign in Android Studio, or let CI produce the signed APK (see page 12).

## Dev server note (native)

`capacitor.config.ts` uses `androidScheme: "http"` with `cleartext: true` and
`allowMixedContent: true` so the WebView can talk to a plain-HTTP API during development. For
production, point `VITE_API_URL` at an HTTPS host.
