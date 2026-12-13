import type { PropertyValue, SceneNode, Token, TokenGroup, TokenRef } from './types';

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

/**
 * Count TokenRef uses of one token across scene trees (base props,
 * per-breakpoint overrides, instance overrides, slot children included).
 * Drives the token editor's delete warning.
 */
export function countTokenRefs(roots: readonly SceneNode[], tokenId: string): number {
  let count = 0;
  const check = (value: PropertyValue | undefined) => {
    if (isTokenRef(value) && value.token === tokenId) count++;
  };
  const walk = (node: SceneNode): void => {
    for (const value of Object.values(node.props)) check(value);
    if (node.overrides) {
      for (const values of Object.values(node.overrides)) {
        for (const value of Object.values(values)) check(value);
      }
    }
    if (node.component?.overrides) {
      for (const value of Object.values(node.component.overrides)) check(value);
    }
    for (const child of node.children) walk(child);
    if (node.component?.slots) {
      for (const slotChildren of Object.values(node.component.slots)) {
        for (const child of slotChildren) walk(child);
      }
    }
  };
  for (const root of roots) walk(root);
  return count;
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
