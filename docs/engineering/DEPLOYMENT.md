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
updates `docs/process/CHANGELOG.md`. MVP was declared at **1.0.0** in M6 (#35: `package.json`
+ release-please manifest bumped; release-please continues from there).

Workflow permissions (M6 #35, 2026-12-14): the **org default tightened back to read-only**
(`can_approve_pull_request_reviews` kept). The repo-level write override is clamped by the
org ceiling (PUT repo write -> 409 "Write permissions for workflows are disabled by the
organization"); release-please keeps working through the workflow's explicit
`permissions: contents: write` + `pull-requests: write` in `release.yml` (the read-only
setting is only the default for scopes a workflow does not declare). **Verified
post-merge 2026-12-14**: after M6 merged (#47), the Release workflow run on `main`
completed **success** under the read-only org default and opened release PR #48 —
the explicit workflow permissions elevate as expected.

Release PRs and CI: release-please opens the PR with `GITHUB_TOKEN`, so GitHub creates
its `pull_request` CI run in the **action_required** state; a user with write access must
approve the run before any job (and therefore any required status check) starts
(documented `pull_request` behaviour). Job-level `if` skips cannot prevent that run from
being created and only guarantee the checks never report, so they were removed
(2026-12-22): an approved release PR now runs the same CI as any other PR. Until approval
the ruleset's required checks (`build`, `pr-title`, `e2e`; Playwright golden flows made
blocking post-M6, owner decision) stay unreported and the PR reads BLOCKED. You can
instead merge via the ruleset's repository-admin bypass actor (actor 5, `pull_request`
mode) - the API rejected the `github-actions` Integration actor ("must be part of the
ruleset source or owner organization") - which makes the empty-commit CI ritual obsolete.
A PAT or GitHub App token for release-please (owner-provided secret) removes the
approval step entirely.

Enabling automatic release-PR CI (**not done** - no secret was created):

1. Create a fine-grained PAT (or GitHub App installation token) scoped to this
   repository with **Contents: read and write** and **Pull requests: read and write**.
2. Add it as the `RELEASE_PLEASE_TOKEN` repository secret (Settings -> Secrets and
   variables -> Actions -> New repository secret).
3. Nothing else: `release.yml` passes `token: ${{ secrets.RELEASE_PLEASE_TOKEN ||
   github.token }}` to release-please, so with the secret set the release PR is opened
   as the token owner and its `pull_request` CI runs start without approval; without the
   secret the workflow keeps using `github.token` and the approval gate above applies.
   The workflow's `permissions:` block still governs the `github.token` fallback (and
   other steps); a PAT carries its own scopes.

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
  3.9 kB gzip (≤8). CI runs both warn-only. (Current head after M7.8/S7,
  2026-12-21: JS 129.9 kB gzip initial, CSS 8.0 kB gzip, strict budget green.)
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
