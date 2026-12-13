# ENVIRONMENT

- **Status**: accepted
- **Owner**: programmer
- **Update when**: prerequisites or env vars change.

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 22+ (LTS) | ESM project |
| npm | bundled with Node | Lockfile committed |
| Git | any recent | HTTPS remote |
| Chromium-based browser | current | File System Access API for the folder workflow |
| GitHub CLI (`gh`) | optional | Issues, milestones, PRs, releases |

Developed on Windows (PowerShell); must also work on macOS/Linux.

## Setup

```bash
npm install
npm run dev
```

Dev server: `http://localhost:5173`.

## Environment variables

| Name | Where | Purpose |
| --- | --- | --- |
| `BASE_PATH` | build only (CI) | Vite base path, e.g. `/Website-Builder/`. Defaults to `/`. |

No secrets are required. There is no `.env` file; do not add one to the repo.

## Browser support

- **Full**: recent Chrome/Edge (File System Access, PWA install).
- **Degraded**: Firefox/Safari (ZIP import/export instead of folder access).

## Data locations

- Project files: the user's chosen folder.
- Draft autosave: browser storage for the app origin.
- PWA cache: service-worker cache.

Never commit generated output (`dist/`, `dev-dist/`).
