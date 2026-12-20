# SPEC-0007: Editor layout v2 — bottom drawer, print designs, token resources

- **Status**: implemented
- **Owner**: user (product decisions recorded below), maintainer (milestone)
- **Milestone**: M8 - Editor layout, print & tokens (GitHub milestone #9)
- **Issues**: #77 (tracking, milestone #9)
- **Supersedes / superseded by**: extends SPEC-0006 (M7 publish-ready sites)

## Summary

Three owner-requested capabilities, researched against Godot 4 editor
behaviour, Figma variables, Tokens Studio, Canva print flows and MDN CSS
Paged Media (2026-12-18 swarm: designer spec, code-seam audit, primary-source
research; repo patterns were treated as claims to verify, not as defaults —
conflicts are registered in the designer report and summarised in
Implementation notes):

1. **Bottom drawer** (Godot/VS Code pattern): Design Tokens and Assets move
   out of the left panel into a tabbed, resizable, maximizable drawer docked
   under the canvas in the centre column. The left panel becomes Hierarchy +
   Pages at full height (owner clarification), so deep trees get ~18–21 more
   visible rows and their own scroll.
2. **Print designs**: flyers/posters as single fixed-size HTML layouts
   (A4/Letter/custom mm, portrait/landscape, safe-margin guides) instead of
   the breakpoint canvas, exported as one deliberate print file.
3. **Token editor as Godot resources**: a searchable token list, one-token
   inspector editing (no more five-fields-per-row cards committing on every
   keystroke), and a where-used dependency map with click-to-jump — a
   capability neither Godot (`EditorFileSystem` has no reverse-reference API)
   nor Figma/Tokens Studio (no global usage counts) offers today, and cheap
   here because the document is fully in-memory.

All model additions are additive on project format v1 (optional fields;
missing = today's behaviour), following the `assets?`/`socialImage?`
precedents (`src/core/serialize.ts:387-416,454-455`).

**Decisions recorded (owner-confirmed 2026-12-18):** drawer is Godot-style —
folded by default, tab-click toggles, maximize over the workspace, sash
resize by drag/keyboard/double-click (Q1a); centre-column placement only, so
the hierarchy owns the entire left panel at full height (Q2a); print designs
store `kind` + mm `printFormat` on `PageFile` and export one standalone
self-contained HTML file per design (Q3a); margin-only v1, bleed deferred
(Q4a); the token dependency **graph ships now** alongside the where-used
list, which remains the keyboard/AT path (Q5b — owner overrode the
list-first recommendation); token IDs/groups immutable in v1 (Q6a). GitHub:
milestone #9 "M8 - Editor layout, print & tokens" created with tracking
issue #77.

## Goals

- Hierarchy owns the whole left panel; tokens/assets live in a Godot-style
  bottom dock that is folded away until needed and never steals side-panel
  height.
- A print design is created in seconds (preset or custom size), edited on one
  true-size clipped sheet with safe-area guidance, and exported as a single
  HTML file that prints at trim size from the browser dialog.
- Editing a token feels like editing a Godot resource: pick it from a list,
  edit its properties in an inspector, see exactly what depends on it, and
  jump to any usage. Deleting a used token warns with its real reference
  count — including hover/state usages the current counter misses.
- No `window.prompt/confirm/alert` in any new flow (create-size dialog,
  delete confirm and export warnings are real dialogs/inline regions).

## Non-goals

- Bleed/crop marks in exported HTML (browsers cannot trim — MDN: `@page`
  `bleeds`/`marks` descriptors have no browser support); margin-only v1
  leaves a stored-model path to a later bleed phase (see Q4).
- Token modes/themes, publishing/libraries, multi-file token sync
  (Figma-scale machinery; single-document builder).
- Floating or multi-window docks and named editor layouts (web
  single-window). (The dependency graph itself is in scope per Q5.)
- Print pagination of multi-sheet documents, `@page` margin-box
  headers/footers, and server-side PDF rendering (the file targets the
  browser print dialog at 100%).

## Requirements

Bottom drawer:

1. (M) **Drawer host.** A centre-column drawer inside `main.workspace` under
   the viewport (`App.tsx:2348-2380` region; `.app-body` grid untouched):
   always-visible 28px tab bar (**Tokens**, **Assets**) with text count
   badges (`Tokens · 12`), folded by default; click a tab to open, click the
   active tab or × to close, `Esc` closes returning focus to the tab; a
   horizontal sash resizes by drag or keyboard (`↑/↓` ±16px, `Shift` ±48px,
   `Home/End` min/max, double-click toggles) at a visibly wider hit zone than
   the 4px side resizers (knowingly bent 24px rule, keyboard path equivalent);
   height default 240px, clamped 160–420px and ≤50% viewport height. Open
   tab, height and closed state persist in `website-builder:bottom-drawer:v1`
   (localStorage only — never project/draft storage).
2. (M) **Hierarchy full height.** Left panel = Hierarchy + Pages only.
   Hierarchy becomes `flex: 1 1 auto; min-height: 0` with its own internal
   scroll (today all sections share the aside scroll); Pages stays pinned
   below, collapsible to return height to the tree. The `tokens`/`assets`
   `CollapsibleSection` entries are retired.
3. (M) **Bare panels + contextual actions.** `TokenPanel`/`AssetsPanel` drop
   their `CollapsibleSection` wrappers and accept a drawer header-action
   slot (Tokens → **+ New token**, Assets → **Import**). Assets body becomes
   a card grid (`repeat(auto-fill, minmax(280px, 1fr))`): name, `path · size
   · N refs`, Apply/Delete at ≥24px targets, text badge for missing bytes,
   empty state with in-body Import, muted text explaining Apply when no media
   node is selected. Inactive drawer tab/panel state must not lose in-progress
   form drafts on tab switch (keep-mounted-hidden, not unmount-on-switch).
4. (S) **Maximize.** ⤢ expands the drawer over the workspace (viewport
   hidden but mounted: scroll/zoom/selection preserved), ⤡ restores;
   where-used jumps (R11) auto-unmaximize. See Q1/Q2. Below 900px the drawer
   joins the stacked regime (sash hidden, height ≤ min(40vh, 320px)).

Print designs:

5. (M) **Print page model.** Optional `kind?: 'web' | 'print'` (undefined =
   web) and `printFormat { widthMm, heightMm, orientation, marginMm }` on
   `PageFile` only (explicit mm, not a preset id, so custom survives);
   preset registry (A4 210×297, Letter 8.5×11in, portrait/landscape) beside
   `DEFAULT_CANVAS_RATIOS` in `project.ts`, with a positive-finite validator
   enforced in `createPage` and `parsePageData`. Parser must learn the fields
   or the canonical serializer silently drops them.
6. (M) **Creation flow.** **+ Print** beside **+ Page** opens a custom-size
   dialog (Canva pattern): preset cards with miniature sheet rectangles,
   orientation segmented control, or Custom width/height with unit (mm/in,
   stored as mm; bounds 20–2000mm, inline `role=alert` errors), margin
   (safe area) select 0/10/15/20mm default 10, name prefilled "Untitled
   flyer", live summary (`A4 portrait · trim 210×297mm · safe 190×277mm ·
   ≈794×1123px at 100%`), Create/Cancel, Esc cancels, focus trapped and
   returned. No `window.prompt`.
7. (M) **Print canvas.** One sheet replaces the breakpoint strip: header
   `[PRINT] A4 portrait · 210×297mm · margin 10mm` + overflow warning chip
   when content exceeds the sheet (**clipped in Edit and Preview** — the
   web canvas's spill-visible rule is explicitly overridden for print),
   **Edit format…** (same dialog, prefilled; resizing re-clips, never
   rescales, and reports resulting crop via the chip) and **Export print
   HTML**. Sheet renders at true size (`mm × 96/25.4` px), white with dashed
   safe-area inset; rulers tick in mm; breakpoint headers/aspect picker are
   hidden ("Print · 1 sheet"); base-resolution props only (stored breakpoint
   overrides are retained but inert and non-editable, with an inspector note
   "Print designs have one size"); `href-page-id` picking excludes print
   pages as targets. Viewport zoom/pan/grid/snap keep working; `vh/vw`
   resolve against the sheet.
8. (M) **Page list & settings.** Pages section splits into labelled **Web
   pages** (slug rows, nav order — untouched) and **Print designs** (creation
   order) groups, never interleaved; print rows show a text badge
   (`PRINT · A4 portrait`) and mm summary. The last-page guard counts web
   pages only. Settings for a print design replace Slug/Description/Social
   with Name, format summary + Edit format…, and "Not published to the
   website, navigation or sitemap"; Title becomes the file `<title>`.
9. (M) **Print export.** One deliberate action exports a single
   self-contained HTML file (`<name>-a4-portrait.html`): token `:root` vars
   and base-layer node classes inlined (no breakpoint `@media`), `@page
   { size: <W>mm <H>mm; margin: <m>mm }` plus a `.print-sheet` root sized
   `(W−2m) × (H−2m)` mm with `overflow:hidden`, `break-inside: avoid` and
   `print-color-adjust: exact`; project assets embedded as sanitised
   `data:` URIs under SPEC-0006 R9 rules (no SVG data except inert image
   contexts), external URLs passed through, missing bytes warned in an
   inline non-blocking notice (not `alert`). Interactions are stripped
   (warned). Copy sets expectations honestly: "Print at 100%, margins from
   file" — the browser dialog can still override `@page`. Print designs are
   excluded from site export, sitemap, nav order and the home/404 alias at
   the single `exportSite` filtering point; they must not be the home page.

Token resources:

10. (M) **Dependency core.** `collectTokenUsages(project, pages)` in
    `src/core/tokens.ts` (mirroring `collectAssetReferenceCounts`): one
    deterministic walk (page order, then component definitions) returning
    per-token structured entries — source (page or component definition),
    node id/name/type, decoded property, kind (`prop` /
    `breakpoint-override` / `state-prop` / `component-override`), breakpoint
    or state where applicable, slot name inside instances. **Includes
    `stateProps`** — fixing the live bug where `countTokenRefs` undercounts
    hover-only usages and deletes them without warning; `countTokenRefs`
    delegates to the new walk. Keys include dangling token ids so orphaned
    references are findable. Instances are not expanded (attribution stays
    at the authored site).
11. (M) **Resource editor UI.** In the Tokens tab: searchable list (name/id/
    value/description/group; group headings collapsible with counts, "2 of 5"
    while filtering) of compact 28px rows (type swatch/glyph, name, mono
    value, text `N refs` badge when used); single-token inspector — header
    swatch + `Group / Name`, Name, read-only Token ID with copy-CSS-var
    action and immutable-id hint (see Q6), Type select (unknown stored types
    preserved), Value (mono input + contextual picker: native colour for hex,
    number+unit for lengths, and an alias picker that may reference another
    token by its CSS var), Description. Text commits on blur/Enter (Esc
    reverts the draft); pickers commit immediately; validation errors render
    inline `role=alert` without losing the draft. Exactly one token is
    edited at a time; the five-field-per-row cards and per-keystroke App
    round-trips are gone.
12. (M) **Create / duplicate / delete.** **+ New token** enters create mode
    in the inspector (type first, Figma-style): Name with live derived-id
    preview `group/name-slug` and collision warning, Group (existing or new),
    Value+picker, Description; commit selects the new token, clears hiding
    filters, scrolls it into view and focuses its row. **Duplicate** copies
    as `name-copy` (`…-2`, `-3`…), undoable. **Delete:** 0 refs deletes
    immediately with an undo status line; >0 refs opens an inline confirm
    ("N references will fall back to no value") with **Review references**
    (focuses the where-used pane), **Delete token**, Cancel — focus managed
    back to the list. No `window.confirm`.
13. (M) **Where-used pane + jumps.** Selecting a token updates its
    where-used pane together: grouped entries (Web page / Print design /
    Component / Token sources as text badges — never colour-only) with node
    path, property and layer (Base / breakpoint name / State / Instance
    override), stale refs rendered disabled as "Missing — deleted". Clicking
    an entry switches page (or opens the component subscene), selects the
    node, expands hierarchy ancestors, scrolls the row and canvas node into
    view and announces via `role=status` ("Jumped to Title on Home"); token→
    token references select the referencing token and focus its Value.
    Token binding in the inspector groups type-compatible tokens first and
    warns (not blocks) on incompatible bindings (soft typing, v1). A
    read-only dependency graph (selected token hub → pages/components/nodes,
    plus token→token alias edges) is available in the maximized drawer
    (owner decision Q5: graph now), built from the same usage entries;
    nodes are HTML buttons so the graph stays keyboard-operable, and the
    list remains the primary path.
14. (S) **Performance.** Usage data is one memoized walk per document change
    (replacing today's O(tokens × nodes) per-render walks in `tokenUsageFor`);
    the expensive map is not computed while the drawer is closed/open on
    other tabs beyond what the visible tab needs.

## Interface

- `src/core/types.ts`: `PageKind`, `PrintFormat`, optional `PageFile.kind?` /
  `PageFile.printFormat?` (DATA_MODEL.md is the owning doc). No PageEntry
  mirror in v1 proposal (see Q3).
- `src/core/project.ts`: print presets + `assertValidPrintFormat`;
  `src/core/serialize.ts`: parse/validate the new optionals.
- `src/core/tokens.ts`: `collectTokenUsages` + `TokenUsageEntry` (R10);
  `countTokenRefs` delegates, fixing stateProps coverage.
- `src/ui/BottomDrawer.tsx` (new): tab host, sash, maximize, persistence key
  `website-builder:bottom-drawer:v1` (beside the `CollapsibleSection` key
  pattern, not in project storage). `TokenPanel`/`AssetsPanel` gain a
  `bare`/header-action rendering mode; `App.tsx` stops mounting them in the
  aside and mounts the drawer inside `main.workspace`.
- `src/ui/Viewport.tsx`: single-sheet print branch (frame props generalise
  from breakpoint to label/size/target; print = base resolution, target
  null). `src/ui/PageList.tsx`: Web/Print groups. `src/ui/PageMetaPanel.tsx`:
  print settings variant. Print creation dialog beside the existing dialog
  patterns (focus trap, 1px `--border-strong`, 2px radius).
- `src/render/site.ts`: print pages filtered from site export (home/404/
  sitemap exclusion at one point). New print-export renderer (standalone
  file per R9) — see Q3 for the alternative shape.
- Inspector token binding (`InspectorField`): type-compatible grouping +
  incompatible-binding warning; "Edit token" affordance on bound values
  opens the drawer Tokens tab on that token.

## Acceptance criteria

- [ ] Drawer: Tokens/Assets absent from the left panel; hierarchy fills the
      panel height with its own scroll; tabs open/close/reopen with persisted
      tab+height across reload; sash drags and arrow-keys resize; Esc closes
      with focus returning to the tab; tab state survives switching (drafts
      intact); ≤900px stacked layout unbroken; axe-clean tab semantics.
- [ ] Print: create A4 portrait via dialog (and Custom mm rejected out of
      bounds inline); sheet renders true-size, clipped, with safe-area guide
      and overflow chip when a child exceeds it; Edit format re-clips without
      rescaling; print page excluded from site export/sitemap/home alias;
      exported file contains `@page` trim+margin, mm sheet size,
      `print-color-adjust: exact`, inlined tokens/classes, embedded asset
      data-URIs, and no `runtime.js`/breakpoint CSS; missing asset bytes
      warn inline.
- [ ] Tokens: `collectTokenUsages` unit tests cover prop, breakpoint
      override, state-prop (regression for the undercount), scoped
      component-override keys, slot children, definition-root attribution
      without per-instance duplication, and dangling ids; delete-with-refs
      shows the true count including state usages; where-used jump lands on
      the right page/node in page, print and subscene cases; no
      `window.prompt/confirm/alert` remains in token/print flows touched.
- [ ] Compatibility: pre-existing v1 fixtures round-trip byte-identically;
      a web-only project exports exactly as before (310+ Vitest tests and
      Playwright golden flows green, plus new drawer/print/token flows).

## Open questions (decided 2026-12-18 - see Decisions recorded under Summary; kept for rationale)

- **Q1 Drawer interaction.** (a) Godot behaviour: folded by default, tab
  click toggles, maximize ⤢ over the workspace, sash resize + double-click
  toggle (R1/R4 as written). (b) Plain APG tabs, ×-only close, no maximize.
  *Recommendation: (a)* — it is the owner's Godot reflex, and the × keeps it
  discoverable for everyone else.
- **Q2 Drawer placement.** (a) Centre column only, under the viewport
  (side panels keep full height; hierarchy owns the left panel). (b)
  Full-width under all three columns. *Recommendation: (a)* — (b) taxes
  hierarchy and inspector height whenever the drawer is open.
- **Q3 Print storage + export shape.** (a) `kind`/`printFormat` on
  `PageFile`, exported as one standalone self-contained HTML file (R9 as
  written; designer recommendation). (b) Same model, but prints export
  inside the site tree with shared `styles.css` + named `@page` rules
  (explore recommendation). (c) A separate `printDesigns[]` collection with
  its own folder/format. *Recommendation: (a)* — one print file is the
  Canva-style deliberate step the owner asked for; (b) risks `@page` leaking
  paper size onto web pages and entangles print with deployable URLs.
- **Q4 Bleed scope.** (a) Margin-only v1 (safe-area guide, default 10mm,
  0 allowed); bleed deferred. (b) Bleed + crop-mark guides now.
  *Recommendation: (a)* — browsers cannot trim/crop HTML reliably, so bleed
  in v1 would be fiction in the exported file; the stored mm model leaves a
  clean phase-2 path (`bleedMm` grows `@page` beyond trim).
- **Q5 Dependency visualisation.** (a) Where-used list + jumps first;
  layered graph as phase 2 inside the maximized drawer. (b) Graph now.
  *Recommendation: (a)* — the list is the keyboard/AT path the graph can
  never replace, and it already covers delete-warnings and blast-radius
  reading at this scale.
- **Q6 Token identity.** (a) Token ID/group immutable in v1 (read-only in
  the inspector with the reason shown). (b) Rename-with-reference-rewrite
  now (Godot resource-rename remapping). *Recommendation: (a)* — R10's
  usage walk is the prerequisite that makes a safe rewrite possible; bundle
  it as its own follow-up, not inside a UI feature.
- **GitHub housekeeping.** Create milestone "M8 - Editor layout, print &
  tokens" with a tracking issue from this spec on acceptance. Needs owner
  go-ahead (folded into the Q1–Q6 confirmation round).

## Implementation notes

Sequencing (small vertical slices, conventional-commit PRs):

| Step | Slice | Depends on |
| --- | --- | --- |
| S1 | Bottom drawer shell + bare panels + hierarchy full-height (existing panel internals move as-is) | Q1, Q2 |
| S2 | `collectTokenUsages` core + `countTokenRefs` delegation/fix + tests | — (parallel with S1) |
| S3 | Token resource editor (list/inspector/where-used/jumps) + dependency graph in maximized drawer | S1, S2, Q5=graph-now |
| S4 | Print model + parser/validator + create dialog + PageList groups + settings variant | Q3 |
| S5 | PrintFrame canvas (clip, safe area, overflow chip, inspector scope note) | S4 |
| S6 | Print standalone export + inline warnings | S5, Q3, Q4 |
| S7 | Graph polish (transitive blast radius, hub ranking) | S3 |

Conflict register vs current repo patterns (from the designer audit; each is
deliberate and owned by the requirement cited): stacked left-panel sections
→ bottom tabs (R1); `prompt`/`confirm`/`alert` → real dialogs/inline regions
(R6, R9, R12); spill-visible canvas → clipped print sheet (R7); multi-file
site export → single print file exception (R9, Q3 permitting); fused
token id/name → documented immutability in v1 (Q6). Retained product
constraints: flat dark chrome, 1px borders, 2px radius, accent reserved,
status never by colour alone, WCAG 2.2 AA.

Risks: drawer tab-switching must not destroy panel-local drafts (R3);
print pages must be excluded at the one `exportSite` filter point or they
leak into sitemap/home/404 (R9); retained breakpoint overrides on converted
pages must stay inert and non-editable, never deleted (R7); usage
computation reads the live session snapshot (unsaved edits included) —
correct for an editor map, but it is not on-disk state.
