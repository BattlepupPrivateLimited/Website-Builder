# CONVENTIONS

- **Status**: accepted
- **Owner**: maintainer
- **Update when**: a workflow or style rule changes.

## Version control

- Trunk-based: `main` is trunk; short-lived branches; PR only; squash merge; delete branches.
- Branch names: `feat/<slug>`, `fix/<slug>`, `docs/<slug>`, `chore/<slug>`, `ci/<slug>`,
  `refactor/<slug>`, `test/<slug>`.
- PR titles are Conventional Commits: `type(scope): summary`.
  Types: `feat`, `fix`, `docs`, `chore`, `ci`, `refactor`, `test`, `perf`.
- One logical change per PR. Small PRs review faster.
- Never force-push `main`. Rebase your own branch freely.

## Issues and milestones

- Issues describe a problem or a slice of work; PRs link them (`Closes #123`).
- Labels: `type/*`, `area/*`, `priority/*`, `status/*`.
- One milestone per roadmap phase, created on GitHub when the phase starts, with a
  tracking issue: a milestone with zero issues never auto-closes (M0 stayed open
  after its PRs merged for exactly this reason). As of 2026-12-14: M0-M3 closed
  (M3 merged #24), M4 (`milestone/5`) implemented per SPEC-0003, M5 (`milestone/6`) closed, M6 (`milestone/7`) implemented per SPEC-0005; M7 proposed in SPEC-0006 (milestone not yet created).
- Specs live in `docs/specs/SPEC-NNNN-*.md`; issues implement them.

## Code

- TypeScript strict; no `any` without a comment; no non-null assertions unless proven.
- Named exports; default exports only where a framework requires them.
- React components `PascalCase.tsx`; everything else `kebab-case.ts`.
- Core is pure: no DOM, React, storage or fetch.
- Property names use CSS names (`background-color`) so descriptors map directly.
- Prefer small functions and explicit types at module boundaries.
- Comments explain *why*, not *what*.

## Docs

- One home per fact; link instead of duplicating.
- Every doc: status, owner, update rules at the top.
- ADRs are immutable once accepted; specs move through their lifecycle.
- Paths and commands must be copy-pasteable.

## Agents

- Subagents in `.opencode/agents`, commands in `.opencode/commands`, project skills in
  `.opencode/skills`.
- Installed skill packages live in `.agents/skills` and are tracked by `skills-lock.json`.

## Definition of done

See `DEFINITION_OF_DONE.md`.
