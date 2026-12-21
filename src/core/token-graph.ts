import { tokenCssVar, type TokenUsageEntry } from './tokens';
import type { Token } from './types';

/**
 * Token dependency graph helpers (SPEC-0007 S7): token values may alias other
 * tokens via `var(--...)`; the token editor's graph shows the transitive blast
 * radius and ranks hubs by affected uses. Kept out of `tokens.ts` so this
 * lazy-drawer-only code stays out of the initial bundle.
 */

const VAR_REF_PATTERN = /var\(\s*(--[\w-]+)\s*\)/g;

/** CSS custom-property names referenced via var() inside a token value. */
export function tokenValueVarRefs(value: string): string[] {
  const refs: string[] = [];
  for (const match of value.matchAll(VAR_REF_PATTERN)) {
    if (!refs.includes(match[1])) refs.push(match[1]);
  }
  return refs;
}

/**
 * Direct alias map: token id -> token ids whose CSS vars its value references.
 * Self-references and unknown vars are ignored.
 */
export function tokenDependencyMap(tokens: readonly Token[]): Map<string, string[]> {
  const byVar = new Map<string, string>();
  for (const token of tokens) {
    const varName = tokenCssVar(token.id);
    if (!byVar.has(varName)) byVar.set(varName, token.id);
  }
  const map = new Map<string, string[]>();
  for (const token of tokens) {
    const deps = tokenValueVarRefs(token.value)
      .map((name) => byVar.get(name))
      .filter((id): id is string => id !== undefined && id !== token.id);
    if (deps.length > 0) map.set(token.id, [...new Set(deps)]);
  }
  return map;
}

/**
 * Every token that directly or transitively aliases `tokenId` (S7 blast
 * radius). Cycle-safe; excludes `tokenId` itself. Order is BFS discovery
 * (nearest aliases first).
 */
export function transitiveTokenAliases(tokens: readonly Token[], tokenId: string): string[] {
  const deps = tokenDependencyMap(tokens);
  const dependents = new Map<string, string[]>();
  for (const [id, targets] of deps) {
    for (const target of targets) {
      const list = dependents.get(target);
      if (list) list.push(id);
      else dependents.set(target, [id]);
    }
  }
  const found: string[] = [];
  const seen = new Set<string>([tokenId]);
  const queue = [...(dependents.get(tokenId) ?? [])];
  while (queue.length > 0) {
    const id = queue.shift() as string;
    if (seen.has(id)) continue;
    seen.add(id);
    found.push(id);
    for (const next of dependents.get(id) ?? []) queue.push(next);
  }
  return found;
}

export interface TokenBlastRadius {
  tokenId: string;
  /** Direct TokenRef uses of the selected token. */
  directEntries: readonly TokenUsageEntry[];
  /** Transitive alias token ids (nearest first). */
  aliasIds: string[];
  /** Direct TokenRef uses of each alias token. */
  aliasEntries: { tokenId: string; entries: readonly TokenUsageEntry[] }[];
  /** Direct + alias uses: everything affected when the token changes. */
  totalUses: number;
}

/** S7: transitive blast radius for one token across the project. */
export function tokenBlastRadius(
  tokens: readonly Token[],
  usages: ReadonlyMap<string, readonly TokenUsageEntry[]>,
  tokenId: string,
): TokenBlastRadius {
  const directEntries = usages.get(tokenId) ?? [];
  const aliasIds = transitiveTokenAliases(tokens, tokenId);
  const aliasEntries = aliasIds
    .map((id) => ({ tokenId: id, entries: usages.get(id) ?? [] }))
    .filter((entry) => entry.entries.length > 0);
  const totalUses = directEntries.length + aliasEntries.reduce((sum, entry) => sum + entry.entries.length, 0);
  return { tokenId, directEntries, aliasIds, aliasEntries, totalUses };
}

export interface TokenHubRank {
  tokenId: string;
  directUses: number;
  aliasUses: number;
  totalUses: number;
  aliasIds: string[];
}

/**
 * S7: rank tokens by total blast radius (direct uses plus uses of transitive
 * aliases), highest first; ties break by token id for stable UI order.
 */
export function rankTokenHubs(
  tokens: readonly Token[],
  usages: ReadonlyMap<string, readonly TokenUsageEntry[]>,
): TokenHubRank[] {
  return tokens
    .map((token) => {
      const blast = tokenBlastRadius(tokens, usages, token.id);
      const aliasUses = blast.totalUses - blast.directEntries.length;
      return {
        tokenId: token.id,
        directUses: blast.directEntries.length,
        aliasUses,
        totalUses: blast.totalUses,
        aliasIds: blast.aliasIds,
      };
    })
    .sort((a, b) => b.totalUses - a.totalUses || a.tokenId.localeCompare(b.tokenId));
}
