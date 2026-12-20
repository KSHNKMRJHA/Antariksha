# UI motion, UX laws and the "unslop" pass (round 7)

2026-12-19 · Antariksha Studio v2.0-dev · covers the seven groups of interface requests from this round.

This note records where each requested pattern now lives in the app, what was cleaned up, and what the
outside tools (unslop, Hallmark, Astryx, 21st.dev Magic MCP and others) are. **No plugin or MCP server was
installed.** Installing one is a decision for the project owner, and 21st.dev needs a personal API key.

All the patterns are in one small kit, `web/ui/ux.js` + `web/ui/ux.css` (no framework, no build step).
Most behaviours attach automatically through `enhance()`: segmented controls get the gliding pill, scroll
areas get the rubber band, popovers get the origin-aware pop-in. Elements opt in with attributes:
`data-ux="magnetic"`, `data-ux="tilt"`, `data-ux-hold="ms"`, `data-ux-rubber`. Every motion is skipped
when the Studio's *Reduce motion* setting or the OS setting is on.

## 1. Interaction patterns

| Pattern | Where you see it | Code |
|---|---|---|
| Toggle squash | Every button, chip, tab and segment shrinks to 96 % on press and springs back; a switch's knob stretches while held | `ux.css` press feedback |
| Hold to confirm | Cosmic History settings **Reset** (0.9 s), Studio **Reset everything** (1.1 s), deleting a saved view (0.7 s), Media panel **Clear recent** (0.8 s). A plain click only shows "Hold to confirm". Enter holds too, and so does Space wherever Space is not play/pause | `[data-ux-hold]` |
| Magnetic button | **Play history**, the primary buttons in Settings, the Media panel **Play** | `magnetic()` |
| Tab pill glide | Every segmented control (narration, captions, pace, text size, label style, density…) and the workspace tabs. The pill's travel time grows with distance (170–380 ms) | `glide()` |
| Skeleton handoff | The Media library shows skeleton rows while it scans, then the real rows fade up in a stagger | `skeleton()`, `handoff()` |
| Button to progress | **Save & exit** in the Safe exit confirm (top bar) fills while it saves and stops the server, then reads "Saved ✓" before the end screen (round 8; until then Cosmic History had its own Save & exit) | `progressButton()` |
| Origin-aware menu | The Explore menu, the model chooser and the "⋯ Media sources" popover scale in from the control that opened them | `popIn()`, `watchPop()` |
| Search expand | Language search in the Cosmic History settings; library search in the Media panel | `.ux-search` |
| Velocity tilt | The floating media screen leans into a drag and settles on release; theme swatches and the credits card tilt toward the pointer | `velocityTilt()`, `tilt()` |

## 2. Feedback, focus and the UX laws

