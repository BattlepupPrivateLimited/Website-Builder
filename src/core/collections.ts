import { uid } from './document';
import { resolveNodeDef } from './registry';
import type { CollectionDef, CollectionField, CollectionFieldType, CollectionItem, PageFile, ProjectFile, SceneNode } from './types';

export const COLLECTION_FIELD_TYPES: readonly CollectionFieldType[] = [
  'text',
  'longtext',
  'number',
  'url',
  'date',
  'image',
];

/** Node prop (M10): collection field id whose value replaces this node's content (or image src) on generated pages. */
export const BIND_FIELD_PROPERTY = 'bind-field';

export function createCollection(name: string): CollectionDef {
  return { id: uid(), name, fields: [], items: [] };
}

export function createCollectionField(label: string, type: CollectionFieldType = 'text'): CollectionField {
  return { id: uid(), label, type };
}

export function createCollectionItem(slug: string): CollectionItem {
  return { id: uid(), slug, fields: {} };
}

export function getCollection(project: ProjectFile, collectionId: string): CollectionDef | undefined {
  return project.collections?.find((c) => c.id === collectionId);
}

/** Replace `{{fieldId}}` tokens in a string with item values (missing -> ''). */
export function applyFieldTokens(text: string, item: CollectionItem): string {
  return text.replace(/\{\{\s*([a-zA-Z0-9_-]+)\s*\}\}/g, (_m, fieldId: string) => {
    const value = item.fields[fieldId];
    return value === undefined ? '' : String(value);
  });
}

function cloneWithBindings(
  node: SceneNode,
  item: CollectionItem,
  knownFields: ReadonlySet<string>,
  warn: (message: string) => void,
): SceneNode {
  const props = { ...node.props };
  const bind = props[BIND_FIELD_PROPERTY];
  if (typeof bind === 'string' && bind !== '') {
    if (!knownFields.has(bind)) {
      warn(`Node "${node.name}" binds to unknown collection field "${bind}" (exported empty).`);
    }
    const value = item.fields[bind];
    const text = value === undefined ? '' : String(value);
    const def = resolveNodeDef(node.type);
    const contentProp = def.properties.find((p) => p.content);
    if (contentProp) {
      props[contentProp.name] = text;
    } else if (def.tag === 'img') {
      props.src = text;
    } else if (def.tag === 'a') {
      props.href = text;
    } else {
      warn(`Node "${node.name}" (${def.label}) has a field binding but no content to replace (skipped).`);
    }
  }
  return {
    ...node,
    props,
    children: node.children.map((child) => cloneWithBindings(child, item, knownFields, warn)),
    ...(node.component?.slots
      ? {
          component: {
            ...node.component,
            slots: Object.fromEntries(
              Object.entries(node.component.slots).map(([name, children]) => [
                name,
                children.map((child) => cloneWithBindings(child, item, knownFields, warn)),
              ]),
            ),
          },
        }
      : {}),
  };
}

export interface ExpansionResult {
  pages: PageFile[];
  warnings: string[];
}

/**
 * Expand a collection template page into one generated page per item
 * (M10 v1). Generated pages live at `<template slug>/<item slug>` (or just
 * the item slug for a home-slug template); the template itself never
 * appears in the output. Slug collisions with `reservedSlugs` skip the
 * item with a warning.
 */
export function expandCollectionTemplate(
  project: ProjectFile,
  template: PageFile,
  reservedSlugs: ReadonlySet<string> = new Set(),
): ExpansionResult {
  const warnings: string[] = [];
  const collectionId = template.collectionTemplate?.collectionId;
  if (!collectionId) return { pages: [], warnings };
  const collection = getCollection(project, collectionId);
  if (!collection) {
    warnings.push(`Page "${template.name}" is a template for missing collection "${collectionId}" (no pages generated).`);
    return { pages: [], warnings };
  }
  const knownFields = new Set(collection.fields.map((f) => f.id));
  const pages: PageFile[] = [];
  const used = new Set(reservedSlugs);
  for (const item of collection.items) {
    const slug = template.slug === '' ? item.slug : `${template.slug}/${item.slug}`;
    if (used.has(slug)) {
      warnings.push(`Collection item "${item.slug}" generates slug "${slug}" which collides with an existing page (skipped).`);
      continue;
    }
    used.add(slug);
    const warned = new Set<string>();
    const root = cloneWithBindings(template.root, item, knownFields, (message) => {
      if (!warned.has(message)) {
        warned.add(message);
        warnings.push(message);
      }
    });
    pages.push({
      ...template,
      id: `${template.id}:${item.id}`,
      slug,
      title: applyFieldTokens(template.title, item) || item.slug,
      description: applyFieldTokens(template.description, item),
      collectionTemplate: undefined,
      root,
    });
  }
  return { pages, warnings };
}

function walkTree(root: SceneNode, visit: (node: SceneNode) => void): void {
  visit(root);
  for (const child of root.children) walkTree(child, visit);
  if (root.component?.slots) {
    for (const children of Object.values(root.component.slots)) {
      for (const child of children) walkTree(child, visit);
    }
  }
}

/** Field ids bound anywhere in a tree (editor helpers/tests). */
export function boundFieldIds(root: SceneNode): string[] {
  const ids: string[] = [];
  walkTree(root, (node) => {
    const bind = node.props[BIND_FIELD_PROPERTY];
    if (typeof bind === 'string' && bind !== '') ids.push(bind);
  });
  return ids;
}
