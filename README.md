# Website Builder

A visual website builder that treats a page as a **node tree** and exposes HTML/CSS through
**artist-friendly, Godot-style properties** instead of code.

Built for visual designers: multi-page projects, responsive editing at several breakpoints side
by side, shared design tokens, reusable components, and a clean static HTML/CSS export. Ships as
an installable PWA.

## Status

Early scaffold. The editor shell runs; the core project/responsive/component model is being
specced. See [PROGRESS](docs/process/PROGRESS.md) and [ROADMAP](docs/product/ROADMAP.md).

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build
npm run preview    # preview the build
npm run icons      # regenerate PWA icons/favicon
```

## Documentation

Start at [docs/README.md](docs/README.md) - one home per fact.

- [VISION](docs/product/VISION.md) - audience and principles
- [REQUIREMENTS](docs/product/REQUIREMENTS.md) - scope
- [ARCHITECTURE](docs/engineering/ARCHITECTURE.md) - layers and modules
- [DATA_MODEL](docs/engineering/DATA_MODEL.md) - project/page/node schemas
- [DESIGN_SYSTEM](docs/design/DESIGN_SYSTEM.md) - editor design language
- [CONVENTIONS](docs/process/CONVENTIONS.md) - git, code, docs
- [GLOSSARY](docs/GLOSSARY.md) - shared vocabulary
- [AGENTS.md](AGENTS.md) - agent entry point

## How it works

- `src/core` - pure TypeScript model: property descriptors, node registry, tree operations,
  history, serialization.
- `src/elements` - artist-facing element definitions (HTML tag + properties + defaults).
- `src/render` - resolves properties into CSS, attributes and text; exports static HTML.
- `src/ui` - React editor shell (palette, hierarchy, inspector, canvas).

A property can write CSS, an HTML attribute, text content, or nothing. Hints and usage flags
decide how the inspector edits it - the same contract everywhere.

## Deployment

GitHub Pages via Actions (`.github/workflows/deploy.yml`). Set **Pages -> Source** to
**GitHub Actions**. Base path comes from `BASE_PATH`, set by the workflow from the repo name.

## License

TBD.
