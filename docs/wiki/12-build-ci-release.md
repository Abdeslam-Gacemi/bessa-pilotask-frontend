# 12. Build, CI & release

## Local build

```bash
pnpm run build     # vue-tsc -b (type-check) → vite build → dist/
```

Vite output: `dist/` static assets, with `charts` and `editor` split into their own chunks
(`vite.config.ts`). `VITE_API_URL` is **baked in at build time**.

## CI — GitHub Actions

Two workflows under `.github/workflows/`.

### `ci.yml` — type-check & build
- **Triggers:** every push, every PR, and manual (`workflow_dispatch`).
- **Concurrency:** one run per ref; in-progress runs cancel.
- **Job `web`** (ubuntu): checkout → pnpm `12.14.0` → Node `22` (pnpm cache) →
  `pnpm install --frozen-lockfile` → `pnpm run build` with `VITE_API_URL=/api`.
- Gate for every change: it must type-check and build.

### `firebase-android.yml` — signed APK + distribution
Runs on push to `master` (and manually). Pipeline:
1. Build the web app with `VITE_API_URL` baked in.
2. `cap sync android`, restore `google-services.json`, decode the keystore, build a **signed
   release APK**. `versionCode = github.run_number`, `versionName = 1.0.<run_number>`.
3. Keep the APK as a build artifact (14 days).
4. **Upload to the backend** `POST /app/releases` (only if `APK_UPLOAD_KEY` is set) — the in-app
   download/update feed.
5. Upload to **Firebase App Distribution** for the `testers` group.

Full details, every GitHub secret/variable, the signing material, and how to mint the
`apk_upload` key: **[`../app-distribution.md`](../app-distribution.md)**.

## Versioning

- Native build/version numbers are derived from the CI run number (`1.0.<run_number>` /
  `versionCode = run_number`).
- Web app version is `package.json` `version` (`1.0.0`).

## Release channels

| Audience | How they get it |
|---|---|
| Web users | The deployed PWA; installable via Settings → InstallAppCard |
| Android testers | Firebase App Distribution (push notification + install) |
| Android (in-app) | Settings → AndroidAppCard download; installed app self-updates via `appUpdate.ts` |
| iOS | Xcode build / distribution (not automated here) |

## Pre-commit checklist

1. `pnpm run typecheck` is clean (CI builds will fail otherwise).
2. New user-facing strings exist in **all three** locales (`fr`, `en`, `ar`).
3. New colors/spacing use the `--pt-*` token utilities, not raw values.
4. Native-only code paths are guarded by `Capacitor.isNativePlatform()`.
5. Any new endpoint goes through `src/api/endpoints.ts` (never call `http` directly from a view).
