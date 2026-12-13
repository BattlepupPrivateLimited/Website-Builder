# Contributing

Thanks for helping. This repo is trunk-based and PR-driven.

## Setup

```bash
npm install
npm run dev
```

Node 22+. See `docs/engineering/ENVIRONMENT.md`.

## Workflow

1. Pick or open an issue. Specs live in `docs/specs/`.
2. Branch from `main`: `feat/...`, `fix/...`, `docs/...`, `chore/...`.
3. Make one logical change. Add tests with it.
4. Run `npm run build` (and tests once configured).
5. Open a PR with a Conventional Commit title (`feat(editor): add breakpoint badges`).
   Link the issue (`Closes #12`).
6. Address review, squash-merge, delete the branch.

Never push directly to `main`.

## Code expectations

- TypeScript strict; core stays pure and framework-free.
- Property behaviour goes through `PropertyDef`, not ad-hoc UI code.
- Follow `docs/design/DESIGN_SYSTEM.md` for editor UI.
- Accessibility: WCAG 2.2 AA.

See `docs/process/CONVENTIONS.md` and `docs/process/DEFINITION_OF_DONE.md`.

## Docs

Update the owning doc when behaviour or a decision changes. One home per fact; link instead
of duplicating. Significant decisions get an ADR (`docs/engineering/decisions/`).

## Releases

`release-please` derives versions and `docs/process/CHANGELOG.md` from PR titles. Do not edit
released changelog sections by hand.

## Security

Do not report vulnerabilities in public issues. See `SECURITY.md`.
