import type { BuilderDocument } from './types';

export function serializeDocument(document: BuilderDocument): string {
  return JSON.stringify(document, null, 2);
}

export function parseDocument(json: string): BuilderDocument {
  const data = JSON.parse(json) as Partial<BuilderDocument>;
  if (data.version !== 1 || !data.root) {
    throw new Error('Not a Website Builder document.');
  }
  return {
    version: 1,
    name: data.name ?? 'Untitled site',
    root: data.root,
    updatedAt: data.updatedAt ?? new Date().toISOString(),
  };
}
