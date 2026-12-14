# Contributing

Antariksha is an offline-first scientific visualization project. Keep features usable without a network connection and label approximate, stale, or visually compressed data clearly.

## Development setup

1. Use 64-bit Windows and Python 3.14 for the bundled SPICE/SGP4 runtime. Python 3.10+ supports the Kepler fallback.
2. Keep OpenSpace as a read-only source. To populate the ignored local bundle, run `powershell -ExecutionPolicy Bypass -File .\tools\import_openspace.ps1 -SourcePath 'D:\Project\OpenSpace-0.22.1'`.
3. Run `python server.py`, then open `http://127.0.0.1:8000`.

## Change process

- Make each change focused and record user-visible changes in `CHANGELOG.md`.
- Use descriptive commits (for example, `feat: add local model gallery` or `fix: handle missing texture maps`).
- Preserve source citations, snapshot dates, and data-specific license notices.
- Never check in credentials, local browser diagnostics, or the OpenSpace bundle. The bundle is several gigabytes and contains datasets with distinct redistribution terms.
- Before opening a pull request, check Python and JavaScript syntax and manually inspect the affected view with its local data.

## Scientific and visual conventions

- Keep units and reference frames visible wherever a value could be ambiguous.
- Distinguish measured ephemerides, propagated orbit elements, and artistic scale compression.
- Use bundled textures/models only when their local attribution and terms can be preserved.
- For a format not supported by the renderer, retain and index its source file; never silently convert or discard it.

## Data maintenance

Read [DATA_OPERATIONS.md](DATA_OPERATIONS.md) before importing or refreshing science data. The external OpenSpace directory is read-only; the importer copies into the ignored local bundle. Normal application startup must stay offline. Research priorities and known rendering/data limitations are tracked in [RESEARCH_AND_ROADMAP.md](RESEARCH_AND_ROADMAP.md).
