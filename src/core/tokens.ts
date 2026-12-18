import type {
  InteractiveState,
  PageFile,
  ProjectFile,
  PropertyValue,
  SceneNode,
  Token,
  TokenGroup,
  TokenRef,
} from './types';

/**
 * Design tokens (SPEC-0001 req 4): grouped CSS custom properties shared
 * across pages. A property value may be raw or a `TokenRef`; refs format to
 * `var(--…)` and token ids become custom property names (`/` -> `-`).
 */

export function isTokenRef(value: unknown): value is TokenRef {
  return (
    typeof value === 'object' &&
    value !== null &&
    'token' in value &&
    typeof (value as TokenRef).token === 'string' &&
    (value as TokenRef).token !== ''
  );
}

export function tokenRef(token: string): TokenRef {
  if (!token.trim()) throw new Error('Token ref id must not be empty.');
  return { token };
}

/** `--color-primary` for token id `color/primary`. */
export function tokenCssVar(tokenId: string): string {
  return `--${tokenId.replace(/[^a-zA-Z0-9-]/g, '-')}`;
}

const FORBIDDEN_VALUE_CHARS = /[{};<>\\\n\r]/;

/**
 * Token values are single CSS values. Reject characters that would break out
 * of a declaration (`;`, braces, angle brackets, backslashes, newlines) —
 * values are interpolated into generated CSS in the editor and in export.
 */
export function assertValidTokenValue(token: Token): void {
  if (FORBIDDEN_VALUE_CHARS.test(token.value)) {
    throw new Error(`Invalid token value for "${token.id}": must be a single CSS value without { } ; < > \\ or newlines.`);
  }
}

/** Custom-property map (`--color-primary` -> value) for inline-style scoping. */
export function tokenCssVarMap(groups: readonly TokenGroup[]): Record<string, string> {
  const seen = new Set<string>();
  const seenVars = new Set<string>();
  const vars: Record<string, string> = {};
  for (const token of allTokens(groups)) {
    assertValidTokenValue(token);
    if (seen.has(token.id)) throw new Error(`duplicate token id: ${token.id}`);
    seen.add(token.id);
    const varName = tokenCssVar(token.id);
    if (seenVars.has(varName)) throw new Error(`duplicate token CSS variable: ${varName}`);
    seenVars.add(varName);
    vars[varName] = token.value;
  }
  return vars;
}

/** Format a property value for CSS output; `undefined` formats to ''. */
export function formatPropertyValue(value: PropertyValue | undefined): string {
  if (value === undefined) return '';
  if (isTokenRef(value)) return `var(${tokenCssVar(value.token)})`;
  return String(value);
}

export function allTokens(groups: readonly TokenGroup[]): Token[] {
  return groups.flatMap((group) => group.tokens);
}

export function findToken(groups: readonly TokenGroup[], tokenId: string): Token | undefined {
  return groups.flatMap((group) => group.tokens).find((token) => token.id === tokenId);
}

/** Insert or replace a token in a group, creating the group when missing. Token ids are global. */
export function upsertToken(
  groups: readonly TokenGroup[],
  groupId: string,
  token: Token,
): TokenGroup[] {
  if (!groupId.trim()) throw new Error('Token group id must not be empty.');
  if (!token.id.trim()) throw new Error('Token id must not be empty.');
  if (!token.name.trim()) throw new Error(`Token ${token.id} must have a name.`);
  if (!token.value) throw new Error(`Token ${token.id} must have a value.`);
  assertValidTokenValue(token);
  const stored = { ...token };
  for (const existing of allTokens(groups)) {
    if (existing.id === token.id && !groups.find((g) => g.id === groupId)?.tokens.includes(existing)) {
      throw new Error(`duplicate token id: ${token.id} (already in another group)`);
    }
    if (existing.id !== token.id && tokenCssVar(existing.id) === tokenCssVar(token.id)) {
      throw new Error(`Token CSS variable collision: ${token.id} and ${existing.id} both map to ${tokenCssVar(token.id)}`);
    }
  }
  const exists = groups.some((group) => group.id === groupId);
  if (!exists) {
    return [...groups, { id: groupId, name: groupId, tokens: [stored] }];
  }
  return groups.map((group) => {
    if (group.id !== groupId) return group;
    const tokens = group.tokens.some((t) => t.id === token.id)
      ? group.tokens.map((t) => (t.id === token.id ? stored : t))
      : [...group.tokens, stored];
    return { ...group, tokens };
  });
}

/** Remove a token; groups left empty are pruned. No-op returns the input. */
export function removeToken(
  groups: readonly TokenGroup[],
  tokenId: string,
): readonly TokenGroup[] {
  if (!findToken(groups, tokenId)) return groups;
  return groups
    .map((group) => ({ ...group, tokens: group.tokens.filter((t) => t.id !== tokenId) }))
    .filter((group) => group.tokens.length > 0);
}

/** Where one TokenRef use sits (SPEC-0007 R10): how it bound, and where. */
export type TokenUsageKind = 'prop' | 'breakpoint-override' | 'state-prop' | 'component-override';

export interface TokenUsageEntry {
  tokenId: string;
  /** Set for page-attributed uses (authored tree of that page). */
  pageId?: string;
  pageName?: string;
  /** Set for uses inside a component definition root (not per-instance). */
  componentId?: string;
  componentName?: string;
  nodeId: string;
  nodeName: string;
  nodeType: string;
  /** Decoded property name (scoped override keys decoded, see below). */
  property: string;
  kind: TokenUsageKind;
  breakpointId?: string;
  state?: InteractiveState;
  pseudo?: 'before' | 'after';
  /** Slot the node was supplied through, when inside instance slot children. */
  slotName?: string;
}

