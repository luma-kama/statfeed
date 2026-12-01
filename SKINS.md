# HUD skins

A **skin** is a **visual-only** package for the live HUD: it changes colours, typography, "chrome",
assets and animation intensity, **without touching** data, logical layout, the DOM, ordering, text or
behaviour. Everything goes through **tokens**, **hooks** (classes and data-attributes) and
**ornament slots** that the core exposes. If it can't be done with those three, it isn't skin work.

The HUD lives in `web/src/hud/`. Built-in skins live in `web/src/hud/skins/`; skins you add yourself
can also live in a folder outside the install (next section), which is the easiest way to start.

## Typography (bundled font and its license)

The house typeface is **Rajdhani**, bundled through `@fontsource/rajdhani` (a dependency in
`web/package.json`) and imported in `web/src/main.tsx` (weights 500, 600 and 700, the ones the CSS
actually uses; `web/src/fonts.test.ts` checks it). It is served from the app's own bundle, with no
`local()` in the generated `@font-face`, so it does **not** depend on the font being installed on the
system, on any of the three surfaces (`portal`, `/hud` and `/overlay` share one entry point).

**License: SIL Open Font License 1.1** (Indian Type Foundry, 2014). It lets you bundle, redistribute
and modify the font freely, including inside software that is sold, as long as the font itself is not
sold on its own and the license travels with any redistribution. The full text is in [`OFL.txt`](OFL.txt).

**Attribution line to include in any redistribution of the font** (a skin kit, a credits page...):

> This Font Software is licensed under the SIL Open Font License, Version 1.1. Rajdhani
> Copyright (c) 2014, Indian Type Foundry (info@indiantypefoundry.com). This license is
> available with a FAQ at: http://scripts.sil.org/OFL

