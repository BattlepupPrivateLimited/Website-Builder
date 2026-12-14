# SPEC-0004: M5 PWA and release

- **Status**: implemented
- **Owner**: programmer
- **Milestone**: M5 - PWA and release (GitHub milestone #6)
- **Issues**: #27 (license/README), #28 (install/update UX), #29 (budget/
  Lighthouse), #30 (verification/closeout) — milestone #6
- **Supersedes / superseded by**: —

## Summary

M5 makes the already-deployed editor a verified installable PWA and a clean
public release: an in-app install flow, an update prompt that never reloads
mid-edit, a recorded offline guarantee, a bundle budget, Lighthouse targets
with warn-only CI, screenshots and a product-facing README, and a proprietary
license notice. Shipped pieces (GitHub Pages deploy, service-worker precache)
are verified rather than rebuilt.

**Exit: installable PWA deployed from `main`, Lighthouse targets met.**

Decisions below were grilled with the user in two MCQ rounds (R1 Q1–Q9,
R2 Q1–Q10); every recommendation was accepted except R1 Q2, where the user
chose proprietary over MIT.

## Goals

- Offline shell and install flow finished (REQ 6.3): Toolbar Install button,
  update-ready toast, offline reload restores the IndexedDB draft (M4).
- GitHub Pages deployment verified on the live URL and recorded
  (REQ 6.6, `DEPLOYMENT.md`).
- Performance pass with numbers: bundle budget + Lighthouse desktop targets
  (ROADMAP M5 exit).
- License decision and public README (proprietary, product-facing).

## Non-goals

- Custom domain, Playwright e2e (KI-006 stays deferred), runtime caching of
  project/remote assets, offline conflict sync.
- Code-splitting unless the budget/Lighthouse run demands it.
- Version bump: the app stays on `0.x` until an explicit MVP declaration
  (R2 Q9); release-please keeps working as-is.
- Open-source licensing: proprietary / all rights reserved (R1 Q2).

## Requirements

1. (M) Scope: verify shipped PWA/Pages pieces; build only the gaps — install
   UX, update UX, perf budget/gate, license/README (R1 Q1).
2. (M) License: `LICENSE` — © 2026 Battlepup Private Limited, all rights
   reserved, no grant; `package.json` `"license": "UNLICENSED"`, keep
   `"private": true` (R1 Q2, R2 Q1).
3. (M) Lighthouse: desktop preset against the app — Performance ≥ 90,
   Accessibility ≥ 95, Best Practices ≥ 95, SEO ≥ 95, PWA installable.
   One-off recorded run vs the live Pages URL; CI runs LHCI with warn-level
   assertions and never blocks (R1 Q3, R2 Q6).
4. (M) Bundle budget: initial JS ≤ 130 kB gzip, CSS ≤ 8 kB gzip, measured by
   `scripts/check-bundle.mjs` (`npm run budget`); CI warn-only (R1 Q4,
   R2 Q7). Split/lazy-load only if over budget.
5. (M) Install UX: Toolbar **Install app** button, shown only when
   `beforeinstallprompt` fires; hidden when installed (`display-mode:
   standalone` / `appinstalled`); dismissal remembered in `localStorage`;
   no iOS-specific UI (desktop-first) (R1 Q5, R2 Q4).
6. (M) Update UX: `registerType: 'prompt'`; `useRegisterSW` drives a
   non-blocking toast — Reload applies the waiting worker, Dismiss hides it
   for the session; never auto-reload mid-edit. `offlineReady` is surfaced
   dismissibly (R1 Q6, R2 Q5).
7. (M) Offline guarantee: precached shell reloads offline under the
   `/Website-Builder/` subpath (NavigationRoute fallback to `index.html`)
   and the M4 IndexedDB draft restores; no runtime asset caching
   (R1 Q7).
8. (M) Release/Pages: fix the red release-please workflow (repo-admin
   setting — user action) and record live install/offline/console
   verification in `DEPLOYMENT.md`; no custom domain, no e2e (R1 Q8,
   R2 Q8).
9. (M) README: product-facing (pitch, live demo link, features,
   install/offline, license) with a short authorised-development section,
   plus 1–2 real editor screenshots (R2 Q2, R2 Q3).
10. (M) Tests: unit tests for install visibility/dismissal logic and the
    update toast; axe gate still green; `npm run build` passes (DoD).

## Interface

- PWA registration: `src/ui/PwaControls.tsx` (`usePwaInstall`,
  `InstallButton`, `UpdateToast`) over `virtual:pwa-register/react`;
  pure visibility/storage helpers in `src/ui/pwa.ts`.
- `vite.config.ts`: `registerType: 'prompt'` (was `autoUpdate`).
- Tooling: `scripts/check-bundle.mjs`, `lighthouserc.cjs`, `budget` /
  `lighthouse` npm scripts, warn-only CI steps in `.github/workflows/ci.yml`.
- Details in `DEPLOYMENT.md` (verification record) and `INTERFACES.md`.

## Acceptance criteria

- [x] Install button appears only when installable (verified live: button present
      in headless Chrome after `beforeinstallprompt`), hides when installed or
      dismissed (persisted, unit-tested), and triggers the native prompt.
- [x] A waiting service worker shows the update toast; Reload activates it,
      Dismiss hides it; nothing reloads automatically (unit-tested; built SW
      only waits for the SKIP_WAITING message).
- [x] Offline reload loads the editor from precache, verified live via CDP
      network emulation and locally; draft restore is the M4 IndexedDB path.
      Recorded in `DEPLOYMENT.md` (2026-12-14).
- [x] `npm run budget` reports gzip sizes within JS ≤ 130 kB / CSS ≤ 8 kB
      (113.5 / 3.9 kB at implementation); LHCI desktop run recorded vs the
      live URL (99/100/100/100) and locally (all 100) — see `DEPLOYMENT.md`.
- [x] `LICENSE` + `package.json` UNLICENSED; README product-facing with
      screenshots and live demo link; no “TBD”.
- [x] `npm run test` and `npm run build` pass; axe no serious/critical.
- [x] Docs updated: `TASKS.md`, `PROGRESS.md`, `ROADMAP.md`, `DEPLOYMENT.md`,
      specs index; PROGRESS “Blocked” license item cleared.

## Open questions

- Release-please repo-admin toggle ("Allow GitHub Actions to create and
  approve pull requests") — user action; tracked in the closeout ticket.
- Post-merge live verification of the new install/update UI (the live URL
  only serves it after the PR merges to `main`).

## Implementation notes

Grilled before coding: R1 = scope, license (proprietary chosen), Lighthouse
targets/enforcement, perf scope, install UX, update UX, offline scope,
release/Pages, process. R2 = license text/holder, README audience,
screenshots, install dismissal/iOS, `prompt` registration switch, LHCI
tooling, budget enforcement, verification method, versioning (stay `0.x`),
ticket split (4).

Tickets (milestone #6), in order:

1. License, README and screenshots.
2. Install button and update toast.
3. Bundle budget and Lighthouse config/CI.
4. Live verification and M5 docs closeout.

Sequencing: PWA controls + config switch → budget/LHCI tooling → license/
README/screenshots → build/test/budget/LHCI evidence → PR → merge → live
verification recorded → docs closeout.
