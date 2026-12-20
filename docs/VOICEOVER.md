# Object voiceover

Added 2026-12-19. Selecting any object (a planet, moon, the Sun, a star, a deep-sky object, a
constellation, a meteor shower, a satellite or a catalogue point) can speak about it.

## Use it

- **Voice** pill in the top bar (or key **A**) turns voiceover on and off. On a phone it is the
  last icon in the top row.
- When it is on, a glass card pops up with the transcript and plays it. Tap a sentence to jump
  there; replay. Close hides the card until the next selection. Esc or closing the inspector
  stops it.
- The card opens at the bottom left so the object stays in view. Drag it by its header anywhere
  (it stays below the top bar and is kept on screen); Alt + arrow keys move it from the keyboard;
  double-click the header to send it back. The place is remembered (separately for phones).
- The gear on the card opens **Settings → Voiceover**: on/off, autoplay, voice language (with how
  much of the script is translated), default voice for that language (any installed browser
  voice), tone (deep / natural / bright), speed 0.85× to 1.3×, preview, and reset card position.
- Everything is kept in `localStorage` (`antariksha.voiceover`), the voice per language.
- Other code can read any text through the card: `__antarikshaVoice.speak({ title, text, category, lang })`
  (used by the APOD gallery's "Read aloud"). The card shows "APOD photos (n)" when the gallery has
  pictures of the selected object.

## Files

| File | What |
|---|---|
| `web/packs/voiceover/en.json` | the English script: 354 entries keyed by v2 card id (`solar/mars`, `moon/titan`, `star/vega`, `dso/m31`, `constellation/orion`, `shower/perseids`, `satellite/25544`…), templates for SPICE moons, catalogue stars, galaxies and satellites, and the card's screen strings |
| `web/packs/voiceover/<lang>.json` | 23 more languages (hi bn mr te ta gu kn ml pa ur zh es ar fr pt ru id de ja ko tr vi sw): card and Settings text, planet and category names, templates for moons, satellites, catalogue stars and galaxies, and `tts.lang`. Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati, Kannada and Malayalam have all 354 entries. |
| `web/packs/voiceover/index.json` | the language list and coverage shown in Settings (rebuilt by the tool) |
| `web/ui/voiceover.js`, `voiceover.css` | the pill, the card, the player and the Settings section (Spatial Glass plane 3; see DESIGN-SYSTEM.md) |
| `web/studio.js` | holds the empty `data-sheet-sec="voice"` section and fires `antariksha:sheet-ready`; voiceover.js fills it |
| `tools/voiceover_pack.py` | stats, export for recording, link recorded audio, start and check other languages |
| `app.js`, `explorer.js` | only send `antariksha:select` / `antariksha:deselect` events on `window` |

Entries marked `"source": "hand"` (Sun, planets, dwarf planets, Halley, 17 major moons, ISS,
Tiangong, Sgr A*, Cygnus X-1) are written for speaking. `"card"` entries are a spoken version of
the object card text (units and symbols written out); review those before recording.

## Swap in ElevenLabs audio later

1. `python tools/voiceover_pack.py export` writes `media/voiceover/en/script.csv`: one row per
   object with the file name to save (`solar--mars.mp3`) and the text.
2. Record each row in ElevenLabs and save the takes in `media/voiceover/en/`.
3. `python tools/voiceover_pack.py link` fills `"audio"` for every file it finds. Reload the app:
   those objects play the recording ("Recorded voice"), the rest keep the browser voice. A missing
   file falls back to the browser voice by itself.

## More languages

Pick the language in Settings → Voiceover. 24 languages ship (2026-12-20). In each, the card,
Settings, planet names and every template-built object (SPICE moons, satellites, catalogue
stars and galaxies) are translated. Of the 354 object entries, English, Hindi, Bengali, Marathi, Telugu and Tamil have all (Hindi: 42
hand-written, 312 translated; Bengali, Marathi, Telugu and Tamil: all 354 translated, 2026-12-20); the other languages have none yet. An entry that a
language lacks is read in English with an English voice, and the card says so.

To add entries, put them in `<lang>.json` under the same keys as `en.json`, then
`python tools/voiceover_pack.py index` (coverage %) and `check --lang <lang>`. A new language:
`python tools/voiceover_pack.py new --lang xx --name "Name"`, translate `ui` and `templates`, set
`tts.lang`. Recorded audio per language goes in `media/voiceover/<lang>/` (`export`/`link --lang`).

## Known limits

- Browser voices differ by device. Windows Edge/Chrome have good English voices; Android WebView
  often has no speech voice at all, so the mobile apps will need the recorded audio (or a native
  text-to-speech bridge). The card then shows the transcript and says no voice is available.
- Chrome needs one click on the page before it will speak, so a selection made at start-up waits
  for the play button.
