# DESIGN_SYSTEM

- **Status**: draft
- **Owner**: designer
- **Update when**: tokens, components or interaction states change.

## Two surfaces, two languages

- **Editor chrome** - dark, dense, quiet. Product-owned tokens.
- **Canvas** - the user's page, light by default. Styled only by the project, never by chrome.

Never leak editor styles into the canvas (`NodeView` renders inline resolved styles only).

## Editor tokens

Defined in `src/styles/global.css` as custom properties.

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#101117` | Workspace background |
| `--panel` | `#161821` | Panels, toolbar |
| `--panel-2` | `#1c1f2b` | Inputs, hover rows |
| `--panel-3` | `#222636` | Buttons, badges |
| `--border` | `#272b3a` | Default dividers |
| `--border-strong` | `#343a4d` | Emphasis, hover |
| `--text` | `#e7e9f2` | Primary text |
| `--muted` | `#979db4` | Secondary text |
| `--accent` | `#7b6cf6` | Selection, primary action |
| `--accent-strong` | `#8f82ff` | Hover/active accent |
| `--accent-soft` | `rgba(123,108,246,.16)` | Selected rows |
| `--danger` | `#e46a7a` | Destructive |

Canvas: white page, dark text, shadow `0 30px 70px rgba(0,0,0,.5)`.

## Type scale (chrome)

- 11px uppercase section labels (letter-spacing .1em)
- 12px controls/labels
- 13px rows and buttons
- 14px node name input / base
- 15px empty-state title

Tabular numerals for values.

## Spacing & radius

- Space scale: 4, 6, 8, 12, 14, 16, 24, 32.
- Radii: 6 (controls), 7 (buttons), 8 (canvas/icon), 10 (panels), 999 (badges).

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

## Hierarchy patterns

- Indent 14px per depth; 28px rows.
- Selected row: soft accent fill + 2px left bar.
- Type icon + name + muted type label.
- Rows are keyboard-focusable (`treeitem`, Enter/Space selects; Ctrl toggles, Shift ranges).
- Search box filters rows (matches keep ancestors and descendants); Copy/Paste actions beside the title.
- Multi-select: inspector shows a selection summary with Copy/Paste/Delete actions instead of fields; every selected node is outlined on the canvas.

## Canvas patterns

- Zoom controls pinned bottom-right of the workspace (out of the scroll area):
  `−`, percentage (click resets to 100%), `+`; range 25–200%.
- Drag-pan starts from empty canvas background with the primary pointer; frames and buttons are excluded.

## Accessibility

WCAG 2.2 AA: contrast, keyboard reachability, visible focus, 24px targets, reduced motion.
The canvas selection outline must not be the only signal (row + inspector also show it).
