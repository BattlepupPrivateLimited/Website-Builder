# SPEC-0003: M4 project IO and export

- **Status**: implemented
- **Owner**: programmer
- **Milestone**: M4 - Project IO and export
- **Issues**: (milestone #5 planning; decisions from grilling session recorded below)
- **Supersedes / superseded by**: —

## Summary

M4 turns the editor project into files on disk and a standalone website:
open/save a real project folder (File System Access) or project ZIP, import
assets with content dedupe, autosave a full draft (including asset bytes) to
IndexedDB with an honest dirty indicator, edit page metadata and project
settings, and export a multi-page static site with shared responsive CSS
that renders correctly standalone. **Exit: open a folder, build a site,
export it, and it renders correctly standalone.**

## Goals

- Project folder IO (`project.json`, `pages/<slug>.json`, `assets/`) with a
  ZIP fallback that works in every browser (REQ 4.4, 4.5).
- Asset import with original names, collision suffixes and content dedupe
  (REQ 4.7), usable from the inspector while previewing on the canvas.
- Save/draft model: explicit save to folder/ZIP, autosaved browser draft,
  dirty indicator (REQ 4.6).
- Static export: pages, shared CSS with token vars and `min-width` media
  queries, page metadata, 404, sitemap/robots (REQ 5.1–5.5).

## Non-goals

- Export-to-folder (`dist-site/`), drag-and-drop asset import, canvas
  drag-to-move, Playwright e2e, light/dark token modes (follow-ups).
- Image optimisation, asset resizing, non-media asset pipelines.

## Requirements

Decisions were grilled with the user (Q1–Q38); key answers:

1. (M) ZIP via `fflate`; import guards reject archives over 200 MB
   uncompressed or 10k entries and unsafe entry paths (Q1, Q15).
2. (M) Draft = whole project + pages + asset bytes in IndexedDB; localStorage
   v2 is a one-time migration source and mirror; boot waits behind a loading
   state; corrupt drafts fall back instead of destroying data (Q2, Q13).
3. (M) Folder handles persist in IndexedDB; write permission is re-requested
   on save; Load/New unbinds the folder so Save can never clobber it with a
   different project (Q3, Q23).
4. (M) `project.json` v1 gains an optional `assets[]` manifest
   (path/name/hash/size/mime); older files still parse (Q4).
5. (M) Asset bytes live outside undo history — the manifest is undoable,
   bytes are retained so redo works; project files are written from
   manifest ∩ bytes only (Q24). Import dedupes by SHA-256+size reusing the
   first path; different content under the same name gets `-1`/`-2` suffixes;
   names are sanitized for path safety (Q14).
6. (M) Assets panel (after Components): import any file type, list with
   paths/sizes/reference counts, Apply writes `src` on a selected
   image/video/audio node, Delete is blocked while referenced (normalized
   `assets/…` matches across props, overrides, slots, socialImage, favicon).
   Local assets preview on the canvas via object URLs (Q10, Q16, Q25, Q26).
7. (M) Save writes the bound folder, else downloads `<slug>.zip`; Export
   downloads `<slug>-site.zip`. Dirty = differs from the last explicit save
   (key persisted with the draft); New/Open/Load confirm when dirty. Save
   failure keeps binding + dirty and never silently downloads (Q5, Q6, Q27, Q34).
8. (M) Opening a project works via folder and via ZIP (Q19 + follow-up).
   A folder without `project.json` errors with an offer to bind the current
   project. One wrapping top-level folder in a ZIP auto-unwraps. Legacy
   single-document JSON Load remains as a fallback.
9. (M) Folder save deletes stale managed files (`pages/*`, `assets/*` not in
   the project) and never touches other user files (Q8). A project save
   with byte-less manifest assets is blocked by name (Q33).
10. (M) Static export: `index.html` ('' slug, else first page as fallback),
    `<slug>/index.html`, `404.html` (home copy, 404 title), shared
    `styles.css` (token `:root`, per-page-prefixed classes, base rules +
    `min-width` diffs per enabled breakpoint incl. component-instance
    overrides via per-level expansion), `<head>` metadata (title,
    description, favicon, og:image), `robots.txt` always, `sitemap.xml`
    only with a valid http(s) baseUrl, asset files copied. No runtime JS.
    Asset references are rewritten relative to page depth; missing local
    assets warn but never block export (Q11, Q12, Q17, Q20).
11. (M) Page metadata UI (right column): name/title/description/slug
    (collision-checked; home slug immutable)/socialImage, plus project
    settings name/baseUrl/language/favicon with light validation (Q9, Q21,
    Q22, Q28, Q35).
12. (M) Tests: unit/integration for export file sets (every class has a CSS
    rule, every asset href resolves), project-file and ZIP round-trips,
    asset dedupe/collisions, draft store, fake-FSA folder writes, axe gate
    extended to the new panels (Q30).

## Interface

- Core: `AssetEntry` + optional `ProjectFile.assets` (`src/core/types.ts`),
  `src/core/assets.ts` (plan/count/normalize), `src/core/projectFiles.ts`
  (bundle ↔ file tree, `snapshotKey`), `src/render/site.ts` (`exportSite`).
- Platform: `src/lib/zip.ts` (fflate), `src/lib/draft.ts` (IndexedDB draft +
  handle store, `hashBytes`), `src/lib/project-fs.ts` (FSA adapter).
- UI: `Toolbar` folder/dirty status, `AssetsPanel`, `PageMetaPanel`,
  object-URL asset preview through `Viewport`/`NodeView`.
- Details in `INTERFACES.md` / `DATA_MODEL.md`; decisions in ADR-0006.

## Acceptance criteria

- [x] Open a project folder and a project ZIP; both restore pages, tokens,
      components and assets; legacy JSON still loads.
- [x] Import the same file twice (one entry), a same-name different file
      (collision suffix), apply an asset to a selected image and see it on
      the canvas; referenced assets cannot be deleted.
- [x] Edit page title/description/slug and project baseUrl; export shows
      them in `<head>`/sitemap; invalid slug/baseUrl are rejected inline.
- [x] Exported ZIP unzips to a site whose HTML classes all have CSS rules,
      whose asset links resolve inside the ZIP, and whose per-breakpoint
      styles live in `min-width` media queries; no inline styles or JS.
- [x] `npm run test` and `npm run build` pass.

## Open questions

- Export-to-folder and dist cleanup (follow-up).
- Playwright browser e2e incl. real FSA prompts (KI-006, follow-up).
- Asset deletion of orphaned bytes retained for undo (memory-only; pruned
  on reload since drafts persist bytes keyed by path — manifest-driven
  writes keep folders/ZIPs clean regardless).

## Implementation notes

Grilled with the user before coding (38 questions across 4 rounds: stack,
draft/handle persistence, asset model, save/open/dirty semantics, export
extras, naming, scope fence, test strategy). Sequencing: core assets +
project files → site export → ZIP/draft/FSA platform → panels/toolbar →
App wiring → docs. "Opening a project supported" was confirmed explicitly
during round 4 (folder + ZIP).
