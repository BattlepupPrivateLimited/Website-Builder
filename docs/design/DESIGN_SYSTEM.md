# DESIGN_SYSTEM

- **Status**: draft
- **Owner**: designer
- **Update when**: tokens, components or interaction states change.

## Two surfaces, two languages

- **Editor chrome** - flat dark, dense, quiet. Product-owned tokens.
- **Canvas** - the user's page, light by default. Styled only by the project, never by chrome.

Never leak editor styles into the canvas (`NodeView` renders inline resolved styles only).

## Flat principles (chrome)

- Solid colours only: no gradients, no translucency (`rgba` fills), no dot/texture
  patterns, no drop shadows. Surfaces are separated by 1px solid borders, not elevation.
- One corner language: 2px (`--radius`/`--radius-sm`) everywhere - no pills, no large radii.
- The canvas page is delimited by a 1px `--border-strong` outline, never a shadow.
- Selection/active left bars keep the `inset 2px` box-shadow technique: it paints a flat
  bar without layout shift; it is not an elevation shadow.
- One violet accent, reserved for selection/focus/primary action; danger red is never
  reused as accent and accent is never used for destructive actions.

## Editor tokens

Defined in `src/styles/global.css` as custom properties.

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#121212` | Workspace background |
| `--panel` | `#1a1a1a` | Panels, toolbar |
| `--panel-2` | `#212121` | Inputs, hover rows |
| `--panel-3` | `#2b2b2b` | Buttons, badges |
| `--border` | `#3d3d3d` | Default dividers |
| `--border-strong` | `#6b6b6b` | Emphasis, hover, canvas outline |
| `--text` | `#f5f5f5` | Primary text |
| `--muted` | `#a8a8a8` | Secondary text |
| `--accent` | `#7b6cf6` | Selection, focus rings, borders (non-text) |
| `--accent-strong` | `#a99bff` | Accent text on dark surfaces |
| `--accent-action` | `#6753e8` | Primary-button fill (white text on it: 5.28:1) |
| `--accent-action-hover` | `#6a5ae0` | Primary-button hover fill |
| `--accent-soft` | `#2c2749` | Selected rows (solid, replaces translucent accent) |
| `--danger` | `#ff7a86` | Destructive |

Canvas: white page, dark text, 1px `--border-strong` outline, no shadow.

## Type scale (chrome)

- 11px uppercase section labels (letter-spacing .1em)
- 12px controls/labels
- 13px rows and buttons
- 14px node name input / base
- 15px empty-state title

Tabular numerals for values.

## Spacing & radius

- Space scale: 4, 6, 8, 12, 14, 16, 24, 32.
- Radii: 2px everywhere (`--radius`, `--radius-sm`) - controls, buttons, panels, badges, chips, canvas.

## Layout

- Toolbar 52px.
- Left panel 280px (palette + hierarchy), right inspector 330px, canvas fluid.
- Below 900px: stacked panels, canvas keeps priority.

## Component states

Every interactive element: rest, hover, focus-visible, active, disabled.
Focus ring uses `--accent` at 2px with 2px offset; never remove focus without a replacement.

M2 additions follow the same states: page rows (active = soft accent fill + left bar,
`aria-current`), breakpoint frame headers (active = `aria-current` + accent border),
and non-active canvas frames rendered inert/out of the tab order.

## Inspector patterns

