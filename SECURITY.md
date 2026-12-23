# Security Policy

## Reporting a vulnerability

Do not open a public issue. Contact the maintainers privately via GitHub Security Advisories
("Report a vulnerability" on the repository Security tab) or the repository owner's email on
GitHub. Include steps to reproduce, impact and affected version. Expect an acknowledgement
within a reasonable time and coordinated disclosure.

## Threat model

Website Builder is a local-first static PWA with **no backend, accounts or telemetry**.

Assets and risks:

- **User project files** are untrusted input once shared. Parse defensively; escape all text and
  attributes in export (`escapeHtml` / `escapeAttr`).
- **File System Access** grants writes only inside the user-chosen folder. Never request broader
  access, never write outside it, always act on a user gesture.
- **Exported HTML** is static by design. Do not execute project-provided scripts; the raw CSS
  escape hatch is styles-only.
- **HTML snippets** (`html-snippet`, ADR-0007) are untrusted input even from the author:
  `src/core/snippets.ts` rebuilds markup from a tag/attribute allowlist, drops script-like
  elements with their contents, strips event handlers, rejects unsafe URL schemes and CSS
  resource loads, and both canvas and export render only its output. Any allowlist change is
  security-relevant.
- **Service worker** caches the app shell, not project data.
- **Dependencies** are supply-chain surface. Lockfile committed; review new packages; run
  `npm audit --omit=dev` before releases.

## Secrets

None are required. Never commit tokens, keys or `.env` files. If a secret leaks, rotate it and
report it.

## Repository visibility

Check the repository's current visibility before putting anything sensitive in issues,
actions or docs. Secrets belong in GitHub Actions secrets, never in workflow files.
