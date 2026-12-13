# VISION

> A website builder for visual designers: the structural power of a node tree, the clarity of
> a Godot-style inspector, and none of the programmer ceremony.

- **Status**: draft
- **Owner**: user (product)
- **Update when**: the audience, promise or principles change.

## Who it's for

Visual designers and artists who think in layout, hierarchy and composition - people who know
what a page should look like but don't want to write HTML or CSS to get there. Developers are
welcome, but the interface is designed for the visual mind.

## The promise

Design a multi-page site as a tree of elements. Every element exposes friendly properties
("Corner Radius", "Background", "Gap") backed by real HTML/CSS. Where the web is programmer-y,
the builder offers an artist's control panel - with an Advanced escape hatch for those who want
raw CSS.

## Principles

1. **Structure is visible.** The node tree is the document; the canvas is its face.
2. **Artist-friendly first.** Labels describe intent, not CSS syntax. Hints and usage flags
   decide what is shown, like Godot's inspector.
3. **One design, many widths.** Breakpoint overrides cascade; you never duplicate a whole page
   per screen.
4. **Overrides are honest.** Inherited vs overridden values are always distinguishable.
5. **The project is yours.** Real folders on disk, readable JSON, standard static HTML export.
6. **Fast feedback.** Select, edit, see it, undo it.
7. **Accessible by default.** The editor meets WCAG 2.2 AA; output is semantically guarded.

## Non-goals (for now)

- A backend, accounts, or cloud collaboration.
- Arbitrary code execution in exported pages.
- Being a general-purpose IDE.
- AI generation as the core loop.

## Tone

A dark, technical-artist tool. Precise, quiet chrome; a confident accent; the canvas is the
star. More Godot/Blender/Substance than marketing site.
