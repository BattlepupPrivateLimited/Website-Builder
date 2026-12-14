# TROUBLESHOOTING

- **Status**: draft
- **Owner**: maintainer
- **Update when**: a new operational problem is solved.

## Assets 404 after deploying to GitHub Pages

The base path is wrong. The workflow sets `BASE_PATH=/<repo-name>/`; check
`vite.config.ts` reads it and that the repo name matches. Custom domains need `base: '/'`.

## The installed PWA shows an old build

Service-worker cache. `registerType: 'prompt'` (SPEC-0004): the new build waits — click
**Reload** in the "New version available" toast. If no toast appears, close all tabs and
reopen. If it persists, bump the app version and redeploy. Only then consider unregistering
the SW manually.

## `git push` rejected for workflow files

The credential lacks the `workflow` scope. Run `gh auth refresh -s workflow`, or push with a
credential that has it. (The current machine's git credentials already work.)

## "Open project folder" is missing

The browser doesn't support the File System Access API (Firefox/Safari). Use ZIP import/export.

## Folder permission lost after reload

Browsers require a new user gesture to re-grant handle permission. Reopen the project and
accept the prompt; the draft autosave covers the gap.

## Autosaved draft disappeared

Drafts are per-origin browser storage. Clearing site data, private mode, or a different port
loses them. Save to the project folder regularly.

## `npm run build` fails on types

The project uses strict TypeScript. Read the error; do not weaken `tsconfig`. Common causes:
missing return types on callbacks, unused locals, `verbatimModuleSyntax` (use
`import type`).

## npm audit reports vulnerabilities

Check whether they are dev-only (`npm audit --omit=dev`). Runtime dependencies are the ones
that block a release; dev-tool advisories get triaged, not blindly force-fixed.
