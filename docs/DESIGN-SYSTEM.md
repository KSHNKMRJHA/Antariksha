# Antariksha Studio — Spatial Glass design system

Written 2026-12-19. This is for people and coding agents who change the UI. Read it before
you add a panel, a control or a colour. It follows the Astryx approach (Meta's open design
system): a theme is only a set of CSS custom properties, every part follows the same few
conventions, and the conventions are written down so a person and an agent build the same way.

## 1. Files and load order

| Order | File | Owns |
|---|---|---|
| 1 | `web/styles.css` | v1.2 base layout and HUD (do not restyle here) |
| 2 | `web/studio.css` | studio themes (`html[data-studio-theme]`), studio parts |
| 3 | `web/ui/ux.css` + `ux.js` | the interaction kit (motion and feedback helpers) |
| 4 | `web/ui/spatial.css` + `spatial.js` | **the material**: glass, light, depth, tokens; applies the kit to the v1.2 HUD |
| 5 | `web/ui/touch.css` + `touch.js` | **touch layout** (phones, tablets, the mobile apps): the only file that changes layout for small screens. See §10 |

`index.html` links all five stylesheets in `<head>` (no flash) and boots `initSpatial()` and `initTouch()` after
`studio.js`. `spatial.css` only re-skins: it never changes layout or markup.

## 2. The model: three planes in front of the sky

| Plane | Parts | Face | Shadow | Blur | Radius |
|---|---|---|---|---|---|
| 1 anchored HUD | top bar, edge orbs, edge windows, timeline, top pills | `--sg-face-1` | `--sg-shadow-1` | `--sg-blur-1` | `--sg-r-1` 22px (pills 999px) |
| 2 floating | settings sheet, palette, shortcuts, media, explorers (`.studio-surface`) | `--sg-face-2` | `--sg-shadow-2` | `--sg-blur-2` | `--sg-r-2` 26px |
| 3 transient | menus, pops, dialogs, toasts, Space HUD | `--sg-face-3` | `--sg-shadow-3` | `--sg-blur-3` | `--sg-r-3` 18px |

Rules:
- **Dark-mode depth.** Each plane up is lighter (OKLCH L 0.205 → 0.235 → 0.27), not only more
  shadowed. A hovered or focused edge window moves up to the plane-2 face.
- **One key light.** `spatial.js` aims a light at the pointer (above-left when idle). Each
  surface gets a sheen at the light (`--sg-lx/--sg-ly`) and a lit 1px rim on the edge facing it
  (`--sg-la`; edge windows use the inset-shadow rim `--sg-ox/--sg-oy`, because they scroll).
- **Parallax.** The HUD planes shift up to 4px against the pointer, the palette 7px, and the star
  layer 6px with it. Never more: it is depth, not motion.
- The documentary player (`.studio-cosmos` and its sheet) is excluded: text over video needs its
  near-opaque face.

## 3. Tokens (OKLCH)

A theme is a **hue and a chroma** — nothing else:

```css
html[data-studio-theme="saffron"] { --sg-h: 62; --sg-c: 0.13; }
```

Everything is derived from it: faces, `--sg-control`, `--sg-well` (inputs sit *below* the face),
`--sg-accent / -strong / -soft / -glow`, shadows tinted with the hue. Daylight
(`body[data-theme="day"]`) re-derives the same names for light glass and multiplies shadows.

Borders are **alpha hairlines**: `--sg-hairline` (10% of ink) and `--sg-border` (16%). They read
on any face and in both modes. Never use a hex border.

The older names (`--studio-accent`, `--ux-accent`, `--ux-elev-*`, `--line`, `--surface-*`) are
aliases of the `--sg-*` tokens, so v1.2 and studio rules follow the material automatically.

**Adding colour:** take it from a token. If none fits, add a `--sg-*` token derived from
`--sg-h/--sg-c` in `spatial.css` §1 — never a hex value in a module.

## 4. Shape

- **Concentric radii.** Inner radius = outer radius − the padding between them:
  `--sg-r-inner: max(6px, calc(var(--sg-r) - var(--sg-pad)))`, declared on each surface.
  Segment pills: `r-inner − 4 − segment padding`.
- **Matched icon weight.** Stroke 1.7 next to 12–13px medium text, 1.9 next to semibold
  (tabs, pills). Use `icon()` from `ux.js`, not text glyphs (◐ ● ▶ ×).
- **Wells.** Inputs and selects: `--sg-well`, inset shadow, hairline; focus = accent border plus a
  3px `--sg-accent-soft` ring.

## 5. Motion

Curves: `--sg-ease` (slow out, for entrances and moves), `--ux-ease-in` (quick exits),
`--sg-spring` (small, honest overshoot). Durations 120 / 200 / 320 / 480ms. Exits are shorter
than entrances. Every movement collapses under Reduce motion (the studio setting or the OS);
feedback (colour, pulse ring) stays.

| Principle | Where |
|---|---|
| Anticipation | the orb bead dips on press before its window comes out |
| Slow in / slow out | the light follows the pointer exponentially; windows morph with a spring |
| Staggering | window content and first-filled lists arrive 24–26ms apart, capped at 300ms |
| Arcs | `flyArc()` for "saved" (bookmark → tab) |
| Secondary action | the orb icon turns as its label lifts; the switch track colours 60ms after the knob |
| Exaggeration | only the orb bump (1.18) when a window folds back, and spring overshoot |
| Timing | the glide pill's duration grows with the distance it travels |

