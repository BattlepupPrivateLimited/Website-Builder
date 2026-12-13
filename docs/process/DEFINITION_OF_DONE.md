# DEFINITION_OF_DONE

- **Status**: accepted
- **Owner**: reviewer
- **Update when**: quality expectations change.

A task is done only when all of these hold.

## The change

- [ ] Acceptance criteria in the issue/spec are met.
- [ ] Behaviour is covered by tests (unit for core, e2e for flows).
- [ ] `npm run build` passes (type-check + build).
- [ ] No new console errors or warnings in the browser.
- [ ] Keyboard path works; axe shows no serious/critical violations for UI changes.
- [ ] Editor UI changes respect `DESIGN_SYSTEM.md`.
- [ ] No secrets, no generated files committed.

## The record

- [ ] Docs updated at their home (architecture, data model, design, glossary, ...).
- [ ] ADR added/updated if a decision changed.
- [ ] `PROGRESS.md` / `KNOWN_ISSUES.md` reflect reality.
- [ ] Issue linked and closed by the PR.
- [ ] Conventional PR title; PR body has summary + evidence + merge danger.

## The review

- [ ] Reviewed for standards and spec fit (self-review or `reviewer` subagent).
- [ ] No unresolved blockers.
- [ ] Squash-merged; branch deleted.

## Not done

- "Works on my machine" without evidence.
- Code without tests where tests are possible.
- A decision buried in a PR comment instead of an ADR.
