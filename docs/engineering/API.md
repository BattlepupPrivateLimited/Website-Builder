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
- No runtime JS unless a node requires it.
- Page `<head>` includes charset, viewport, title, description.

## 3. Browser APIs

| API | Use | Fallback |
| --- | --- | --- |
| File System Access (`showDirectoryPicker`, handles) | Project folder read/write | ZIP import/export |
| IndexedDB / localStorage | Draft autosave | In-memory warning |
| Service Worker + Web App Manifest | PWA install/offline shell | Normal web app |
| Clipboard | Copy/paste nodes | Keyboard-based duplication |

All permissions are user-initiated; nothing is written outside the chosen folder.

## 4. Internal command surface

Not a public API, but the contract UI code uses: see `INTERFACES.md`.
