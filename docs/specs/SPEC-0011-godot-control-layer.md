# SPEC-0011: Godot-style control layer (typed CSS overrides)

- **Status**: implemented
- **Owner**: designer (spec author), user (product direction)
- **Milestone**: M12 candidate - not planned yet
- **Issues**: #146
- **Supersedes / superseded by**: complements SPEC-0010 (artistic control) and the
  `custom-css` escape hatch documented in INTERFACES; supersedes neither

## Summary

Owner direction: the inspector should feel like Godot's control layer - lead with
artist-facing abstractions (Layout, Size, Spacing, Appearance, Typography) and keep
raw CSS available but demoted. Today the raw escape hatch is one free-form
`custom-css` text field (issue #17) that can write anything but is untyped, invisible
to the abstractions above it, and easy to desynchronise from the controls it shadows.
This spec pins individual CSS declarations as **typed CSS overrides**: ordinary node
props under the reserved `css:` prefix (e.g. `css:padding: '4px 12px'`), edited with a
type-aware widget, shown in their own inspector group, and treated as authoritative
over every abstraction that writes the same declaration.

Because an override is just a string prop, it flows through breakpoint overrides,
undo history and project serialization unchanged - no schema change (see Interface).
The implementation lives in `src/core/css-overrides.ts`, is being wired into the
inspector via `src/ui/CssOverridesSection.tsx`, and is applied by
`src/render/style.ts`.

## Goals

- Any CSS declaration can be pinned by hand without leaving the inspector.
- An override is a first-class prop: undoable, breakpoint-scoped, serializable,
  copyable, and token-free (it stores the authored CSS value verbatim).
- The abstractions and the raw layer never silently disagree: an override blocks
  the controls that would write the same declaration, and the inspector says why.
- Canvas and export agree by construction: `resolveStyle` is the single resolver and
  applies overrides last.
- Low-level CSS properties stop competing with the abstractions: they fold into the
  Advanced group at registration.

## Non-goals

- A full CSS editor (autocomplete over every property, linting, `@media`/`@supports`
  authoring, nested rules). Overrides are flat declarations on one node.
- Replacing `custom-css` (issue #17). The multiline field stays as the bulk escape
  hatch; overrides are the per-declaration, typed version.
- Stylesheet/class authoring or shared style links. Overrides are node props, not a
  new inheritance model (SPEC-0006 R18, SPEC-0010 R12 stay as they are).
- Token binding inside override values in v1 (see Q1).
- Animating override values through the animation timeline (they are not
  `PropertyDef`s with usage flags; see Q4).

## Requirements

Priorities use the REQUIREMENTS.md notation (**M** must, **S** should, **C** could).

1. (M) **Typed override storage under `css:`.** A declaration is stored as one
   ordinary string prop keyed `css:<canonical-name>` on the node (`props`) or on a
   breakpoint layer (`overrides[breakpointId]`), e.g. `css:padding: '4px 12px'`,
   `css:--brand: '#7b6cf6'`. Names are canonicalised to kebab-case
   (`canonicalPropertyName`, custom `--*` properties keep their case); values are CSS
   declaration values, trimmed, non-empty and free of `;`, `{`, `}`. Malformed entries
   are retained in the document but inert (`parseCssOverrides` skips them).
2. (M) **No schema change.** Overrides use the existing `PropertyValue` string slot in
   `SceneNode.props` / `SceneNode.overrides`; serializers, history and breakpoint
   resolution carry them unchanged (DATA_MODEL "CSS override props").
3. (M) **Blocking.** An override blocks every abstraction whose `PropertyDef` writes
   the same declaration(s), directly (`css`) or through `resolveStyle`'s consumed
   props (`declarationsForProperty`, `blockedProperties`). A blocked control is
   disabled with a `Blocked by css:<name>` badge and a way to clear the override.
   e.g. `css:padding` disables Padding; `css:left` disables the anchor's left edge;
   `css:transform` disables rotate/scale/translate.
4. (M) **Resolution order.** `resolveStyle` (`src/render/style.ts`) applies
   PropertyDef CSS first, then anchor/transform consumed props, then typed overrides,
   then `custom-css` last (existing order for raw CSS). Both renderers - the React
   canvas and the HTML export - consume the same `resolveStyle`, so canvas and export
   agree. Overrides are merged by canonical declaration name, later entries winning.
5. (M) **Typed value editors.** The inspector chooses a widget from the declaration
   (`cssValueKind`): colour swatch for colour declarations, numeric field for
   number declarations, length field for length declarations, keyword suggestions
   from `cssValueOptions` (datalist/select) and a plain text field otherwise. Every
   row keeps its value text-editable, and has a Remove action.
6. (M) **Advanced demotion at registration.** Low-level CSS properties (the ones the
   abstractions already cover, and `custom-css`) are flagged `PropertyUsage.Advanced`
   at registration (`src/elements/index.ts`, `src/elements/shared.ts`) so the
   inspector folds them into the collapsed Advanced group. The abstractions lead.
7. (S) **Add picker and custom name.** The override group offers the declarations the
   node's abstractions can write (`overridableDeclarations`) plus
   `COMMON_OVERRIDE_PROPERTIES`, and accepts any valid custom property name
   (`isValidCssPropertyName`, including `--*`).
8. (S) **Scope-aware editing.** Overrides are read and written at the active
   breakpoint scope like any prop: a non-base override shows the existing override
   badge, Reset clears it at that scope, and removing an override at base removes the
   prop.
9. (C) **Blocked-only view.** A filter that shows only controls currently blocked by
   an override, to explain "why is this control disabled?" at a glance.

## Interface

No project-format change. Everything is expressed through existing contracts:

- `src/core/css-overrides.ts` is the pure control-layer module; its exported surface
  (`CSS_OVERRIDE_PREFIX`, `CssOverride`, `canonicalPropertyName`,
  `isValidCssPropertyName`, `isValidCssOverrideValue`, `isCssOverrideKey`,
  `cssOverrideKey`, `cssOverrideName`, `parseCssOverrides`, `cssOverrideDeclarations`,
  `declarationsForProperty`, `blockedProperties`, `overridableDeclarations`,
  `CssValueKind`, `cssValueKind`, `cssValueOptions`, `COMMON_OVERRIDE_PROPERTIES`) is
  recorded in [INTERFACES](../engineering/INTERFACES.md#css-overrides-srccorecss-overridests).
- The prop namespace is owned by
  [DATA_MODEL](../engineering/DATA_MODEL.md#css-override-props-reserved-css-namespace).
- Inspector layout (collapsible group, row editor, Add picker, blocked badge) is
  owned by
  [DESIGN_SYSTEM](../design/DESIGN_SYSTEM.md#css-overrides-spec-0011).
- `CssOverridesSection` (`src/ui/CssOverridesSection.tsx`) takes
  `{ def, props, onChange(key, value), onRemove(key) }` - effective props at the
  active scope in, ordinary prop writes out. The Inspector owns scope and history.

## Acceptance criteria

- [ ] R1: `css:padding` round-trips through save/load, undo/redo and a breakpoint override; the value is a plain string in `project.json`/page JSON.
- [ ] R2: no serializer/parser change is needed; an older file without `css:` props exports unchanged.
- [ ] R3: with `css:padding` set, the Padding field is disabled and shows `Blocked by css:padding`; clearing the override re-enables it.
- [ ] R4: `css:left` blocks the anchor's left edge; `css:transform` blocks rotate/scale/translate.
- [ ] R5: a `css:padding` value wins over the Padding abstraction on both canvas and exported CSS.
- [ ] R6: a colour declaration gets a colour editor, `opacity` a number editor, `display` keyword suggestions, an unknown property a text field; every row is removable.
- [ ] R7: low-level CSS properties and `custom-css` appear only in the collapsed Advanced group at registration.
- [ ] R8: the Add picker lists the node's writable declarations plus common ones, and accepts a custom `--property` name.
- [ ] R9: `npm run build` green, `css-overrides.ts` unit-tested, one Playwright golden flow (pin an override, see the control blocked, export and assert the CSS), no bundle-budget regression.

## Open questions

Owner-only decisions; the requirements above do not depend on them except where noted.

- **Q1 (token binding):** Should an override value accept `var(--token)` via the
  Raw/Token picker? Recommendation: not in v1 - typed overrides are the raw layer;
  token binding stays on the abstractions.
- **Q2 (shorthand vs longhand):** Does `css:padding` block only Padding, or also the
  per-side padding fields? Current `declarationsForProperty` matching is exact-name,
  so per-side fields stay enabled. Recommendation: keep exact matching and document
  it; a shorthand-aware block is a follow-up.
- **Q3 (`!important`):** Strip it (as `parseCustomCss` does) or preserve it? The
  override already wins by ordering, so preservation adds only export noise.
  Recommendation: preserve verbatim in v1, because the value is the artist's text.
- **Q4 (animation):** Should overrides be keyable in the animation timeline? They are
  not `PropertyDef`s with `PropertyUsage.Animate`. Recommendation: no - animate the
  abstraction instead.
- **Q5 (validation):** How far should value validation go beyond the separator check
  (`isValidCssOverrideValue`)? Recommendation: stay permissive (browser-valid CSS is
  the target) and show a warning, never block typing.

## Implementation notes

- Core first: `src/core/css-overrides.ts` + `src/core/css-overrides.test.ts` (parsing,
  canonical names, blocking map, value kinds, invalid values inert).
- Renderer: `src/render/style.ts` calls `cssOverrideDeclarations(props)` last; add a
  `src/render/style.test.ts` case proving overrides beat both PropertyDef CSS and
  consumed anchor/transform props, and that `custom-css` still wins after them.
- Inspector: `src/ui/CssOverridesSection.tsx` renders after the property groups and
  before Advanced; disable + badge blocked controls in `src/ui/InspectorField.tsx` /
  `src/ui/Inspector.tsx`.
- Registration: flag the demoted properties in `src/elements/index.ts` /
  `src/elements/shared.ts`; keep the element-library invariant test green.
- Risk: blocking is only as complete as `declarationsForProperty`'s
  `CONSUMED_DECLARATIONS` map - any abstraction that computes CSS outside its `css`
  slot must be added there or it will silently disagree with an override.
- Sequencing: core+renderer -> inspector section -> blocking badges -> Advanced
  demotion -> Playwright golden flow.
