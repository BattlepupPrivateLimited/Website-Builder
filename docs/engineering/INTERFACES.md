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
special-casing a node.

## Document commands (`src/core/document.ts`)

```ts
createNode(type, overrides?): SceneNode
findNode(root, id): SceneNode | undefined
findParent(root, id): SceneNode | undefined
updateNode(root, id, update): SceneNode
insertNode(root, parentId, node, index?): SceneNode
removeNode(root, id): SceneNode
moveNode(root, id, parentId, index): SceneNode
updateProperty(doc, nodeId, property, value): BuilderDocument
renameNode(doc, nodeId, name): BuilderDocument
addChildNode(doc, parentId, node): BuilderDocument
deleteNode(doc, nodeId): BuilderDocument
cloneWithNewIds(node): SceneNode          // copy/paste subtree clone, fresh ids
flattenNodeIds(root): string[]            // document-order ids (children + slots)
```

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

## Components (`src/core/components.ts`)

```ts
COMPONENT_TYPE = 'component'; COMPONENT_SLOT_TYPE = 'component-slot'
createComponentDef({ id?, name, description?, root, exposedProps?, slots? }): ComponentDef
createInstance(def, { id?, name?, overrides?, slots? }): SceneNode   // validates exposed/slots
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
cycles throw.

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
exportDocumentToHtml(doc, options?): string   // options: { tokens, components } (M3 minimal)
```

With M3 options the export expands component instances and inlines
`tokensToCss` as a `:root` `<style>` block; without options the legacy
single-document output is unchanged.

M4 adds the multi-page site export (`src/render/site.ts`):

```ts
exportSite(project, pages, assetBytes): { files: Record<string, string | Uint8Array>, warnings: string[] }
```

Shared `styles.css` (tokens, per-page-prefixed classes, base rules +
`min-width` diffs per enabled breakpoint; components expanded per CSS level
so instance breakpoint overrides land in the right media query), one HTML
file per page plus `404.html`, `robots.txt`, conditional `sitemap.xml`, and
asset files. Asset references rewrite relative to page depth.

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
