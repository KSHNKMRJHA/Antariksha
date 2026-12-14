# Antariksha Mobile — Deep Multi-Agent UI/UX Research & Audit Log

**Date:** 2026-12-14  
**Target:** `d:\Project\solar_map\mobile\` (Android Capacitor WebGL2 app, `411dp` portrait baseline, API 26–37)  
**Constraint:** Read-only audit (`final/v1.0/`, `final/v1.2/`, and desktop `server.py` untouched; no code edits made yet)  
**Participating Research Agents:**
1. **Agent 1 — Astronomy UX Researcher** (`6ed699e2-e206-4dda-9ad4-a10915c81aa5`)
2. **Agent 2 — Android UI Systems Architect** (`0ef7a59e-b050-4d58-91b4-bdf4e78c9095`)
3. **Agent 3 — Scene & Label LOD Engineer** (`8857fe9e-de5e-4f57-a23d-f8fd26046ff4`)
4. **Agent 4 — HUD Feature Inventory Auditor** (`b2d2f50a-213f-43a6-b763-3d3fe35d6a0c`)

---

## Executive Synthesis: Unified Android UI/UX Direction (Combining Proven Mobile Patterns + Unique Identity)

Cross-referencing all four specialist reports resolves every bug currently visible on Android (`#winTimeline` overlap, broken Fullscreen button, clickable `<a href="#">` brand bar, dark status-bar clock, splash bleed-through, WebGL layer flicker, and oversized fixed labels) while preserving **100% of existing functionality** across all 7 panels, 34 OpenSpace catalogs, 354 cards, DE430 SPICE, and SGP4 satellites:

1. **Pure Edge-to-Edge Canvas + Single-Tap Zen Immersion:**
   - Remove `#fullscreenButton` on Android native (`BridgeWebChromeClient.onShowCustomView` immediately cancels DOM fullscreen while `EdgeToEdge` already fills the viewport).
   - Remove clickable `<a class="brand" href="#">` navbar chrome on the active canvas; show logo/credits cleanly on launch splash & About sheet, leaving only a sleek non-clickable contextual pill/mode selector + Overflow (`⋯`) below white/light Android status bars (`SystemBarStyle.dark(Color.TRANSPARENT)` + soft top protective gradient).
   - Move `#sceneLoad` outside `#sceneWrap` (`z-index: 100`) and sync `.scene-load` fade with initial label ramp so zero UI bleeds through splash or pops in asynchronously.
2. **One-Handed 4-Slot M3 Expressive Floating Pill + Single Context Bottom Sheet (Zero Overlay Collisions):**
   - Replace all 3 stacked `.edge-rail` rows (`z-index: 18`) and 7 colliding desktop panes (`z-index: 5`) with **one `64dp` floating bottom pill** (`Explore` · `Layers` · `Time` · `Inspect`, `>= 48dp` hitboxes, `>= 24dp` horizontal clear of Android predictive-back edges).
   - **Time Control (*Nadivalaya* Curved Vernier Scrubber):** Tapping `Time` swaps the bottom pill / opens one dedicated bottom sheet (`z-index: 35`) with a thumb-arc horizontal **Nadivalaya Vernier Scrubber** + offset floating epoch loupe + quick-jump chips (`-1d`, `-1h`, `▶ Play`, `+1h`, `+1d`), safety-separated **`Live Now`** pill, and clean multi-year calendar escape hatch — **zero overlays can pop over or under it**.
   - **Object Info (*Samrat* Transit Curve Peek Sheet):** Tapping any planet, star, or constellation opens a compact non-modal peek sheet (`Alt · Az · Mag`, Samrat rise–culminate–set arc) that swipes up to reveal full NASA/IAU `v2_cards` without hiding the 3D sky.
   - **Signature Finding Reticle (*Jai Prakash* Alidade):** Subtle perimeter chevron tracks off-screen search targets and smoothly locks on center without desktop clutter.
3. **Zoom-Proportional Label LOD + `0` Blur Over WebGL2:**
   - Strip `backdrop-filter: blur(8px)` from all moving sky pills (eliminate 45–60 mobile TBDR GPU blur passes per frame; reserve `backdrop-filter: blur(8px)` strictly for `selected`/`hovered` labels, `<= 2` max).
   - Drive label footprint & detail from apparent radius `pxR`, camera distance `d_cam`, FOV, and magnitude (`borderless` halo micro-text -> `compact-pill` -> full limb `card`), capped at `12` total labels on `411x914` phones (`8` Solar, `2` Constellations, `3` Stars), using `::before` `44x44px` invisible tap zones + `1.3px` tappability underline (Google Sky Map pattern) + toned-down constellation/Oort sky contrast.
   - Fix `bindLabelClick` touch `:hover` freezes and drag propagation so gestures starting on labels smoothly orbit/pinch the 3D sky.

---

# Full Verbatim Agent Report Logs

---

## Agent 1 — Astronomy UX Researcher (`6ed699e2-e206-4dda-9ad4-a10915c81aa5`)

### 1. Benchmark Teardown: App HUD & Navigation Patterns

