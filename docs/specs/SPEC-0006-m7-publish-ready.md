# SPEC-0006: M7 publish-ready sites + Godot workflow parity

- **Status**: implemented
- **Owner**: user (product decisions recorded below), maintainer (milestone)
- **Milestone**: M7 - Publish-ready sites (GitHub milestone #8)
- **Issues**: #70 (tracking, milestone #8)
- **Supersedes / superseded by**: extends SPEC-0003 (export) and SPEC-0005 (editor completeness)

## Summary

M6 shipped the editor (v1.3.0; 300 Vitest + 9 Playwright green at draft time), but a
professional user still cannot reliably *publish*: static `<a href>` values are
hand-typed strings that break on nesting depth and slug rename, there is no shared
page chrome, forms export without publish-ready attributes or validation warnings,
and site export is ZIP-only. The target user arrives from Godot's node system, so
this spec also closes the highest-value Godot-transfer gaps (container sizing
vocabulary, `mouse_filter`, signals discoverability, groups/unique names, style
presets, rich text). Everything format-facing is additive on project format v1
(optional fields and new props only; old files export byte-identically).

Evidence: five-agent audit 2026-12-18 (code audit, export review, designer UX
mapping, professional-parity research, maintainer GitHub audit). Key findings are
cited inline as file lines in the audit reports; the load-bearing ones:

- `href` defaults to `'#'` and is never slug-resolved at export
  (`src/elements/basic.ts:266-297`, `src/render/site.ts:277-299,378-382`); only
  `navigate` actions resolve `pageId` rename-safely.
- Anchor targets mostly cannot exist: only button/input/textarea/select declare an
  HTML `id` prop (`basic.ts:250,605,638,677`).
- No `layout`/`chrome` concept on `PageFile`; header/footer must be re-inserted per
  page and their hand-typed hrefs break across page depths (`src/core/types.ts:259-268`).
- `srcset` bypasses URL sanitisation and relativisation; `data:image/svg+xml` is
  allowed on any `src` (`src/core/urls.ts:20,27`, `src/render/site.ts:277-299`).
- Site export is ZIP-only; the project-folder writer prunes `pages/` and `assets/`,
  so it must never be reused for site export (`src/lib/project-fs.ts:144-186`).
- JS bundle is over budget: 137.8 kB gzip vs 130 kB (`npm run budget`, warn-only).

**Decisions recorded (owner-confirmed 2026-12-18):** first tranche is typed
link destinations (R1/R2/R3), then chrome/nav built on them; signals stay
presentation-only (Q1a - Connect mode, Connections dialog, badges; no
`NodeAction` model change); rich text is stored as **nested inline nodes**
(Q2b - owner chose this over the BBCode recommendation); deep component
exposing is approved but sequenced after links/signals (Q3b); Q4 defaults
adopted (groups editor-only in v1, `%` unique per page, editor-internal
addressing); Q5 adopted (per-element-type style presets beside tokens);
custom code remains ADR-gated before R22; collections deferred to an M8
candidate; focus basics only (no neighbour graph in M7); fractional anchors
confirmed non-goal. GitHub: milestone #8 "M7 - Publish-ready sites" created
with tracking issue #70; stray M4 milestone #5 closed.

## Goals

- A site built in the editor publishes correctly: every internal link, anchor,
  nav entry, form and asset resolves from any page depth, survives slug renames,
  and works from the generated folder or ZIP on any static host (incl. subpaths).
- Shared header/footer chrome is edited once and inherited by all pages, with
  per-page opt-out.
- Forms are publish-ready on static hosts (bring-your-own endpoint: Netlify Forms,
  Formspree, or any POST URL) with validation attributes and export warnings.
- Export-to-folder (`dist-site/`) beside the existing ZIP, with a safe managed-file
  cleanup policy.
- A Godot UI author finds their reflexes: Fill/Expand sizing, per-edge anchor
  offsets, click-through (`mouse_filter`), a Connections view for signals, groups
  and `%` unique names, style presets over tokens, and honest eye-toggle semantics.
- Format v1 untouched: all additions optional; older versions ignore them.

## Non-goals

- Hosted form submission, accounts, publishing service, or any backend
  (REQUIREMENTS out-of-scope stands; providers are bring-your-own endpoints).
- CMS/collections data-driven pages (research-ranked #1 professionally, but the
  largest format change; deferred to an M8 candidate after chrome+links prove out).
- Fractional (0-1 per-edge) anchors; raw per-node JS (custom code only via the
  gated ADR in R22); light/dark token modes (REQ 3.2); autoplay carousel.
- Component-instance *deep* overrides unless Open question Q3 is decided for them.

## Requirements

Publish track:

1. (M) **Typed link destinations.** `link`/`area` gain a consumed `href-page-id`
   string prop (page id, rename-safe - the `NodeAction.pageId` precedent,
   `src/core/types.ts:161-172`) plus an optional consumed `href-fragment` string.
   At export, a set `href-page-id` resolves via `pageHref` (depth- and
   root-alias-safe, `site.ts:378-382,577-607`) and wins over the legacy `href`
   string, which stays the external/asset fallback. Unknown page id -> warning +
   `'#'` fallback. Inspector gains a destination picker (new `PropertyHint` +
   `InspectorField` widget, or the actions-picker pattern if the hint extension
   is rejected): Page / Page+anchor / Anchor on this page / External URL /
   Email / Phone / Asset file. Preview fires page destinations through the
   existing preview-navigate path.
2. (M) **Anchor targets.** An HTML `id` string prop on all non-pseudo content defs
   (section, heading, paragraph, stack, grid, scroll-area, header, nav, main,
   footer, aside, article, image, lists, ...). Export warns when a fragment
   matches no emitted id on the target page. Duplicate HTML ids warn.
3. (S) **Link semantics.** `target` enum + auto `rel="noopener noreferrer"` when
   `_blank`; `download` boolean; Assets-panel Apply targets `href` as well as
   `src`; Inspector Url fields warn inline on unsafe schemes and scheme-less
   bare domains.
4. (M) **Shared page chrome.** Optional `ProjectFile.chrome?
   { headerId?, footerId? }` referencing component ids, and optional per-page
   `PageFile.chrome? { header?, footer? }` opt-outs (default inherit). Renderer
   and canvas compose chrome around page content; `<main>`-count warnings account
   for it. Phase 0 (no format change): "insert header/footer component on all
   pages" UI op, useful before/without the field. Unknown component id warns.
5. (S) **Navigation from pages.** Optional `navLabel?`/`navHidden?` on
   `PageEntry`; `aria-current="page"` emitted when a resolved link targets the
   current page (free with R1); `aria-label` prop on landmark defs
   (nav/header/footer/aside/section/search). Page order remains menu order.
6. (M) **Form publish-readiness.** Additive PropertyDefs only: input
   `pattern`/`autocomplete`/`minlength`/`maxlength`/`readonly`/`inputmode`/
   `list` + types `hidden`/`file`/`color`/`datetime-local`/`accept`/`multiple`;
   textarea/select/form analogues (`enctype`, `autocomplete`, `novalidate`,
   `target`); button `name`/`value`/`formaction`. Provider preset enum
   (`generic`/`netlify`/`formspree`): Netlify emits `data-netlify="true"`, a
   stable `name`, and an injected hidden `form-name` input; honeypot field
   optional. Label `for` gains a control picker (page controls with ids).
   Export warnings: dangling label `for`, duplicate ids, unlabeled controls,
   POST-to-static-page smell. Preview: editor canvas no longer force-readOnly /
   preventDefault on forms and plain links when no actions are involved.
7. (M) **Export to folder.** "Export site to folder" writes the `exportSite`
   file map into a separately picked folder's `dist-site/` via a new writer
   extracted from `writeProjectFolder` - never the bound project folder, never
   pruning `pages/`/`assets/`. Managed-output cleanup (previously exported
   `*.html`, `styles.css`, `runtime.js`, `robots.txt`, `sitemap.xml`,
   `assets/*`) only after explicit confirm. ZIP remains the fallback where the
   File System Access API is unavailable.
8. (S) **Head/SEO depth.** When a valid `baseUrl` exists: canonical link,
   `og:url`, `og:title`, `og:description`, `og:type`. Title fallback becomes
   trim-aware (`''` -> page name). Blocked favicon/social image emits no tag
   (never `href=""` or `"{base}/"`). Optional `settings.description` fallback.
   `404.html` gains `noindex` and drops the home description/og copy.
9. (M) **Export safety parity.** `srcset` candidates are scheme-sanitised and
   asset-relativised (whitespace-token split, never naive comma split);
   `data:` media URLs allowed only on image-bearing tags and never `svg+xml`
   except the favicon path; runtime `navigate` URLs go through the same
   relativise-or-sanitise logic as attributes and warn when dropped; a parity
   test enumerates every Url-hinted attr def against the sanitised set.
   Export warnings additionally cover heading order (no/skipped/multiple h1),
   `<main>` count, and unlabeled controls (warnings never block export).
10. (M) **Functional carousel.** Exported runtime gains per-carousel index state:
    prev/next with wrap-or-clamp, dot/indicator sync, keyboard support,
    `aria-live`, `prefers-reduced-motion`; Preview parity. Zero-JS guarantee
    preserved for carousel-free sites. Autoplay out of scope.
11. (M) **Bundle budget.** JS gzip back under the 130 kB budget before feature
    work grows it (code-split the `src/ui/App.tsx` orchestration; the
    `npm run budget:strict` gate must pass for M7 slices).

Godot-parity track:

12. (M) **Honest eye toggle.** Hierarchy eye tooltip/sr-label reads "Hide in
    editor (still exports)"; the row also reflects per-breakpoint `display:none`
    state. No decision needed (label/copy only).
13. (M) **Pointer events (`mouse_filter`).** Universal enum prop
    (`css: pointer-events`): Responds to clicks (`auto`) / Clicks pass through
    (`none`). Editor shows dashed outline + "click-through" chip; selection stays
    available via hierarchy. Children can opt back in (CSS semantics).
14. (S) **Container sizing vocabulary.** Universal `min-width`/`max-width`/
    `max-height` beside existing min-height; Flex Item group gains derived
    **Fill / Expand / Shrink-wraps** preset chips that write ordinary flex props
    in one undo step (Godot words for `arrange.ts:expandPatch` behaviour).
15. (S) **Anchor per-edge offsets.** `offset-left/right/top/bottom` CssLength
    props shown when `anchor != none` (pinned edges only; stretch shows all
    four), plus a 3x3 Anchor grid in Position & order reusing `ArrangeControls`.
    Fractional anchors are a non-goal.
16. (S) **Signals presentation** *(gated by Q1)*. Connect mode (right-click ->
    Connect..., crosshair, Esc cancels), hierarchy connection badges (glyph +
    sr text), a page-wide Connections dialog, and Godot vocabulary hints on
    triggers ("click (pressed)", "load (page ready)").
17. (S) **Groups + `%` unique names** *(gated by Q4)*. Editor-scoped groups
    (chips on the node header, hierarchy search/select-by-group) and a Unique
    name flag with page-wide uniqueness validation and disambiguated pickers.
18. (S) **Style presets** *(gated by Q5)*. Named per-element-type Appearance +
    state bundles stored beside tokens; apply writes ordinary props (TokenRefs
    stay token-bound), with Unlink and "Update preset from node".
19. (C) **Rich text as nested inline nodes** *(owner decision Q2b)*. Inline
    formatting is stored as nested phrasing nodes (Strong/Em/Link/Span/Code
    children) under text containers; a canvas selection toolbar wraps/unwraps
    runs into those nodes. This slice must first define and test mixed-content
    semantics (parent `text` prop plus children) so runs render once, in
    order, in canvas, Preview and export.
20. (S) **Focus order basics.** Advanced-folded Focus & order group for
    focusable types: focusable enum (`tabindex=-1` opt-out) and tab-order
    number with inline WCAG warning for positive values. Neighbour-graph wiring
    only if the owner promotes it (see Open questions).
21. (C) **Deep component exposing** *(gated by Q3)*. Expose any internal-node
    field to instances (stored by definition node id path) + per-instance
    "allow added children" toggle; overrides reconcile with warnings on
    rename/reparent inside subscenes.
22. (C) **Custom code snippets** *(ADR-gated)*. Optional per-page head/body-end
    code fields rendered verbatim at export, behind an explicit Advanced
    warning; never executed in the edit canvas. Requires its own security ADR
    *before* any field exists - nothing in M7.0-M7.10 depends on it.
    *Shipped as ADR-0007:* snippets are sanitized (allowlisted HTML, no
    scripts/handlers/unsafe URLs, CSS declaration list only), not verbatim;
    page-level head/body-end fields remain out of scope.

## Interface

- `src/core/types.ts`: consumed props `href-page-id`/`href-fragment` on
  link/area defs; new `PropertyHint` value(s) for the destination picker (name
  TBD in M7.0 - the actions page-picker in `src/ui/Inspector.tsx:678-712` is the
  fallback pattern); universal `pointer-events`, `min-width`/`max-width`/
  `max-height`, per-edge offset props; `id` attr prop per R2. `NodeAction`
  unchanged unless Q1(b) is chosen.
- `docs/engineering/DATA_MODEL.md` (owning doc): `ProjectFile.chrome?`,
  `PageFile.chrome?`, `PageEntry.navLabel?/navHidden?`,
  `ProjectSettings.description?`, page snippet fields if R22 is ADR-approved.
  Parsers learn new top-level fields via the `assets?` optional pattern
  (`src/core/serialize.ts:387-416`); unknown fields on older builds are dropped
  (existing rule). No version bump: every addition is optional with today's
  behaviour as the omitted-value default.
- `src/render/site.ts`: `RenderContext` gains `slugByPageId`; `rewriteAssetAttr`
  handles consumed link destination + `srcset` + `data:` gating by tag;
  `collectRuntimeEntries` relativises navigate URLs and warns; pre-publish
  warning pass (ids/labels/headings/main) feeds the existing
  `SiteExport.warnings` channel.
- `src/lib/project-fs.ts`: extract `writeFileTree(handle, files,
  { prunePrefixes })`; project saves keep `['pages','assets']` pruning, site
  export uses its own picker folder + managed-output list (R7 hazard).
- `src/render/runtime.ts`: carousel entries beside action entries; still emitted
  only when a page needs them.
- Inspector/hierarchy surfaces per DESIGN_SYSTEM.md tokens (flat dark, 2px
  radius, 24px targets, status never by colour alone, keyboard equivalents).

## Acceptance criteria

- [ ] Export test: link to a sibling page from a depth-2 page, to home, and from
      the root alias all resolve depth-correctly; renaming the target slug does
      not change the exported href; deleted page id warns and falls back.
- [ ] Anchor export test: `#fragment` to a section with `id` resolves; missing
      target warns; duplicate ids warn.
- [ ] Netlify-preset form export contains `data-netlify`, `name`, hidden
      `form-name`; generic form keeps `action`/`method`; warnings cover dangling
      label, unnamed/unlabeled controls, POST-to-static.
- [ ] Chrome test: header/footer component renders on all pages, per-page opt-out
      suppresses it, canvas shows it around editable content, unknown id warns.
- [ ] Folder export writes `dist-site/` without touching the bound project
      folder's `pages/`/`assets/`; stale managed outputs cleaned only on confirm.
- [ ] Zero-JS preserved: action-free, carousel-free exports emit no `runtime.js`;
      carousel export wires prev/next/dots with keyboard + reduced-motion.
- [ ] `srcset` with a `javascript:` candidate drops that candidate + warns;
      `data:image/svg+xml` on `<embed>` is blocked; favicon SVG still works.
- [ ] Head test: canonical/og emitted with baseUrl; empty title falls back to
      page name; blocked favicon emits no tag; 404 has `noindex`.
- [ ] Godot-parity slices each ship with keyboard path + axe-clean fields;
      eye-toggle copy and pointer-events chip visible in hierarchy/canvas.
- [ ] `npm run budget:strict` passes; 300+ Vitest and Playwright golden flows
      green, including new M7 flows (link picker, chrome, folder export, forms).

## Open questions (decided 2026-12-18 - see Decisions recorded under Summary; kept for rationale)

- **Q1 Signals scope.** (a) Presentation only: Connect mode, Connections dialog,
  badges, vocabulary hints; model unchanged. (b) Extend `NodeAction` now
  (multi-target, conditions, submit form-data). *Recommendation: (a)* -
  discoverability is the first pain; (b) touches core types, serializer,
  runtime and export at once. Gates R16.
- **Q2 Rich-text storage.** (a) BBCode-lite string parsed at render/export.
  (b) Nested inline nodes with a selection toolbar. *Recommendation: (a)* -
  matches the Godot reflex ("type `[b]`"), confines risk to one parser; (b) needs
  a mixed-content model change. Gates R19.
- **Q3 Inheritance depth.** (a) Stay root-only exposing (SPEC-0005 Req 31).
  (b) Deep exposing by id-path + editable-children toggle. *Recommendation: (b)
  but sequenced after Q1/Q2* - it is the largest remaining transfer gap and
  id-path storage is a format commitment that must be explicit. Gates R21.
- **Q4 Groups/`%` semantics.** Recommended defaults: groups editor-only (not
  exported) in v1; `%` unique per page in v1 (instance-owner scoping deferred
  until Q3); `%` names editor-internal addressing (no HTML ids published) until
  scoping settles. Gates R17.
- **Q5 Style presets.** Recommended: per-element-type presets ("Button -
  Primary") stored beside tokens, exported as generated classes only where
  used, applied as plain prop writes. Gates R18.
- **Custom code (R22).** Security ADR go/no-go: page-level verbatim snippets
  change the styles-only export posture; preview must never execute them.
- **Collections.** Confirm deferral to M8 (format-additive `collections[]` +
  `FieldRef` value type) rather than pulling into M7.
- **Focus neighbours.** Promote the Godot neighbour graph into M7, or ship
  DOM-order + tabindex basics (R20) only? *Recommendation: basics only.*
- **Fractional anchors.** Confirm non-goal (R15 per-edge offsets suffice).
- **GitHub housekeeping.** Create milestone "M7 - Publish-ready sites" (#8)
  with a tracking issue from this spec; close stray M4 milestone #5 (open,
  zero issues - the documented trap). Needs owner go-ahead.

## Implementation notes

Sequencing (small vertical slices, each PR closes its issue; maintainer ticket
titles in Conventional style):

| Step | Slice | Depends on |
| --- | --- | --- |
| M7.0 | This spec accepted + ADRs (link destination shape; custom-code go/no-go) + GitHub milestone/tracking issue | Q1-Q5 |
| M7.1 | Export-safety parity (R9) + head fixes (R8) + form prop additions (R6 props) - no UI decisions needed, can land first | M7.0 |
| M7.2 | Bundle split to strict budget (R11) | - (parallel) |
| M7.3 | Typed link destinations core + picker (R1, R2, R3) | M7.0 |
| M7.4 | Export-to-folder writer + Toolbar action (R7) | M7.0 |
| M7.5 | Shared chrome + nav fields + aria-current/label (R4, R5) | M7.3 |
| M7.6 | Carousel runtime + preset rewiring (R10) | M7.0 |
| M7.7 | Form provider presets + warnings + Preview testability (R6 rest) | M7.1 |
| M7.8 | Godot quick wins: eye copy (R12), pointer-events (R13), sizing chips + min/max (R14), anchor edges/grid (R15) | M7.0 |
| M7.9 | Signals presentation (R16) / groups+% (R17) / style presets (R18) / focus basics (R20) | Q1, Q4, Q5 |
| M7.10 | Rich text (R19) / deep exposing (R21) | Q2, Q3 |
| M7.11 | Custom-code snippets (R22) | security ADR |
| M7.12 | Playwright golden flows for M7 paths + docs closeout (PROGRESS/TASKS/ROADMAP/KNOWN_ISSUES) | all |

Risks called out by the audit: the project-folder prune hazard (R7 must use a
separate picker folder), root-alias depth copying for hand-written hrefs (R1
fixes at resolution time), submit-action `preventDefault` eating form data
(SPEC-0005 open question - forms with submit actions must not silently lose
submission; resolve in M7.7), and component expansion duplicating HTML ids
(warning in R9 pre-pass).
