# REQUIREMENTS

- **Status**: draft
- **Owner**: user (product)
- **Update when**: scope, priorities or acceptance criteria change.

Priority: **M** must (MVP), **S** should, **C** could.

## 1. Authoring model

| # | Requirement | Pri |
| --- | --- | --- |
| 1.1 | Pages are node trees with stable ids and parent/child structure. | M |
| 1.2 | Nodes expose typed properties with Godot-style hints and usage flags. | M |
| 1.3 | Broad HTML element coverage, organized by category. | M |
| 1.4 | Artist-friendly labels; raw HTML/CSS details stay behind Advanced. | M |
| 1.5 | Advanced per-node CSS escape hatch. | S |
| 1.6 | Insert, delete, duplicate, reorder, copy/paste, multi-select. | M |
| 1.7 | Hierarchy search and keyboard shortcuts. | S |
| 1.8 | Zoom/pan, rulers, guides, align/distribute. | C |

## 2. Responsive design

| # | Requirement | Pri |
| --- | --- | --- |
| 2.1 | Editable breakpoint presets: 375, 768, 1280, 1536. | M |
| 2.2 | All enabled breakpoints visible side by side, synced selection. | M |
| 2.3 | Base values + per-breakpoint overrides, cascading mobile-first. | M |
| 2.4 | Inspector shows inherited vs overridden values, counts and an overrides-only filter. | M |
| 2.5 | Canvas aspect-ratio previews: 16:9, 4:3, 1:1 + custom. | S |

## 3. Design system

| # | Requirement | Pri |
| --- | --- | --- |
| 3.1 | Full custom-property token editor (any token type). | M |
| 3.2 | Single theme for MVP; modes later. | M |
| 3.3 | Properties can reference tokens or raw values. | S |
| 3.4 | Reusable components: linked instances, property overrides, slots. | S |

## 4. Pages and project

| # | Requirement | Pri |
| --- | --- | --- |
| 4.1 | Multi-page projects; pages share tokens. | M |
| 4.2 | Flat slugs with optional nested paths. | M |
| 4.3 | Page metadata: title, description, slug. | M |
| 4.4 | Project folder access via File System Access API, ZIP fallback. | M |
| 4.5 | Layout: `project.json`, `pages/<slug>.json`, `assets/`. | M |
| 4.6 | Explicit save to folder + browser draft autosave + dirty indicator. | M |
| 4.7 | Asset import with original names and collision suffixes. | S |

## 5. Export

| # | Requirement | Pri |
| --- | --- | --- |
| 5.1 | Conventional static site: `index.html`, `<page>/index.html`, `assets/`, `styles.css`, `404.html`. | M |
| 5.2 | Shared CSS with token custom properties and min-width media queries. | M |
| 5.3 | No runtime JS unless a node requires it. | M |
| 5.4 | Metadata written into each page's `<head>`. | M |
| 5.5 | `sitemap.xml` and `robots.txt` on publish. | C |

## 6. Non-functional

| # | Requirement | Pri |
| --- | --- | --- |
| 6.1 | Editor meets WCAG 2.2 AA. | M |
| 6.2 | Exported output is semantic, with alt-text and heading-order guidance. | M |
| 6.3 | PWA: installable, offline app shell, user-prompted updates (never reload mid-edit). | M |
| 6.4 | Desktop-first editor; the PWA remains usable on tablets. | M |
| 6.5 | Unit + e2e + axe test coverage for core flows. | M |
| 6.6 | Deployable to GitHub Pages with a configurable base path. | M |
| 6.7 | No backend, no accounts, no telemetry. | M |

## Out of scope for MVP

Custom domains, in-app publishing, collaboration, AI generation, light/dark token modes,
component detach, image optimisation pipeline, i18n.
