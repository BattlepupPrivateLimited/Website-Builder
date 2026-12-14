# API

- **Status**: draft
- **Owner**: programmer
- **Update when**: a public contract changes.

This app has **no server API**. Its public contracts are file formats, exported output and
browser capabilities.

## 1. Project format

Versioned JSON (see `DATA_MODEL.md`). Compatibility rules:

- `version` is required; the app refuses unknown major versions with a readable error.
- Readers ignore unknown fields and preserve them when writing back where practical.
- Migrations live in code and are documented in `CHANGELOG.md`.

## 2. Export contract

```text
dist-site/
  index.html
  about/index.html
  assets/...
  styles.css
  404.html
```

- Every page is valid standalone HTML5.
- `styles.css` contains token custom properties, node classes and `min-width` media queries.
- No runtime JS unless a node requires it: pages with node actions (M6 #44)
  include `<script src="runtime.js" data-page="<slug>">` and the site ships one
  small `runtime.js` implementing click/hover/load/submit triggers
  (show/hide/toggle/scroll-to/navigate). Action-free sites ship zero JS.
- Page `<head>` includes charset, viewport, title, description, stylesheet (depth-relative), favicon and `og:image` when set.
- `404.html` mirrors the home page; `robots.txt` is always emitted and `sitemap.xml` only when `settings.baseUrl` is a valid http(s) URL.
- Asset references (`assets/…`) are rewritten relative to each page's depth; external URLs are untouched. Missing local assets warn on export, never block it.

Project files (folder or ZIP, one wrapping folder tolerated on import):

```text
project.json
pages/<slug>.json        (home: pages/index.json)
assets/<file>
```

Save writes the bound folder (deleting stale managed `pages/`/`assets/`
files) or downloads `<project>.zip`; Export site downloads
`<project>-site.zip`. Byte-less manifest assets block project saves (Q33).

## 3. Browser APIs

| API | Use | Fallback |
| --- | --- | --- |
| File System Access (`showDirectoryPicker`, handles) | Project folder read/write | ZIP import/export |
| IndexedDB | Draft autosave incl. asset bytes + folder handle (ADR-0006); localStorage v2 one-time migration/mirror | In-memory draft + localStorage mirror |
| Service Worker + Web App Manifest | PWA install/offline shell | Normal web app |
| Clipboard | Copy/paste nodes | Keyboard-based duplication |

All permissions are user-initiated; nothing is written outside the chosen folder.

## 4. Internal command surface

Not a public API, but the contract UI code uses: see `INTERFACES.md`.
