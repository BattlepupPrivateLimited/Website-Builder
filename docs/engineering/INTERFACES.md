# INTERFACES

- **Status**: draft
- **Owner**: programmer
- **Update when**: a module's exported surface changes.

Deep modules: a lot of behaviour behind a small interface. These are the seams.

## Node registry (`src/core/registry.ts`)

```ts
registerNode(def: NodeDef): void
getNodeDef(type: string): NodeDef | undefined
resolveNodeDef(type: string): NodeDef   // generic fallback for unknown types
isInlineNodeType(type: string): boolean // phrasing def (NodeDef.inline), SPEC-0006 R19
allNodeDefs(): NodeDef[]
nodeDefsByCategory(): { category: string; defs: NodeDef[] }[]
```

## Property contract (`src/core/types.ts`)

The inspector, renderer and serializer all consume `PropertyDef`:

```ts
interface PropertyDef<T = unknown> {
  name: string; label: string; type: ValueType; default: T;
  hint?: PropertyHint; hintString?: string; usage?: PropertyUsage;
  group?: string; tooltip?: string;
  css?: string; attr?: string; content?: boolean;
  format?: (value: unknown) => string;
}
```

Adding a new widget means extending `ValueType`/`PropertyHint` and the inspector switch - not
special-casing a node. `PropertyHint.PageLink` (SPEC-0006 R1) is the page
destination picker: `InspectorField` receives project `pages` (id/name/slug)
from `Inspector` and renders a select storing the page id rename-safely;
PageLink fields are excluded from token binding. Consumed props with no
css/attr/content mapping (link `href-page-id`/`href-fragment`, like
`component-slot`'s `slot`) are resolved by their consumer (site renderer)
and exempted by name in the element-library invariant test.

## Document commands (`src/core/document.ts`)

```ts
createNode(type, overrides?): SceneNode
findNode(root, id): SceneNode | undefined
findParent(root, id): SceneNode | undefined
updateNode(root, id, update): SceneNode
insertNode(root, parentId, node, index?): SceneNode   // throws on new nesting violations
removeNode(root, id): SceneNode
moveNode(root, id, parentId, index): SceneNode        // throws on destination violations
moveNodes(root, ids, parentId, index, list?): SceneNode  // M6 multi-move (document order)
resolveDropTarget(root, targetId, zone): DropTarget | null  // before/after/inside (M6)
swapWithSibling(root, id, dir) / indentNode / outdentNode  // reorder ops (M6)
groupSelection(root, ids): { root, wrapperId }        // Ctrl+G into a Stack (M6)
ungroupNode(root, id): SceneNode                      // Ctrl+Shift+G (M6)
setCollapsedSubtree(root, collapsed): SceneNode       // expand/collapse all (M6)
pasteSubtrees(root, sources): { root, pastedIds, skipped }  // skipped = blocked clones + messages
updateProperty(doc, nodeId, property, value): BuilderDocument
renameNode(doc, nodeId, name): BuilderDocument
addChildNode(doc, parentId, node): BuilderDocument
deleteNode(doc, nodeId): BuilderDocument
cloneWithNewIds(node): SceneNode          // copy/paste subtree clone, fresh ids (action targets remapped inside)
flattenNodeIds(root): string[]            // document-order ids (children + slots)
```

## Nesting constraints (`src/core/constraints.ts`, M6 #38)

```ts
parentViolation(parent, childType): string | null   // block message or null
canBeChildOf(parent, childType): boolean
subtreeViolation(parent, subtree): string | null    // root edge + internal edges
findConstraintViolations(root): ConstraintViolation[]  // grandfather warnings (Req 9)
```

Rules live on defs as `allowedParentTypes` (li/table parts/option/figcaption);
everything else nests freely. Insert/move/group throw the message; paste
skips violating clones (`skipped`); loaders never rewrite violations.

All operations are immutable and share untouched branches. Tree walks include component-slot
children. No DOM, storage or React.

```ts
updatePropertyOverride(doc, nodeId, breakpointId, property, value): BuilderDocument
clearPropertyOverride(doc, nodeId, breakpointId, property?): BuilderDocument
```

## Breakpoints & overrides (`src/core/breakpoints.ts`)

```ts
DEFAULT_BREAKPOINTS                      // 375/768/1280/1536, all enabled
sortBreakpoints(list): Breakpoint[]      // copy, ascending; rejects dup id/width
upsertBreakpoint(list, bp): Breakpoint[]
setBreakpointEnabled(list, id, enabled): Breakpoint[]
removeBreakpoint(list, id): Breakpoint[]
resolveProperty(node, bps, targetId | null, property): { value, source }
resolveEffectiveProps(node, bps, targetId | null): Record<string, PropertyValue>
setOverride(node, breakpointId, property, value): SceneNode
clearOverride(node, breakpointId, property?): SceneNode
overrideCounts(node): Record<string, number>   // per-breakpoint counts (inspector chips)
totalOverrideCount(node): number
effectivePropsByNodeId(root, bps, targetId): Map<string, Record<string, PropertyValue>>
pruneBreakpointOverrides(root, breakpointId): SceneNode   // removal drops overrides (ADR-0004)
```

`source` is the breakpoint id the value came from, or `'base'` when inherited — the
inspector's inherited-vs-overridden seam.

## CSS overrides (`src/core/css-overrides.ts`)

The Godot-style control layer (SPEC-0011): typed overrides stored as ordinary props
under the `css:` prefix. Pure, framework-free, no DOM.

```ts
const CSS_OVERRIDE_PREFIX = 'css:';
interface CssOverride { property: string; value: string; key: string }

canonicalPropertyName(name): string        // kebab-case; --custom props keep their case
isValidCssPropertyName(name): boolean
isValidCssOverrideValue(value): boolean    // non-empty, no ; { }
isCssOverrideKey(key): boolean
cssOverrideKey(property): string           // "padding" -> "css:padding"
cssOverrideName(key): string               // "css:padding" -> "padding"

parseCssOverrides(props): CssOverride[]    // valid overrides, insertion order, invalid skipped
cssOverrideDeclarations(props): Record<string, string>  // declaration -> value (later wins)
declarationsForProperty(property: PropertyDef): string[] // CSS a control writes (css + consumed)
blockedProperties(def, props): Map<string, CssOverride>  // abstraction name -> blocking override
overridableDeclarations(def): string[]     // every declaration a def can write (picker catalog)

type CssValueKind = 'color' | 'length' | 'number' | 'keyword' | 'text';
cssValueKind(property): CssValueKind       // widget family for a declaration
cssValueOptions(property): readonly string[]  // keyword suggestions (datalist/select)
const COMMON_OVERRIDE_PROPERTIES: readonly string[]  // extra picker entries
```

Consumers: `resolveStyle` (`src/render/style.ts`) merges
`cssOverrideDeclarations(props)` last (before `custom-css`), so canvas and export
agree; `CssOverridesSection` (`src/ui/CssOverridesSection.tsx`) edits rows and
`blockedProperties` drives the disabled controls + `Blocked by css:<name>` badge.
The prop namespace is owned by [DATA_MODEL](DATA_MODEL.md#css-override-props-reserved-css-namespace).

## Tokens (`src/core/tokens.ts`)

```ts
isTokenRef(value): value is TokenRef
tokenRef(id): TokenRef
tokenCssVar(tokenId): string             // "color/primary" -> "--color-primary"
formatPropertyValue(value | undefined): string   // raw | var(--…) | '' 
findToken(groups, tokenId): Token | undefined
allTokens(groups): Token[]
upsertToken(groups, groupId, token): TokenGroup[]
removeToken(groups, tokenId): TokenGroup[]
countTokenRefs(roots, tokenId): number   // editor delete warning (SPEC-0002)
tokensToCss(groups): string              // ":root { … }" or ""
```

M3 UI: `InspectorField` renders a Raw/Token picker (`tokenGroups` prop) on
string/color/CssLength fields (`isTokenEligible`); bound values show the token
name + `var(--…)` chip, detaching writes the token's current value.

## Token dependency graph (`src/core/token-graph.ts`)

```ts
tokenValueVarRefs(value): string[]                       // var(--…) names in a value
tokenDependencyMap(tokens): Map<string, string[]>        // direct aliases (no self refs)
transitiveTokenAliases(tokens, tokenId): string[]        // BFS, cycle-safe, nearest first
tokenBlastRadius(tokens, usages, tokenId): TokenBlastRadius  // direct + alias uses
rankTokenHubs(tokens, usages): TokenHubRank[]            // highest blast radius first
```

Lazy-drawer-only (imported by `TokenPanel`), kept separate from `tokens.ts`
so it stays out of the initial bundle. `TokenUsageEntry`/`collectTokenUsages`
remain in `tokens.ts`.

## Components (`src/core/components.ts`)

```ts
COMPONENT_TYPE = 'component'; COMPONENT_SLOT_TYPE = 'component-slot'
createComponentDef({ id?, name, description?, root, exposedProps?, slots? }): ComponentDef
createInstance(def, { id?, name?, overrides?, slots?, allowChildren? }): SceneNode   // validates exposed/slots
exposedPathKey(nodeIds, property): string          // 'root.<id>.<property>' (SPEC-0006 R21)
parseExposedPath(key): { nodeIds, property } | null // null for legacy/scoped keys
resolveExposedNode(root, nodeIds): SceneNode | undefined
setInstanceOverride(instance, property, value): SceneNode
setInstanceSlot(instance, slotName, children): SceneNode
findComponentDef(project, componentId): ComponentDef | undefined
addComponentDef(project, def): ProjectFile        // throws on duplicate id (import path)
upsertComponentDef(project, def): ProjectFile
expandComponentInstance(instance, def, breakpoints?, targetId?): SceneNode
expandComponentInstances(root, defs, breakpoints?, targetId?): SceneNode
slotsFromRoot(root, existing?): ComponentSlotDef[]   // subscene slot sync (SPEC-0002)
syncSlotsFromRoot(def): ComponentDef                 // same object when unchanged
createComponentDefFromNode(node, { name?, exposedProps? }): ComponentDef
detachInstance(instance, def): SceneNode             // expanded, instance id/name kept
findInstances(root, componentId): SceneNode[]
removeInstanceOverrides(root, componentId, property): SceneNode
```

Expansion clones the definition root, applies exposed overrides (plus instance-node
breakpoint overrides restricted to exposed props) and fills `component-slot` placeholders
from the instance, falling back to placeholder children. Unknown components and expansion
cycles throw. M6 scoped exposing (Req 31): keys `state:<hover|focus|active>:<prop>` and
`pseudo:<before|after>:<prop>` apply to the expanded root's state layer / pseudo child;
exposed `actions` + `setInstanceActions` replace the root action list per instance, with
action targets remapped to expanded ids. `decodeScopedOverrideKey` parses the keys.

## Project files (`src/core/project.ts`, `src/core/serialize.ts`)

```ts
createProject({ name?, id? }): ProjectFile       // default breakpoints/ratios, language "en"
createPage({ name?, slug?, title?, description?, id? }): PageFile
serializeProject(project): string  /  parseProject(json): ProjectFile
serializePage(page): string        /  parsePage(json): PageFile
serializeComponentFile(def): string / parseComponentFile(json): ComponentDef  // portable reuse
serializeDocument(doc): string     /  parseDocument(json): BuilderDocument    // legacy format
```

Serializers canonicalize (breakpoints sorted, unknown fields dropped, optionals omitted);
parsers reject unknown versions, invalid nodes/values, wrong-type fields, duplicate
node/token/component/page/canvas-ratio ids (including token CSS-variable collisions),
invalid slugs, and component slot-contract mismatches.

## Renderer (`src/render`)

```ts
resolveStyle(def, node, props?): Record<string, string>     // CSS declarations
resolveAttributes(def, node, props?): Record<string, string>
resolveContent(def, node, props?): string | null
renderNodeToHtml(node): string
resolveAnchorStyle(props): { declarations, translate? }     // M6 anchor -> inset; M7.8 per-edge offsets
resolveTransform(props): string                             // M6 component composition
stateStyleDeclarations(def, node, state): Record<string,string>  // M6 state layers
pseudoStyleDeclarations(pseudoNode, props?): Record<string,string> // M6 ::before/::after
buildRuntimeScript(entriesByPage): string                   // M6 runtime.js ('' when no actions)
naturalDisplay(node): string                                // display show/toggle restores
```

The legacy single-file export (`exportDocumentToHtml`, KI-010) was retired
in M6 #38 — it ignored breakpoint overrides. `exportSite` is the only
publishable export; legacy single-document JSON *loading* stays.
`resolveStyle` additionally consumes anchor/offset and transform-component
props (no direct `css` slot; see `STYLE_CONSUMED_PROPS` in
`src/elements/shared.ts`).

M4 adds the multi-page site export (`src/render/site.ts`):

```ts
exportSite(project, pages, assetBytes): { files: Record<string, string | Uint8Array>, warnings: string[] }
```

Shared `styles.css` (tokens, per-page-prefixed classes, base rules +
`min-width` diffs per enabled breakpoint; components expanded per CSS level
so instance breakpoint overrides land in the right media query), one HTML
file per page plus `404.html`, `robots.txt`, conditional `sitemap.xml`, and
asset files. Asset references rewrite relative to page depth. M6 adds
pseudo/state rules (`.class::before`, `.class:hover`, …) with the same
per-level diffing (pseudo nodes never become elements) and an optional
`runtime.js` emitted only when some page carries node actions (per-page
`<script data-page="<slug>">`; the root alias uses key `__root__`).

Pass breakpoint-effective props (from `effectivePropsByNodeId`) as `props` to render a
node at a given breakpoint; the canvas frame strip does this per enabled breakpoint.

Two consumers (React canvas, HTML export) share these resolvers. Boolean attribute
properties are presence-based: `false` omits the attribute, `true` emits it bare;
the React canvas additionally maps boolean attributes to real booleans, `for` to
`htmlFor`, renders form controls read-only, and passes textarea text as `defaultValue`.

The `custom-css` property (`CUSTOM_CSS_PROPERTY` in `core/properties.ts`, issue #17) is
the Advanced raw-CSS escape hatch: an Advanced-flagged, multiline text-typed property
with a string value, appended to every built-in def at registration. `resolveStyle`
parses it with `parseCustomCss` (comments stripped; semicolons inside quotes/parentheses
kept; malformed declarations skipped; trailing `!important` stripped; names canonicalised
to kebab-case except `--*` custom properties, which keep their spelling) and applies it
**after** PropertyDef resolution, so raw declarations win on conflict — all resolved keys
are canonicalised, so camelCase `baseStyle`, PropertyDef CSS and raw CSS merge onto the
same slot in both renderers. It is read directly from props, so it also works on defs
that never declared it (imported/hand-authored docs keep rendering their raw CSS), and it
round-trips as an ordinary string prop (including per-breakpoint overrides).

## Editor state (`src/core/session.ts`, ADR-0005)

```ts
interface EditorSnapshot { project: ProjectFile; pages: Record<string, PageFile> }
interface EditorSession {
  history: History<EditorSnapshot>;   // undoable content (crosses pages)
  activePageId: string;               // ephemeral, outside history
  activeBreakpointId: string | null;
  selection: string[];                // node ids in the active page
}

createSession(project, pages, options?): EditorSession
getSnapshot(session): EditorSnapshot
getActivePage(session): PageFile
applyToActivePage(session, update): EditorSession
applyToActiveRoot(session, update): EditorSession
applyToProject(session, update): EditorSession    // M3: tokens/components edits
replaceProject(session, project): EditorSession   // present-only: coalesced typing
applyToSnapshot(session, update): EditorSession   // project+pages in one entry
replaceActivePage(session, page): EditorSession   // present-only: no history entry
setActivePage(session, pageId): EditorSession        // clears selection
setActiveBreakpoint(session, breakpointId | null): EditorSession
selectNodes(session, nodeIds): EditorSession         // validates against active page
addPage(session, page): EditorSession                // project entry + page, activates it
undoSession(session) / redoSession(session): EditorSession   // selection pruned
migrateLegacyDocument(doc): { project, pages }       // in project.ts
```

Commands in, snapshots out. UI never mutates a `SceneNode`.

## Assets & project files (`src/core/assets.ts`, `src/core/projectFiles.ts`)

```ts
planAssetImport(manifest, { name, size, hash?, mime? }): { entry: AssetEntry, deduped: boolean }
removeAssetEntry(manifest, path): AssetEntry[]
normalizeAssetRef(value): string | null        // "assets/x" | "./assets/x" | "/assets/x"
relativizeAssetRef(value, depth): string
collectAssetReferenceCounts(project, pages): Map<string, number>
assertValidAssetPath(path): void               // exactly "assets/<file>"

interface ProjectBundle { project; pages: Record<string, PageFile>; assets: Record<string, Uint8Array> }
projectToFiles(bundle): Record<string, string | Uint8Array>   // throws naming byte-less manifest entries
filesToProject(files, { hashes? }?): ProjectBundle            // unwraps one folder; derives unlisted assets
snapshotKey(project, pages): string                           // dirtycheck key vs last explicit save
pageFilePath(slug): string                                    // home -> pages/index.json
```

## Platform adapters (`src/lib`, ADR-0006)

```ts
// zip.ts (fflate; 200MB/10k-entry/traversal guards on import)
zipFiles(files): Uint8Array
unzipBytes(data): Record<string, Uint8Array>
downloadBytes(filename, bytes): void

// draft.ts (IndexedDB; memory backend fallback; localStorage v2 migrates in)
createDraftStore(backend, persistent): DraftStore
interface DraftStore {
  load(): Promise<DraftData | null>;   // { project, pages, assets, savedKey, folderName }
  save(data): Promise<void>;
  clear(): Promise<void>;
  loadFolderHandle<T>(): Promise<{ handle: T, projectId: string | null } | null>;
  saveFolderHandle(handle, projectId): Promise<void>;
  hasCorruptDraft(): Promise<boolean>;   // backs up raw record, then true
  clearFolderHandle(): Promise<void>;
}
hashBytes(bytes): Promise<string>      // SHA-256 hex; FNV-1a fallback

// project-fs.ts (File System Access; narrow local handle typings)
supportsFileSystemAccess(): boolean
pickProjectFolder(): Promise<FsDirectoryHandle | null>
readProjectFolder(handle): Promise<Record<string, Uint8Array>>   // managed tree only
writeProjectFolder(handle, files): Promise<void>                  // + stale managed-file cleanup
ensureReadWritePermission(handle): Promise<boolean>
```

Adapters are swappable so core logic is testable without a browser (fake-FSA
and memory-backend tests cover the seams in Vitest).

## PWA controls (`src/ui/pwa.ts`, `src/ui/PwaControls.tsx`, SPEC-0004)

```ts
// pwa.ts — pure visibility/storage rules (unit-tested without a browser)
installButtonVisible({ canPrompt, dismissed, installed }): boolean
readInstallDismissed(storage): boolean          // best-effort, never throws
writeInstallDismissed(storage): void            // localStorage key website-builder:install-dismissed
isStandaloneDisplay(mediaStandalone, navigatorStandalone): boolean

// PwaControls.tsx — React/DOM wiring
usePwaInstall(): { visible, promptInstall, dismissInstall }
InstallButton                               // Toolbar; renders nothing when not installable
UpdateToast                                 // useRegisterSW: needRefresh -> Reload/Dismiss,
                                            // offlineReady -> Dismiss (session-only)
```

Registration is `registerType: 'prompt'` in `vite.config.ts`; tests alias
`virtual:pwa-register/react` to `src/test/pwa-register-stub.ts`.

## M6 editor UI (`src/ui`, SPEC-0005)

```ts
// CollapsibleSection.tsx — shared section header toggle (aria-expanded),
// persisted collapsed map in localStorage `website-builder:collapsed-sections`.
zoneFromPointer(clientY, rect): DropZone          // HierarchyPanel drag zones
defaultAspectForWidth(width): number              // Viewport frame aspect defaults
clampZoom(value): number                          // 25–200%
createPreset(kind): SceneNode                     // elements/presets.ts (Card/Hero/Modal/Carousel)
```

Viewport owns session state: pan (Space/middle anywhere, Ctrl+wheel
zoom-to-cursor), aspect switcher (auto per width / presets / custom, frame
height = width ÷ ratio, content scrolls inside), rulers/grid/snap toggles,
Preview mode (selection off; click/hover/load/submit actions fire on the
canvas DOM, navigate via App). App owns drag state machines (palette-out,
hierarchy rows, canvas body-drag) using pointer events + `elementFromPoint`
with 4px threshold, Esc cancel, and click suppression; all mutations go
through core ops (`moveNodes`, `insertNode`, `groupSelection`, …) so
constraint messages surface once in the status banner. Canvas pseudo/state
rules render from a per-frame `<style>` keyed by `data-node-id`.
Playwright golden flows live in `e2e/golden.spec.ts` (`npm run test:e2e`,
CI `e2e` job installs chromium).
