# SPEC-0010: Artistic control wave (direct manipulation, guides, paint, type)

- **Status**: draft
- **Owner**: designer (spec author), user (product direction)
- **Milestone**: M11 candidate - not planned yet; slice order below is the proposal
- **Issues**: none yet (cut tickets per slice after owner decisions)
- **Supersedes / superseded by**: extends SPEC-0005 (editor interactions, positioning,
  transforms) and SPEC-0002 (design-system tokens); does not supersede either

## Summary

Owner direction: the product should feel like "a simplified Webflow/Figma/VvvebJs, with
more artistic control". Today the editor has strong *structural* control (node tree,
breakpoints, Godot-style properties, anchors, presets, animations, CMS) but the
*hand-and-eye* loop is thin: drags commit blind, only one node transforms at a time,
there are no alignment guides, paint is a single solid background, typography is a
five-field subset, and colour is the browser's native swatch. This spec closes those
gaps in small, artist-visible slices, ordered so the first wave makes existing
manipulation feel direct before adding new surface area.

All proposals are additive on project format v1: they are ordinary `PropertyDef`
props, editor-only state, or inspector widgets. No schema change is required (see
Interface).

## Goals

- Every canvas gesture gives continuous feedback and lands as exactly one undo step.
- Multi-selection behaves like a selection, not a list: transform and edit together.
- Placement is precise by eye: smart guides, snapping and a spacing readout.
- Paint and type controls cover what a visual designer reaches for before Advanced CSS:
  gradients, shadows, per-corner radius, font family/style/spacing, and a real colour
  picker.
- Canvas and export stay byte-identical in behaviour by sharing one computation
  (the `core/radial.ts` + `render/style.ts` precedent), never two implementations.

## Non-goals

- Freeform absolute-by-default authoring. The flow-first model plus anchors stays; a
  default-placement policy change is an open question (Q2), not assumed here.
- Vector path/node editing (pen tool, bezier handles). `svg-path` already stores a `d`
  attribute as text (`src/elements/basic.ts:1542`); on-canvas path editing is a future
  candidate, listed as R13 (C) only.
- Shared style classes / live style links. Style presets remain one-shot copies
  (SPEC-0006 R18); style clipboard (R12) is copy/paste, not a new inheritance model.
- Light/dark token modes, collaboration, or any backend (REQUIREMENTS out-of-scope).
- Animation timeline extensions; new animated properties ride the existing
  `PropertyUsage.Animate` path once they exist.

## Requirements

Priorities use the REQUIREMENTS.md notation (**M** must, **S** should, **C** could).
Slices are ordered; each requirement is independently shippable.

### Slice 1 - Direct manipulation honesty (do first)

1. (M) **Live move preview.** Canvas move-drag currently shows nothing until pointer-up:
   pixel/relative drags compute `dx/dy` and call `editNode` only in `onUp`
   (`src/ui/App.tsx:1331-1381`), unlike resize handles which preview live
   (`src/ui/Viewport.tsx:233-340`, documented in DESIGN_SYSTEM "Canvas patterns").
   While dragging, the selection must render at the provisional position (overlay or
   live style), update per pointer-move, revert on Escape, and commit one history
   entry on release.
2. (M) **Multi-selection transform.** Drag and resize currently edit the pressed node
   only (`src/ui/App.tsx:1359-1381`), and the inspector states that "Property editing
   applies to a single node" for a multi-selection (`src/ui/App.tsx:2950-2954`) -
   copy/paste, delete and group already work on the whole selection, so only
   transform and shared-property editing are missing. Dragging any selected node must
   move the whole selection as a rigid group
   (relative spacing preserved), and the inspector must edit properties shared by the
   selection, writing the same change to every selected node at the active scope.
3. (M) **Complete transform handles.** Resize grips are east, south and south-east only
   (`src/ui/Viewport.tsx:316-340`). Add west, north, north-west, north-east and
   south-west, plus a rotate grip driven by the existing `rotate` property
   (`src/elements/shared.ts:599-607`) with Shift for 15° steps and a visible angle
   readout. All handles keep the flex main-axis rule, min-size clamp and 8px snap.
