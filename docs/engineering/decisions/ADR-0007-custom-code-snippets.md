# ADR-0007: Custom-code snippets are sanitized, never verbatim

- **Status**: Accepted
- **Date**: 2026-12-23

## Context

SPEC-0006 R22 wants reusable HTML/CSS snippet blocks, but the export is
deliberately styles-only today: the builder never ships author JavaScript.
Verbatim code would flip that posture, and a snippet pasted from the internet
is exactly where stored XSS enters a static site. R22 says the decision must be
made in a security ADR *before* any field exists.

## Decision

- **Snippets are sanitized, not verbatim.** The R22 "rendered verbatim" wording
  is narrowed: author HTML passes through an allowlist sanitizer
  (`src/core/snippets.ts`) and only the sanitized result reaches the canvas or
  the export. Script execution is not an accepted risk.
- **Allowlist by tag and attribute.** Safe phrasing/flow tags only (`p`, `br`,
  headings, lists, `a`, `strong`/`em`/`code`, tables, `blockquote`, `span`,
  `hr`, …). Attributes are limited to `href`, `title` and `class`. There is no
  `style` attribute, no `id` (no clobbering page anchors), no `src`, no `srcset`.
- **No script surfaces.** `script`, `style`, `iframe`, `object`, `embed`,
  `template`, `svg`, `math` and `noscript` elements are dropped *with their
  contents*. Event-handler attributes are impossible because attributes are
  allowlisted. `javascript:`/`data:` hrefs are dropped by the shared URL
  sanitizer; only `http(s)`, `mailto`, `tel`, fragments and relative URLs stay.
- **CSS is a declaration list on the wrapper.** The `snippet-css` prop is
  parsed as declarations and merged into the wrapper's style by
  `resolveStyle`; `url(`, `@import`, `expression(`, `javascript:` and
  `behavior`/`-moz-binding` are stripped. Selectors are not accepted, so a
  snippet cannot restyle the editor or the rest of the site.
- **Never executed in the edit canvas.** The canvas renders the same sanitized
  HTML, with no script execution and no network-loading attributes. Export and
  canvas share the sanitizer; only the surrounding serialization differs.
- **Escape hatch, labelled.** The element is `html-snippet`, category
  `Advanced`, with a warning tooltip. It is the documented exception to the
  no-hand-written-HTML rule.

## Threat model

Assets: the published site, its visitors, and the editor session.

- **Malicious pasted markup** (stored XSS): blocked by the tag/attribute
  allowlist and URL sanitization. Tests cover `<script>`, `onerror`, and
  `javascript:` hrefs.
- **Content exfiltration / tracking** (`<img src>`, CSS `url()`): blocked by
  dropping media tags and `url()` in CSS.
- **Editor compromise**: the canvas renders sanitized markup only; no script,
  iframe, or event handler can reach the editor DOM.
- **Defacement / layout abuse**: accepted. The author can still write ugly or
  misleading HTML/CSS; this is an escape hatch, not a trust boundary for the
  site owner's own content.
- **Supply-chain snippets**: the sanitizer is the boundary, so any change to
  its allowlist is a security-relevant review.

Out of scope for v1: page-level head/body-end fields (they cannot be sanitized
without breaking analytics/meta use cases) - if ever added they need a
separate ADR and an explicit Advanced confirmation.

## Consequences

- R22 ships in its safe form: one `html-snippet` element, per-node, not
  per-page head/body-end fields.
- The sanitizer is pure and shared, so canvas and export cannot drift.
- Some legitimate snippets are rejected (inline styles, images, ids). Authors
  use ordinary builder nodes for those.
- `<style>`/`<script>` text does not leak into the page as visible escaped text:
  their contents are skipped.