A skin kit that redistributes an OFL font, whether Rajdhani or another one you choose, must ship the
license text and the attribution line above (adapted to that font's name and copyright) next to its
`@font-face`. Don't ship a font whose license you can't read.

## Create a new built-in skin, step by step

1. Create `web/src/hud/skins/<id>/` with:
   - `manifest.ts`: `export const manifest: SkinManifest = { id, name, version, description }`.
   - `tokens.css`: **only** custom properties, scoped in `:root[data-theme="<id>"] { … }`.
   - `skin.css`: styling through the hooks, scoped in `[data-theme="<id>"] .hud-… { … }`.
   - `assets/` (optional): your own SVGs (see the convention below).
2. Register the manifest in `skins/registry.ts` (an `import`, then add it to the `SKINS` object).
3. Import the skin's CSS files in `hud/Hud.tsx`, next to the other `import './skins/...css'` lines.
4. Try it at `http://localhost:8123/hud?skin=<id>` (the query parameter beats the saved preference).
   To make it the default, change `DEFAULT_SKIN` in the registry.

The default skin is `broadcast`. The `reference` skin is the core's own look: the `:root` tokens in
`skins/tokens.css` already deliver it, and `reference/skin.css` is empty on purpose. Use it as a
skeleton.

## How a skin is applied and remembered

- `data-theme="<id>"` on `<html>` selects the skin (set by `useSkin.ts`). Switching only changes that
  attribute: **no reload, no remount, the match state is preserved** (the HUD store doesn't depend on
  the theme).
- Precedence: `?skin=<id>` > the saved preference (`GET /api/settings/skin`) > `DEFAULT_SKIN`.
- `data-state="idle|intro|stinger|live|goal_replay|paused|postgame|freeplay"` is also set on `<html>`:
  use it to style by screen phase (for example `:root[data-theme="x"][data-state="postgame"] …`).
  `freeplay` is free training (a match without a guid with the user alone; it doesn't count as a match).

## External skins: a folder outside the install

Besides the built-in skins (compiled into the bundle, above), the HUD loads skins from a **folder on
disk**, outside the install directory, so they survive an app update.

- **Where:** `%LOCALAPPDATA%\statfeed\skins\` on Windows; on Linux `$XDG_DATA_HOME/statfeed/skins/`
  (default `~/.local/share/statfeed/skins/`). For tests, the environment variable `STATFEED_SKINS_DIR`
  (an absolute path) replaces it, like `STATFEED_DATA_DIR` does for data.
- **Format: a flat folder**, one subfolder per skin, `skins/<id>/`:
  - `manifest.json`, **required**: `{ "id", "name", "author"?, "apiVersion"? }`. The `id` MUST equal the
    folder name, or the skin is refused.
  - `tokens.css`, **required**: the same format as a built-in skin: only custom properties, scoped in
    `:root[data-theme="<id>"] { … }`.
  - `skin.css`, **optional**: the same rule as always (hooks plus `var(--token)`, no magic values).
  - `tokens.css` and `skin.css` alone already make a valid skin, a theme you can write in twenty minutes.
- **Selection:** an external skin enters the same selection as the built-in ones: `?skin=<id>` or the
  saved preference work alike, and `data-theme` on `<html>` doesn't tell where a skin came from. Its CSS
  is added as a `<link>` to a file served by the app's own origin (`/skins/<id>/tokens.css`), compatible
  with the app's content security policy: never inline, never from another domain.
- **Safety:** the folder only serves files with an allowed extension (`.css`, `.json`, `.png`, `.jpg`,
  `.jpeg`, `.webp`, `.gif`, `.woff2`; never `.html`, `.js` or `.svg`; see `server/src/skins.ts`) and
  refuses a remote `url()` and any `@import` (remote or local) inside `tokens.css` or `skin.css`. By
  default the app opens no network connection of its own, and a skin can't open one. A refused skin
  appears in `GET /api/skins` with `valid: false` and a readable `reason`; the reason is never hidden.
- **Reload without restarting the server:** the server reads the folder from disk on every call, so an
  edited file is served on the next request. In the browser, **`Alt+R`** makes the active skin's
  `<link>` elements bypass the HTTP cache and fetches the catalogue again, which picks up an edited
  manifest or a new folder without an F5.
- A minimal working example is kept as a test fixture in `server/fixtures/skins/example-external/`.

## Available tokens (defined in `skins/tokens.css`)

Every visual decision is a token. A skin **redefines** the ones it wants in its scoped `tokens.css`.

- **Surfaces:** `--bg`, `--surface-0`, `--surface-1`, `--surface-2`, `--surface-inset`, `--border`, `--divider`, `--inner-light`.
- **Text:** `--text-primary`, `--text-secondary`, `--text-muted`.
- **Accents:** `--accent-score` (the amber of points), `--accent-me` (the user's green), `--positive`, `--negative`, `--danger`, `--neutral`, `--on-accent` (text on a vivid colour).
- **Stats (a colour per stat):** `--stat-goal`, `--stat-assist`, `--stat-save`, `--stat-shot`, `--stat-touch`, `--stat-demo`, `--stat-boost`.
- **Team (fallback when the API sends grey):** `--team-0-fallback`, `--team-1-fallback`, `--team-0-hi`, `--team-1-hi`.
- **Recurring / storyline:** `--accent-recurring`, `--recurring-glow`, `--recurring-0/1`, `--recurring-label`, `--recurring-ink`.
- **My card:** `--me-surface-0`, `--me-surface-1`. **Boost:** `--boost-grad-0`, `--ember-0`, `--ember-text`.
- **Typography:** `--font-display`, `--font-body`, `--tracking-caps`.
- **Geometry:** `--radius`, `--radius-pin`, `--edge-width`.
- **Effects:** `--shadow-panel`, `--glow-score`, `--glow-me`, `--fx-level` (0 = no decorative effects, 1 = default, 2 = maximum).
- **Motion:** `--dur-fast/base/slow/slower/pulse`, `--ease-broadcast`, `--ease-pop`.

**Team colour is not a skin token.** It comes from the API at runtime, corrected for contrast in the
core, and is injected inline as `--team` on each element. The skin decides **how** to apply it (alpha,
glow), never **which** it is. If you need both colours in an ornament, use
`--team-0-fallback`/`--team-1-fallback` (or read `--team` from the element).

## Hooks (style through them, never change the DOM)

Classes: `hud`, `panel`, `scorebar`, `team-block`, `center-block`, `clock`, `pp`, `pressure-track`,
`pcard`, `pcard-edge`, `pcard-score`, `stat-col`, `pcard-boost`, `topscorers`, `moment`, `rtable`,
`timeline`, `tl-reg`, `tl-axis`, `tl-pin`, `tl-dot`, `tl-tip`, `tl-ot`, `session-panel`, `idle`,
`intro`, `postgame`, `logo`, `roster-name`, `podium-result`, among others. On the waiting screen:
`idle-hero`, `status-pill` (+ `status-dot`), `session-board` (`sb-*`), `form-tower` (`tower-title`,
`tower-head`, `tower-row`, `tw-*`), `bests-ticker` (`ticker-*`), `odometer` (`odo-*`). On the free
training screen (phase `freeplay`): `training` (`tr-kicker`, `tr-arena`, `tr-stats`, `tr-stat`,
`tr-target`). On the goal screen (phase `goal_replay`): `goal-replay`, `gr-*`, `goal-mouth` (SVG:
`gm-net`, `gm-frame`, `gm-ground`, `gm-ball`, `gm-ring`, `gm-mark`), `shot-map` (SVG: `sm-field`,
`sm-mid`, `sm-center`, `sm-goal[.attacked]`, `sm-shot`, `sm-from`, `sm-to`).

Data-attributes: `data-team="0|1"`, `data-me`, `data-stat="goals|assists|saves|shots|touches|demos"`,
`data-weight="hi|mid|lo"`, `data-lane="0|1"` (pins), `data-window="today|week|month|all"` (form-tower
rows), `data-state` and `data-theme` (on `<html>`).

Icons: the core has an SVG set (`icons.tsx`) that inherits `currentColor`, so the colour comes from the
semantic token. A skin may provide an alternative set with the same names; the mapping from
stat/event to icon belongs to the core (it falls back to the default set when the skin doesn't cover a name).

## Ornament slots

Decorative elements enter only through the planned slots (`<div class="hud-ornament" data-slot="…">`),
empty in `reference`, which a skin fills through `background` or a pseudo-element:

- `data-slot="bg"`: a full-screen background layer (fixed, behind everything). Example: a diagonal texture.
- `data-slot="idle-emblem"`: covers the hero of the waiting screen (behind the wordmark and session).
  This is where a themed skin (a cup, a league...) puts its emblem or watermark pattern.

No slot, no ornament. Don't create new elements in the DOM.

## Asset convention (`skins/<id>/assets/`, built-in skins)

`ball.svg`, `bg-texture.svg`, `arena/<assetName>.svg` (the arena's raw name, for example
`EuroStadium_Night_P`), `moment/<goal|save|demo|crossbar|rare>.svg`, `icons/<name>.svg`. Missing assets
fall back to the core's. **Your own SVG only**: nothing extracted from the game or from third parties.
Themed skins are **inspired by** the theme: your own palette, typography and ornaments, never official
logos, emblems or trademarks.

## Not allowed (the tests and the contract stop it)

- A hex/rgb/hsl colour, a literal duration or a `cubic-bezier` **outside `tokens.css`**: the test
  `skins/tokens.test.ts` fails (it runs in `npm test`). Use `var(--token)` and `color-mix(…)`.
- Changing the DOM, ordering, content or text (labels such as GOALS or POINTS belong to the core),
  importing data, changing behaviour, adding or removing elements.
- Expensive effects (blur, filters, particles) that aren't behind `--fx-level` and don't respect
  `prefers-reduced-motion`. Animate only `transform` and `opacity`; no reflow in a loop.

## Data limits (the core always wins)

- **Boost and speed exist only for the user's team** (about 43% of opponents arrive without the key):
  the asymmetry of the cards is structural; an opponent has no boost cell.
- The API has no rank/MMR, player position, continuous ball position, weather or game mode.
- Displayed data is always real; no placeholder with an invented number.
