import type { PropertyValue, Token, TokenGroup, TokenRef } from './types';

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

/** Export tokens as a `:root` custom-property block, or '' when empty. */
export function tokensToCss(groups: readonly TokenGroup[]): string {
  const seen = new Set<string>();
  const seenVars = new Set<string>();
  const lines: string[] = [];
  for (const token of allTokens(groups)) {
    if (seen.has(token.id)) throw new Error(`duplicate token id: ${token.id}`);
    seen.add(token.id);
    const varName = tokenCssVar(token.id);
    if (seenVars.has(varName)) throw new Error(`duplicate token CSS variable: ${varName}`);
    seenVars.add(varName);
    lines.push(`  ${varName}: ${token.value};`);
  }
  return lines.length === 0 ? '' : `:root {\n${lines.join('\n')}\n}`;
}
