# PROGRESS

- **Status**: living
- **Owner**: maintainer
- **Update when**: a milestone slice starts or finishes.

## Now

- **Milestone**: M6 editor completeness (GitHub milestone #7) - implemented
  per SPEC-0005 (tickets #35-#45), merged as #47 (milestone #7 closed;
  post-merge Release run on `main` green under the org read-only default,
  release PR #48 opened):
  infra + 1.0.0, viewport pan/aspect/rulers/grid/snap, collapsible panels,
  hybrid nesting constraints + grandfather warnings, legacy export retired,
  full drag suite (palette/hierarchy/canvas) + reorder + Ctrl+G grouping,
  universal layout surface + unit dropdowns, positioning system
  (anchors/inset, pixel drag, z-order, overflow, align/distribute,
  transforms), ::before/::after pseudo nodes + Hover/Focus/Active states +
  scoped exposing, Card/Hero/Modal/Carousel presets, node actions +
  Preview mode + export runtime, Playwright golden flows. Evidence:
  255 Vitest tests + 7 Playwright tests green locally and in CI (build,
  e2e, lighthouse, pr-title all green on #47), `npm run build` green,
  bundle JS 129.3 kB gzip / CSS 4.6 kB gzip (within budget). Org read-only
  + ruleset bypass verified post-merge (see DEPLOYMENT.md).
- **State**: M5 merged (#31, squash `367b664`); `website-builder-v0.2.0`
  published. Version bumped to **1.0.0** for MVP (M6 #35).

## Done

- Vite 8 + React 19 + TypeScript scaffold.
- PWA manifest/service worker and GitHub Pages workflow.
- Editor shell: hierarchy, palette, inspector, canvas, undo/redo, autosave.
- Godot-style property contract (`PropertyDef`, hints, usage flags).
- Two renderers sharing style resolution (React canvas, HTML export).
- Docs tree with ADRs, specs, glossary and agent entry point.
- Four project subagents, `/grill-me` command, Matt Pocock skills (locked) and eight design skills.
- M1 core model (SPEC-0001, #10): breakpoints/overrides, token model + CSS export, versioned
  project/page/component formats with fixture round-trips, components with slots/expansion;
  65 Vitest unit tests. Milestone #2 and tickets #5-#9 closed.
- M2 editor loop (#18-#22): multi-page shell, side-by-side breakpoint canvas, inspector
  override badges/counts/filter, power-user interactions (multi-select, copy/paste,
  hierarchy search, zoom/pan), broad element library (39 types), Advanced `custom-css`
  escape hatch; 129 Vitest tests. Milestone #3 and tickets #12-#17 closed.
- M3 design system (SPEC-0002, #24): token editor panel +
  inspector Raw/Token binding + starter tokens, components (create-from-selection,
  blank subscenes, linked instances, exposed overrides, slot editing, detach),
  Godot-style layout props (wrap/float/position/inline/grow), canvas resize handles,
  instance expansion in canvas + minimal HTML export, axe-core accessibility gate
  (0 serious/critical; hierarchy tree ARIA and range-label fixes). Milestone #4 closed.
- Flat dark editor theme (#24, owner request): solid neutral surfaces, 1px borders,
  2px corners, solid violet accent; no gradients/translucency/shadows in chrome;
  PWA icons/favicon regenerated flat. Rules in `DESIGN_SYSTEM.md`.
- M4 project IO and export (SPEC-0003, ADR-0006): FSA project folders
  (persisted handles, stale-managed cleanup) + project ZIP via fflate,
  opening projects by folder or ZIP (legacy JSON fallback kept), asset
  import with SHA-256 dedupe/collision suffixes + canvas object-URL preview,
  IndexedDB whole-draft autosave with dirty-vs-last-explicit-save indicator,
  page metadata + project settings UI, and multi-page static site export
  (shared `styles.css` with token vars + per-breakpoint media diffs, 404,
  robots/sitemap, depth-relative asset paths). 205 Vitest tests.
- GitHub housekeeping (2026-12-14, maintainer audit): M0 milestone #1 closed (had
  zero issues, so never auto-closed), M3/M4/M5 milestones #4/#5/#6 created, `area/io`
  label added. Release workflow still red on every `main` push until a repo admin
  enables "Allow GitHub Actions to create and approve pull requests".
- M5 PWA and release (SPEC-0004, tickets #27-#30): Toolbar Install app button
  (`beforeinstallprompt`, persisted dismissal, hidden when installed),
  `registerType: 'prompt'` + update/offline toast (never reloads mid-edit),
  bundle budget script + LHCI desktop warn-only CI (Perf ≥90, A11y/BP/SEO
  ≥95), proprietary LICENSE (© 2026 Battlepup Private Limited, package
  `UNLICENSED`), product-facing README with live demo link and editor
  screenshots. Offline reload verified via CDP network emulation;
  verification record in `DEPLOYMENT.md`. Release workflow fixed same day
  (org+repo workflow permissions via API after `gh auth refresh -s admin:org`);
  first release `website-builder-v0.2.0` published via release PR #33.
- CI (build + Conventional PR title), release-please, issue forms, PR template.
- Labels, `M0 - Foundation` milestone, and a `main` ruleset requiring PR + green checks.

## Next

1. Done: release PR #48 merged (admin bypass, no empty-commit ritual);
   `website-builder-v1.1.0` published with main CI/Deploy/Release green.
   M6 merged as #47, milestone #7 closed.
2. Follow-up (post-M6 candidates): functional carousel, raw-JS Advanced,
   export-to-folder (`dist-site/`).

## Blocked / open

- Component/state-store choice (ADR needed).
