# Website Builder

A visual website builder that treats a page as a **node tree** and exposes HTML/CSS through
**artist-friendly properties** instead of code. The property system is modelled after Godot's
inspector: every value has a type, an editor hint and usage flags.

- **Tree-based scene**: pages are built from nodes (`Page`, `Section`, `Stack`, `Grid`, `Heading`, …).
- **Godot-style flags**: properties declare `Storage`, `Editor`, `NoInspector`, `ReadOnly`,
  `Advanced`, … plus hints like `Range`, `Enum`, `Color` and `CssLength`.
- **Artist-friendly output**: nodes own the HTML tag and base styles; the inspector edits labels
  like "Corner Radius" or "Background", and the renderer turns them into real CSS.
- **PWA**: installable, offline-capable, deployable to GitHub Pages.

## Getting started

```bash
npm install
npm run dev        # local dev server
npm run build      # type-check + production build
npm run preview    # preview the production build
npm run icons      # regenerate PWA icons / favicon
```

Autosave keeps the current document in `localStorage`. Use **Save** / **Load** for JSON
documents and **Export HTML** for a standalone page.

## Project layout

```
src/
  core/            data model, property system, registry, history, serialization
    types.ts       ValueType, PropertyHint, PropertyUsage, PropertyDef, NodeDef, SceneNode
    properties.ts  property helpers (exportedProp, enum/range parsing)
    registry.ts    node-type registry
    document.ts    immutable tree operations (insert, remove, move, update)
    history.ts     undo / redo stack
  elements/        the artist-facing element library
    shared.ts      reusable property bundles (layout, size, spacing, appearance, type)
    basic.ts       Page, Section, Stack, Grid, Heading, Paragraph, Image, Button, Link
  render/          scene -> DOM / HTML
    style.ts       resolves properties into CSS declarations and attributes
    html.ts        static HTML export
  ui/              React editor shell (toolbar, palette, hierarchy, inspector, viewport)
  lib/             download + storage helpers
  styles/          editor theme
scripts/           icon generator (no image dependencies)
.github/workflows/ GitHub Pages deployment
```

## The property model

A node definition describes a piece of HTML:

```ts
{
  type: 'heading',
  label: 'Heading',
  category: 'Text',
  tag: 'h2',
  properties: [
    exportedProp({
      name: 'text',
      label: 'Text',
      type: 'string',
      default: 'Heading',
      group: 'Content',
      content: true,        // becomes the element's text content
    }),
    // ...typography properties
  ],
}
```

A property can write to CSS (`css: 'background-color'`), an HTML attribute (`attr: 'src'`),
the text content (`content: true`) or nothing at all (editor-only metadata). The optional
`format` hook maps artist values to CSS, e.g. a grid column count of `3` becomes
`repeat(3, minmax(0, 1fr))`.

Usage flags decide what happens to a property:

| Flag          | Meaning                                        |
| ------------- | ---------------------------------------------- |
| `Storage`     | included when the document is serialized       |
| `Editor`      | shown in the inspector                         |
| `NoInspector` | stored, but never shown                        |
| `ReadOnly`    | shown, but not editable                        |
| `Advanced`    | grouped under the Advanced fold                |
| `Animate`     | reserved for a future timeline                 |

## Deployment

Pushing to `main` runs `.github/workflows/deploy.yml`, builds the PWA and publishes it to
GitHub Pages. In the repository settings, set **Pages → Source** to **GitHub Actions**.

The Vite `base` path comes from `BASE_PATH`, which the workflow sets to `/<repo-name>/`, so
renaming the repository needs no code changes.

## Roadmap ideas

- Drag & drop in the hierarchy and viewport
- Cross-node references (graph edges between nodes, like Godot signals)
- A style sheet per node instead of inline styles
- Reusable components / prefabs
- Responsive breakpoints and a pages list
- Animation timeline (`Animate` usage flag is already reserved)
