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

## Rollback

Revert the offending PR on `main` (new PR), or re-run the deploy workflow from a known-good
commit. GitHub Pages keeps the last successful deployment.

## PWA caching

The service worker precaches the app shell. After deploying, an installed app updates on the
next launch (`autoUpdate`). If a bad build is cached, bump the version and redeploy; do not
advise manual cache clearing first.

## Verification

- Open the Pages URL, check the console for errors.
- Install the PWA, reload offline, confirm the shell loads.
- Export a sample project and open its `index.html` locally.
