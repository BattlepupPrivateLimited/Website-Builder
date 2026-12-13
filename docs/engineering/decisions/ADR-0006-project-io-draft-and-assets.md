# ADR-0006: Project IO, IndexedDB draft, and the asset manifest

- **Status**: Accepted
- **Date**: 2026-12-14

## Context

M4 needs real files: a project folder/ZIP format, asset bytes that can be
large, a browser draft that survives reloads, and a folder binding that does
not lose the user's place. ADR-0004 deferred the draft-backend decision to
M4 (IndexedDB vs localStorage), and `PROGRESS.md` listed the ZIP choice as
open. SPEC-0003 records the grilled answers (Q1–Q38); this ADR records the
durable architectural ones.

## Decision

- **ZIP via `fflate`** behind `src/lib/zip.ts`, with import guards (200 MB /
  10k entries / path traversal rejection). One wrapping folder unwraps.
- **Draft in IndexedDB** (`website-builder` DB: `draft` + `handles` stores):
  project, pages, asset bytes, last-explicit-save key, folder name, and the
  File System Access folder handle. Boot is async behind a loading state;
  localStorage v2 is a one-time migration source and stays a mirror for the
  text-only fallback. Memory backend when IndexedDB is unavailable.
- **Assets are manifest + bytes**: `ProjectFile.assets[]` (optional in format
  v1) is undoable project data; bytes live outside history in an App-level
  map and in the draft. Writes include manifest ∩ bytes only; a byte-less
  manifest entry blocks project saves by name but only warns on site export.
  Dedupe is by SHA-256+size; collisions suffix `-1`, `-2`, … (SPEC-0003 Q14).
- **Save/open semantics**: Save = bound folder else project-ZIP download;
  dirty compares against the persisted last-explicit-save key; Load/New
  unbind the folder; folder saves delete stale managed files only.

## Consequences

- Older project files without `assets[]` still parse; readers derive entries
  for unlisted asset files found on disk.
- Drafts are async: the editor shows a loading shell until IndexedDB
  settles, and history/snapshots stay pure JSON (no binary in undo).
- Folder handles require Chromium-class FSA; persistent handles still need a
  user gesture to re-grant write permission after reload.
- Undoing an asset import removes the manifest entry but keeps bytes in the
  session/draft for redo; folders/ZIPs never write them (manifest-driven).
