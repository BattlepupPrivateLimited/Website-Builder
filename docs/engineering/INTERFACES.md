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
```

All operations are immutable and share untouched branches. No DOM, storage or React.

## Renderer (`src/render`)

```ts
resolveStyle(def, node): Record<string, string>     // CSS declarations
resolveAttributes(def, node): Record<string, string>
resolveContent(def, node): string | null
renderNodeToHtml(node): string
exportDocumentToHtml(doc): string
```

Two consumers (React canvas, HTML export) share these resolvers.

## Editor state (planned)

```ts
interface EditorSession {
  project: ProjectFile | null;
  pages: Record<string, PageFile>;
  activePageId: string;
  activeBreakpointId: string | null;
  selection: string[];          // node ids, multi-select
  history: History<EditorSnapshot>;
}
```

Commands in, snapshots out. UI never mutates a `SceneNode`.

## Platform adapters (planned)

```ts
interface ProjectStorage {
  openFolder(): Promise<ProjectHandle | null>;
  read(handle): Promise<ProjectData>;
  write(handle, data): Promise<void>;
  exportZip(data): Promise<Blob>;
  importZip(file: File): Promise<ProjectData>;
}

interface DraftStore {
  load(): Promise<ProjectData | null>;
  save(data): Promise<void>;
  clear(): Promise<void>;
}
```

Adapters are swappable so core logic is testable without a browser.
