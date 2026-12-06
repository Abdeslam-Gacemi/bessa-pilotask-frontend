# 9. Styling & internationalization

## Tailwind CSS v4

Tailwind v4 is wired through the Vite plugin (`@tailwindcss/vite`) — **there is no
`tailwind.config.js`**. Everything lives in [`src/styles/main.css`](../../src/styles/main.css):

```css
@import "tailwindcss";
@import "@fontsource-variable/plus-jakarta-sans";
@import "@fontsource-variable/cairo";
@custom-variant dark (&:where(.dark, .dark *));
```

## Design tokens → Tailwind colors

Brand tokens are CSS variables on `:root` (light) and `.dark` (dark), then exposed to Tailwind as
color/font utilities via an `@theme inline` block. So `bg-surface`, `text-fg`, `text-muted`,
`bg-primary`, `text-danger`, `ring-line`, etc. all resolve to the `--pt-*` tokens and flip
automatically between light and dark.

| Token (`--pt-*`) | Tailwind utility | Light | Role |
|---|---|---|---|
| `--pt-bg` | `bg` | `#f3f2ee` | app background (warm paper) |
| `--pt-surface` / `-2` / `-3` | `surface`/`surface-2`/`surface-3` | `#fff` … | cards/layers |
| `--pt-border` | `line` | `#e6e3dc` | borders |
| `--pt-ink` / `--pt-text` | `ink` / `fg` | `#171e23` | headings / body text |
| `--pt-muted` / `--pt-subtle` | `muted` / `subtle` | greys | secondary text |
| `--pt-primary` (+`-soft`) | `primary` (+`primary-soft`) | `#326899` | action color (logo blue) |
| `--pt-danger` / `success` / `warning` (+ `-soft`) | same | — | semantic states |
| `--pt-on-ink` | `on-ink` | `#f6f5f1` | text on dark ink cards |

Shadows: `--pt-shadow`, `--pt-shadow-lg`. Always style with the token utilities (not raw hex) so
theming and contrast stay correct.

## Theming (light / dark / system)

Applied by the **`preferences` store** ([`src/stores/preferences.ts`](../../src/stores/preferences.ts)):
`root.classList.toggle("dark", dark)`. The user's `ThemePreference` is `light | dark | system`;
`system` follows `prefers-color-scheme`. `color-scheme` is set per theme for native form controls.

## Fonts

- **Latin UI:** Plus Jakarta Sans (variable).
- **Arabic UI:** Cairo (variable) — becomes the primary family under `[dir="rtl"]`.
- **Handwriting accent:** Caveat (self-hosted from `/public/fonts`), with Aref Ruqaa as the Arabic
  fallback for hand-styled text. Exposed as `--font-hand`.

`--font-sans` lists Jakarta then Cairo then system fallbacks.

## Internationalization (vue-i18n)

- Messages in [`src/locales/`](../../src/locales/): `fr.json` (default), `en.json`, `ar.json`.
- Set up in `src/plugins/i18n.ts`; used in templates via `$t('key')` / `t('key')`.
- In-app **help content** is authored separately per locale under `src/help/{fr,en,ar}.ts`.

### Language switching & RTL
The `preferences` store, on locale change:
```ts
document.documentElement.lang = value;              // "fr" | "en" | "ar"
document.documentElement.dir  = value === "ar" ? "rtl" : "ltr";
```
- `lang` is also read by the HTTP client and sent as `Accept-Language` (so the server localizes too).
- `dir="rtl"` flips layout; CSS has `[dir="rtl"]` rules (e.g. mirrored arrows/hands, Arabic font swap).
- Date formatting is locale-aware via `dayjs` + `composables/useDates.ts`, which recomputes when the
  language changes.

The locale switcher UI is `components/Brand/LocaleSwitch.vue` (+ `FlagIcon.vue`).

## Icons

Icons come from HugeIcons. Used ones are registered in `src/plugins/icons.ts` and rendered through
the `PtIcon` component by name — don't import icon SVGs ad hoc.

## Motion

- `v-stagger` entrance for lists; `<Transition mode="out-in">` between routed screens in `AppShell`
  (width/scroll reset happen off-screen between transitions).
- Respect `prefers-reduced-motion` where animations are heavy (e.g. Help view checks it).