| App | Primary Chrome Layout | Time Control Mechanism | Immersive / Auto-Fade Behavior | Key Strengths | Portrait UX Failure Modes |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Stellarium Mobile / Plus** | Top-left menu (`☰`) & search; horizontal **bottom bar** quick layer toggles (Constellations, Atmosphere, Landscape, Grid, Night Mode); bottom corner date/time text + sensor/gyro toggle. Long-press on bottom bar items opens secondary density/art sliders. | Tap static date/time label → opens overlay drawer with continuous scrubber + discrete step buttons. | Minimalist transparent overlay; fades/minimizes during panning; tap canvas restores controls. | Clean sky-first canvas; long-press secondary options keep bottom bar lean; great red Night Mode. | **Low affordance**: date/time text looks like static metadata (new users miss it). Expanded panel mixes sliders + arrows, creating visual clutter. **Time-Travel Trap**: easy to drift decades without a persistent `Now` escape button. |
| **Star Walk 2** | **4-corner framing**: Top-left Star Spotter (compass/gyro), Top-right AR camera + Time Machine clock, Bottom-left Search, Bottom-right Menu/Settings/Sky Live. | Tap clock → drops down/slides out continuous scrubber; **tap-and-hold** opens extended Year/Month/Day/Hour/Minute roller panel; prominent `Now` beside readout. | Semi-transparent HUD; red Night Mode filter preserves dark adaptation. | Dual-tier time entry (quick scrub + exact hold panel); prominent `Now` safety net; strong directional search arrow. | **Coarse slider sensitivity**: scrubbing spans huge timescales, causing accidental jumps centuries away. Top-corner triggers stretch one-handed thumb reach on tall phones. |
| **SkyView** | Ultra-minimalist AR-first HUD; sensor-driven tracking + manual drag calibration override; target reticle locks onto tapped body + anchors info card at bottom. | Discrete date/time picker ("Time Travel") paired with **Sky Paths** (projected trajectory arcs relative to physical horizon). | Dynamic proximity-based label fading (reduces text overlap on small screens); red/green night filter. | Best-in-class clutter prevention for casual AR; Sky Paths show future arcs directly over real horizon without complex orrery controls. | Limited continuous scrubbing; poor fit for deep orbital/ephemeris exploration. |
| **SkySafari 7 Pro** | Persistent customizable **bottom toolbar** (`Settings`, `Observe`, `Time`, `Search`, `Display`); upper-left active time readout. | Tap upper-left time readout → **Time Flow panel** (underlined active unit segment, Calendar jump, VCR continuous Reverse/Forward/Pause, single-step arrows, `Now`, Time Units multiplier). | Toolbar stays persistently anchored rather than full auto-hide. | Unmatched pro depth, customizable bottom bar (`Configure Toolbar`), explicit step-unit underlining. | **Portrait crowding**: persistent toolbar + Time Flow bar compresses sky canvas. Tight touch targets cause **accidental `NOW` taps**, wiping carefully set simulation times. Large red-lit UI footprint hurts dark adaptation. |
| **Solar Walk 2** | Unobstructed 3D orrery center; dark-translucent perimeter triggers (search, settings, object lists); camera glides and locks around tapped body. | Tap date/time → fluid horizontal **Time Machine slider** + granular increment arrows with live orbital motion, trails, and shadow updates. | Translucent dark sci-fi panels keep focus on 3D globe/solar system. | Immediate causal feedback on orbital trails/shadows when scrubbing; crisp visual hierarchy. | Nested hierarchy disorientation (backing out from moon → planet → solar system camera lock). |
| **Google Maps 3D / Earth Mobile** | **Earth**: sparse top search/menu/Voyager/Dice; side `3D/2D` toggle; conditional Compass (only visible when rotated/tilted); My Location; Layers. **Maps 3D**: top search pill + auto-hiding chips; right-edge vertical FAB stack; **non-modal tri-state bottom sheet**. | N/A (spatial camera only). | **Earth**: rapid control fade on globe drag. **Maps**: top chrome collapses on scroll; floating right-edge buttons translate vertically above rising sheet via `WindowInsets`. | **Non-modal tri-state bottom sheet** (Peek → Half → Full) allows continuous 3D panning/tilting behind the sheet; conditional Compass eliminates static icon bloat. | Top search + filter chips require two-handed reach unless paired with bottom sheet triggers. |

### 2. Button Taxonomy & Icon Ergonomics (411dp Portrait)

On a **411dp** Android viewport (Material 3 **Compact `< 600dp`** window class), natural one-handed thumb reach covers only the **bottom 30–40%**, and edge-to-edge rendering requires dynamic `WindowInsets` clearance above the gesture nav bar.

#### A. Strict 3-Tier Button Taxonomy
1. **Tier 1 — Canvas-Persistent (Max 4–5 items in bottom thumb zone + 1 subtle top status pill)**
   - *Bottom Floating Toolbar / Pill*: `Search` (opens catalog/filter sheet), `Sensor/Gyro` (live sky alignment toggle), `Layers/View` (opens non-modal bottom sheet for grids/constellations/atmosphere/night mode), `Time` (pill or compact trigger with live status + interactive caret), plus optional `Menu/Observing` overflow.
   - *Top-edge passive/minimal*: Compact translucent **Location / Az-Alt / Time Status Pill** (or tucked cleanly below status bar inset), never competing with right-hand thumb tools.