4. (M) **Keyboard nudge.** Global shortcuts cover undo/redo, copy/paste, group, zoom and
   delete only (`src/ui/App.tsx:919-952`); there is no arrow-key move. Arrow keys move
   the selection by 1px, Shift+Arrow by 10px, using the same pixel/translate/inset
   writes as a drag and the active breakpoint scope. Alt+Arrow keeps its existing
   hierarchy-reorder meaning (DESIGN_SYSTEM "Drag affordances"), and nudge is ignored
   while a text field or inline text editor has focus.

### Slice 2 - Precise placement by eye

5. (M) **Smart guides and object snapping.** Snapping today is an 8px grid only
   (`src/ui/Viewport.tsx:227-229`, `src/ui/App.tsx:1280`); rulers and a grid overlay
   exist (`src/ui/Viewport.tsx:850-876`) but there are no alignment guides. While
   moving or resizing, edges and centres of the dragged box snap to the parent frame and
   visible sibling edges/centres within a 6 screen-px threshold, drawing 1px accent
   guide lines and a distance/spacing badge. Holding Alt suspends snapping; the 8px
   grid remains the fallback when nothing is near.
6. (S) **Ruler guides and measurement overlays.** Rulers are read-only ticks
   (`src/ui/Viewport.tsx:375,850-858`). Dragging from a ruler creates an editor-only
   horizontal/vertical guide that snapping respects; guides persist per page in the
   session, never export, and can be moved or deleted. Hovering a node while another
   is selected shows gap and size badges (the same overlay used by R5).

### Slice 3 - Paint with a brush, not a bucket

7. (M) **Fill stack: gradients and background images.** Background is one solid colour
   (`src/elements/shared.ts:708-717`). Replace it with an additive fill stack
   (solid / linear-gradient / radial-gradient / image) with editable stops, angle and
   size, stored as ordinary props and token-bindable where a value is a colour. Canvas
   (`src/render/style.ts`) and export (`src/render/site.ts`) must resolve the stack
   through one shared formatter.
8. (M) **Effects: shadow, per-corner radius, per-side borders.** Appearance exposes one
   `border-radius`, one `border-width`, one `border-color` and no shadow
   (`src/elements/shared.ts:718-754`). Add per-corner radius, per-side border width and
   colour, and a box-shadow list (x, y, blur, spread, colour, inset) with a small
   preset row. Text-shadow ships with typography (R10).
9. (S) **Blend modes and filters.** Only `opacity` exists (`src/elements/shared.ts:755-764`);
   there is no `mix-blend-mode` or `filter`. Add a blend-mode enum and a filter list
   (blur, brightness, contrast, saturate, grayscale) with slider fields, rendered
   identically on canvas and export.

### Slice 4 - Type and colour are the artist's hands

10. (M) **Typography parity.** Shared text properties are font-size, weight, colour,
    alignment and line-height only (`src/elements/shared.ts:787-835`); `font-family` is
    a three-option enum on the Body root alone (`src/elements/basic.ts:50-59`), and
    `text-decoration` exists only on the link element (`src/elements/basic.ts:365-374`) -
    promote it rather than adding a second one. Add `font-family` to all text-bearing
    nodes (free text, token-backed, datalist of common stacks), plus font-style
    (italic), letter-spacing, text-transform and text-shadow; move decoration into the
    shared set. No webfont upload pipeline in this wave (a future candidate).
11. (M) **A real colour picker.** Colour fields are the native `<input type="color">`
    plus a read-only hex label (`src/ui/InspectorField.tsx:109-122`): no alpha, no hex
    entry, no palette, no eyedropper, and the Shapes `stroke` default `none`
    (`src/elements/basic.ts:1455-1476`) cannot be represented at all. Ship a popover
    picker with editable hex/rgba, an alpha slider (composed with the existing
    opacity), project + recent swatches, and the EyeDropper API when available. Fully
    keyboard-operable with the field's value still editable as text.

### Slice 5 - Reuse by feel

12. (S) **Style clipboard and match-style.** Add Copy style / Paste style (and Alt-click
    "match style" on the canvas) that copies paint, type and effects props from one node
    to another, respecting the target's breakpoint scope. This is a UI convenience over
    ordinary prop writes, not a new inheritance model.
