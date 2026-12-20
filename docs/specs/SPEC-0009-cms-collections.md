# SPEC-0009: CMS collections (M10)

- **Status**: implemented
- **Owner**: maintainer (agent-executed), user (direction)
- **Milestone**: M10 candidate from SPEC-0006/0008 closeout — implemented as a
  post-programme slice (2026-12-20, "keep going till done" directive).

## Problem

The builder could author fixed pages but not data-driven ones: a blog needed
every post hand-built. Professional static builders (and the Godot-adjacent
workflow this editor mirrors: data resources + scenes) separate *content*
(one table) from *presentation* (one template page).

## Decision (v1)

- **Data**: `ProjectFile.collections[]` — each collection has typed fields
  (`text|longtext|number|url|date|image`, optional `required`) and items
  with a single-segment `slug` and `fields` values limited to declared
  fields. Additive format-v1 optional; absent = byte-identical projects.
- **Template page**: a web page may carry `collectionTemplate.collectionId`.
  It is exported as one generated page per item at
  `<template slug>/<item slug>`; the template itself never appears in the
  site tree or sitemap. Slug collisions skip the item with a publish warning.
- **Binding**: a node prop `bind-field` (Advanced fold in the inspector,
  NodeRef picker fed by the template collection's fields) replaces the
  node's text content — or an image's `src`, or a link's `href` — with the
  item's value at export. Page `title`/`description` support `{{field}}`
  tokens. Bindings are structural props: they always read/write base props.
- **Editing**: project settings gain a Collections editor (collections,
  fields, items); page settings gain the template select.
- **Non-goals (v1)**: auto-generated listing pages/links, relations between
  collections, rich-text/Markdown fields, dates sorting/filtering, and
  canvas live-binding preview (the template shows authored placeholders).

## Evidence

`src/core/collections.test.ts` (expansion, binding, collision, parser
strictness, export + sitemap integration) and the Playwright golden flow
"collection template generates one exported page per item".