2. **Tier 2 — Conditional & Auto-Hidden (Zero footprint until state demands them)**
   - **Compass / Level Reset (`N` / Horizon)**: Hidden when North-up/aligned; fades in only when user pans/tilts off-axis (Google Earth/Maps pattern).
   - **`Now` / Live Sync Pill**: Hidden when clock = real-time; appears high-contrast immediately when `Δt ≠ 0` (fixes Stellarium's Time-Travel Trap).
   - **Object Selection Sheet**: Non-modal peeking card (Maps 3D pattern) allowing continued 3D sky panning behind it; never a dimming modal scrim.
3. **Tier 3 — Expandable Non-Modal Bottom Sheet (`Peek → Half → Full`)**
   - Houses all multi-word toggles & sliders that ruin toolbars: Constellations (Lines/Art/Boundaries), Grids (Alt-Az / Equatorial / Ecliptic), Atmosphere/Horizon, Limiting Magnitude slider, Night Vision (Red mode + intensity), Sky Culture / Ephemeris settings, and Observing Lists.
   - *Why*: Avoids SkySafari 7's portrait crowding while keeping standard **48×48dp** grid targets and screen-reader labels.

#### B. Pattern Comparison for 411dp Canvas Controls

| Pattern | M3E / Ergonomic Specs | Pros | Cons | Verdict for Stargazing HUD |
| :--- | :--- | :--- | :--- | :--- |
| **Material 3 Expressive Floating Pill (`HorizontalFloatingToolbar`)** | **64dp** min height, **8dp** inner padding, **≥48×48dp** slots, **4dp** inter-item gap, **≥16dp** side/bottom margin above gesture inset. `379dp` usable width at `411dp` fits **max 5–6 slots** cleanly (or **4-slot pill + 1 detached 56dp Search FAB**). Supports *Standard* (translucent dark) and *Vibrant* (active Time/AR mode) tones. | Sits natively in bottom thumb arc; replaces wide legacy docked bottom bars; leaves corners open; visually signals interactive mode transitions via Vibrant state. | Overcrowds beyond 5–6 icons; M3E explicitly advises **against** combining a floating toolbar with an expanding FAB speed-dial menu (clutter). | **Recommended Primary Dock** (4–5 core actions + overflow/sheet trigger). |
| **Compact Corner Clusters** (Star Walk 2 / Maps right stack) | 40–48dp circular/squircle glass buttons anchored to corners or right-edge stack (`16dp` margin). | Maximum central sky clarity; right-edge vertical stack works well for conditional camera tools (Compass, 2D/3D, Gyro). | Top-left/top-right corners violate one-handed thumb zone on tall 411dp phones; four populated corners frame the sky like a box. | **Use selectively**: right-edge compact stack ONLY for 1–2 conditional orientation buttons (`Compass`, `AR/Gyro`) that translate smoothly above the bottom sheet. |
| **Radial / Pie Menu** | Circular ring fanning equidistantly from touch origin. | Fast directional muscle memory (Fitts's Law); spawns under thumb. | **Geometry breaks at 48dp**: fitting 5–6 × 48dp targets forces a huge diameter; inner ring crowds; thumb occludes half the menu; cryptic icon-only astrology/astronomy glyphs fail discoverability. | **Avoid as primary menu**. Use **only** as an optional power-user **long-press sub-radial** (3–4 presets, e.g., long-pressing `Grid` to pick Off / Alt-Az / Eq / Ecliptic). |
| **Auto-Fade Immersive Mode** | UI fades to ~15–20% opacity or slides off-edge after `3–4s` idle or during continuous drag; single tap on empty sky restores. | Maximizes dark-sky immersion and reduces red-light bleed during field observation. | Discoverability penalty if primary buttons vanish on first launch; conflict between "tap to restore HUD" and "tap to select star." | **Recommended with rules**: Keep a subtle bottom pill/time capsule at low-alpha in dark mode (`30%` opacity, never `0%` invisible by default), add a manual "Zen/Hide HUD" toggle or drag-down gesture, and **auto-lock HUD visible** whenever Time Scrubbing or Object Peek is active. |

### 3. Time Control UX on Phones

#### Why `<input type="datetime-local">` & Cramped Popups Fail on 411dp Android
1. **Viewport & Context Hijack**: Android Chrome's native picker opens an opaque modal consuming **50–70% of the screen**, completely blocking the star chart/orrery—users lose real-time causal feedback while picking times.
2. **Precision vs. Range Trap**: Native vertical wheels require endless scrolling for decades/months while making single-minute stops prone to overshooting.
3. **Locale/Format Rigidity & Input Lockout**: System-forced 12h/24h discrepancies and disabled direct keyboard entry on many Android builds slow down exact epoch entry, and soft keyboards frequently clip inside fixed overlays.
4. **Mis-Tap Risk (SkySafari 7 Failure Mode)**: Packing tiny `|<`, `<`, `>`, `>|`, `NOW`, and unit selectors side-by-side in a 411dp bar causes frequent accidental taps on `NOW`, destroying scrubbed states.

#### Proven Mobile Architecture: Non-Colliding Hybrid Time Deck
**Mutual-Exclusion Layout Rule**: Never stack the Time Scrubber *on top of* the Main Floating Pill. When `Time` is tapped, the bottom Floating Toolbar morphs/swaps in-place into the **Time Deck** (anchored above `navigationBars` inset), while any open Object Sheet collapses to a single-line header or closes cleanly.

1. **Clear Entry Pill + Safety-Separated `Now` Chip**
   - Default collapsed state shows a bordered smoked-glass capsule with a clock icon + timestamp + subtle caret (`▾`) so it reads as clickable (fixing Stellarium).
   - Whenever `simulatedTime ≠ realTime`, morph the capsule tint (M3E *Vibrant* amber/red accent) and show a dedicated **`Now`** pill **separated by ≥16dp** (or anchored on the opposite side of the scrub thumb) to eliminate accidental resets.
2. **Inertia Time-Ruler + Offset Ghost Loupe (Solving "Fat Finger" Occlusion)**
   - **Horizontal Vernier Scrubber Track** (like PhotoPills Time Bar / Star Walk): Swiping horizontally drags time smoothly with **velocity-sensitive / non-linear damping**: slow drag = fine `1 min`–`5 min` control; fast flick = inertial coasting across hours/days with smooth deceleration and soft boundary stops.
   - **Offset Floating Readout**: Display the active scrubbed timestamp + Δt (`+3h 40m · Moon Transit`) **36–44dp above** the touch track so the user's thumb never covers the numbers they are aiming for.
   - **Tactile Detents**: Trigger crisp micro-haptics (`navigator.vibrate(4)` / Android `CLOCK_TICK`) at major ticks (each solar hour, sunrise/sunset, midnight, or phase threshold).
3. **Quick-Jump & Playback Row + Calendar Escape Hatch**
   - Directly above or below the scrub ruler (48dp height, generous 8dp gaps): segmented quick-jump chips **`-1d` | `-1h` | `▶ / ⏸ (1× / 60× / 1000×)` | `+1h` | `+1d`**, plus a single **`Calendar/Epoch`** icon button on the far edge that opens a clean custom segmented year/month/day/time sheet ONLY when jumping years/centuries (preventing Star Walk 2's accidental century jumps during scrubbing).

### 4. Signature Identity Proposals: Indian Observatory × Optical Glass (411dp)

These 3 cohesive touches synthesize authentic **Jantar Mantar** (`Samrat Yantra`, `Nadivalaya`, `Jai Prakash Yantra`), **Yantra Raja** (7-alloy astrolabe), and **27-Nakshatra (`13°20'`)** geometry with modern **optical glass & orbital telemetry** aesthetics:

1. **The "Nadivalaya" Curved Vernier Time Arc (Ergonomic Thumb-Sweep Scrubber)**
   - *Heritage + Optical Inspiration*: Echoes the equatorial dual-dial **Nadivalaya Yantra** and precision brass **Yantra Raja** degree graduations, rendered through smoked anti-reflective optical glass (`0.5px` warm brass/amber ticks).
   - *Practical 411dp Interaction*: The expanded Time Deck presents a **shallow curved vernier arc** (56–64dp height) gently matching the natural rotational arc of a right or left thumb. Major ticks mark `1h` (`15°` Earth rotation) and twilight boundaries; when sidereal/sky-culture layers are enabled, faint micro-ticks indicate `13°20'` Nakshatra sectors. Dragging rotates the scale smoothly beneath a fixed central brass index hairline ("gnomon wire") with an offset floating glass loupe showing exact IST/UTC + Δt.
2. **The "Jai Prakash" Hairline Optical Reticle & Perimeter Alidade Finder**
   - *Heritage + Optical Inspiration*: Inspired by the **Jai Prakash Yantra** (hemispherical sky bowl crossed by precision coordinate wires) and astrolabe **alidade** sight rules, paired with modern telescope eyepiece reticles.
   - *Practical 411dp Interaction*: Replaces noisy sky clutter with a **minimal translucent optical reticle** (`0.5px–1px` muted hairlines; fades automatically unless Gyro/Target Lock is active). When tracking an off-screen search target, a sleek **bezel alidade needle/chevron** glides along the outer 12dp perimeter margin displaying angular offset (`ΔAz 42° · Alt +18°`) and softly snaps into the central brass sight ring once centered. In Night Vision mode, brass accents shift cleanly to calibrated deep crimson (`#FF3B30`–`#B71C1C`) with zero bright fill blocks.
3. **The "Samrat" Transit Curve & Dual-Telemetry Object Peek Card**
   - *Heritage + Optical Inspiration*: Inspired by **Samrat Yantra's** giant gnomon shadow advancing across calibrated hour-quadrants (`~1 mm/s` solar motion) combined with optional **Nakshatra / Panchang** ecliptic longitude alongside modern J2000 orbital telemetry.
   - *Practical 411dp Interaction*: Inside the **non-modal peeking Object Bottom Sheet** (collapsed height `~116–132dp`), place a crisp single-row **Samrat Transit Arc** alongside core coordinates (`Alt · Az · Mag · Distance`): a semicircular horizon-to-horizon path showing Rise, Culmination (Meridian), and Set times for the selected body, with a glowing "gnomon shadow dot" tracking live or scrubbed time.

---

## Agent 2 — Android UI Systems Architect (`0ef7a59e-b050-4d58-91b4-bdf4e78c9095`)

Grounded in Material 3 / Android API 35–37 guidance and direct inspection of `MainActivity.java`, `variables.gradle`, `styles.xml`, `AndroidManifest.xml`, `capacitor.config.json`, `SystemBars.java`, `index.html`, `styles.css`, `main_mobile.js`, and `scene.js`.

### 1. Material 3 Floating Toolbar, Modal Bottom Sheets & Thumb-Zone Reachability

#### Current Gaps Observed
- **Top-bar crowding (`index.html:53-107`, `styles.css:3371-3423`)**: On `<= 760px`, `.hud-top` stacks `<a class="brand">` + 4 `.top-right` buttons (`Panels`, `Library`, `About`, `Fullscreen`) on row 1 and wraps `.mode-tabs` to `order: 3; grid-column: 1 / -1` below it, eating top sky height while `.mode-tab` (`padding: 5px 8px`), `.top-pill` (`31px` on `<=560px`), and `.glass-icon` (`31px × 31px`) fall below 48dp touch targets.
- **3 stacked bottom pill rows (`styles.css:3424-3471`)**: Mobile currently stacks `.edge-rail-left` (`bottom: calc(92px + var(--safe-bottom))`), `.edge-rail-right` (`bottom: calc(50px + var(--safe-bottom))`), and `.edge-rail-bottom` (`bottom: max(8px, var(--safe-bottom))`), with `.orb-sphere` at `28px × 28px`, `.hud-body` padded `168px` from bottom, and rails pinned only `8px` from left/right edges.
- **Undersized secondary controls**: `.orb-minimize` is `24px × 24px` (`styles.css:670-671`), `.btn-accent`/`.btn-subtle` height is `32px` (`styles.css:801`), and `.search-filter` height is `28px` (`styles.css:1123`).

#### Concrete M3 & Android Specs (`1dp = 1 CSS px` with `viewport width=device-width, initial-scale=1`)
1. **Material 3 Floating Toolbar (Single Bottom Pill)**
   - **Container Height**: `64dp` (`64px`) standard M3 Expressive horizontal floating toolbar, `border-radius: 999px`, internal padding `8dp`, `4dp` inter-item gap.
   - **Touch Target vs. Visual Pill Size**: Every interactive item maintains **`48×48dp`** hitboxes (`min-inline-size: 48px; min-block-size: 48px`), while visual chips can appear slim at `40dp–48dp`.
   - **Optional Paired FAB**: At most 1 adjacent detached primary button (`56×56dp`, `16dp` corner radius) with `8dp–12dp` gap from toolbar.
2. **One-Handed Bottom Thumb Arc & Destination Cap**
   - Limit primary floating toolbar to **3–5 primary destinations** (`Explore/Search`, `Objects/Catalog`, `Time/Ephemeris`, `Layers/View`, plus `More/Settings` or `Play/Pause` FAB) anchored at `bottom: max(16px, calc(var(--safe-bottom) + 8px))`, freeing ~100dp+ of vertical sky.
3. **Edge Margin & Predictive Back Conflict Avoidance (`>= 24dp`)**
   - Keep interactive buttons/pills **at least `24dp` (`max(24px, var(--safe-left))` / `max(24px, var(--safe-right))`)** clear of left/right edges so taps never collide with Android predictive-back edge swipes. Do not abuse `View.setSystemGestureExclusionRects()`.
   - Synchronize `OnBackPressedCallback` cleanly because API 36+ disables `onBackPressed()` / `KEYCODE_BACK` and triggers back-to-home predictive animations when no enabled callback intercepts.
4. **Material 3 Modal & Standard Bottom Sheets**
   - **Corner Radius**: `28dp` top-start and top-end (`border-radius: 28px 28px 0 0`).
   - **Max Width**: `640dp` (`max-inline-size: min(640px, 100%)`).
   - **Drag Handle**: `32dp × 4dp` centered pill (`border-radius: 2px`) wrapped in a `48×48dp` minimum hit target.
   - **Peek / Top Margin / Scrim**: Cap expanded height at `calc(100dvh - max(64px, var(--safe-top) + 16px))`; provide `~42–50dvh` peek state for object Inspector/Timeline; use `rgba(3, 5, 14, 0.32)` scrim for modals (`About`, `Library`, `Search`) and zero/minimal scrim for live 3D inspection sheets; bottom padding `max(16px, var(--safe-bottom))`.

### 2. Android Edge-to-Edge Status Bar, Notch/Gesture Insets & Splash Transition (API 35–37)

#### Current Config Findings (Real Bugs Found)
1. **Target SDK 37**: `variables.gradle` uses `compileSdkVersion = 37`, `targetSdkVersion = 37`, `minSdkVersion = 26`, `androidxActivityVersion = '1.13.0'`, `coreSplashScreenVersion = '1.2.0'`.
2. **Wrong `EdgeToEdge.enable()` placement & missing `SystemBarStyle.dark(...)` (`MainActivity.java:42-43`)**:
   - `EdgeToEdge.enable(this)` runs **after** `super.onCreate(savedInstanceState)` with **no `SystemBarStyle`**, defaulting to light status-bar mode (`STYLE_LIGHT`) in OS Light Mode!
   - Capacitor 9.2 `SystemBars` (`SystemBars.java:130-156, 331-381`) also defaults `style = "DEFAULT"`, mapping `UI_MODE_NIGHT_NO` to `setAppearanceLightStatusBars(true)` (**black status bar icons on our `#070914` dark space background!**). Also `index.html:6` and `styles.css:2` declare `color-scheme: dark light`.
3. **Dual Inset Handling (`MainActivity.java:73-86` vs `SystemBars.java:212-267`)**:
   - `MainActivity` divides `bars.top / density` as float (risking 1px rounding under-run), while Capacitor `SystemBars.toCssPixels()` uses `Math.ceil(insetPx / density)`.
4. **Why `.scene-load` Bleeds Over/Under the HUD (`styles.css:117, 179, 459, 488` & `styles.xml`)**:
   - **Root cause**: `#sceneLoad` (`z-index: 40`) is nested inside `#sceneWrap` (`z-index: 2`), whereas `.hud-shell` (`z-index: 5`) and `.edge-rail` (`z-index: 18`) are siblings outside `#sceneWrap`. Because `#sceneWrap` creates a stacking context at `z-index: 2`, `#sceneLoad`'s `z-index: 40` is **trapped beneath `.hud-shell` (`5`) and `.edge-rail` (`18`)**, painting HUD controls directly over the loading curtain!
   - Also `styles.xml:19-21` uses legacy `@drawable/splash` instead of `Theme.SplashScreen` tokens, `BridgeActivity.java:25-26` switches via `setTheme(R.style.AppTheme_NoActionBar)`, and `MainActivity` never calls `SplashScreen.installSplashScreen(this)`.

#### Concrete Native + Web Specs
- Call `SplashScreen.installSplashScreen(this)` and `EdgeToEdge.enable(this, SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))` **before** `super.onCreate(savedInstanceState)`. Set `plugins.SystemBars` in `capacitor.config.json` (`style: "DARK"`), and flip `WindowInsetsControllerCompat` light bars only when user explicitly selects `data-theme="day"`.
- Use **transparent** system bars with a soft CSS top protective gradient overlay (`height: calc(var(--safe-top) + 20px); background: linear-gradient(180deg, rgba(6, 8, 16, 0.72) 0%, rgba(6, 8, 16, 0.24) 65%, transparent 100%); pointer-events: none;`).
- Always use `Math.ceil(insetPx / density)` for `--safe-*` CSS vars and avoid double handling with Capacitor `SystemBars`.
- Set `webView.setBackgroundColor(Color.parseColor("#070914"))`, **move `#sceneLoad` outside `#sceneWrap` (`z-index: 100`, opaque `#070914`)**, and keep `.hud-shell`/bottom dock invisible (`opacity: 0; pointer-events: none`) until WebGL first frame is ready + `#sceneLoad` fades out.

### 3. High-FPS DOM-over-WebGL2 Performance on Mobile GPUs

#### Bottlenecks Found
- `styles.css` runs `backdrop-filter: blur(...)` across 8 selectors: `.world-label, .extra-label` (`blur(8px)`, line 372), `.extra-label.star-name` (`8px`, 3183), `.edge-orb` (`18px`, 529), `.glass-panel` (`22px`, 766), `.hud-top` (`12px`, 842), `.glass-icon` (`16px`, 1015), `.scene-chip` (`8px`, 1362), and `.about-dialog::backdrop, .data-library::backdrop` (`6px`, 2798).
- Mobile Adreno/Mali GPUs are **Tile-Based Deferred Renderers (TBDR)**. Every `backdrop-filter: blur()` over a live WebGL2 canvas breaks tile batching, resolves WebGL backbuffer to RAM, executes multi-pass Gaussian convolutions per pill every frame, and re-composites — causing GPU stalls, thermal throttling, and shimmer.

#### Proven High-FPS CSS Replacement
- **Zero `backdrop-filter`** on all floating sky labels, badges, chips, and persistent HUD pills: use `linear-gradient(160deg, rgba(17, 23, 46, 0.90), rgba(8, 12, 26, 0.94))` + `1px solid rgba(212, 224, 255, 0.18)` + `box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 4px 12px rgba(2, 4, 14, 0.48); backdrop-filter: none;`, plus `contain: layout style` on label items.
- **Strict blur budget**: `0` on low/mid-tier or floating widgets; max `1` static active modal sheet at `<= 8px` blur if desired, pausing background render if covered by full-screen dialogs (`#dataLibrary`).

### 4. Full-Screen Native App Conventions & Immersive Gestures
- Remove `#fullscreenButton` inside native Android Capacitor (already full-bleed `EdgeToEdge`).
- Remove clickable `<a class="brand" href="#">` chrome from main observatory view; move brand emblem, `v1.2`, OpenSpace / DE430 / SGP4 / NASA attribution to `#aboutDialog` / About bottom sheet.
- Add clean **single-tap open-sky gesture** (`movement < 6–8px`, `< 300ms`, zero raycast/label hit) toggling `hudHidden` cleanly (`200–240ms` opacity/slide transform, zero canvas resize/reflow) with optional transient system bar hiding (`BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE`) and 1.5s first-use hint `"Tap sky to show controls"`.

---

## Agent 3 — Scene & Label LOD Engineer (`8857fe9e-de5e-4f57-a23d-f8fd26046ff4`)

Completed read-only inspection of `mobile/src/scene.js`, `mobile/src/styles.css`, `mobile/src/index.html`, `mobile/src/app.js`, `AntarikshaAssetEngine.java`, and `sample/com.google.android.stardroid_1794` (GLSL shaders + `classes.dex`).

### Part 1: Root-Cause Explanation of Visual, Layout & Interaction Glitches in Default Scene View

#### 1. Multi-Layer Star Overlap & Vignette Layer-Order Mismatch
- **CSS `.scene-stars` + Four WebGL Star/Sky Layers**: `index.html:18-22` and `styles.css:114-174` stack `.scene-vignette` (`z-index: 2`), `.scene-stars` (`z-index: 0`, 8 radial dots at `opacity: 0.25`), `#sceneCanvas` (`z-index: 1`, `alpha: true`), and `#sceneLabels` (`z-index: 4`). Meanwhile, 4 separate WebGL layers render simultaneously in default Solar view:
  1. `skyDome` (`DarkUniverse_mellinger`, `R = 4500`, `renderOrder: -1000`, `opacity = 0.72` at `scene.js:869-880, 897`)
  2. `starPoints` (`6,400` procedural stars at `R = 4300`, initialized `uOpacity: 0.46`, **silently boosted to `0.9025`** inside `applyRenderStyle()` at `scene.js:3200-3202`)
  3. `skyCatalogStars` (`3,188` catalog stars at `R = 81.2`, `uOpacity: 0.96`, `AdditiveBlending`, `depthTest: false`, sizes up to `13.8 * dpr` at `scene.js:971-1024`)
  4. `oortGroup` (`2,400` pale-blue dots at `r = 92..165 AU`, `opacity: 0.42`, `scene.js:1397-1421`) — default camera `(0, 40, 88)` (`dist = 96.66 AU`) sits **inside** the Oort shell (`92..165 AU`).
- **Vignette / Label Layer Inversion**: `.scene-vignette` (`z-index: 2`) darkens WebGL edges above `#sceneCanvas` (`1`) but below `#sceneLabels` (`4`), leaving edge pill labels bright over darkened borders.
- **Fake Star Glyphs**: `.extra-label b::before` prepends `"✦ "` (`styles.css:425-428`) and `.world-label` draws `.label-dot` (`7px` glowing dot, `styles.css:395-402`), which `sprite.frag:51-54` in Google Sky Map specifically warns reads visually like an extra star.

#### 2. Unfaded Meridian & Stick-Figure Constellation Hairlines Cutting Across the Solar System
- `constellationOptions.figures = true` and `boundaries = true` (`scene.js:142`) and `layerState.constellations = true` (`185`) are enabled by default in Solar view.
- In `rebuildConstellations()` (`scene.js:643-668`), IAU boundaries (`0x7384bd` / `0xdcb8ff` at static `opacity: 0.30 / 0.48`, `depthTest: false, renderOrder: -852`) and AMNH stick figures (`0xa9b8ff` / `0xffd57a` at static `opacity: 0.52 / 0.78`, `depthTest: false, renderOrder: -850`) plus `oortGroup`'s ecliptic `cage` ring (`opacity: 0.24`, `1416-1417`) cut unoccluded vertical hairlines directly across Sun/Earth. Google Sky Map (`line.frag` / `Lb9/p`) keeps grids at ~8% alpha and omits boundary polygons.

#### 3. Severe `backdrop-filter: blur(8px)` Layer Explosion & Always-Boxed DOM Pills
- Up to `~45–60` simultaneously composited `backdrop-filter` glass layers (`21` solar + up to `26` `.star-name` + `15–25` `.constellation` pills) translate every `rAF` frame (`scene.js:2958, 3018`), while `.is-hidden { visibility: hidden; }` prevents `opacity` transitions (`styles.css:390-393`).

#### 4. `.scene-load` Splash Fade Timing vs Async Label Pop-In
- `init()` (`app.js:1144-1154`) fires `loadConstellations()` and `loadV2Encyclopedia()` without `await`; `.scene-load` fades when `loadPositions()` resolves while Solar `.world-label`s are already visible and async constellation/star labels pop in mid/post-fade at 100% opacity (zero 200ms fade-in).

#### 5. Non-Scaled Label Sizes, Default Inner-Planet Overcrowding & Wrong Mobile Budgets
- At `(0, 40, 88)` on `411x914` (`fov = 43°`, `focalPx ≈ 1160.2 px`), horizontal half-span at `z = 96.66` is only `~17.1 AU`. `Moon` (`0.17 px`), `Mercury` (`0.30 px`), `Mars` (`0.43 px`), `Earth` (`0.54 px`), `Sun` (`1.68 px`), `Jupiter` (`2.16 px`) have tiny `pxR`, `MOON_CALLOUT_OFFSET = 0.075 AU` (`16`) projects `~0.9 px` from Earth, yet every world renders a rigid `~105x36 px` 2-line box (`10.5px` + `9px`). In close-ups (`pxR ≈ 247 px`), `keepR` caps at `155 px` (`2921`) and `shieldR` at `74 px` (`2922`). `updateExtraLabels()` hardcodes `shownConstStars >= 26` (`2998`) identically on phone and tablet with no cap on `.constellation` labels (`89`).

#### 6. Undersized Touch Hit Targets (DOM Labels & WebGL Picking)
- `.extra-label.star-name` (`~18–20px` tall), `.extra-label.constellation` (`~21–32px`), `.world-label` (`~35–38px`), `.top-pill` (`31px`), and `.orb-sphere` (`28px`) are all below `44px`; canvas `pointerup` tap threshold (`scene.js:339`) is `6px` (`14px` on labels), and WebGL point picking uses `14/16/18px` thresholds (`28–36px` diameter).

#### Reference Patterns Verified in `sample/com.google.android.stardroid_1794`
- **Label Visibility & Fade**: `Lb9/k;.e` (`pc 0040-0052, 0150-0168`) uses dynamic FOV cutoff `magLimit = 4.0 + (45.0 - fovDeg) / (fovDeg <= 45.0 ? 45.0 : 10.0)`; `common.glsl:16-24` (`magnitudeAlpha`) ramps linearly across `fadeRange = 0.5` to `faintAlphaFloor = 0.15`; `Lz8/f0;.b` resolves AABB overlaps; `Lz8/k` drives a **200 ms** fade (`dt / 200`).
- **Borderless Halo & Tap Cue**: `sprite.frag:26-75` draws pure text with an **8-tap circular halo** (zero solid boxes); `Lb9/k;.e` (`0215-0288`) dims non-tappable labels to `0.7f` and adds a `1.3px` horizontal rule (`MODE_RULE`, `0.6 * w`, `0.45 * alpha`) under tappable labels instead of a star-like dot.
- **Font Size & Clearance**: `Lb9/k;.g` (`FontSize`: `SMALL=1.0, MEDIUM=1.5, LARGE=2.0, EXTRA_LARGE=2.5`) keeps glyphs constant in `dp` (`8 / 10 / 15 dp * fontScale * density`); `Lb9/k;.e` (`0054-00e9`) offsets labels above anchor by `max(baseDp + glyphH*0.5, degClearance * pxPerDeg)`.
- **Night Mode**: `common.glsl:7-11` (`applyNightMode`) maps luminance `(dot(rgb, vec3(0.299, 0.587, 0.114)), 0, 0, a)`; `NightColorScheme` uses `#150000`–`#4a0e0e` surfaces, `#702020` borders, `#ff5252`/`#ffdad1` accents.
- **Splash & Chrome**: `Lw9/m;` (`132dp` rounded badge `#ff3d2f74 -> #ff1a1f4e -> #ff060819`) + `Animatable` fade (`Lw9/m;.b`); `Lq9/g1;.o` puts `36dp` visual circles inside `48dp` clickable hitboxes; `Lq9/x2` / `Lc9/g;.b` (`RailLabelState`) fades rail text captions out after interaction count `>= 3`; `Lr9/c0;.s` scales tap pick radius in `dp` across FOV (`max(0.5°, 5.0° * fovDeg / 90.0) + (19.0 * fontScale * density / minViewportPx) * fovDeg`).

### Part 2: Mathematical Zoom-Proportional Label LOD & Hit-Target Spec

Definitions:
- $W = \text{rect.width}$, $H = \text{rect.height}$, $\text{isPhone} = (W < 600)$, $\text{isTablet} = (W \ge 768)$
- $\text{focalPx} = \frac{H / 2}{\tan(\text{camera.fov} \cdot \pi / 360)}$, $\text{dist} = \max(0.005, \|\mathbf{p}_{\text{cam}} - \mathbf{p}_{\text{world}}\|)$, $d_{\text{cam}} = \max(0.005, \|\mathbf{p}_{\text{cam}} - \mathbf{t}_{\text{controls}}\|)$
- $pxR = \frac{r_{\text{AU}}}{\text{dist}} \cdot \text{focalPx}$ (Solar), $pxR = \frac{1}{2}\mathrm{clamp}((6.6 - m_{\text{app}})\cdot(s.\text{name}?2.25:1.75), 1.8, 13.8)$ (Stars)

#### 1. Device-Adaptive Label Budgets (`B_total = clamp(round(A_use / 18000), 12, 36)`)

| Category | `411x914` Phone (`W < 600`) | Mid / Phablet (`600 <= W < 768`) | Tablet (`W >= 768`) |
| :--- | :---: | :---: | :---: |
| **Total Hard Cap `B_total`** | **`12`** | **`20`** | **`32`** |
| **Solar Worlds (`world-label`)** | **`8`** (selected + Sun..Saturn; Moon if `d_earth >= 28px`) | **`11`** | **`14`** |
| **Constellations (`.constellation`)** | **`2`** in Solar overview (`6` if planets hidden / `d_cam > 150`) | **`4`** | **`8`** (zodiac first, sep `110px`) |
| **Catalog Stars (`.star-name`)** | **`3`** (`72px` min sep, `d^2 < 5184`); **`7`** when zoomed away | **`6`** (`68px`) | **`10`** (`64px`, `d^2 < 4096`) |
| **Universe Points (`universe`)** | **`10`** (`68px` min sep) | **`16`** | **`24`** |

#### 2. Font-Size Curve (`fontSizePx` & Subtitle Gating)
$$u = \mathrm{clamp}\!\left(0.3992 \cdot \log_{10}(4 \cdot \max(pxR,\; 0.25)),\; 0,\; 1\right), \quad s_{\text{vp}} = \mathrm{clamp}(W / 411,\; 0.92,\; 1.15)$$
- **Solar `.world-label` `<b>`:** $f_{\text{solar}} = \mathrm{clamp}(s_{\text{vp}} \cdot (9.5 + 3.0 \cdot u + b_{\text{rank}}),\; 9.5,\; 14.0)\text{ px}$ ($b_{\text{rank}} = \text{selected}?1.25 : \text{rank}===0?0.6:0$). Overview Earth: `9.9px`; Sun: `11.1px`; Close-up selected: `13.75px`.
- **Solar `<small>` subtitle:** ONLY shown in `card` tier; $f_{\text{sub}} = \mathrm{clamp}(f_{\text{solar}} - 1.5, 8.5, 11.0)\text{ px}$.
- **Stars `.star-name`:** $f_{\text{star}} = \mathrm{clamp}(s_{\text{vp}} \cdot (8.8 + 2.2 \cdot \mathrm{clamp}((4.5 - m_{\text{app}})/6.0, 0, 1)),\; 8.8,\; 12.0)\text{ px}$.
- **Constellations `.constellation`:** $f_{\text{const}} = \mathrm{clamp}(s_{\text{vp}} \cdot (\text{zodiac} ? 10.2 : 9.4),\; 9.2,\; 12.0)\text{ px}$.

#### 3. Magnitude / Distance / Zoom Opacity & 200ms Fade Envelope
- **Solar:** Dynamic limit $m_{\lim,\text{solar}} = m_0(W) + 5.5\log_{10}(110 / \mathrm{clamp}(d_{\text{cam}}, 0.5, 110))$ where $m_0 = 2.0 / 5.0 / 8.2$, fade span `2.0`; close-disc override $\alpha_{\text{pxR}} = \mathrm{smoothstep}(3.5, 8.0, pxR)$; Earth-Moon separation $\alpha_{\text{moonSep}} = \mathrm{smoothstep}(28, 44, d_{\text{earth}})$.
- **Stars & Universe:** $m_{\lim,\text{star}} = m_{\text{base}}(W) + 1.45\log_2(\mathrm{clamp}(43/\text{fov}, 1, 8)) + 0.45\log_{10}(\mathrm{clamp}(96.66/d_{\text{cam}}, 1, 20))$ ($m_{\text{base}} = 1.35 / 1.85 / 2.65$, `fadeRange = 0.5`, `faintAlphaFloor = 0.15`), dimmed to `0.78` (`hasCardId`) / `0.52` (non-card) unless hovered.
- **Constellations:** Labels `0.58` (zodiac) / `0.36` (non-zodiac) in Solar overview; WebGL boundary lines toned to `0.09/0.16` (or `boundaries: false` by default in Solar overview) and figure lines to `0.22/0.34`.
- **Temporal Fade (`Lz8/k` 200ms envelope):** `entry.curAlpha += clamp(goalAlpha - entry.curAlpha, -dt/200, dt/200)`, toggling `.is-hidden` only when `curAlpha <= 0.015`. Keep `curAlpha = 0` until first frame after `.scene-load` / initial positions resolve.

#### 4. Box-vs-Borderless Transition Tiers (With `±1.5px` Hysteresis: promote `>= 16.5`, demote `< 14.5`)
- **`"borderless"`**: All `.star-name`, `.constellation`, `.universe`; and `.world-label` when unselected AND (`isPhone && pxR < 16.5` OR `pxR < 2.0`). Pure transparent background, crisp 4-way `#040712` `text-shadow` halo, no `<small>`, no `"✦ "` prefix, subtle `1.5px` `0.45`-alpha tappability underline, `backdrop-filter: none`.
- **`"compact-pill"`**: Unselected `.world-label` when `(pxR >= 2.0 && pxR < 16.5 && !isPhone)` or `Sun` at `pxR < 16.5`. Compact 1-line translucent dark pill, `backdrop-filter: none`.
- **`"card"`**: `selected`, `hovered`, or `.world-label` with `pxR >= 16.5px`. Full 2-line rich box (`<b>` + `<small>`); `backdrop-filter: blur(8px)` restricted strictly to `.is-selected` / `:hover`. Close-up `keepR` un-capped to `clamp(pxR * mult, 9, H * 0.42)` and placed radially outward from screen center.

#### 5. `>= 44x44px` Invisible Tap Hit Padding Without Visual or Collision Bloat
- Visible label element remains tight (so `offsetWidth` / `offsetHeight` keep exact visual box for collision avoidance, with `±5px` H / `±6px` V padding in `occupied`), while `button::before` supplies `width: max(100%, 44px); height: max(100%, 44px); min-width: 44px; min-height: 44px;`.
- Overlap disambiguation picks the visible label (`curAlpha > 0.15`) whose visual rect has smallest Euclidean distance to `(clientX, clientY)` (tie-broken by `priority`).
- Same `::before` `>= 44px` invisible hitbox pattern applies to `.top-pill` and `.orb-sphere`.
- Canvas touch drag slop raised to `12px` (`7px` mouse); point/mesh screen-pick fallback threshold raised to `max(24, pxR + 12)` (`>= 48px` diameter) for planets and `22px` (`>= 44px` diameter, bright-mag weighted) for stars/universe/satellites.

---

## Agent 4 — HUD Feature Inventory Auditor (`b2d2f50a-213f-43a6-b763-3d3fe35d6a0c`)

Audited files: `mobile/src/index.html` (719 lines), `mobile/src/app.js` (1320 lines), `mobile/src/main_mobile.js` (76 lines), plus bindings in `scene.js`, `styles.css`, `MainActivity.java`, and `BridgeWebChromeClient.java`.

### 1. Top Workspace Modes & Top Header Action Controls
- `.brand` (`<a class="brand" href="#">`, `54–62`): No JS listener; triggers default hash navigation (`#`). `.brand-subline` hidden `<560px` (`styles.css:3506`).
- `[data-mode-tab="solar|universe|satellites|models"]` (`66–69`, `app.js:1166`) -> `setAtlasMode(mode)` (`842–876`). Mirror: `#atlasMode` (`224`), `#breadcrumbs` (`.sr-only`, `71`).
- `#dataStatus` (`75`): Hidden `<= 1120px` (`styles.css:3362`), hiding DE430/Kepler status & errors on mobile.
- `#hudCollapseAll` (`76–84`, `app.js:1193–1198`): Collapses all `ORB_WINDOWS` if any open; else expands `["search","catalog","quick","timeline"]`.
- `#libraryButton` (`85–91`, `app.js:1271`), `#aboutButton` (`92–97`, `app.js:1306`), `#fullscreenButton` (`98–105`, `app.js:1297–1305`).

### 2. All 7 Edge Orbs, Panels & Controls (100% Active IDs)
Registry: `ORB_WINDOWS = ["search", "quick", "catalog", "options", "inspector", "camera", "timeline"]` (`app.js:47`), `[data-orb-trigger]`, `[data-orb-min]`:
- **`#winSearch` (`190–322`)**: `#objectCount`, `#sceneModeChip`, `#sceneEyebrow`, `#sceneTitle`, `#sceneSubtitle`, `#searchInput`, `#filterToggle`, `#filterDock`, `#closeFilters`, `#filters`, `#scaleControl`, `#scaleDestination`, `#travelButton`, `#universeDataset` (**34 catalogs**), `#universeObjectSelect`, `#loadMoreCatalog`, `#satelliteFeed` (**9 groups**), `#satelliteObjectSelect`, `#spacecraftChoice` (`iss-model`, `tiangong-model`), `#spacecraftModels`, `#spacecraftModelStatus`, `#modelAsset`, `#loadModelAsset`, `#exploreCollapse`.
- **`#winQuick` (`324–381`)**: `#skyMoodLabel`, `#spaceDock` (`night`, `day`, `[data-render-choice]`, `constellations`, `ecliptic`, `meteor`, `manual`, `layers`).
- **`#winCatalog` (`383–398`)**: `#railTitle`, `#viewAll`, `#objectRail`, `#v2ScopeBar` (8 tabs), `#objectGrid` (`.solar-card`, `.v2-card`, `.explore-card`), `#railCollapse`.
- **`#winOptions` (`402–594`)**: `#closeLayers`, `[data-render-choice]`, `#renderMode`, `#modelOpacity`, `#modelOpacityValue`, `#textureDetail`, `#textureDetailNote`, `#layerOptions` (13 solar / 8 universe / 11 satellites / 1 models toggles), `#constellationFigures`, `#constellationBoundaries`, `#constellationArtwork`, `#constellationZodiacOnly`, `[data-theme-choice]`, `#sceneTheme`, `#skyMood`, `#skyBackground`, `#skyBrightness`, `#skyBrightnessValue`, `#meteorShower` (10 showers), `#catalogStyle`, `#trajectoryWindow`, `#distanceFrom`, `#distanceTo`, `#distanceReadout`, `#observerPreset` (13 Indian + 9 Global sites), `#useDeviceGpsBtn`, `#observerLat`, `#observerLon`, `#observerNote`.
- **`#winInspector` (`596–609`)**: `#closePanel`, `#detailPanel`, `#detailContent`, `[data-jump-card]`, `[data-jump-star-id]`, `#pointRiseSet`.
- **`#winCamera` (`611–657`)**: `#epochCaption`, `#aboutInline`, `#viewHome`, `#zoomIn`, `#zoomOut`, `#motionToggle`, `#layerToggle`, `#skyReadout`, `#modelStageCard` (`#modelStageName`, `#modelStageStatus`, `#modelStageSource`).
- **`#winTimeline` (`661–708`)**: `#orbEpochLabel`, `#positionModel` (`spice`/`kepler`), `#nowButton`, `#dateBack`, `#epochInput`, `#dateForward`, `#recalculateButton`, `#timeLapseToggle`, `#timeLapseEnd`, `#timeLapseSpeed`, `#recordToggle`, `#recordStatus`, `#retrievedCaption`.
- **Dialogs, Toast, Canvas & Shortcuts**: `#dataLibrary`, `#dataLibrarySearch`, `#aboutDialog`, `#toast`, `#sceneCanvas`, `#sceneLabels`, `Ctrl+K`, `Escape`, `h`, `__antarikshaHandleBack` (`main_mobile.js:55–69`).

### 3. Exact JS / CSS / Native Bug Root Causes

1. **`#fullscreenButton` & `.brand` misbehavior:**
   - Capacitor `BridgeWebChromeClient.java:86–88` implements `onShowCustomView` by immediately calling `callback.onCustomViewHidden()`, causing `requestFullscreen()` to flash/cancel or throw `"Full screen is not available"` while `EdgeToEdge.enable(this)` already fills the screen. `#experience:fullscreen` (`styles.css:100–103`) also forces `100vh` instead of `100dvh`.
   - `<a class="brand" href="#">` has no `preventDefault()`, mutating URL hash and WebView navigation history on accidental tap.
2. **Timeline overlap, `matchMedia`, `#hudCollapseAll`, and desynced panels:**
   - Fixed `.edge-rail` (`z-index: 18`) floats `50px–170px` above bottom, colliding right over `.hud-bottom` (`z-index: 5`, `padding-bottom: 56px`), covering `#timeLapseToggle`, `#timeLapseEnd`, `#timeLapseSpeed`, `#recordToggle`, and `.timeline-foot`.
   - When all windows are collapsed `<= 760px`, `#hudCollapseAll` loops `["search","catalog","quick","timeline"].forEach(k => openOrbWindow(k))` (`app.js:1196`), where `matchMedia("(max-width: 760px)")` immediately closes previous windows on each iteration, flashing 4 windows and leaving only `#winTimeline` open (while opening all 4 at once in narrow landscape `> 760px`).
   - In `models` mode, `.timeline`, `.object-rail`, `.space-dock` are `display: none`, yet `#hudCollapseAll` still removes `.is-collapsed` from them (creating invisible open windows). Closing `options` or `inspector` fails to clear `#layerToggle.active` or `closeDetails()` / `selectedId`.
3. **Touch gesture & Android Back conflicts:**
   - `bindLabelClick` (`scene.js:453–478`) stops `pointerdown`/`pointerup` propagation, turning labels into orbit/pinch dead zones. `touch-action: manipulation` + sticky `:hover` on tapped labels keeps `labelHovered === true` (`scene.js:3028`), **freezing `autoRotate` and `skyRotation` and skipping label re-projection** (`2934, 2992`).
   - `__antarikshaHandleBack()` (`main_mobile.js:55–69`) skips `#filterDock.open`, triggers `#hudCollapseAll.click()` without calling `closeDetails()`, and hits hidden `display: none` windows in `models` mode.

### 4. Lossless Consolidation Mapping (4-Slot Bottom Nav + Single Context Sheet + Overflow Menu)

All `app.js` DOM IDs and selectors stay mounted untouched so zero `app.js` bindings break:
- **Top Bar**: Non-navigating `.brand` (opens About or resets view), 4 mode tabs, compact `#dataStatus` readout, and Overflow (`⋯`) holding `#libraryButton`, `#aboutButton`, `#hudCollapseAll` (single-sheet close on mobile), and hiding `#fullscreenButton` on Capacitor native.
- **4-Slot Bottom Nav (`<= 760px`)**:
  1. **Explore** → `#winCatalog` (Objects + `#v2ScopeBar`) & `#winSearch` (Search, Filters, 34 Universe Catalogs, 9 Satellite Feeds + Opaque Models, 3D Model Picker) with `#objectCountBadge`.
  2. **Layers** → `#winQuick` pinned quick strip + `#winOptions` (Glass 95%, High 1× Detail, 21 Layer checkboxes, Constellations, 5 Sky Maps, 10 Showers, 13 Indian + 9 Global Sites + `#useDeviceGpsBtn`).
  3. **Time** → `#winTimeline` (DE430/Kepler solver, Epoch/Scrubber, `Now`, ±1d, Play/Rate, WebM Record; badged `N/A` in `models` mode).
  4. **Inspect** → `#winInspector` (`#detailPanel`, 354 `v2_cards`, Rise/Set) & `#winCamera` (`#viewHome`, Zoom, Spin, Sky RA/Dec, Model Stage Card).
- **Bridge Guarantees**: `MutationObserver` / unified `openOrbWindow` routes `app.js` triggers (`openOrbWindow("inspector")` on object/card tap, `Ctrl+K` -> `search`, `#layerToggle` -> `options`) cleanly into the single active bottom sheet, and `__antarikshaHandleBack()` closes `#dataLibrary` / `#aboutDialog` -> Overflow -> `#filterDock` -> visible sheet / `closeDetails()` -> OS Back cleanly.
