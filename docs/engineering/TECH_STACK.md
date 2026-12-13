# TECH_STACK

- **Status**: accepted
- **Owner**: programmer
- **Update when**: a dependency or platform choice changes (record the why in an ADR).

## Runtime

| Area | Choice | Why |
| --- | --- | --- |
| Language | TypeScript (strict) | Types are the contract for the property system |
| UI | React 19 | Inspector/hierarchy are stateful component trees |
| Build | Vite 8 | Fast dev, static output, GitHub Pages friendly |
| PWA | vite-plugin-pwa 2 (Workbox) | Manifest + service worker without hand-rolling |
| Styling | Plain CSS with custom properties | Tokens are the product; no framework indirection |
| Project IO | File System Access API + ZIP fallback | Real folders where available |
| Hosting | GitHub Pages | Static, free, matches the PWA requirement |
| Package manager | npm | Present, lockfile committed |

## Tooling

| Area | Choice | Why |
| --- | --- | --- |
| Unit tests | Vitest | Native Vite integration |
| E2E | Playwright | Real browser flows, FSA where supported |
| A11y | axe-core (via Playwright) | Automated WCAG checks |
| Releases | release-please | Changelog + versions from Conventional Commits |
| CI | GitHub Actions | Same platform as hosting |
| Agents | OpenCode project agents + skills | Repo-local, reviewable |

## Deliberately absent

Backend, database, auth, analytics, CSS frameworks, state-management library (React state
until it hurts), animation library, i18n.

## Open questions

- Component/state store once the editor grows (record an ADR when decided).
- Zip implementation (library vs File System Access only) - decide in M4.
- Whether export needs any runtime JS at all in MVP.
