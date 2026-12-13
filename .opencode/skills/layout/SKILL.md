---
name: Layout
description: Compose page structure with spacing, alignment, grids and responsive rules. Use when arranging nodes, choosing a layout primitive, or fixing overflow and alignment.
---

# Layout

Structure first, decoration later. A layout is correct when the eye knows where to go
without colour or type doing the work.

## Principles

- **One job per container.** A stack stacks, a grid grids, a section groups. Don't fake a grid
  with margins.
- **Spacing is a system.** Use the token scale (4/8/12/16/24/32/48/64). Adjacent values should
  differ by at least one step to read as intentional.
- **Proximity beats borders.** Related items sit closer; unrelated groups get more space.
- **Content decides width.** Prefer `max-width` + fluid width over fixed widths. Text lines
  should land at 45–75 characters.
- **Alignment is a promise.** Pick one axis per group: left-aligned text, centered heroes, or
  a strict grid. Mixed alignment must be intentional.
- **Overflow is a bug.** Test long labels, small screens, and zoom before calling layout done.

## Checklist

- [ ] Every gap comes from the spacing scale.
- [ ] Mobile-first: the base layout works at 375px, overrides only add space or columns.
- [ ] No horizontal scroll at 320px, 768px, 1280px.
- [ ] Visual order matches DOM order.
- [ ] Grids use `minmax(0, 1fr)` so children can shrink.
- [ ] Repeated cards share one structure.

## In this project

- Breakpoints are editable presets (375/768/1280/1536) and cascade mobile-first.
- Layout properties are artist-facing: Display, Direction, Justify, Align, Gap.
- Overrides are per property, never full-copy designs.