| Pattern / law | Where you see it |
|---|---|
| Pulse to confirm | Saving the settings pulses the button that opened them; a completed hold pulses; the Cosmos tab pulses when the saved token lands |
| Expand the same element | The settings sheet grows out of ⚙ or the language chip (a clip-path from that control's box) and shrinks back into it on close |
| Crossfade icon with blur | Play / pause / replay, both clocks in the Space HUD, the floating screen controls, the tab bar's grid / close button |
| Rubber band past the edge | Scroll areas (settings, eras, languages, Media) stretch past their end and spring back. The floating screen stretches past the window edge. Stepping before the first chapter or past the last nudges the timeline |
| Reveal with mask | The chapter title reveals on each era change; scroll areas fade out at their edges instead of cutting text |
| Stage the focus | Opening the settings sheet makes the rest of the panel inert under a blurred scrim. While the documentary plays, the controls dim after 3.2 s without input ("Dim controls while playing"). The focused control always stays lit |
| Frequency of use | The command palette ranks by use and shows a **Frequent** group. The language list starts with **Suggested** languages (current, system, most used). Counts halve every 7 days |
| Fitts's law | Icon buttons (close, ⚙, screen controls) get an invisible hit area 6 px larger on every side; header buttons are at least 32 px tall; primary buttons are magnetic; the frozen pill sits beside the timeline, where the eye already is |
| Hick's law | At most four suggested languages before the full list of 24, plus search. The settings sheet has three short sections. Long settings get a tab bar with an "All sections" menu |
| Doherty threshold | Every press answers within one frame (squash, pill, check mark). The language list ticks before the translation file arrives. Settings preview live and Cancel restores them |

## 3. Visual details

| Detail | How it is done |
|---|---|
| Concentric corner radius | Inner radius = outer radius minus padding (menu 14 px, items 8 px; sheet 16 px) |
| Alpha border | Borders and hairlines are translucent ink (`--ux-border` 15 %, `--ux-hairline` 9 %), so one rule works on all five themes |
| OKLCH palettes | State tints are mixed in OKLCH (`color-mix(in oklch, …)`): the soft accent, the frozen tint, each era's tint (taken from the most vivid colour of its chapter palette) |
| Matched icon weight | One set of 48 SVG icons replaces the emoji glyphs in the Studio chrome; stroke weight is set per context |
| Masked edges | `.ux-fade-edges` masks on scroll areas and tab rows |
| Blurred icon swaps | Outgoing icons blur, fade and shrink; the incoming one springs in |
| Dark-mode depth | Raised surfaces are lighter, not just shadowed (`--ux-elev-2/3`). The Cosmic History sheet is nearly opaque whatever the glass setting, because it holds small text |
| Dynamic viewport | Panel and menu heights use `dvh`, so they fit when browser bars or an on-screen keyboard change the window |
| Multiply blending | On the Daylight theme, the Media panel's sky video blends with multiply, so it tints the sky instead of washing it out |

## 4. Spatial UI

- **Parallax.** In Cosmic History the camera drifts gently toward the pointer.
- **Physical response.** The floating screen leans as it is dragged and settles on release.
- **Push-over drawers.** The settings drawer and the Media drawer push the HUD back (a small shift, scale and dim) instead of covering it.
- **Continuity.** Elements travel between places: the settings sheet comes out of the button that opened it, and the Safe exit confirm grows out of the ⏻ button.

## 5. Tab bar

The Studio settings drawer and the Media panel have a sticky section tab bar (`createTabbar()`):

- **Scroll spy.** The tab for the section on screen is selected as you scroll, and the pill glides to it.
- **Shrinks on scroll.** Past 32 px it turns compact. It grows back near the top, with hysteresis so it does not flicker.
- **Grows into a menu.** ⊞ opens a menu of every section with a one-line description, in a stagger.
- **Swipe sideways.** A trackpad or touch swipe moves to the next or previous section. Swiping past the last section opens the menu; swiping before the first nudges the bar.
- **Animated icon.** The selected tab's icon gives a small bump.
- **Push-over drawer.** See section 4.

## 6. The "unslop" pass

**Changed this round**
- **Icons.** Emoji and Unicode symbols in menus, tabs, the palette, the Media panel and the Cosmic History controls became one SVG icon family (era glyphs stay, as each era's identity).
- **Duplicate feedback.** The Space HUD no longer also raises a toast. Screen readers get the same words through a hidden live region.
- **Copy.** New strings avoid em dashes and decorative middle dots; the English era texts were synced and their dashes removed. Placeholder dashes in the Media panel and the ★ prefix on saved-view names are gone.
- **Legibility.** The settings sheet is opaque enough to read over any scene; no text sits on a busy, half-transparent background.
- **Consistency.** One radius scale, one border rule, one icon set, one easing family (`--ux-ease-out`, `--ux-spring`).

**Not changed (on purpose or not yet)**
- **v1.2 files.** `index.html`, `app.js`, `scene.js` and `styles.css` keep their copy, so the v1.2 parity rule holds.
- **Older Studio copy.** Some still uses "·" as a separator (the settings kicker, the timeline axis "today · 13.8 Gyr"); a later copy pass can replace it.
- **English-only surfaces.** The Space HUD and the frozen pill are global Studio UI and stay English. So does the creator-facing "Media sources" popover.

## 7. Animation principles

| Principle | Where |
|---|---|
| Anticipation | The hold fill before a destructive action; the press squash; the fly token swells (×1.12) before it travels |
| Exaggeration | A spring curve (`--ux-spring`, about 7 % overshoot) on press release, icon swaps, pop-ins, edge nudges and the magnetic pull-back |
| Staggering | The era list on open, the settings sections, the tab menu, library rows after a scan |
| Slow in, slow out | Entrances ease out, exits ease in; the glide pill and the fly token ease in and out |
| Arcs | `flyArc()` (a token on a curved `offset-path`) stays in the kit; its one use, Cosmic History's Save & exit, was replaced in round 8 by the app-wide Safe exit, which ends on a full end screen instead |
| Timing | Exits are quicker than entrances (200 vs 380 ms); the pill's time follows distance; the hold length follows how destructive the action is (0.7 to 1.1 s) |
| Secondary action | The switch track recolours as the knob moves; the HUD pulses only the clock that changed; the era glyph tints the header |

## 8. Outside tools (researched, not installed)

| Tool | What it is | Fit here |
|---|---|---|
| **unslop** (`heydamir/unslop`) | A Claude Code plugin that audits a UI against a list of AI-slop signs (48 in the plugin; a 72-rule linter/MCP variant includes "hairline elevation") and suggests fixes | Good as an occasional audit. It reads the code, so it works on vanilla JS |
| **ui-craft** (educlopez), **Impeccable** (pbakaus), **Design Slop**, **taste-skill**, **DeSlop** | Similar design-quality skills and checklists | Same role as unslop; pick one, not all |
| **Hallmark** (`nutlope/hallmark`, Together AI, MIT) | An anti-slop `SKILL.md` (for example, it bans decorative middle-dot separators) | Could be copied into the project's skills folder as a writing and UI checklist |
| **Astryx** (Meta, `facebook/astryx`, MIT, beta) | A React 19 + StyleX design system (about 150+ components) with `defineTheme`, a CLI and an MCP server | Not usable directly: this app is vanilla JS. Its token structure is a useful reference |
| **21st.dev Magic MCP** | Generates UI components on request; also a component gallery (for example, hold-to-confirm buttons) | Its output is React + Tailwind, so it is a reference for this app, not a drop-in. Needs a personal API key |
| **"Hairline"** | A technique, not a plugin: 1 px translucent borders and dividers | Already applied (`--ux-hairline`) |

**Install commands** (run them only if you decide to; nothing here was run):

```text
# unslop (Claude Code plugin)
claude plugin marketplace add heydamir/unslop
/unslop

# 21st.dev Magic MCP: get your own key at https://21st.dev/mcp first
npx @21st-dev/cli@latest init --client claude
#   or
claude plugin marketplace add 21st-dev/magic-mcp
/plugin install 21st          # reads the key from API_KEY_21ST
#   HTTP endpoint: https://21st.dev/api/mcp with an x-api-key header
```

Keep the 21st.dev key in an environment variable or the client's secret store, never in this repository.
Never use a key found on a public page: one directory page showed what looked like a real key.

## Sources

- unslop: https://agenticskills.io/skills/unslop, https://awesomeclaude.ai/unslop, https://claudecodehq.com/playbooks/unslop-ui, https://skillsllm.com/skill/avivgerz-hue-unslop, https://mcp.so/skills/unslop
- Anti-slop skills overview: https://medium.com/@porter.nicholas/anthropic-skills-marketplace-the-anti-ai-slop-ui-design-skill-a572d0cfef4f
- ui-craft: https://claudepluginhub.com/plugins/educlopez-ui-craft
- Hallmark: https://github.com/nutlope/hallmark, https://dev.to/rams901/hallmark-stop-ai-generated-ui-slop-in-one-command-in-2026-3p9n
- Astryx: https://github.com/facebook/astryx, https://www.infoq.com/news/2026/09/meta-astryx-design-system, https://betterstack.com/community/guides/ai/astryx-meta-design-system/
- 21st.dev Magic MCP: https://21st.dev/mcp.md, https://cdn.jsdelivr.net/gh/21st-dev/magic-mcp@main/README.md
- Hold to confirm: https://motion.dev/tutorials/react-hold-to-confirm, https://21st.dev/@ddoemonn/components/hold-to-confirm.md
- Animation principles for micro-interactions: https://skillsmp.com/skills/dylantarre-animation-principles-skills-01-by-domain-micro-interactions-skill-md
