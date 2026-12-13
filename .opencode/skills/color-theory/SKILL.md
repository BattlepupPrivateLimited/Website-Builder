---
name: Color Theory
description: Build accessible palettes, semantic colour roles and contrast-safe combinations. Use when defining tokens, theming, or evaluating a colour choice.
---

# Color Theory

Colour is a role system, not a swatch collection. Name colours by job, not hue.

## Structure

- **Neutrals** (5–9 steps) do most of the work: surfaces, borders, text.
- **One brand accent** for primary actions and focus.
- **Semantic colours**: success, warning, danger, info. Never reuse the accent for danger.
- **Roles**: `bg`, `surface`, `surface-raised`, `border`, `text`, `text-muted`, `accent`,
  `accent-contrast`, `focus-ring`, `danger`.
- **Tokens reference roles**, so light/dark modes swap values without touching components.

## Rules

- Text contrast: 4.5:1 normal, 3:1 large (≥24px or ≥18.66px bold).
- Non-text UI (borders, icons, focus rings): 3:1 against adjacent colours.
- Never encode meaning with colour alone; pair with icon, label or shape.
- Desaturate large surfaces; saturate small highlights.
- Check against simulated colour-vision deficiencies (deuteranopia, protanopia, tritanopia).
- Dark themes are not inverted light themes: use lower-saturation accents and layered
  surfaces, and avoid pure black/white.

## Checklist

- [ ] Every text/background pair measured, not eyeballed.
- [ ] Focus visible on every interactive element.
- [ ] Disabled states distinguishable but still readable.
- [ ] Palette works in grayscale.
- [ ] Semantic colours are consistent across the app.

## In this project

- Editor theme tokens live in `src/styles/global.css`.
- Project design tokens are exported as CSS custom properties.
- Token values can be colour, length, shadow or any custom property.
