---
name: Accessibility WCAG
description: Apply WCAG 2.2 AA to interfaces and generated sites. Use when building UI, reviewing contrast, keyboard access, semantics, or forms.
---

# Accessibility (WCAG 2.2 AA)

Accessibility is a quality bar, not a feature. Target AA for both the editor and exported
sites.

## The four principles

- **Perceivable**: text alternatives, contrast, never colour alone, zoom to 200%.
- **Operable**: full keyboard access, no traps, visible focus, enough target size
  (24×24px minimum), no motion-only conveyors.
- **Understandable**: labels, consistent navigation, errors that explain and suggest.
- **Robust**: valid semantics, correct names/roles/values.

## Baseline checklist

- [ ] Semantic HTML first (`button`, `a`, `label`, headings in order, landmarks).
- [ ] Every interactive element reachable and usable by keyboard.
- [ ] Visible focus indicator (3:1 contrast, not `outline: none` without a replacement).
- [ ] Images: meaningful `alt`, decorative `alt=""`.
- [ ] Forms: programmatic labels, error text tied to fields, no placeholder-only labels.
- [ ] Text contrast 4.5:1; large text 3:1; UI components 3:1.
- [ ] Respect `prefers-reduced-motion`.
- [ ] Zoom 200% without loss; reflow at 320px width.
- [ ] No auto-playing media, no unexpected context changes.
- [ ] Dialogs: labelled, focus trapped while open, returned on close, Esc closes.
- [ ] Status messages announced (`aria-live`), not just coloured.

## Testing

1. Keyboard-only pass.
2. Screen reader spot check (NVDA/VoiceOver).
3. axe DevTools / Playwright axe scan.
4. Zoom + reduced motion.

## In this project

- Editor targets AA.
- Exported sites get semantic tags, alt-text prompts, heading-order hints.
- Automation lives in Playwright + axe.