interface UsageSource {
  pageId?: string;
  pageName?: string;
  componentId?: string;
  componentName?: string;
}

/**
 * Mirror of `decodeScopedOverrideKey` (components.ts) kept local so tokens.ts
 * stays dependency-free of components.ts: `state:<s>:<prop>` and
 * `pseudo:<b|a>:<prop>` instance override keys decode to their prop name.
 */
function decodeScopedKey(
  key: string,
): { scope: 'state' | 'pseudo'; state?: InteractiveState; pseudo?: 'before' | 'after'; property: string } | null {
  const stateMatch = key.match(/^state:(hover|focus|active):(.+)$/);
  if (stateMatch) return { scope: 'state', state: stateMatch[1] as InteractiveState, property: stateMatch[2] };
  const pseudoMatch = key.match(/^pseudo:(before|after):(.+)$/);
  if (pseudoMatch) return { scope: 'pseudo', pseudo: pseudoMatch[1] as 'before' | 'after', property: pseudoMatch[2] };
  return null;
}

function collectFromRoots(
  roots: readonly SceneNode[],
  source: UsageSource,
): Map<string, TokenUsageEntry[]> {
  const usages = new Map<string, TokenUsageEntry[]>();
  const add = (node: SceneNode, value: PropertyValue | undefined, partial: Partial<TokenUsageEntry>) => {
    if (!isTokenRef(value)) return;
    const entry: TokenUsageEntry = {
      tokenId: value.token,
      ...source,
      nodeId: node.id,
      nodeName: node.name,
      nodeType: node.type,
      ...partial,
    } as TokenUsageEntry;
    const list = usages.get(value.token);
    if (list) list.push(entry);
    else usages.set(value.token, [entry]);
  };
  const walk = (node: SceneNode, slotName?: string): void => {
    for (const [property, value] of Object.entries(node.props)) {
      add(node, value, { property, kind: 'prop', slotName });
    }
    if (node.overrides) {
      for (const [breakpointId, values] of Object.entries(node.overrides)) {
        for (const [property, value] of Object.entries(values)) {
          add(node, value, { property, kind: 'breakpoint-override', breakpointId, slotName });
        }
      }
    }
    if (node.stateProps) {
      for (const [state, values] of Object.entries(node.stateProps)) {
        if (!values) continue;
        for (const [property, value] of Object.entries(values)) {
          add(node, value, { property, kind: 'state-prop', state: state as InteractiveState, slotName });
        }
      }
    }
    if (node.component?.overrides) {
      for (const [key, value] of Object.entries(node.component.overrides)) {
        const decoded = decodeScopedKey(key);
        add(node, value, {
          property: decoded?.property ?? key,
          kind: 'component-override',
          state: decoded?.scope === 'state' ? decoded.state : undefined,
          pseudo: decoded?.scope === 'pseudo' ? decoded.pseudo : undefined,
          slotName,
        });
      }
    }
    for (const child of node.children) walk(child, slotName);
    if (node.component?.slots) {
      for (const [name, slotChildren] of Object.entries(node.component.slots)) {
        for (const child of slotChildren) walk(child, name);
      }
    }
  };
  for (const root of roots) walk(root);
  return usages;
}

/**
 * Every TokenRef use in the project, keyed by token id (SPEC-0007 R10):
 * page order first (authored page trees), then component definition roots.
 * Instances are not expanded — uses attribute to where they were authored
 * (a definition root or a page), so dangling ids (deleted tokens) appear as
 * keys too. Includes stateProps uses the old counter missed.
 */
export function collectTokenUsages(
  project: ProjectFile,
  pages: Record<string, PageFile>,
): Map<string, TokenUsageEntry[]> {
  const usages = new Map<string, TokenUsageEntry[]>();
  const append = (from: Map<string, TokenUsageEntry[]>) => {
    for (const [tokenId, entries] of from) {
      const list = usages.get(tokenId);
      if (list) list.push(...entries);
      else usages.set(tokenId, [...entries]);
    }
  };
  for (const entry of project.pages) {
    const page = pages[entry.id];
    if (!page) continue;
    append(collectFromRoots([page.root], { pageId: entry.id, pageName: page.name }));
  }
  for (const def of project.components) {
    append(collectFromRoots([def.root], { componentId: def.id, componentName: def.name }));
  }
  return usages;
}

/**
 * Count TokenRef uses of one token across scene trees (base props,
 * per-breakpoint overrides, state props, instance overrides, slot children
 * included). Drives the token editor's delete warning.
 */
export function countTokenRefs(roots: readonly SceneNode[], tokenId: string): number {
  return collectFromRoots(roots, {}).get(tokenId)?.length ?? 0;
}

/** Export tokens as a `:root` custom-property block, or '' when empty. */
export function tokensToCss(groups: readonly TokenGroup[]): string {
  const seen = new Set<string>();
  const seenVars = new Set<string>();
  const lines: string[] = [];
  for (const token of allTokens(groups)) {
    assertValidTokenValue(token);
    if (seen.has(token.id)) throw new Error(`duplicate token id: ${token.id}`);
    seen.add(token.id);
    const varName = tokenCssVar(token.id);
    if (seenVars.has(varName)) throw new Error(`duplicate token CSS variable: ${varName}`);
    seenVars.add(varName);
    lines.push(`  ${varName}: ${token.value};`);
  }
  return lines.length === 0 ? '' : `:root {\n${lines.join('\n')}\n}`;
}
