# GLOSSARY

- **Status**: draft
- **Owner**: everyone (maintainer curates)
- **Update when**: a domain term is introduced or redefined.

Use these words exactly in code, docs and conversation.

| Term | Meaning |
| --- | --- |
| **Scene** | The node tree of one page. |
| **Node** | One element in the scene tree (`SceneNode`): id, type, name, props, children. |
| **Node type** | A definition in the registry (`layout/stack`) describing tag, properties and defaults. |
| **Property** | An editable value described by a `PropertyDef`. |
| **Hint** | Editor hint for a property (`Range`, `Enum`, `Color`, `CssLength`, ...). |
| **Usage flag** | Bit flags controlling a property (`Storage`, `Editor`, `NoInspector`, `ReadOnly`, `Advanced`, `Animate`). |
| **Inspector** | The right panel that edits the selected node's properties. |
| **Hierarchy** | The left panel showing the scene tree. |
| **Palette** | The list of insertable node types. |
| **Canvas / viewport** | The live preview of the page. |
| **Breakpoint** | A viewport width where the design may change (375/768/1280/1536 presets). |
| **Override** | A property value that applies only from a breakpoint upward. |
| **Base value** | The value used when no override applies. |
| **Canvas ratio** | A composition preview aspect ratio (16:9, 4:3, 1:1, custom). |
| **Token** | A named design value exported as a CSS custom property. |
| **Component** | A reusable project-level subtree definition. |
| **Instance** | A node that renders a component, with overrides and slots. |
| **Slot** | A named place where an instance supplies children. |
| **Project** | The folder: `project.json`, pages, assets, settings. |
| **Page** | One document with a slug, metadata and a scene. |
| **Draft** | Browser-autosaved working copy, distinct from the saved project. |
| **Export** | Static HTML/CSS/assets output. |
| **Escape hatch** | The Advanced raw-CSS field for a node. |
| **Phrasing node** | An inline element definition (`NodeDef.inline`): `strong`, `em`, `code`, `link`, `span`, ... |
| **Inline run** | A phrasing child of a text container that formats part of its content (bold/italic/link/code). |
| **Mixed content** | A text container's content prop followed by its inline runs, in document order, each rendered once. |
| **Exposed path** | A deep component property key `root.<nodeId>.<property>`; stable across renames, changed by reparenting. |
| **Snippet** | The `html-snippet` escape hatch: allowlisted HTML plus a sanitized CSS declaration list (ADR-0007). |
| **Added children** | Instance-owned children rendered after a component's definition tree when `allowChildren` is on. |
| **CSS Override** | A typed CSS declaration pinned by hand as an ordinary prop under the reserved `css:` prefix (`css:padding`), carried through breakpoints, history and serialization unchanged. |
| **Blocked abstraction** | An inspector control disabled because a CSS Override pins a declaration it writes; badged `Blocked by css:<name>`. |
