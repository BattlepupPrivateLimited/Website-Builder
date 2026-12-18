# SPEC-0008: Radial container, animation clips & timeline

- **Status**: accepted (owner directive 2026-12-18: proceed autonomously on
  industry practice; no further confirmation rounds for this spec)
- **Owner**: maintainer (agent-executed), user (direction)
- **Milestone**: M9 - Motion & radial layout (GitHub milestone #10)
- **Issues**: #78 (tracking, milestone #10)
- **Supersedes / superseded by**: extends SPEC-0005 (node actions, `Animate`
  usage flag reserved for a timeline) and SPEC-0006 (export runtime)

## Summary

Two owner-requested capabilities designed from primary sources (MDN CSS
Animations / Web Animations API; Godot 4 `AnimationPlayer` documentation):

1. **Radial container** — a layout container that arranges children around a
   centre point (menus, dials, badges, hero orbits). Web-native mechanism:
   children absolutely positioned by angle around the container centre
   (CSS trig `calc()` with `sin()`/`cos()`, or equivalently computed
   `rotate/translate` transforms — both renderers share the computation in
   core so canvas and export agree pixel-for-pixel).
2. **Animation clips + timeline editor** — the Godot `AnimationPlayer`
   analogue for pages: named clips in a per-page library, tracks binding a
   node property to keyframes over time, autoplay/loop, and a timeline
   editor (transport, scrub, keyframe diamonds) docked in the bottom drawer.
   Export is CSS-first (`@keyframes` + `animation` on the node class, zero
   JS for autoplay/loop clips), with `prefers-reduced-motion` respected;
   trigger-based playback reuses the existing actions runtime later.

Everything is additive on format v1: clips are an optional `PageFile`
field, radial is new container props. Pages without animations export
byte-identically and ship no animation CSS.

## Goals

- A Godot author finds the reflexes: select node → open Animation tab →
  press play/scrub → set keys on a track → loop/autoplay. `seek`, speed
  scale and loop mirror `AnimationPlayer` (`play`, `seek(seconds)`,
  `speed_scale`, `autoplay`).
- Radial layouts build like any other container: drop children in, tune
  radius/start angle/sweep/orientation in the inspector, resize either
  surface and children follow — at every breakpoint.
- Motion respects the platform: animations composite on transform/opacity
  where possible, disable under `prefers-reduced-motion`, and never force
  JS onto animation-free sites (the SPEC-0005 zero-JS guarantee stands).

## Non-goals

- Method/audio tracks, blend trees, animation queues/next-chaining
  (`AnimationPlayer` has them; they wait for a demonstrated need).
- Physics/springs, scroll-driven timelines, view transitions.
- Keyframing non-CSS state (content, href) or pseudo-element properties in
  v1; keyframing layout-thrashing properties is allowed but the editor
  warns (performance guidance, not a block).

## Requirements

Radial container:

1. (M) **Radial container def.** New `radial` container element (div,
   category Layout) with container props: `radial-radius` (CssLength,
   default `120px`), `radial-start-angle` (degrees, default `-90` = top),
   `radial-sweep` (degrees, default `360`; `<360` distributes across the arc
   endpoints-inclusive, `360` wraps without duplicating the seam child),
   `radial-orientation` enum (`upright` counter-rotated so children stay
   readable / `tangent` rotated along the ring). Children are absolutely
   centred on the container (`left/top: 50%` + translate −50%,−50%
   composition) and placed at `angle = start + i × step` for sibling index
   `i` (step = sweep/max(1,n−1) for sweep<360, sweep/n for 360).
2. (M) **Shared computation.** One pure core helper computes a child's
   radial placement (`{left, top}` via CSS `calc()` trig in export, and the
   equivalent numeric transform in canvas — or the same `calc()` strings in
   both, preferred so there is exactly one code path). Canvas (`NodeView`)
   and export (`buildStylesheet`) both consume it with parent context;
   per-breakpoint levels apply (radius/angles are ordinary overridable
   props). Existing child transforms compose (radial rotation prepended,
   child's own transform preserved after). Single-child and zero-child
   containers are well-defined (centre / nothing).
3. (S) **Editor affordances.** Inspector Layout group for radial (radius
   slider+field, angle fields with degree hints, orientation enum); canvas
   drag on a child moves it along the ring (angle follows pointer, radius
   follows distance — writes the child's index implicitly by reordering?
   No: v1 keeps order-driven placement; dragging a child reorders it among
   siblings so the ring follows the hand). Arrange menu gains "Arrange as
   radial" for a selection's parent.

Animations:

4. (M) **Clip model (additive).** Optional `animations?: AnimationClip[]` on
   `PageFile`: `AnimationClip { id, name, duration (seconds >0), loop:
   boolean, autoplay: boolean, tracks: AnimationTrack[] }`;
   `AnimationTrack { id, nodeId, property (a CSS-mapped PropertyDef name),
   keys: { at (seconds, 0..duration), value: PropertyValue, easing }[] }`.
   Easing enum `linear|ease|ease-in|ease-out|ease-in-out` applies to the
   segment starting at that key (CSS `animation-timing-function` values).
   Parser learns the field (canonical serializer carries it only once the
   parser does); unknown node ids / properties validate to export warnings,
   never hard failures. TokenRef key values are allowed (resolved at
   sample/export time like props).
5. (M) **Sampling core.** Pure `sampleClip(clip, node, timeSeconds, resolveBase)`
   in `src/core/animations.ts`: for each track, interpolate between
   surrounding keys (numeric/length interpolation where units match;
   colour interpolation in sRGB; discrete step for non-interpolable values,
   Godot `UPDATE_DISCRETE` analogue), clamp outside key ranges to edge
   keys, apply segment easing. Unit-tested without a DOM.
6. (M) **Timeline editor (drawer tab).** Third bottom-drawer tab
   **Animation** (Godot bottom-panel grammar): clip list (create/rename/
   duplicate/delete, duration field, loop + autoplay toggles), transport
   (play/pause/stop, scrub slider, time readout `0.42s / 2.00s`, speed
   select 0.25–2×), track lanes (one per node+property: node name, property
   label, keyframe diamonds at their times; click diamond selects, drag
   moves time, Delete removes, **Set key at playhead** captures the node's
   current effective value — explicit capture, no spooky auto-capture).
   Scrubbing drives the canvas via the existing style-override channel;
   playing uses `requestAnimationFrame` at the chosen speed. Keyboard:
   Space play/pause when the tab is focused, ←/→ seek ±0.1s (Shift ±1s),
   Delete removes selected key. Reduced-motion playback in the editor is
   the author's explicit transport action only (no autoplay in canvas).
7. (M) **CSS export.** For each clip, per affected node class, emit one
   `@keyframes wb-<clipId>-<nodeClass>` merging that node's tracks
   (percentage stops from `at/duration`, segment easing as
   `animation-timing-function` on the stop), and `animation: <name>
   <duration>s <timing> <iterations>` on the class when `autoplay`.
   `@media (prefers-reduced-motion: reduce) { <class> { animation: none } }`
   for every animated class. Non-autoplay clips still emit their keyframes
   (available to trigger playback in R8) but no `animation` binding, so
   they cost nothing at runtime. Animated sites remain zero-JS unless they
   also use actions/triggers.
8. (S) **Trigger playback.** Node action kind `play-animation` (target =
   clip id on the same page) added to the existing interactions system:
   export runtime plays via WAAPI (`element.animate(keyframes, timing)` —
   the MDN-standard counterpart of CSS, with pause/seek via the returned
   `Animation` object). Preview parity through the same perform path.
   Ships after R6/R7 prove out; spec'd now so the model reserves the kind.
9. (S) **Inspector integration.** The reserved `PropertyUsage.Animate`
   flag: properties usable as tracks show a small "key" affordance in the
   inspector when the Animation tab exists for the page (clicking arms the
   corresponding track / focuses the timeline). Advanced-folded initially
   to control noise.

Performance & polish principles (apply to all M8 slices, owned here):

10. (M) **Budget discipline.** No slice may push JS gzip over the 130 kB
    budget (currently over — M7 R11 recovery is a prerequisite ticket);
    timeline/drawer code lazy-mounts with its tab; sampling runs only while
    scrubbing/playing. Lighthouse CI stays warn-only ≥90 perf / ≥95 a11y.
11. (M) **Final polish pass (last).** Once M7/M8 features land: a dedicated
    styling pass over editor chrome (type rhythm, spacing, micro-states,
    focus rings, empty states) within the flat design system rules, plus a
    README/hero refresh. Deliberately last so polish lands on final shapes.

## Interface

- `src/core/types.ts`: `AnimationClip`, `AnimationTrack`, `AnimationKey`,
  `PageFile.animations?`; radial props are ordinary PropertyDefs on the new
  def. `NodeAction.kind` gains `'play-animation'` only with R8.
- `src/core/animations.ts` (new): clip/track validation helpers,
  `sampleClip`, easing functions, keyframe-CSS builders shared by canvas
  preview and export (`clipKeyframesCss`).
- `src/core/serialize.ts`: parse `animations` (canonical round-trip);
  `src/elements/basic.ts` + `shared.ts`: `radial` def + radial container
  props; layout groups learn the radial context like flex/grid.
- `src/render/style.ts` / `site.ts`: parent-aware radial placement;
  `@keyframes` emission in `buildStylesheet`; reduced-motion blocks.
- `src/ui/AnimationPanel.tsx` (new, drawer tab): timeline editor;
  `Viewport` gains scrub/play override plumbing via existing
  `styleOverrides`; `NodeView` applies radial placement + sampled styles.
- `src/render/runtime.ts`: `play-animation` entries use WAAPI (R8 slice).

## Acceptance criteria

- [ ] Radial: 5 children at radius 120, sweep 360 render on a ring in canvas
      and exported CSS identically (shared helper unit tests incl. sweep<360
      endpoints, single child, upright vs tangent); changing radius at a
      breakpoint overrides only that breakpoint; child reorder re-deals ring
      positions; a child's own rotate/scale transform still applies.
- [ ] Animations model round-trips through serialize/parse; unknown node or
      non-CSS property in a track warns at export, never throws.
- [ ] Sampling unit tests: linear/eased interpolation, edge clamping,
      discrete step for non-numeric values, colour midpoint, TokenRef
      resolution, loop wrap in the editor driver.
- [ ] Timeline UX test: create clip → add track from inspector → set key at
      playhead → scrub moves the canvas node → play loops; keyboard seek and
      delete-key work; axe-clean (labels on transport and diamonds are
      buttons with text names, times exposed as text not colour alone).
- [ ] Export: autoplay clip emits merged `@keyframes` + `animation` binding
      and reduced-motion override, zero JS when no actions exist;
      non-autoplay clip emits keyframes only; animation-free pages byte-
      identical to before.
- [ ] Budget: strict budget check passes after the M7 R11 recovery ticket;
      310+ Vitest + Playwright green including new radial/animation flows.

## Open questions (agent-decided per owner directive; revisit only on evidence)

- Storage seconds vs normalised %: **seconds** (`at` + clip `duration`),
  matching Godot `seek(seconds)` and CSS after conversion; % is derived at
  export.
- Keyframe value capture: **explicit Set-key button** (Godot auto-capture
  is powerful but spooky for web authors; explicit wins on predictability).
- Radial placement math: **one shared `calc()` trig path** for canvas and
  export (no divergent JS geometry), fallback transform composition for
  counter-rotation.

## Implementation notes

| Step | Slice | Depends on |
| --- | --- | --- |
| A1 | Bundle-budget recovery (M7 R11): code-split App orchestration to strict budget | — (prerequisite) |
| A2 | Radial def + props + shared placement helper + canvas/export rendering + arrange-as-radial | — (parallel-safe) |
| A3 | Animation model + parser + sampling core + tests | — (parallel-safe) |
| A4 | Timeline editor UI (drawer tab) + scrub/preview driver | A3, SPEC-0007 S1 drawer |
| A5 | CSS export (`@keyframes`, bindings, reduced motion) | A3 |
| A6 | `play-animation` action kind + WAAPI runtime + Preview parity | A5 |
| A7 | Inspector Animate affordances | A4 |
| A8 | Final polish pass (chrome styling, README/hero) | M7 + M8 feature-complete |

Sequencing note: A2/A3 are pure-core and land early in small PRs; A4 waits
for the SPEC-0007 bottom drawer (its tab host). Risks: radial parent-aware
styling touches both renderers (keep the helper pure and unit-tested);
timeline dragging must remain 60fps by sampling into style overrides only
(transform/opacity first-class, layout props warned).