- Grouped by task frequency: Content, Layout, Size, Spacing, Appearance, Typography.
- Label left, control right; 92px label column.
- Override badges: `Inherited from <breakpoint>` muted, `Overridden here` accent (with Reset); per-breakpoint count chips. Advanced-flagged properties fold into a collapsed Advanced group.
- Advanced group collapsed by default and labelled.
- Token binding (M3): string/color/CssLength fields carry a Raw/Token picker above the
  control; a bound value shows token name + `var(--…)` chip instead of the raw widget
  (the picker is how you detach; detaching keeps the token's current value).

## CSS Overrides (SPEC-0011)

The inspector's explicit raw layer, below the property groups and above Advanced. Flat
chrome only (1px borders, 2px radius, no shadows). Owned by
[SPEC-0011](../specs/SPEC-0011-godot-control-layer.md).

- **Group**: a collapsible `CSS Overrides` section using the shared `CollapsibleSection`
  toggle (`aria-expanded`, persisted collapsed state). A muted hint explains that
  overrides disable matching controls and apply last on canvas and in export. When
  empty: "No overrides. The controls above are unblocked."
- **Rows**: one row per `css:<declaration>` prop - declaration name (accent code, read-only)
  + typed value editor + **Remove** (ghost, danger on hover, `aria-label`
  `Remove css:<name>`). The editor follows `cssValueKind`: colour swatch for colour
  declarations, number field for numbers, length field for lengths, keyword
  select/datalist from `cssValueOptions`, plain text otherwise. The value is always
  text-editable; no row relies on colour alone.
- **Add**: a picker select listing `overridableDeclarations(def)` plus
  `COMMON_OVERRIDE_PROPERTIES` (already-used declarations omitted), and a custom-name
  text field accepting any valid declaration (including `--*`). Invalid or duplicate
  names are refused inline with a `role=alert` message; Add is disabled while invalid.
- **Blocked control badge**: a control disabled by an override keeps its label and shows
  a muted `Blocked by css:<name>` badge plus a Clear action that removes the override.
  The disabled field keeps its value visible (it is the effective value) but is inert.
- **Scope**: rows read the active breakpoint scope, so the existing override badge and
  Reset apply unchanged; removing at base deletes the prop.

## Project design tokens (editor patterns)

- Bottom-drawer "Tokens" tab (SPEC-0007 S1–S3): list on the left, selected
  token inspector on the right with where-used jumps and dependency graph in
  the maximized drawer.
- Group headings over token cards: swatch (color types) + name + value (with colour
  input for hex colours), token id as read-only accent code, type select
  (color/spacing/font-size/radius/shadow/other), description. Ids never edit inline.
- Reference count under a token when used (>0); delete confirms with the count.
- Token dependency graph (S7): token values may alias other tokens via
  `var(--…)`. The maximized token editor shows direct/transitive aliases,
  clickable usage entries, a "Top hubs by blast radius" ranking and a
  transitive blast-radius total; reference counts and the delete confirmation
  include uses of alias tokens (via lazy `core/token-graph.ts`).
- Add-token form derives the id (`group/name-slug`) and previews it before creating;
  core validation errors render inline as role=alert.

## Component patterns

- Component management opens from the hierarchy **⋯** menu in a dialog:
  create-from-selection (name + exposed-prop checkboxes), create-blank, then
  one card per definition: name input, instance/slot counts, Insert / Open
  subscene / Delete, exposed-props disclosure.
- Delete is disabled while instances exist, with the count and remediation hint
  (detach or delete instances first).
- Instance inspector: exposed properties as normal fields (accent badge "Overridden
  on this instance"), one section per slot with supplied-child list (click selects),
  add heading/paragraph/stack, remove, clear-to-default; detach and delete actions.
- Missing definitions render an alert state (detach disabled there — nothing to
  expand); the canvas shows a "Missing component" placeholder.
- Duplicate slot placeholders are an inline role=alert error on the component card.

## PWA patterns

- Toolbar **Install app** ghost button + × dismissal, rendered only when the browser offers
  install and the user has not dismissed it (persisted) or already installed (SPEC-0004).
- Update/offline toast: fixed bottom-right flat panel (solid `--panel`, 1px
  `--border-strong`, `--radius-sm`, no shadow) with `role="status"`; **Reload** (primary)
  applies a waiting build, **Dismiss** (ghost) hides it for the session. Never modal,
  never auto-reloads.

## Subscene patterns

- One component subscene open at a time. Workspace banner (accent-tinted):
  "Editing component subscene: <name>" + Back to page button (role=region).
- While open, the Pages list is disabled and the same canvas/hierarchy/palette/
  inspector surfaces operate on the definition root; edits commit live (instances
  update immediately, undo reverts them).

## Hierarchy patterns

- Indent 14px per depth; 28px rows.
- Selected row: soft accent fill + 2px left bar.
- Type icon + name + muted type label.
- Rows are keyboard-focusable (`treeitem` on the row's `li`, children in a nested
  `role=group` list — axe-verified structure; Enter/Space selects; Ctrl toggles,
  Shift ranges). Component slot children appear under their instance.
- Search box filters rows (matches keep ancestors and descendants); Copy/Paste actions beside the title.
- Multi-select: inspector shows a selection summary with Copy/Paste/Delete actions instead of fields; every selected node is outlined on the canvas.

## Canvas patterns

- Zoom controls pinned bottom-right of the workspace (out of the scroll area):
  `−`, percentage (click resets to 100%), `+`; range 25–200%.
- Drag-pan starts from empty canvas background with the primary pointer; frames and buttons are excluded.
- Resize handles (M3) on the selected node in the active frame: accent-stroked
  edge grips edit width or height, corner grips edit both (all eight grips, states
  and hit areas are specified in "Canvas manipulation contract" below); drag previews
  live and commits one history entry on release. Pointer-only by design (aria-hidden,
  not focusable) — Width/Height inspector fields are the equivalent keyboard path.
  Instances show grips only for exposed width/height. On a flex item the grip
  along the parent's main axis edits the flex amount (`flex-basis`, with
  `flex-shrink` pinned to 0 so the dragged size sticks) instead of
  `width`/`height`, which flex layout would ignore; the cross axis keeps the
  plain size property.
- Component instances render expanded; clicking any part selects the instance
  (slot-supplied children remain selectable via hierarchy/inspector).
- Selection outlines are overlay boxes stacked above canvas content, so
  overlapping children or authored `z-index` can never hide them; resize
  grips sit above the outlines.
- Canvas drag with Alt/Ctrl/Meta held = visual move only (translate dx/dy,
  hierarchy untouched); plain drag = tree move. See USER_FLOWS §9.
- Viewport units (`vh`/`vw`/`vmin`/`vmax` and the `d`/`s`/`l` variants)
  preview against the breakpoint frame, not the editor window, so a Body with
  `min-height: 100vh` matches the exported page. Export keeps the authored
  units.

## Canvas manipulation contract (SPEC-0010 S1/S2)

Extends "Canvas patterns" and "Drag affordances"; the facts already stated there
(handles preview live and commit once, pointer-only grips, Alt/Ctrl/Meta visual move)
still hold and are not repeated. Forward-looking contract for programmer handoff,
specified by [SPEC-0010](../specs/SPEC-0010-artistic-control.md) slices S1/S2.

**Stacking order (low to high).** Canvas content (including authored `z-index`) <
persistent ruler guides (`z-index: 980`) < smart guides (`985`) < origin ghost (`990`) <
provisional outline (`995`) < selection outlines (`1000`, existing) < transform handles
(`1001`, existing) < badges and readouts (`1002`). Guides therefore never paint over
selection or handles.

**Tokens.** No new tokens required: `--accent` (active/selection), `--accent-strong`
(provisional/group bounds), `--accent-action` (pressed handle), `--border-strong`
(persistent guides, badge borders), `--panel`/`--panel-2` (badge and handle fills),
`--text`/`--muted` (labels). Opacity is never used to de-emphasise - the flat
principles forbid translucent fills - so hierarchy comes from dash pattern and colour.

### Live move preview (R1)

- Dragged nodes render their real content at the provisional position (transform
  only, no history write) while a **provisional outline** - 1px dashed
  `--accent-strong`, offset 2px outside each dragged box - distinguishes uncommitted
  from committed. On release the dashed outline is replaced by the existing 2px solid
  `--accent` selection outline and one history entry lands.
- An **origin ghost** - 1px dashed `--border-strong` at the gesture's start rect -
  stays visible for the whole gesture and is removed on commit.
- **Escape** reverts content, provisional outline and ghost to the start state and
  writes no history entry. The same rule applies to resize and rotate.
- Multi-node drags draw one provisional outline per node plus one group outline (below).

### Multi-selection (R2)

- **Group bounds**: 1px dashed `--accent-strong`, 4px outside the union of selected
  boxes, with a count badge at its top-left (`--panel` fill, 1px `--border-strong`,
  `--radius-sm`, 12px tabular `--text`, e.g. `3`).
- **Per-node outlines**: the primary node (the one whose values the inspector shows)
  keeps the existing 2px solid `--accent`; secondary nodes get 1px dashed `--accent`.
- **Handles** attach to the group bounds and resize/move the selection as one rigid
  unit; a single-node selection is unchanged.
- **Inspector shared state**: header reads `N nodes selected` (13px `--text`) with a
  12px `--muted` subtitle `Editing shared properties`. Only properties present on
  every selected def are listed, labelled from the primary node. A field whose values
  agree shows the value normally; a field that differs shows `Mixed` as a `--muted`
  placeholder (enum: an extra `Mixed` option selected first; colour: a 12px swatch
  with a 2px dashed `--muted` border plus the word `Mixed`). Editing writes the value
  to every selected node at the active scope; Reset clears the override on all.
- **Override chips** keep their breakpoint name and append nodes-with-override over
  the selection size, e.g. `768 · 2/4`.
- Hierarchy rows keep the existing selection styling; the canvas badge is the only
  new count display.

### Resize and rotate handles (R3)

- Eight resize grips: four edge grips 10x24 (E/W) or 24x10 (N/S), four corner grips
  12x12. Visual style stays the existing accent fill with a 1px `--text` border
  (replacing the hardcoded `#fff`). Corners are 2px radius. Cursors: `ew-resize`,
  `ns-resize`, `nwse-resize` (NW/SE), `nesw-resize` (NE/SW).
- **Hit area** is at least 24x24 for every grip via a transparent pseudo-element, so
  the 12x12 corner still meets WCAG 2.2 target size; the visible grip does not grow.
- **States**: rest = `--accent` fill; hover = `--accent-strong`; active/dragging =
  `--accent-action` with `--text` border; instance grips for non-exposed dimensions
  stay hidden (existing).
- **Rotate grip**: 12x12, 2px radius, `--panel-2` fill with 1px `--text` border,
  centred 16px above the top edge and joined to it by a 1px `--accent` leader line;
  `grab`/`grabbing` cursor; hover `--accent` fill, active `--accent-action`. It rotates
  around the node's `transform-origin` (default centre).
- **Angle readout**: a badge beside the grip while rotating - `--panel` fill, 1px
  `--border-strong`, `--radius-sm`, 12px tabular `--text`, format `45°`. Holding
  **Shift** snaps to 15° steps and appends a `--muted` hint: `45° · 15° steps`.
  The readout is text, never a colour-only signal.

### Smart guides and snapping (R5/R6)

- **Snap lines**: 1px solid `--accent`, spanning the snapped edge plus 8px overshoot
  each side. Edges and centres of the dragged box snap to the parent frame and visible
  siblings within **6 screen px** (constant at any zoom). The guide appearing *is* the
  snap feedback; no extra magnet icon.
- **Gap/size badges**: `--panel` fill, 1px `--border-strong`, `--radius-sm`, 2px 4px
  padding, 12px tabular `--text` (e.g. `24`), centred on the measured gap with 1px
  `--border-strong` leader ticks.
- **Alt to suspend**: holding Alt hides smart guides and badges and shows a small
  `Snap off` chip (same badge style, `--muted` text) at the drag box's top-left. Alt
  still performs the existing modifier-move on flow nodes - one key, two effects;
  Ctrl/Meta keep modifier-move only.
- **Ruler guides** (R6): created by dragging from a ruler; the ghost during creation is
  1px solid `--accent`. A placed guide is 1px solid `--border-strong` (muted by
  default, `--accent` on hover or active snap) and shows its coordinate in the ruler
  margin (12px tabular `--muted`). Move by dragging the line or its margin handle;
  delete by dragging back to the ruler, pressing Delete on the focused handle, or the
  handle's context menu. Guides are **editor-only** per-page session state - the
  handle's accessible description says "Editor only, not exported".
- **Keyboard path for guides**: each guide's margin handle is a focusable 24x24 button
  (`aria-label` "Horizontal guide at 240 pixels, editor only"). Arrows move it 1px
  (Shift 10px), Delete removes it, Escape returns focus to the canvas. A "Add guide"
  command with a numeric field lives in the viewport menu for pointer-free creation.

### Keyboard and accessibility (R4/R6)

- **Nudge**: Arrow 1px, Shift+Arrow 10px, writing the same pixel/translate/inset props
  as a drag at the active breakpoint. Alt+Arrow keeps its hierarchy-reorder meaning.
  Nudge is inert while a text field or inline text editor has focus.
- **Escape** cancels move/resize/rotate/guide drags; **Enter** is never required to commit.
- Transform grips remain pointer-only (established exception) because Width, Height,
  Rotate and the Arrange grid are the keyboard equivalents. Guide handles are
  focusable because no inspector field represents a guide.
- Focus-visible ring: `--accent` 2px with 2px offset (existing rule) on guide handles
  and the "Mixed" controls.
- Nothing relies on colour alone: snap state has the badge text, rotation has the angle
  readout, multi-selection has the count badge, mixed values say `Mixed`.
- Reduced motion: no transitions on guides or badges; states change immediately.

## M6 editor patterns (SPEC-0005)

- **Collapsible panels**: every left section (Pages, Design Tokens, Assets)
  shares `CollapsibleSection`: uppercase title button with ▸/▾,
  `aria-expanded` + `aria-controls`, persisted in localStorage, default
  expanded. Header actions (+ Page, Import) stay outside the toggle. The Page
  and Project sections live in the settings dialog and use the same component.
  Every inspector group (property groups plus Arrange, Position & order,
  Pseudo elements and Interactions) uses the same toggle pattern; Advanced
  starts folded, the rest start expanded.
- **Hierarchy menus**: the Elements and Components drawers are gone. The
  hierarchy header has **+** (searchable element/preset list plus the live
  component index for insertion) and **⋯** (Expand all, Collapse all, Create
  component from selection, New blank component, Manage components…).
  Component management opens in a dialog. Drag-to-reorder inside the hierarchy
  and on the canvas is unchanged; drag-to-add is optional (the + menu is the
  primary insertion path).
- **Element library**: the palette covers the standard content HTML elements
  (semantic landmarks, text/phrasing, lists and description lists, forms and
  outputs, media and image maps, all table parts) plus the four editor-only
  node types. Document-level elements are not scene nodes: the page root is
  Body and export writes the surrounding html/head.
- **Viewport**: Space+drag / middle-drag pan from anywhere (grab/grabbing
  cursors), Ctrl+wheel zooms to the cursor; frame heights follow the aspect
  switcher (Auto by width · 16:9 · 4:3 · 1:1 · 9:16 · custom) with taller
  content scrolling inside the frame. Rulers (origin at the active frame's
  top-left, px ticks following zoom/pan) and grid overlay toggle from the
  viewport controls; 8px snap affects resize handles and pixel drags.
- **Preview mode**: Edit/Preview toggle in the viewport controls; Preview
  fires node actions and turns selection off (badge reads "Preview").
- **Drag affordances**: insertion indicator = accent inset bar (before/after)
  or outline (inside) on canvas nodes and hierarchy rows alike; Esc cancels.
  Hierarchy rows are drag-only apart from the visibility eye: a grip handle
  (⠿) at the row end and grab cursor. Alt+Arrow is the keyboard equivalent.
  Grandfathered nesting violations show a ⚠ badge (title = message) in
  hierarchy and an alert in the inspector. Palette elements and component
  instances drag onto the canvas the same way (empty frame space drops inside
  the page root); plain clicks still add/insert.
- **Hierarchy**: topmost section of the left panel (above Pages); dashed
  indent guides per depth level, Expand/Collapse all in the header, selection
  auto-scrolls into view. Each row has an eye toggle (◉ shown / ◌ hidden,
  `aria-pressed`) mirrored in the inspector header; the control is labelled
  "Hide node in editor (still exports)" so it cannot be mistaken for
  publish-time visibility. Hidden nodes are dimmed in the hierarchy and
  skipped on the canvas, but stay in the model, export and Preview. Rows whose
  effective `display` is `none` at the active scope (breakpoint override
  included) get a `display:none` badge and struck-through label; print pages
  resolve at base scope.
- **Spacing and Expand**: new elements start with zero padding/margin (the
  scene also resets user-agent spacing, so authored values are the only
  spacing). Spacing holds the padding/margin shorthands plus gap/row-gap/
  column-gap; per-side margin/padding overrides live in their own Per-side
  spacing group so they do not read as duplicate fields. Every node has an
  **Expand** field (stored as `flex-grow`) that fills free space along the
  parent flex direction.
- **Sizing chips (R14)**: the Size group leads with Fill / Expand / Shrink-wrap
  chips that write flex sizing as ordinary prop edits (Fill: grow 1 + basis 0%
  + stretch; Expand: grow 1; Shrink-wrap: basis auto). Min/max width and
  height fields sit beside the width/height controls for all elements.
- **Pointer events / click-through (R13)**: `pointer-events: none` nodes get a
  dashed outline plus a "click-through" chip on the canvas (edit mode only,
  never Preview/export) and a matching `click-through` chip in the hierarchy,
  both derived from effective props at the active scope.
- **Anchors (R15)**: the 9-point anchor grid offers None / 9 cells / Stretch
  presets; per-edge offsets (`offset-left/right/top/bottom`) override the
  shared `offset-x/y` on pinned edges so drags and align commands keep each
  edge independent (right/bottom edges invert the sign). Pixel drag and
  align/distribute use the same edge-aware shift helper, and arrange commands
  write breakpoint overrides when a non-base breakpoint is active.
- **Overflow editing**: while editing, clip/scroll containers render open with
  a dashed edge marking where the real site clips; the breakpoint frame keeps
  its dashed viewport outline at the top and content extends downwards. Only
  Preview restores authored overflow, scrollbars and clipping. The Scroll Area
  element is a ready-made fixed-height `overflow: auto` container.
- **Inline content editing**: double-click a text-bearing node on the canvas
  (heading, paragraph, button label, …) to edit its text in place; Enter
  commits single-line fields, Escape cancels. Double-clicking a non-text node
  (image, link, media) selects it and focuses its first attribute field
  (Image URL, Destination, …); the Assets panel applies imported images.
- **Contextual inspector controls**: flex-only controls (direction, wrap,
  grow/shrink/basis) appear only for flex containers/children; grid-only
  controls (template tracks, auto-flow, line placement, justify-self) only for
  grid; shared controls (gap, justify, align, align-content, align-self,
  order) appear for both and disappear for block/table contexts.
- **Resizable panels and search**: drag the 4px seams beside the left and right
  panels (or focus a seam and use Arrow keys) to resize them; widths are
  clamped to a usable range. The hierarchy and Elements palette have filter
  searches on the left, and the inspector filters properties on the right.
- **Arrange meta-operators**: an Arrange section at the top of the inspector
  and a right-click menu on canvas elements share one icon grid: a 3×3 align
  picker (all nine cells, auto margins on every side so cells never fight),
  container (justify/align center), expand and arrange as (flex row/column,
  grid, flow). Expand is context-aware: it grows along the parent's flex main
  axis (`flex-grow`), stretches on the cross axis (`align-self`/`justify-self`
  for grid) and fills the viewport from the Body root (`min-height: 100vh`);
  maximize sets an explicit 100% width/height. Commands are ordinary prop
  edits, so they stay undoable and breakpoint-aware.
- **Position & order** sits directly under Arrange and mirrors its icon
  language: the same 3×3 picker snaps absolutely-positioned nodes (anchored or
  `position: absolute`) against the parent frame, with icon buttons for
  distribute and z-order. The align/distribute controls only appear when the
  selected node is actually placed (anchor set or absolute, checked against
  effective props so a breakpoint override counts); the bring-forward /
  send-backward order buttons are always present. Stack-order swaps always
  write a real z-index change (ties get distinct neighbours), so the result
  marks the project dirty and is a meaningful undo step. Every icon button has
  a hover tooltip and an `aria-label`.
- **Icon controls**: reset buttons use ↺ and the toolbar dirty state uses a
  filled dot (✓ when saved); both keep screen-reader text/`aria-label`.
- **Right panel order**: node editing comes first — node header with
  name/move/visibility/delete, Arrange and Position & order, breakpoint scope,
  property search, properties, pseudo elements, interactions. Page and
  project metadata moved out to a settings dialog opened from the toolbar
  (and after New); they are no longer an always-visible section.
- **Body root**: the page root is labelled Body. Export renders it as the real
  `<body>` element (one body per page); the canvas renders it as a div because
  a nested body is invalid inside the editor.
- **Pages**: each row has a × delete action (confirm, undoable). The last
  remaining page cannot be deleted; deleting the active page switches to the
  first remaining page.
- **Canvas margin**: frames sit in a large bounded margin (720px top /
  480px sides strip padding, initial scroll offset into it) so panning
  feels free in every direction without literally infinite scroll space.
- **Palette colours**: every element type carries a deterministic hue
  (palette chip background, hierarchy glyph tint). Context-bound elements
  (parent-ruled defs + component slot) are grouped under a dashed
  "⚠ Needs a parent" section and warn on drag start.

## Accessibility

WCAG 2.2 AA: contrast, keyboard reachability, visible focus, 24px targets, reduced motion.
The canvas selection outline must not be the only signal (row + inspector also show it).

M3 gate: axe-core runs in Vitest (`src/ui/a11y.test.tsx`) over the toolbar, pages,
palette, hierarchy, token panel, components panel, instance inspector and inspector
token picker — zero serious/critical violations required. jsdom cannot compute
contrast (lands in axe "incomplete"), so colour contrast is audited manually:
`--muted #a8a8a8` on `--panel #1a1a1a` (7.32:1) / `--panel-2 #212121` (6.77:1),
`--text #f5f5f5` on both (15.96:1 / 14.77:1), `--accent-strong #a99bff` small text on
panels (7.31:1 / 6.76:1), `--danger #ff7a86` errors on panels (6.95:1 / 6.43:1), white
text on `--accent-action #6753e8` (5.28:1) — all ≥ 4.5:1 by token design (computed
WCAG relative-luminance ratios); re-verify if tokens change. Keyboard pass: hierarchy
treeitems (Enter/Space/Ctrl/Shift), resize via inspector fields, token picker is a
native select, subscene banner is reachable before the canvas in tab order.
