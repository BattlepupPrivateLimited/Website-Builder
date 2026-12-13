---
name: Typography
description: Choose typefaces, sizes, weights, line lengths and rhythm for readable interfaces and pages. Use when defining type styles, tokens, or fixing dense or awkward text.
---

# Typography

Type carries most of the interface. Get the rhythm right before choosing a fancy face.

## Principles

- **Two families at most** in the editor chrome; one family for user pages unless the user
  deliberately picks a pairing.
- **Body text**: 15–18px, line-height 1.4–1.6, measure 45–75 characters.
- **Headings**: tighter line-height (1.1–1.25), fewer characters per line.
- **Weights**: use 2–3 weights. Weight without a reason is noise.
- **Size scale**: a modular scale (e.g. 1.125–1.25 ratio), named as tokens, not ad-hoc pixels.
- **Alignment**: left for long text; center only for short hero copy.
- **Numerals**: tabular numbers in tables, the inspector and anything that changes.
- **No fake styles**: no faux bold or italic; pick a family that has the weight.
- **Truncate deliberately**: ellipsis for labels in panels, wrapping for content.

## Checklist

- [ ] Hierarchy works with the font at 100% and at 200% zoom.
- [ ] Long words and URLs wrap instead of overflowing.
- [ ] Contrast meets WCAG AA for normal text (4.5:1) and large text (3:1).
- [ ] Interactive labels are verbs or nouns, consistently cased.
- [ ] Fonts load with `font-display: swap` and a system fallback.

## In this project

- The exported site uses the project's typography tokens.
- The inspector uses a compact UI scale; values use tabular numerals.
- Heading order is exposed as a semantic hint, not just visual size.
