# Website Builder

A visual website builder that treats a page as a **node tree** and exposes HTML/CSS through
**artist-friendly, Godot-style properties** instead of code.

Built for visual designers: multi-page projects, responsive editing at several breakpoints side
by side, shared design tokens, reusable components, and a clean static HTML/CSS export. No
backend, no accounts — your project lives in a folder on your disk (or a ZIP), and the editor
itself is an installable PWA that works offline.

**▶ Live app: https://battlepupprivatelimited.github.io/Website-Builder/**

![Website Builder editor with a heading, paragraph and button on the canvas](docs/assets/editor.jpg)

## Features

- **Node-tree editing** — 39 HTML element types with typed, labelled properties; the inspector
  hides raw CSS behind an Advanced escape hatch.
- **Responsive by breakpoint** — 375 / 768 / 1280 / 1536 canvases side by side with synced
  selection; base values plus cascading per-breakpoint overrides, shown with badges in the
  inspector.
- **Design tokens** — a token editor (colour, spacing, radius, …); bind any property to a
  token or a raw value.
- **Components** — reusable subscenes with slots and exposed overrides; create from selection,
  edit the definition once, every instance updates.
- **Power-user editor** — multi-select, copy/paste, hierarchy search, undo/redo, zoom/pan,
  canvas resize handles.
- **Real project files** — open/save a project folder (`project.json`, `pages/`, `assets/`)
  via the File System Access API, with a ZIP fallback for every browser. Assets are imported
  with content dedupe; an autosaved browser draft (IndexedDB) means a reload never loses work.
- **Static site export** — multi-page HTML with one shared `styles.css` (token custom
  properties + per-breakpoint media queries), page metadata, `404.html`, `robots.txt` and
  `sitemap.xml`. No runtime JavaScript in exported sites.
- **Installable PWA** — the editor precaches its shell, installs from the toolbar, works
  offline, and prompts (never silently force-reloads) when a new version is ready.

![Token editor in the maximized bottom drawer with the dependency graph](docs/assets/editor-tokens.jpg)

## Install and offline

Open the [live app](https://battlepupprivatelimited.github.io/Website-Builder/) in Chrome or
Edge and choose **Install app** in the toolbar (or your browser's install menu). Installed, it
launches as a standalone app and reloads fully offline — your draft is restored from the
browser on launch. Project folders and ZIPs stay on your machine throughout.

## How it works

- `src/core` — pure TypeScript model: property descriptors, node registry, tree operations,
  history, serialization.
- `src/elements` — artist-facing element definitions (HTML tag + properties + defaults).
- `src/render` — resolves properties into CSS, attributes and text; exports static HTML.
- `src/ui` — React editor shell (palette, hierarchy, inspector, canvas, PWA controls).

A property can write CSS, an HTML attribute, text content, or nothing. Hints and usage flags
decide how the inspector edits it — the same contract everywhere.

## Development (authorised)

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build
npm run preview    # preview the build
npm test           # Vitest suite (axe gate included)
npm run budget     # gzipped bundle budget check (JS ≤ 130 kB, CSS ≤ 8 kB)
npm run lighthouse # LHCI desktop run against the preview build (warn-only)
npm run icons      # regenerate PWA icons/favicon
```

GitHub Pages deploys `main` via Actions (`.github/workflows/deploy.yml`); set **Pages →
Source** to **GitHub Actions**. The base path comes from `BASE_PATH`, set by the workflow from
the repo name.

## Documentation

Start at [docs/README.md](docs/README.md) — one home per fact — in particular
[VISION](docs/product/VISION.md), [ROADMAP](docs/product/ROADMAP.md),
[PROGRESS](docs/process/PROGRESS.md), [ARCHITECTURE](docs/engineering/ARCHITECTURE.md) and
[DEPLOYMENT](docs/engineering/DEPLOYMENT.md).

## License

Proprietary. © 2026 Battlepup Private Limited. All rights reserved — see [LICENSE](LICENSE).
