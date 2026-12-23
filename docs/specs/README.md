# SPECS

- **Status**: living
- **Owner**: programmer
- **Update when**: a spec is added or changes lifecycle.

A **spec** is a durable, numbered statement of *what* to build and *why*, before tickets turn
it into code. Issues implement specs; ADRs record architectural decisions made along the way.

## Lifecycle

`draft` -> `accepted` -> `implemented` -> `superseded`

- **draft**: open questions; not a commitment.
- **accepted**: agreed scope; tickets may be cut.
- **implemented**: shipped and verified.
- **superseded**: replaced by a newer spec (link it).

## Index

| Spec | Title | Status |
| --- | --- | --- |
| [SPEC-0001](SPEC-0001-core-scene-model.md) | Core scene model | implemented |
| [SPEC-0002](SPEC-0002-m3-design-system.md) | M3 design system (tokens, components/subscenes, a11y gate) | implemented |
| [SPEC-0003](SPEC-0003-m4-project-io-export.md) | M4 project IO and export (folder/ZIP, assets, IDB draft, static site) | implemented |
| [SPEC-0004](SPEC-0004-m5-pwa-release.md) | M5 PWA and release (install/update UX, budget, LHCI, license/README) | implemented |
| [SPEC-0005](SPEC-0005-m6-editor-completeness.md) | M6 editor completeness (viewport/drag/layout/pseudos/actions/e2e) | implemented |
| [SPEC-0006](SPEC-0006-m7-publish-ready.md) | M7 publish-ready sites + Godot workflow parity (links, chrome, forms, folder export, signals/groups/presets) | implemented |
| [SPEC-0007](SPEC-0007-drawer-print-tokens.md) | Editor layout v2: bottom drawer, print designs (A4/Letter HTML), token resources + dependency map | implemented |
| [SPEC-0008](SPEC-0008-animations-radial.md) | Radial container, animation clips & timeline editor (CSS-first export) | implemented |
| [SPEC-0009](SPEC-0009-cms-collections.md) | CMS collections: typed fields/items, template pages generating one page per item at export, bind-field node bindings | implemented |
| [SPEC-0010](SPEC-0010-artistic-control.md) | Artistic control wave: live/multi direct manipulation, smart guides, gradient fills & effects, typography & colour pickers, style clipboard | draft |
| [SPEC-0011](SPEC-0011-godot-control-layer.md) | Godot-style control layer: typed CSS overrides under the `css:` prop prefix, blocking, resolution order, Advanced demotion | implemented |

Template: [SPEC-0000-template.md](SPEC-0000-template.md).