13. (C) **Vector path editing (future candidate).** `svg-path` is a text `d` attribute
    (`src/elements/basic.ts:1542`); a pen/node editor is out of scope here and recorded
    only so the need is not lost.

## Interface

No project-format change. Everything is expressed through existing contracts:

- New property names and groups on `PropertyDef` (`src/core/types.ts:54-78`); the
  element/property model and schema ownership stay in `docs/engineering/DATA_MODEL.md`.
- One new inspector widget family for the fill stack and colour popover
  (`src/ui/InspectorField.tsx`), plus a possible `PropertyHint` extension; record the
  contract in `docs/engineering/INTERFACES.md` if a hint is added.
- Editor-only guide state lives in the session, not `PageFile` (see
  `EditorSession` in `src/core/session.ts:20`); it must never reach `project.json` or
  export.
- Editor visual patterns (guide colour, handle states, picker layout) are owned by
  `docs/design/DESIGN_SYSTEM.md`: S1/S2 are specified in its
  [Canvas manipulation contract](../design/DESIGN_SYSTEM.md#canvas-manipulation-contract-spec-0010-s1s2),
  and S4's picker layout will be added there when it ships.

## Acceptance criteria

- [ ] R1: dragging a node shows continuous movement; Escape restores the start; one undo step.
- [ ] R2: dragging any member of a 3-node selection moves all three preserving spacing; editing a shared prop updates all three; one undo step.
- [ ] R3: all eight resize grips plus rotation work with live preview, min-size clamp, flex main-axis rule and 8px snap; angle readout visible.
- [ ] R4: Arrow nudges 1px, Shift+Arrow 10px, writes at the active breakpoint (override when non-base), and is inert while typing.
- [ ] R5: guides appear against parent and sibling edges/centres; Alt suspends; release keeps the snapped position.
- [ ] R6: a ruler drag creates a persistent editor-only guide; it never appears in export; gap badges match the rendered geometry.
- [ ] R7: a linear gradient authored in the inspector renders identically on canvas and in exported HTML/CSS.
- [ ] R8: per-corner radius and a two-layer box shadow round-trip through save/load and export.
- [ ] R9: blend mode and each filter appear in exported CSS with the same computed value as the canvas.
- [ ] R10: every text-bearing node can set font family, style, letter-spacing, transform, decoration and text-shadow; values export.
- [ ] R11: colour popover is keyboard-operable, supports alpha and hex entry, records recents, and axe reports no serious/critical issues.
- [ ] R12: copy style from A, paste on B changes only paint/type/effect props; breakpoint scope respected.
- [ ] Every slice: `npm run build` green, new core logic unit-tested, one Playwright golden flow per slice, no bundle-budget regression.

## Open questions

Owner-only decisions; the spec's slices do not depend on them except where noted.

- **Q1 (R2):** Should a multi-node drag preserve relative spacing (Figma default; the
  recommendation here) or collapse the selection to the pointer?
- **Q2 (placement policy):** Should new elements dropped on canvas default to flow or
  to freeform absolute placement? This spec assumes flow-first stays the default; only
  the owner can change that product stance.
- **Q3 (R7):** Are gradients a raw CSS value first, or a new token type that tokens can
  reference? Recommendation: structured editor writing CSS, no new token type in v1.
- **Q4 (sequencing):** Given a fixed budget, is the first wave direct manipulation
  (R1-R4) or paint/type (R7-R11)? This spec recommends direct manipulation first
  because it improves every existing action instead of adding new surface area.

## Implementation notes

Suggested tickets (one per slice unless noted), with rough size and risk:

| Slice | Reqs | Size | Risk | Why |
| --- | --- | --- | --- | --- |
| S1 Direct manipulation | R1-R4 | L | High | Pointer capture, live overlay, multi-node deltas and undo coalescing all touch `App.tsx`/`Viewport.tsx`; the existing drag code already has tree/pixel/relative modes to preserve (`src/ui/App.tsx:1282-1381`). |
| S2 Guides | R5-R6 | M | Medium | Per-frame geometry reads from the DOM; needs one shared measurement helper and throttling. |
| S3 Paint | R7-R9 | M | Medium | Canvas/export parity is the load-bearing constraint; add shared formatters beside `src/core/radial.ts` and test both renderers. |
| S4 Type & colour | R10-R11 | M | Low-Medium | Mostly registry props plus one widget; the colour popover is the only real UI build and needs the axe gate (`src/ui/a11y.test.tsx`). |
| S5 Workflow | R12 | S | Low | Thin layer over existing prop writes. |

Sequencing: S1 -> S2 -> S3 -> S4 -> S5. Each slice ends with a DESIGN_SYSTEM update
(designer) and a Playwright golden flow (programmer). R3 rotation and R5 guides share
overlay geometry, so building them in adjacent slices avoids duplicating the
measurement code. Do not start S3's gradient editor until Q3 is answered; S1-S2 and
R8-R11 are unblocked.

Known traps from the current code: the canvas scale is derived from frame geometry
(`src/ui/App.tsx:1320-1326`), so pixel deltas must divide by it; structural props are
pinned to base scope (`src/ui/Inspector.tsx:203-212`), so multi-edit must not write
breakpoint overrides the exporter never sees; and colour props typed `color` cannot
express `none`/`transparent` today (`src/ui/InspectorField.tsx:109-122`), which R11 must
fix rather than special-case per element.

## Appendix: S4 implementation sketch (type & colour)

Scope: R10 + R11. No project-format change; all values stay plain prop strings.

### R10 - new PropertyDefs

Add to `textProps` (`src/elements/shared.ts:787-835`), group `Typography`, so every
text-bearing def that spreads it gains them:

| name | label | type | hint | css |
| --- | --- | --- | --- | --- |
| `font-family` | Font | string | None (tooltip lists stacks) | `font-family` |
| `font-style` | Style | enum `normal:Normal,italic:Italic,oblique:Oblique` | Enum | `font-style` |
| `letter-spacing` | Letter Spacing | string | CssLength | `letter-spacing` |
| `text-transform` | Transform | enum `none:None,uppercase:Uppercase,lowercase:Lowercase,capitalize:Capitalize` | Enum | `text-transform` |
| `text-shadow` | Text Shadow | string | None | `text-shadow` |

- `text-decoration`: move the link's prop (`src/elements/basic.ts:365-374`) into
  `textProps` and delete the local copy - otherwise the duplicate-name filter
  (`src/elements/index.ts:33`) silently keeps the link-only version. Keep underline as
  the link default via `defaults.props['text-decoration']`.
- `font-family`: remove the Body-only enum (`src/elements/basic.ts:41-59`) so the shared
  prop applies there too; Body may keep a default stack.
- Token binding is free: `isTokenEligible` (`src/ui/InspectorField.tsx:43-51`) already
  admits string and CssLength fields.
- Parity is free: every prop carries `css`, so `resolveStyle` (`src/render/style.ts`) and
  the exported stylesheet consume them unchanged - canvas and export share one path.

### R11 - colour field contract

- New `ColorField` component (`src/ui/ColorField.tsx`) rendered from the `case 'color'`
  branch (`src/ui/InspectorField.tsx:109-122`).
- Props: `{ id, value: string, disabled, onChange }`. `value` stays a plain string so
  `none`, `transparent`, `#rrggbbaa`, `rgba(...)` and token refs round-trip unchanged.
  The Raw/Token picker stays in `InspectorField` above the field.
- Popover (`role="dialog"`, Escape closes and returns focus to the swatch): hex/rgba
  text input, alpha slider, project token swatches (`tokenGroups` is already passed),
  and recents in localStorage (editor-only, max 8). Eyedropper button only when
  `'EyeDropper' in window`.
- Alpha is written into the colour string; the separate `opacity` prop is unchanged and
  composes at render. No canvas/export change - the field writes the same prop value
  the renderer already consumes.

### Tests

- `src/core/colors.test.ts` for a small parse/format helper (hex, hex8, rgba, `none`,
  invalid passthrough).
- Elements test: every text-bearing def exposes the five new props plus decoration once.
- `src/ui/InspectorField.test.tsx`: hex entry, alpha, `none`, token-bound value, keyboard
  open/close.
- `src/ui/a11y.test.tsx`: open popover passes axe (serious/critical zero).
- `src/render/style.test.ts`: each new prop maps to its CSS declaration.
- One Playwright golden flow: set letter-spacing and an alpha colour, export, assert the
  emitted CSS.
