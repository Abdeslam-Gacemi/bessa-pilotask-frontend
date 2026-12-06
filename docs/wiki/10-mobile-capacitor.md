# 10. Mobile & Capacitor

One web codebase is wrapped natively with **Capacitor 8** for Android and iOS. Native concerns are
isolated in `src/services/*`, which branch on `Capacitor.isNativePlatform()` so the same components
run everywhere.

## Capacitor config — `capacitor.config.ts`

```ts
appId: "com.bessapilotask.app",
appName: "Pilotask",
webDir: "dist",
server: { androidScheme: "http", cleartext: true },
android: { allowMixedContent: true },
plugins: {
  SplashScreen: { launchShowDuration: 600, backgroundColor: "#F3F2EE", showSpinner: false },
  PushNotifications: { presentationOptions: ["badge", "sound", "alert"] },
}
```

> `cleartext`/`allowMixedContent` let the dev WebView reach a plain-HTTP API. Production builds
> should still point `VITE_API_URL` at HTTPS.

## Build commands

```bash
pnpm run cap:sync   # build web → copy into native projects
pnpm run android    # cap:sync + open Android Studio
pnpm run ios        # cap:sync + open Xcode
```

## Plugins in use

`@capacitor/app`, `filesystem`, `haptics`, `preferences`, `push-notifications`, `share`,
`splash-screen`, `status-bar`, plus `android`/`ios`/`core`/`cli`.

## Platform-branching services (`src/services/`)

| Service | Web | Native (phone) |
|---|---|---|
| `tokenStore.ts` | `localStorage` | `@capacitor/preferences` (survives WebView resets) |
| `push.ts` | Firebase web messaging (if web keys set) else in-app inbox only | Capacitor Push → FCM/APNs |
| `haptics.ts` | `navigator.vibrate` where available | Taptic engine / vibrator |
| `fileOpen.ts` | new tab (image/PDF) or download | save to app cache → system **share sheet** |
| `backButton.ts` | — | Android hardware **Back**: close overlay → router back → stay |
| `pwa.ts` | registers `/sw.js` in prod; tracks installability | no-op inside Capacitor |
| `appUpdate.ts` | — | in-app APK update check/download/install |

Haptics follow a small, consistent vocabulary; failures are silent (a bonus, never required).

## Push notifications

- **Native:** `push.ts` registers the device with Capacitor Push (FCM on Android via
  `google-services.json`, APNs on iOS) and posts the token to the API
  (`notificationsApi.registerDevice`). Presentation options: badge, sound, alert.
- **Web:** Firebase web messaging when web keys are configured; otherwise the app relies on the
  polled in-app inbox (the `notifications` store polls every minute).
- A tapped push resolves its target via `useNotificationTarget` (opens the task sheet or the named screen).
- Settings → test alert hits `notificationsApi.test` (inbox + mail + push).

## Android back button — `services/backButton.ts`

Installed in `main.ts` (`installBackButton(router)`). Priority:
1. If an overlay/sheet/popover is open → close the top-most one (`useOverlay`).
2. Else navigate back in router history.
3. Else let the OS handle it (exit).

## Splash & status bar

Splash screen shows ~600ms on the paper background with no spinner; the status bar is managed via
`@capacitor/status-bar` to match the theme.

## PWA (web only)

`services/pwa.ts` registers `/sw.js` in production builds and tracks whether the browser can
install Pilotask, so **Settings → InstallAppCard** can offer "Add to home screen". Never active
inside Capacitor.

## App distribution & updates

The Android app is **not** on the Play Store — it's a signed APK delivered via Firebase App
Distribution (testers) and an in-app download/update feed from the backend. Full pipeline, the
signing secrets, and the `apk_upload` key: **[`../app-distribution.md`](../app-distribution.md)**.
