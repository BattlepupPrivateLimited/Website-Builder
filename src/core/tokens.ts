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
    typeof (value as TokenRef).token === 'string'
  );
}

export function tokenRef(token: string): TokenRef {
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

/** Insert or replace a token in a group, creating the group when missing. */
export function upsertToken(
  groups: readonly TokenGroup[],
  groupId: string,
  token: Token,
): TokenGroup[] {
  if (!token.id.trim()) throw new Error('Token id must not be empty.');
  const exists = groups.some((group) => group.id === groupId);
  if (!exists) {
    return [...groups, { id: groupId, name: groupId, tokens: [token] }];
  }
  return groups.map((group) => {
    if (group.id !== groupId) return group;
    const tokens = group.tokens.some((t) => t.id === token.id)
      ? group.tokens.map((t) => (t.id === token.id ? token : t))
      : [...group.tokens, token];
    return { ...group, tokens };
  });
}

/** Remove a token; groups left empty are pruned. No-op returns the input. */
export function removeToken(groups: readonly TokenGroup[], tokenId: string): TokenGroup[] {
  if (!findToken(groups, tokenId)) return groups as TokenGroup[];
  return groups
    .map((group) => ({ ...group, tokens: group.tokens.filter((t) => t.id !== tokenId) }))
    .filter((group) => group.tokens.length > 0);
}

/** Export tokens as a `:root` custom-property block, or '' when empty. */
export function tokensToCss(groups: readonly TokenGroup[]): string {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const token of allTokens(groups)) {
    if (seen.has(token.id)) throw new Error(`duplicate token id: ${token.id}`);
    seen.add(token.id);
    lines.push(`  ${tokenCssVar(token.id)}: ${token.value};`);
  }
  return lines.length === 0 ? '' : `:root {\n${lines.join('\n')}\n}`;
}
