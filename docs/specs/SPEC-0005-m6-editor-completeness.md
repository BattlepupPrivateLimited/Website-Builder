# SPEC-0005: M6 editor completeness

- **Status**: implemented
- **Owner**: programmer
- **Milestone**: M6 - Editor completeness (GitHub milestone #7)
- **Issues**: #35–#45 phased tickets under milestone #7 (see Implementation notes)
- **Supersedes / superseded by**: —

## Summary

M5 shipped the deployable PWA (v0.2.0). M6 closes the remaining editor gaps
the owner hit in daily use: a viewport that pans properly and shows honest
frame heights, rulers/grid, collapsible panels, drag-everything editing
(palette → canvas, hierarchy reparent, canvas move), hard HTML nesting
constraints, common component presets, and artist-friendly node interactivity
(actions exported as a small runtime). **Exit: a designer can build, drag,
preview interactions and export a working interactive page without touching
code — with Playwright e2e guarding the golden flows.**

Decisions were grilled with the user (R1 Q1–Q7, R2 Q1–Q10, R3 Q1–Q9). Deviations
from recommendations: R3 Q3 chose the full trigger set (click/hover/load/submit);
R2 Q2 chose aspect-preset frame heights over natural content height.

## Goals

- Viewport: true 2D pan, aspect-preset frame heights, rulers/grid/snap.
- Panels: every section collapsible, state persisted.
- Drag suite: palette-to-canvas, hierarchy drag + row actions, canvas move.
- Correctness: hard parent-type constraints (grandfathered projects warned).
- Library: Card / Hero / Modal / Carousel-shell presets.
- Interactivity: node triggers + actions, Preview mode, exported runtime.
- Trust: Playwright golden-flow e2e; legacy export retired; release-process
  papercuts fixed; MVP declared (1.0).

## Non-goals

- Functional carousel sliding (static shell in M6; runtime index state later).
- Raw per-node JS snippets (actions-first; raw Advanced is a later candidate).
- Multi-select drag on canvas (hierarchy multi-drag only).
- Hover/load/submit *action* semantics beyond fire-on-event (no form data
  handling, no network calls).
- Custom domains, collaboration, publishing (still out of scope, REQUIREMENTS).

## Requirements

Numbered per grill round. (M) must.

### Infra & versioning (R1)

1. (M) MVP declared: bump `package.json` + release-please manifest to 1.0.0
   (R1 Q2).
2. (M) Org workflow permissions tightened back to read-only default **after**
   verifying the repo-level write override still lets release-please work;
   if the repo override is clamped by the org setting, keep org write and
   record why (R1 Q7).
3. (M) Release-PR ritual fixed: ruleset bypass actor for `github-actions` so
   release PRs merge without the empty-commit CI trick (R1 Q6).

### Viewport (R2 Q1/Q2/Q4, R3 Q1/Q8)

4. (M) Pan: Space+drag and middle-drag pan from anywhere (including over
   frames); empty-background drag pan retained; wheel scrolls; Ctrl+wheel
   zooms to cursor; grab/grabbing cursors. Session-only state (R2 Q1).
5. (M) Frame heights by aspect preset: height = width ÷ aspect. Defaults by
   breakpoint width (phone 9:16, tablet 4:3, desktop 16:9); toolbar switcher
   16:9 / 4:3 / 1:1 / 9:16 / custom; content taller than the frame scrolls
   inside it (R3 Q1, REQ 2.5).
6. (M) Rulers + grid: toggleable top/left rulers with px ticks following
   zoom/pan, origin at the active frame's top-left; grid overlay; 8px
   snap-to-grid for resize handles (and drag where pixel-based), toggleable
   (R2 Q4, R3 Q8).

### Panels (R2 Q3)

7. (M) Every left section (Pages, Design Tokens, Components, Assets,
   Elements) and right section (Page, Project) collapsible via header toggle
   buttons (`aria-expanded`, keyboard accessible); state persisted in
   `localStorage`; default expanded.

### Constraints (R1 Q4/Q5, R2 Q10)

8. (M) Nesting is structurally free — any node may have children, and children
   may have children (R6 Q1). Hard-blocked exceptions only where browsers
   repair/break rendering: `li` outside `ul/ol/menu`, table parts outside
   their table contexts, `option` outside `select/datalist`, `figcaption`
   outside `figure` (hybrid ruling, R6 Q7; refines R1 Q4). Blocks carry a
   clear message on insert, paste, drag-drop and palette-add.
9. (M) Existing projects violating (8) are grandfathered: warning badge in
   hierarchy/inspector; never auto-rewritten; only new violations blocked
   (R2 Q10).
10. (M) Legacy single-file export (`exportDocumentToHtml`, KI-010) retired —
    it ignores breakpoint overrides. Legacy JSON *loading* stays (R1 Q5).

### Drag suite (R2 Q5/Q6/Q7, R3 Q7)

11. (M) Palette drag: pointer-drag an element onto the active frame with a
    live insertion indicator (before/after/inside); click-add retained (R2 Q5).
12. (M) Hierarchy: drag rows to reorder/reparent the selection set with
    before/after/inside indicators; hover row actions (Add child via a
    constraints-filtered picker, Duplicate, Delete); Alt+Arrow keyboard move
    as the accessible equivalent (R2 Q6, R3 Q7).
13. (M) Canvas drag-move: drag the selected node by its body (4px threshold
    so clicks still select; Esc cancels) with a live placeholder; single-node
    only; constraints enforced with message on invalid drop (R2 Q7, R3 Q7).

### Presets (R2 Q8, R3 Q5/Q6)

14. (M) Insertable composite presets from existing primitives, plain editable
    node groups: **Card, Hero, Modal, Carousel (static shell)**. Carousel
    sliding behaviour deferred (R3 Q5/Q6).

### Interactivity (R2 Q9, R3 Q2/Q3/Q4)

15. (M) Triggers per node: **click, hover, load, submit** (user chose full set
    over click-only, R3 Q3). Actions: show / hide / toggle target node,
    scroll-to target, navigate (page or URL).
16. (M) Targets picked via inspector node-picker dropdown (current page,
    name/id based, rename-safe) — no CSS selectors (R3 Q4).
17. (M) Viewport Preview mode toggle: Preview fires actions (selection off);
    Edit (default) selects as today (R3 Q2).
18. (M) Export: actions compile to a small runtime script in the exported
    site (REQ 5.3's "unless a node requires it"); pages without actions export
    zero JS as today. Modal preset opens via toggle-target action. Editor
    bundle budget unchanged (runtime is export-side).

### Layout breadth (R4 Q1, R5 Q1/Q6)

20. (M) Universal layout surface on **every** node: display (block, inline,
    inline-block, inline-flex, flex, inline-grid, grid, table family, none),
    full flex-container (direction incl. reverse, wrap, justify incl.
    space-evenly, align-items, align-content, row/column gap), flex-item
    (grow/shrink/basis, align-self, order), grid-container (freeform template
    rows/columns, auto-flow, justify/align content & items), grid-item
    (column/row lines & spans, area, justify/align-self), box (margin/padding
    incl. per-side), float/clear. Inspector groups appear contextually by
    display value; Stack/Grid elements remain as presets setting defaults.
    Advanced custom-CSS escape hatch stays for anything uncovered (R5).
21. (M) Units: CssLength fields get numeric input + contextual unit dropdown
    (px % rem em vw vh vmin/vmax ch fr; s/ms; deg), stored with suffix as
    today; `auto`/`min-content`/`max-content` keywords preserved (R4 Q7).
22. (M) Responsive visibility = per-breakpoint `display: none` overrides (no
    separate flag) — falls out of (20) (R5 Q5).

### Positioning system (R4 Q4/Q5/Q6/Q8/Q9)

23. (M) Anchors: 9-point anchor preset (corners/edges/center/stretch) +
    X/Y offsets for positioned nodes, exported as CSS inset (R4 Q5).
24. (M) Pixel drag: absolutely-positioned nodes drag on canvas by body
    (snap/rulers apply, offsets update); relative nodes expose dx/dy fields
    only; tree-move drag unchanged for flow nodes (R4 Q6).
25. (M) z-index integer prop for non-static positions, plus Bring
    forward/Send backward commands over positioned siblings (R4 Q8).
26. (M) Overflow prop (visible/hidden/auto/scroll) on containers; aspect
    frames use it for clip/scroll (R4 Q9).
27. (M) Align/distribute ops (left/center/right/top/middle/bottom to frame or
    selection box, distribute spacing) for absolutely-positioned nodes only;
    flow nodes keep parent flex/grid alignment (R4 Q4).
28. (M) Transform props present-only: translate/rotate/scale/skew/origin
    fields with units (R6 Q4); canvas transform handles deferred. (Filters,
    transitions, per-node CSS variables: not selected — deferred, R5 Q2.)

### Pseudos, states, exposing (R4 Q2/Q3, R5 Q2/Q3)

29. (M) ::before/::after per node: Advanced section with enable toggle,
    text content, and common styles (size, background, radius, display),
    exported as `.class::before/::after` rules in shared CSS (R4 Q2).
30. (M) Interactive states: Default/Hover/Focus/Active tabs in the inspector
    reusing the same property fields per state; exported as pseudo-class
    rules (R5 Q3). (Only state styles were selected from the R5 Q2 list.)
31. (M) Exposing extended: pseudo settings and action triggers on an instance
    root are exposable/overridable like normal props; internal/slot-child
    path exposing deferred (R4 Q3).

### Nesting & reorder controls (R6 Q2/Q3/Q5)

32. (M) Reorder exposed everywhere: hierarchy row ↑/↓ + indent/outdent
    buttons, inspector Move up/down buttons — in addition to drag and
    Alt+Arrow (R2 Q6, R6 Q2).
33. (M) Deep-tree UX: hierarchy indent guides, Expand all/Collapse all,
    scroll-selected-into-view (R6 Q3).
34. (M) Group command: Ctrl+G wraps the selection in a Stack (existing
    element, no new Group type); Ctrl+Shift+G ungroups (R6 Q5; R4 Q1
    reframed by owner from a Group element to universal layout, Req 20).

### Testing (R1 Q3)

35. (M) Playwright e2e (`@playwright/test`, CI): golden flows — build a page,
    breakpoint override, palette/hierarchy drag, save/export ZIP contents,
    offline reload, preview-mode action fires (KI-006).

## Interface

- Constraints: parent rules on element definitions (`src/elements`), enforced
  in core tree ops (`src/core`) so UI and tests share one implementation;
  violation type surfaced to UI messages/badges. Update `INTERFACES.md`.
- Actions: trigger/action props on nodes (core types + PropertyDef contract,
  inspector dropdown via hints); export runtime in `src/render` (site export
  gains `runtime.js` only when actions exist). Update `DATA_MODEL.md`,
  `API.md`, `INTERFACES.md`.
- UI: `Viewport` (pan/aspect/rulers/preview mode), collapsible panel sections
  (shared section component), palette/hierarchy/canvas drag (pointer events,
  shared drop-target resolution in core `moveNode` paths).
- Details in `DESIGN_SYSTEM.md` (panels, rulers, drag affordances, preview mode).

## Acceptance criteria

- [x] Pan from anywhere (Space/middle), Ctrl+wheel zoom-to-cursor; aspect
      defaults per width + switcher incl. custom; tall content scrolls in-frame.
- [x] Rulers/grid toggle on/off following zoom/pan; resize snaps at 8px when on.
- [x] All panel sections collapse/expand via keyboard-accessible toggles and
      persist across reload.
- [x] Invalid nesting is blocked with a message on insert/paste/palette-add/
      drag; pre-existing violations show warnings and still load.
- [x] Legacy single-file export gone; site export + legacy JSON load intact.
- [x] Drag element palette→canvas, hierarchy reorder/reparent (multi), canvas
      move (single) all work with indicators; Alt+Arrow moves in hierarchy;
      Esc cancels canvas drags.
- [x] Card/Hero/Modal/Carousel presets insert as editable groups.
- [x] Click/hover/load/submit triggers fire actions in Preview mode; exported
      site with actions runs them standalone; exported site without actions
      still ships zero JS.
- [x] Playwright golden flows green in CI; `npm test` + `npm run build` green;
      axe no serious/critical.
- [x] Version 1.0.0; org-tighten verified (or deviation recorded); release PRs
      merge without the empty-commit ritual.
- [x] Every node exposes the universal layout surface (display/flex/grid/box
      contextual groups); length fields take units via dropdown; a node with
      `display:none` at a breakpoint hides only there.
- [x] Absolute nodes: anchor preset + offsets render correctly in canvas and
      export; body-drag moves offsets with snap; align/distribute and
      z-ordering work; overflow clips/scrolls as set.
- [x] ::before/::after content+styles and Hover/Focus/Active state styles
      export as pseudo rules; exposed pseudo/action props override per instance.
- [x] Any node can nest children (except hybrid hard blocks, Req 8); hierarchy
      ↑↓/indent/outdent, inspector move buttons, expand/collapse-all and
      Ctrl+G grouping all work; deep trees stay navigable.

## Open questions

- Submit-trigger semantics with navigate actions (preventDefault when an
  action navigates?) — implementation detail, resolve in the actions ticket.
- Ruleset bypass actor exact form (`github-actions` bot vs repository-admin
  role) — implementation detail for the infra ticket.
- Carousel functional sliding + raw-JS Advanced: post-M6 candidates.

## Implementation notes

Grilled in 6 rounds (R1 theme/MVP/e2e/constraints/legacy/release/org;
R2 pan/frames/panels/rulers/drag/presets/JS-model/compat; R3 aspect
mechanics/preview-mode/action catalogue/targeting/carousel/presets/multi-drag/
ruler-origin/spec-structure; R4 grouping→universal-layout reframing,
pseudos/exposing/anchors/units/z/overflow; R5 layout breadth, states,
transforms, visibility, inspector groups; R6 nesting eligibility/reorder/
deep-tree/group-command + hybrid nesting-vs-constraints reconciliation).
Headline is editor completeness (drag suite); trust items (e2e, constraints,
legacy retire) and infra fixes are phased tickets in the same milestone.

Phased tickets (milestone #7), dependency order:

1. Infra + 1.0 (#35): org-tighten test, ruleset bypass, version bump to 1.0.0.
2. Viewport (#36): pan, aspect frame heights, rulers/grid/snap.
3. Collapsible panels (#37): all sections, persisted.
4. Constraints + legacy (#38): hybrid hard blocks, grandfather warnings;
   retire legacy single-file export.
5. Drag suite (#39): palette, hierarchy (+row actions, Alt+Arrow, ↑↓/indent/
   outdent buttons, expand/collapse-all, scroll-to-selected), canvas move,
   Ctrl+G grouping into Stack.
6. Universal layout surface + units (#40): full flex/grid/box/display on every
   node, contextual inspector groups, unit dropdowns.
7. Positioning system (#41): anchors/inset, pixel drag, z-index/order, overflow,
   align/distribute, transform props (no handles).
8. Pseudos + states + exposing (#42): ::before/::after editor, Hover/Focus/Active
   tabs, exposed pseudo/action props.
9. Presets (#43): Card, Hero, Modal, Carousel shell.
10. Actions (#44): triggers (click/hover/load/submit), node-picker targeting,
    Preview mode, export runtime (zero-JS when action-free).
11. Playwright e2e + closeout (#45): golden flows, then milestone #7 closeout.

Sequencing risks: drag suite is the largest slice — constraints (ticket 4)
lands first so drops enforce rules from day one. Actions/export-runtime
touches the exporter contract; keep zero-JS output for action-free sites.
