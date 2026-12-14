# USER_FLOWS

- **Status**: draft
- **Owner**: designer (flows), user (product decisions)
- **Update when**: a primary journey changes.

## 1. Open or create a project

1. Launch the app (or install the PWA).
2. Choose **Open project folder** (File System Access) or **Import ZIP**.
3. The builder reads `project.json`, page files and assets.
4. Previously opened folders are offered; permission may be re-requested.
5. The last edited page and selection are restored.

Edge cases: unsupported browser -> ZIP import; permission denied -> read-only notice; malformed
project -> error naming the file.

## 2. Build a page

1. Select a node in the hierarchy (or the canvas).
2. Add an element from the palette - it becomes a child of the selected container, or a sibling
   when the selection cannot hold children.
3. Edit properties in the inspector; the canvas updates live.
4. Reorder by dragging in the hierarchy or canvas.
5. Duplicate, copy/paste, delete; `Ctrl+Z` / `Ctrl+Shift+Z` throughout.

Feedback: selection is shared across hierarchy, canvas and inspector; every action is visible
within 100ms.

## 3. Design across widths

1. Enable breakpoints (375, 768, 1280, 1536 presets; add/remove as needed).
2. All enabled widths appear side by side, selection and scroll synced.
3. Editing the base applies everywhere; editing a breakpoint writes an override (mobile-first
   cascade).
4. Inspector marks `inherited from ...` vs `overridden here`, shows per-breakpoint counts and an
   overrides-only filter.
5. Canvas aspect ratios (16:9, 4:3, 1:1, custom) preview composition independently of width.

Edge cases: conflicting overrides resolve to the nearest smaller breakpoint; removing a
breakpoint asks what to do with its overrides.

## 4. Use design tokens

1. Open the token editor.
2. Add a group and a custom property (name, value, type, description).
3. Reference it from a property picker, or keep raw values.
4. Tokens export as CSS custom properties on `:root`.

## 5. Create a component

1. Select a subtree -> **Create component**.
2. Name it; it becomes a project-level definition with slots and exposed properties.
3. Insert instances on any page.
4. Edit the definition -> linked instances update.
5. Override properties per instance; fill slots with instance-specific children.

Edge cases: deleting a definition with instances -> warn and offer detach/remove.

## 6. Add a page

1. Pages panel -> **New page**.
2. Set name, slug (flat or nested path), title and description.
3. The page gets its own tree; tokens and components are shared.
4. Export writes `<slug>/index.html` (or `index.html` for the home page).

## 7. Save and export

1. Save writes to the project folder; a browser draft autosaves continuously; the header shows
   dirty/saved.
2. Export produces a conventional static site next to (or inside) the project.
3. Open the exported `index.html` locally or deploy it anywhere.

## 8. Install and work offline

1. Visit the deployed app; install from the toolbar's **Install app** button (or the browser
   prompt). Dismissing it hides it for good on that browser.
2. The app shell is cached; project data stays on disk (folder) or in the draft store, so the
   editor reloads and restores work fully offline.
3. A new deployment shows a "New version available" toast; **Reload** applies it when the
   user chooses — never mid-edit.
