# v2 Celestial Cards Staging — Final QA & Copyright Audit Report

**Verdict:** **PASS** (100% check pass after final remediation and verification)  
**Target Dataset:** `d:\Project\solar_map\v2_cards_staging\`  
**Language Scope:** English (`en`) only (`354` cards)  
**Production / Hosting Isolation:** Existing `v1.0` (`server.py`, `app.js`, `scene.js`, `index.html`, `styles.css`), `final/v1.0/`, and `hf-space/` were kept completely untouched.

---

## Executive Scorecard

| Audit Check | Final Verified Result | Status |
|---|---|---|
| Unique celestial cards | **354** unique IDs (`0` duplicate Sun/Moon IDs) | PASS |
| Internal `relatedIds` graph integrity | **461** links, **0** broken links | PASS |
| Astronomical fact accuracy checks (incl. `serpens_cauda`) | `"208.4 square degrees (tail section; 636.9 sq deg total Serpens)"`; **0** missing required fields | PASS |
| Text originality vs `skymap.db` (all 18 tables) & `server.py` | **0** cards with ≥6-gram overlaps (`alnum` or whitespace) across `subtitle`, `about`, `fieldNote`, `funFact`, `keyFacts`, or concatenated text | PASS |
| Cross-card template boilerplate (≥8-grams in ≥4 cards) | **0** repeated 8-grams, **0** boilerplate cards | PASS |
| Verified high-res NASA photographs | **68** JPGs, **68** unique `nasaId`s (`0` duplicates) | PASS |
| Image dimensions, aspect & exposure quality | Shortest edge ≥ **500 px**, aspect **[0.69, 1.91]**, min RGB stddev **21.4** (`0` dark frames, `0` strips) | PASS |
| Clean credits & URL transport hygiene | **0** HTML tags/`<`/`>` leaks in credits/titles, **100%** `https://` URLs | PASS |
| Copyright & licensing accuracy | **0** ESO / ESA-only / ESA crew / `©` / `Copyright:` / AMNH / citizen-processed images; **4** pure US Gov PD (`17 U.S.C. § 105`) + **64** `NASA / Research Partner Image Release` | PASS |
| Constellation sky charts (Delporte IAU + J2000 stars) | **89 / 89** valid XML SVGs, **0** AMNH strings, **40–759** boundary vertices, **9–177** star `<circle>` elements | PASS |
| Manifest & SHA-256 disk parity | **157 / 157** assets (`68` JPGs + `89` SVGs), **0** SHA-256 or byte mismatches, **0** orphaned files | PASS |

---

## Remediation Summary

1. **Originality & Boilerplate Elimination (`170` cards rewritten):**
   - Previous automated workflow attempts (`task-599`) hit `HTTP 429` quota limits on the `flash` subagent pool, so remaining card remediation and verification ran directly with deterministic Python verification scripts and manual original rewrites (`scratch/rewrites_clean.json`).
   - Eliminated all **106** ≥6-gram phrase overlaps across `keyFacts`, `about`, `fieldNote`, `funFact`, and `subtitle` against `skymap.db` and `server.py`.
   - Eliminated all **34** repeated ≥8-gram boilerplate templates (constellation IAU rank/Bayer/Lacaille/Ptolemy lines, cluster age lines, moon size/mass lines, and meteor shower ZHR lines).

2. **NASA Photo Verification, Subject Alignment & License Remediation (`68` JPGs):**
   - Conducted an API metadata and visual audit across all candidate photographs, uncovering and replacing **6** mismatched/problematic IDs from the initial pre-validation table:
     - `dso/hdf` -> replaced `GSFC_20171208_Archive_e001631` (Typhoon Bopha) with `GSFC_20171208_Archive_e001061` (borderless Hubble Ultra Deep Field)
     - `dso/m16` -> replaced `PIA19040` (`Copyright: ESA/Rosetta/MPS...` Comet 67P) with `PIA25433` (WISE Eagle Nebula)
     - `dso/m51` -> replaced `GSFC_20171208_Archive_e001164` (Solar Flare) with `PIA10200` (M51 Whirlpool Galaxy Chandra/Hubble/Spitzer/GALEX composite)
     - `dso/m104` -> replaced `PIA04215` (Horsehead Nebula) with `PIA15226` (Hubble Sombrero Galaxy)
     - `dso/sgr_a_star` -> replaced `PIA25424` (EMIT Sahara map) with `0300607` (Chandra X-Ray Observatory Galactic Center / Sgr A*)
     - `moon/umbriel` -> removed analog film-slide scan `ARC-1986-AC86-7018` (`PIA00040` also excluded for being 400×400 px below the 480 px threshold)
   - Stripped all unvetted `star/*` and wrong-subject/near-black/wide-strip JPGs (`m11` stddev 9.3, `m2` stddev 5.9, `m8` asp 1.96, `m27` asp 2.00, `deimos` `PIA11826` asp 1.95), plus removed **33+** unreferenced orphaned files from disk.
   - Fixed regex matching with word boundaries (`\b...\b`) and separated pure federal `Public Domain (US Government / NASA, 17 U.S.C. § 105)` (`4` works: `satellite/25544`, `shower/lyrids`, `shower/perseids`, `solar/earth`) from `NASA / Research Partner Image Release` (`64` works).

3. **Self-Generated IAU Delporte Constellation SVGs (`89` SVGs):**
   - Kept all **89** clean vector SVGs generated strictly from public IAU Delporte 1930 constellation boundaries and public J2000 bright-star astrometric coordinates (`0` AMNH `constellation_lines.speck` / `stars.speck` usage).