## 6. Interaction patterns: where each one belongs

| Pattern | Use it on | Never on | Where it is now |
|---|---|---|---|
| Expand the same element | a panel that has a launcher | — | edge windows morph out of their orb and fold back into it (`spatial.js`); cosmos sheet |
| Tab pill glide | **exclusive** choices | multi-select rows | `.segmented-control`, `.segmented-mini`, `.mode-tabs`, `.studio-seg`, `.studio-tabs`, tab bars |
| Toggle squash | on/off settings | actions | `.studio-switch`, v1.2 layer checkboxes (now switches) |
| Hold to confirm | destructive, irreversible actions | anything reversible or frequent | reset all, delete bookmark, clear recents, cosmos reset |
| Magnetic | isolated, frequently used targets | dense or scrolling lists | edge orbs (short reach, they're stacked), top pills, small chrome buttons |
| Button → progress | actions that take > 400ms | instant or rapidly repeated actions | Travel, Apply epoch, Load model/craft, +50K records, Save & exit |
| Pulse to confirm | the end of a real operation | every click | progress end, hold end, saves |
| Skeleton hand-off | lists that load | — | object list, data library (CSS `:empty`), media library |
| Origin-aware pop | menus and popovers | centred dialogs | studio menus, filter dock |
| Search expand | a search that's secondary | the main palette input | Explore search, cosmos languages, media search |
| Velocity tilt | something being dragged | static cards | media screen drag |
| Pointer tilt | single feature cards | lists, small buttons | credits cards |
| Rubber band | scroll ends | — | edge windows, sheets, media, data library |
| Crossfade icon with blur | a control whose state changes its icon | — | play/pause, transport HUD, tab bar "more" |
| Reveal with mask | one title per scene change | body text | cosmos chapter titles |
| Stage the focus | overlays and the active panel | — | sheets push the HUD back; the window under the pointer comes forward, others dim |
| Virtualised grid | collections of more than ~500 items | short lists (use the skeleton hand-off) | APOD gallery (`web/ui/gallery.js`): pooled tiles placed with transforms, rows ±2 rendered, thumbnail queue 6 at a time with one retry, year rail synced to the scroll |
| Step-back Esc | an overlay with a nested view (detail inside a grid) | flat overlays | APOD gallery: the overlay sets `panel.__dismiss()`; studio.js calls it first, so Esc closes the detail, then the gallery |

## 7. UX laws

- **Fitts.** Hit targets ≥ 24px; small chrome gets an invisible `::before/::after` of −5 to −7px.
  Edge orbs sit on screen edges (infinite depth) and are magnetic.
- **Hick.** Long choices are grouped: the 34 catalog datasets are in 6 groups (`index.html`, kept
  by `app.js` when it narrows the list to what's installed). The palette shows "Frequent" first.
- **Frequency of use.** `frecency` in the palette and the cosmos language list. Orbs are never
  reordered by use: stable positions beat adaptivity for spatial memory.
- **Doherty.** Every control answers within 100ms (a press squash); anything longer than ~400ms
  shows progress on the control that started it.

## 8. Performance

Glass is GPU work (backdrop blur) and the light is style work. Battery quality
(`data-sg-lite="on"`) removes the blur and freezes the light. The light loop reads all rects
first and then writes, writes only changed values, aims at ~30fps and sleeps when the pointer is
still. Never add a subtree `MutationObserver` on `body`.

## 9. Known follow-ups (from the 2026-12-19 multi-agent review)

1. Move the four stylesheets into `@layer base, studio, kit, material` and drop the `!important`s in
   `spatial.css` (about 45 now).
2. Derive `--violet/--mint` in `studio.css` themes from `--sg-h/--sg-c` (one seed per theme).
3. Replace the `#dataStatus` class sniffing with a small event bus (`busy:start/end`, `prefs:change`).
4. Split `studio.js` (sheet, palette, shortcuts, tour, top bar, exit) without changing behaviour.
5. Replace text glyph icons in `index.html` (▶ Play, ● Rec, ◐ ● ✦) with `swapHtml()` icons.
6. Skeletons in missions, instruments and explorer lists; progress on the CSV export and the
   Milky Way volume download.

## 10. Touch layout (`web/ui/touch.css`, `touch.js`)

Added 2026-12-20 for phones and the Android/iOS apps. Desktop (fine pointer, wide window) matches
none of it.

| Query | What changes |
|---|---|
| `(pointer: coarse)` | no HUD parallax (a tap is not a hover, and `translate` would trap fixed sheets); 40px+ targets; keyboard hints hidden |
| `(max-width: 640px)` | Interface scale forced to 1; top bar = emblem + icon pills, workspace tabs scroll; the three orb rails become one dock row (3 · time · 3) over a full-width two-row scrubber; HUD windows open as **bottom sheets**, one at a time, with a grab handle |
| `(max-height: 500px)` landscape | compact top bar, icon pills, scrubber between the side rails |

`touch.js` rules: opening a window folds the others through their own minimize buttons; drag the
sheet chrome down (or flick) to fold it; a still tap on the sky folds it. While a sheet is up,
`html.tl-sheet-open` hides the dock and scrubber. The 3D view's gestures (one finger orbits,
pinch zooms, two fingers pan) are three.js OrbitControls in `scene.js`.

When you add a HUD window or a fixed studio surface, check it at 390×844 and 844×390.
