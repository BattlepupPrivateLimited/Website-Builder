# DEPLOYMENT

- **Status**: accepted
- **Owner**: programmer, maintainer
- **Update when**: hosting, workflow or release process changes.

## Target

GitHub Pages, deployed from `main` by GitHub Actions
(`.github/workflows/deploy.yml`). The app is a static PWA; project data stays on the user's disk.

## Pipeline

1. Push to `main` (via merged PR).
2. `npm ci` -> `npm run build` with `BASE_PATH=/<repo-name>/`.
3. Upload `dist/` as a Pages artifact.
4. Deploy with `actions/deploy-pages`.

## One-time repository setup

1. Settings -> Pages -> Source: **GitHub Actions**.
2. Ensure Actions has write access for Pages (`pages: write`, `id-token: write` - already in
   the workflow).
3. Optional: custom domain later (add `CNAME` to `public/` and update `base`).

## Releases

`release-please` opens a release PR from Conventional Commits; merging tags a version and
updates `docs/process/CHANGELOG.md`. The app keeps `0.x` until MVP.

Workflow permissions are set to **write + allow PR creation** at both org and repo level
(org policy blocked repo-level changes until the org setting was widened — done via API
2026-12-14; first release `website-builder-v0.2.0` published the same day). Note:
release-bot PRs don't trigger CI (GITHUB_TOKEN limitation), so the `main` ruleset's required
checks don't run on them — push an empty commit to the release branch as a user to trigger
checks, then merge normally.

## Rollback

Revert the offending PR on `main` (new PR), or re-run the deploy workflow from a known-good
commit. GitHub Pages keeps the last successful deployment.

## PWA caching

The service worker precaches the app shell (`registerType: 'prompt'`, SPEC-0004). A new
deployment waits as a *waiting* worker: the editor shows a non-blocking "New version
available" toast and only swaps builds when the user clicks **Reload** — never mid-edit.
If a bad build is cached, bump the version and redeploy; do not advise manual cache
clearing first.

Offline guarantee: the precached shell reloads offline (NavigationRoute fallback to
`index.html`, also under the `/<repo>/` subpath) and the IndexedDB draft restores the
project. Project assets are read from the bound folder/ZIP/IndexedDB, not the network, so
no runtime caching is needed.

## Verification

- Open the Pages URL, check the console for errors.
- Install the PWA, reload offline, confirm the shell loads.
- Export a sample project and open its `index.html` locally.

### Record (M5, 2026-12-14)

- **Live Pages URL** (deployed build at time of run): HTTP 200; Lighthouse desktop —
  Performance 99, Accessibility 100, Best Practices 100, SEO 100 (targets ≥90/≥95/≥95/≥95;
  Lighthouse 13 has no PWA category, so installability is checked via manifest + SW +
  the install flow below).
- **Local preview build** (`BASE_PATH=/Website-Builder/`): `lhci collect` + `lhci assert`
  — all categories 100 (desktop); `npm run budget` — JS 113.5 kB gzip (≤130), CSS
  3.9 kB gzip (≤8). CI runs both warn-only.
- **Offline** (headless Chrome, CDP network emulation, local preview): service worker
  active with scope `…/Website-Builder/`; with the network emulated offline, a reload
  renders the full editor (toolbar, panels, canvas) from the precache.
- **Console**: no errors on load (in-app browser, preview build).
- **Post-merge re-verification** (after #31 merged, deploy `367b664`): live Lighthouse
  desktop — Performance/Accessibility/Best Practices/SEO all **100**; headless-Chrome CDP
  against the live URL — service worker active at scope `/Website-Builder/`, **Install app**
  button present (beforeinstallprompt fired), and an offline-emulated reload renders the
  full editor from precache. Update-toast reload path is unit-tested (a fresh profile has
  no waiting worker to show it live).
- **Release workflow**: fixed 2026-12-14 — org + repo workflow permissions set to write +
  allow PR creation via API (after `gh auth refresh -s admin:org`); Release workflow green
  and `website-builder-v0.2.0` published via release PR #33.
