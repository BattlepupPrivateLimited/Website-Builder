---
name: Performance and SEO
description: Ship fast, crawlable pages with sensible metadata. Use when optimizing bundles, images, fonts, Core Web Vitals or page metadata.
---

# Performance and SEO

Fast pages rank better and feel better. Measure before optimizing.

## Performance

- **Budget**: keep the editor JS lean; exported pages ship only CSS (and JS when a node
  needs it).
- **Images**: correct dimensions, modern formats, lazy-load below the fold, descriptive
  `alt`, no oversized originals.
- **Fonts**: subset, `font-display: swap`, preload the one critical face, system fallback.
- **CSS**: shared stylesheet, no unused per-node bloat, media queries only for real
  overrides.
- **JS**: no runtime framework in exports; defer anything non-critical.
- **Rendering**: avoid layout thrash; stable sizes via width/height or aspect-ratio.
- **Caching**: content-hashed assets, long cache headers, service worker for the app shell.

## Core Web Vitals

- LCP < 2.5s, INP < 200ms, CLS < 0.1 (field targets).

## SEO checklist

- [ ] One `<h1>` per page, logical heading order.
- [ ] `<title>` (50–60 chars) and meta description (120–160 chars) per page.
- [ ] Canonical URL when the site has one.
- [ ] Open Graph / Twitter image optional but supported.
- [ ] Descriptive slugs, lowercase, hyphenated.
- [ ] Links have meaningful text (no "click here").
- [ ] `robots.txt` + `sitemap.xml` at publish time.
- [ ] 404 page.
- [ ] No index-blocking meta in production.

## In this project

- Page metadata: title, description, slug, optional social image.
- Export writes a conventional static site; SEO fields go into each page's `<head>`.
- The builder itself is a PWA: cache the shell, never cache project data implicitly.
