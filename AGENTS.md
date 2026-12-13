# AGENTS.md

Entry point for agents working on **Website Builder** - a visual website builder that treats a
page as a node tree and exposes HTML/CSS through artist-friendly, Godot-style properties.

## Start here

1. Read `docs/README.md` (index, one home per fact).
2. Read the docs for the area you touch - do not guess.
3. Plan before editing. Small, vertical changes.
4. Run checks: `npm run build` (type-check + build), tests once they exist.

## Commands

```bash
npm install        # dependencies
npm run dev        # dev server
npm run build      # tsc --noEmit && vite build
npm run preview    # preview production build
npm run icons      # regenerate PWA icons
```

## Rules

- Trunk-based: `main` is trunk; work on short-lived branches; PR only; squash merge.
- Conventional Commit titles (`feat:`, `fix:`, `docs:`, `chore:`, `ci:`, `refactor:`, `test:`).
- Never push directly to `main`.
- Keep the core model (`src/core`) pure and framework-free; UI stays in `src/ui`.
- Every property goes through the `PropertyDef` contract - no ad-hoc inspector fields.
- Update the owning doc when behaviour or decisions change.
- Accessibility target: WCAG 2.2 AA for the editor; guarded semantic output for exported sites.
- No secrets in the repo. See `SECURITY.md`.

## Agents

Subagents live in `.opencode/agents/`:

| Agent        | Scope                                                        |
| ------------ | ------------------------------------------------------------ |
| `designer`   | Read-only code; writes design specs and design docs           |
| `maintainer` | GitHub triage (`gh`), docs and metadata upkeep; no code       |
| `reviewer`   | Read-only review of standards and spec fit                     |
| `programmer` | Implements specs and tickets in code and tests               |

## Skills

`.agents/skills/` holds packages installed with `npx skills` (Matt Pocock's set, locked in
`skills-lock.json`). `.opencode/skills/` holds project-authored skills: layout,
visual-hierarchy, typography, color-theory, user-experience, accessibility-wcag,
performance-seo, art.

## Docs map

`docs/README.md` is the index. Key files: `product/VISION.md`, `product/REQUIREMENTS.md`,
`engineering/ARCHITECTURE.md`, `engineering/DATA_MODEL.md`, `design/DESIGN_SYSTEM.md`,
`process/CONVENTIONS.md`, `process/DEFINITION_OF_DONE.md`.
