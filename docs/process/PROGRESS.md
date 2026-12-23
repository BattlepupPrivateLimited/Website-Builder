# PROGRESS

- **Status**: living
- **Owner**: maintainer
- **Update when**: a milestone slice starts or finishes.

## Now

- **Milestone**: Programme complete — M7 (milestone #8), M8 (#9) and M9 (#10)
  all slices merged through #121 plus the A8 styling pass on
  `style/final-pass`; v1.4.0 (#69) and v1.5.0 (#128) released. Post-programme
  slices: phrasing constraints fix (#125), SVG shapes + shape masks (#127),
  CMS collections M10 v1 (#130, SPEC-0009), and the M7.8/S7 closeout
  (`feat/m7.8-quick-wins`: R12–R15 Godot quick wins + token graph polish +
  README screenshot refresh). Deferred by design: Connect-mode drag, custom
  code (ADR-gated), CMS listing pages/relations. Rich text as nested inline
  runs (SPEC-0006 R19), deep component exposing (R21) and sanitized custom-code
  snippets (R22, ADR-0007) shipped on `feat/rich-text-inline`,
  `feat/deep-component-exposing` and `feat/custom-code-snippets`.
- **State**: M6 merged (#47, milestone #7 closed); releases v1.1.0 (#48),
  v1.2.0 (#53), v1.3.0 (#58), v1.4.0 (#69), v1.5.0 (#128), v1.6.0 (#135)
  and v1.7.0 (#137) published. Post-M6 editor work #52–#68 shipped without
  milestone assignment. #136 (keyboard access, focus management and render
  performance polish) merged 2026-12-22: 444 Vitest tests across 54 files,
  16 Playwright golden flows, `tsc` clean. M7.8/S7 bundle budget remains
  strict-green (initial JS 129.9 kB / 130 kB, CSS 8.0 / 8 kB, lazy 48.5 kB
  across 17 files). Shipped on `feat/godot-control-layer` (#146): the
  Godot-style control-layer pivot - `src/core/css-overrides.ts` stores typed
  CSS overrides as `css:`-prefixed props, blocks matching abstractions and is
  wired into the inspector ([SPEC-0011](../specs/SPEC-0011-godot-control-layer.md)).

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
- M8 S1 bottom drawer (SPEC-0007): Tokens/Assets moved from the left panel
  into a Godot-style folded tab drawer under the canvas (sash drag/keyboard
  resize, maximize, persisted layout); hierarchy owns the full-height left
  panel with its own scroll. 315 Vitest tests green.
- M8 S2 token dependency core (SPEC-0007 R10): `collectTokenUsages` in
  `src/core/tokens.ts` with per-entry provenance (page/component, node,
  property, kind/breakpoint/state/slot); `countTokenRefs` now delegates to
  it, fixing stateProps undercounting; App memoizes one walk per document
  change instead of O(tokens × nodes) per render.
- M8 S3 token resource editor (SPEC-0007 R11–R13 + graph): searchable token
  list, one-token inspector with draft-on-blur editing (alias picker,
  duplicate, inline delete confirm), where-used pane with click-to-jump
  (page switch/subscene + hierarchy reveal), orphaned-reference section and
  a dependency graph (hub → sources → usages) in the drawer. 322 Vitest
  tests green, axe-clean.
- M8 S4 print model + dialog (SPEC-0007 R5/R6/R8): additive
  `kind`/`printFormat` on PageFile (mm presets A4/Letter + custom, validator
  in `project.ts`, parser in `serialize.ts`), Canva-style create/edit dialog
  with live trim summary, Web/Print page-list groups with format badges,
  print settings variant, site export excludes print designs. S5 canvas and
  S6 standalone export follow.
- M8 S5 print canvas (SPEC-0007 R7): one true-size clipped sheet (A4 =
  794×1123px) at base resolution replacing the breakpoint strip, dashed
  safe-area guide, overflow chip when content exceeds the sheet, Edit
  format… in the sheet header, inspector pinned to Base with scope note.
  Standalone export (S6) follows.
- M8 S6 print export (SPEC-0007 R9): `exportPrintPage` emits one
  self-contained HTML file — `@page` trim/margin, content-box sheet CSS,
  inlined tokens/base classes, assets embedded as data URIs, interactions
  and page links stripped with warnings; toolbar primary button becomes
  "Export print HTML" on print pages, sheet header carries the same action,
  warnings surface as inline status (never alert).
- M7.4 export-to-folder (SPEC-0006 R7): split export menu writes the site
  tree into a picked folder's `dist-site/` via the shared `writeFileTree`;
  stale managed outputs are listed and removed only after explicit confirm;
  project-folder writes keep their exact prior prune behaviour.
- M9 A1 bundle recovery (SPEC-0008): initial JS back under the 130 kB
  budget (126.7 kB gzip, `budget:strict` green) by lazy-loading dialogs/
  drawer panels, dynamic-importing the site exporter + zip codec at
  export/load/save time, extracting `naturalDisplay` out of the exporter,
  and measuring the initial import graph in `check-bundle.mjs` (lazy
  chunks reported separately).
- M9 A2 radial container (SPEC-0008): `radial` element + `display: radial`
  on any container, shared `core/radial.ts` placement (CSS trig `calc()`)
  consumed identically by canvas and export, upright/tangent orientation,
  Arrange-as-radial command. Animation model (A3) follows.
- M9 A3 animation core (SPEC-0008 R4/R5): `AnimationClip/Track/Key` model on
  PageFile (additive, parser-validated), pure sampling in
  `src/core/animations.ts` (CSS cubic-bezier easings, per-segment easing,
  numeric/length/colour interpolation, discrete fallback, token resolver),
  loop-time wrapping. Timeline editor (A4) and CSS export (A5) follow.
- M9 A4 timeline editor (SPEC-0008 R6): Animation drawer tab (lazy) with clip
  library, transport + scrub + speed, track lanes with draggable key
  diamonds, explicit Set-key capture; scrub/play drives canvas overrides
  through the sampling core. CSS keyframe export (A5) follows.
- M9 A5 CSS keyframe export (SPEC-0008 R7): merged per-node `@keyframes`
  (per-segment timing functions, token values as `var()`), autoplay
  bindings only, reduced-motion override for every bound class, zero JS
  for animation-only sites; print export suppresses animations entirely.
  Trigger playback (A6) and inspector affordances (A7) follow.
- M9 A6 trigger playback (SPEC-0008 R8): `play-animation` node action with
  clip picker in Interactions, WAAPI runtime entries (per-track keyframes,
  loop-aware), missing-clip export warnings, and Preview parity via
  WAAPI on canvas elements. A7 inspector affordances follow.
- M9 A7 animate affordances (SPEC-0008 R9): "Key a property" section in the
  lazy Animation panel lists the selected node's animatable properties —
  one click creates/updates the track and sets a key at the playhead from
  the current value (◆ marks already-keyed properties). Kept out of the
  initial bundle to protect the strict budget.
- M7.8 Godot quick wins + S7 graph polish (2026-12-21, `feat/m7.8-quick-wins`):
  honest editor-visibility copy, effective pointer-events click-through chips
  on canvas and hierarchy, Fill/Expand/Shrink-wrap sizing chips + min/max size
  props, anchor per-edge offsets + None/Stretch grid, edge-aware pixel
  drag/align, breakpoint-scoped arrange commands, token transitive blast
  radius + hub ranking + alias-aware delete warning (lazy `core/token-graph.ts`),
  README screenshots refreshed. 419 Vitest tests / 51 files.
- M7.5 shared chrome + nav (SPEC-0006 R4/R5): project header/footer
  component refs composed around every web page at export (per-page
  opt-outs, typed chrome links resolve per depth, unknown refs warn),
  print export stays chrome-free; `navLabel`/`navHidden` page-entry fields
  with settings UI; `aria-label` on landmark/sectioning elements
  (`aria-current` already shipped with typed links).
- M7.7 form presets + publish warnings (SPEC-0006 R6): provider enum
  (Netlify `data-netlify`/`form-name`/honeypot injection, Formspree
  `_gotcha`, generic untouched), full validation attribute surface
  (pattern/autocomplete/absent types/novalidate/…), label-for control
  picker (`PropertyHint.NodeRef`), and export pre-pass warnings (duplicate
  ids, dangling labels, unlabeled controls, heading skips, multiple
  `<h1>`/`<main>`). Strict budget rebalanced at the line (129.9→130.0 kB:
  PWA toast lazy-loaded). Preview form testability deferred.
- M7.12 e2e golden flows (14 Playwright tests): typed-link rename survival,
  chrome preset creation, print create+export, animation tab scrub, and
  Netlify form markup — all verified end-to-end through the real UI and
  exported ZIP/HTML. Caught a real bug: structural props (link destination,
  form provider/honeypot) written at a breakpoint scope exported their
  base values; the inspector now pins them to base props.
- M7.6 functional carousel (SPEC-0006): preset rewired to
  `carousel-prev/next/go-to` actions driving a loop-aware track transform
  (measured slide step, dot `aria-current` sync) in the exported WAAPI
  runtime and in canvas Preview; hierarchy menus lazy-loaded to hold the
  strict bundle budget (129.7 kB initial).
- Godot-parity slice (SPEC-0006 R16/R17/R20 + designer G10): trigger
  vocabulary (pressed/mouse entered/page ready), hierarchy ⚡ connection
  badges, Connections dialog with jump/disconnect, editor groups
  (search facet + Select group), `%` unique names with collision
  warnings, Pointer Events (mouse_filter) with click-through canvas
  affordance, Tab Index with positive-value export warning. Inspector
  lazy-loaded (+prefetch) to hold the strict budget at 125.3 kB initial.
- M7.9c style presets (SPEC-0006 R18): per-element-type bundles stored on
  the project (additive v1), applied as ordinary prop writes from the
  drawer's Tokens tab (usage counts, create-from-selected with per-property
  checkboxes). Inspector preset select deferred (budget); panel Apply is
  the v1 surface.
- M7.6 remainder chrome presets + canvas (SPEC-0006 R4): one-click
  "Create header/footer from selection" in settings (captures the node as a
  component and assigns it), per-page Show header/footer opt-out checkboxes,
  and shared `composeChrome` core helper so canvas frames and export render
  identical chrome trees (print sheets exempt).
- M7.3 typed link destinations (SPEC-0006 R1/R2, #72): consumed
  `href-page-id`/`href-fragment` props resolved via `pageHref` at export
  (depth/root-alias-safe, fragment validation, `aria-current`), universal
  HTML `id` prop, Link Page picker (`PropertyHint.PageLink`), Preview
  page-switch for destination links. 306 Vitest tests + 9 Playwright green.

## Next

No active programme slice - M7, M8, M9 and M10 v1 are delivered and the
milestones are closed. The remaining candidates below each need an owner
decision before a ticket is cut; GitHub issues are the live queue.

- Further large-page render profiling: #136 left the full canvas tree
  re-rendering per keystroke (~34-40ms/keystroke on a 200-node stress page,
  production build) despite per-node prop caching and a memoized `NodeView`.
- Artistic control wave (SPEC-0010, draft): direct manipulation, smart
  guides, paint and type upgrades. Interaction contract lives in
  DESIGN_SYSTEM "Canvas manipulation contract"; recommended first slice is
  S1 direct manipulation (R1-R4), pending the owner's Q4 sequencing answer.
- Deferred product candidates: Connect-mode drag, custom-code snippets,
  deep component exposing / nested-node rich-text editing, CMS listing
  pages and relations.

## Blocked / open

- Custom-code snippets (SPEC-0006 R22) blocked on a security ADR (deferred
  by design).
