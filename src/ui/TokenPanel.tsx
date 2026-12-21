import { useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { resolveNodeDef } from '../core/registry';
import { formatPropertyValue, tokenCssVar, type TokenUsageEntry } from '../core/tokens';
import { rankTokenHubs, tokenBlastRadius, transitiveTokenAliases } from '../core/token-graph';
import type { PropertyValue, SceneNode, StylePreset, Token, TokenGroup } from '../core/types';
import { slugify } from '../lib/download';
import { CollapsibleSection } from './CollapsibleSection';

interface TokenPanelProps {
  /** Bottom-drawer mount (SPEC-0007): render without the section chrome. */
  bare?: boolean;
  groups: readonly TokenGroup[];
  /** Upsert a token into a group. Throwing rejects the edit (shown inline). */
  onUpsert: (groupId: string, token: Token) => void;
  onRemove: (tokenId: string) => void;
  /** Structured TokenRef uses per token id (SPEC-0007 S2 core). */
  usages: ReadonlyMap<string, readonly TokenUsageEntry[]>;
  /** Jump to a usage's page/component node (SPEC-0007 R11). */
  onJump?: (entry: TokenUsageEntry) => void;
  /** Style presets (SPEC-0006 R18) + usage counts. */
  presets?: readonly StylePreset[];
  presetUses?: ReadonlyMap<string, number>;
  /** Authored selected node: preset apply eligibility + create source. */
  selectedNode?: SceneNode | null;
  onApplyPreset?: (presetId: string) => void;
  onCreatePreset?: (preset: Omit<StylePreset, 'id'>) => void;
}

const TOKEN_TYPES = ['color', 'spacing', 'font-size', 'radius', 'shadow', ''] as const;

type TokenWithGroup = Token & { groupId: string; groupName: string };

/** Slug for token ids / new group ids: "Brand Primary" -> "brand-primary". */
function slugPart(value: string): string {
  return slugify(value) || 'token';
}

function sourceKey(entry: TokenUsageEntry): string {
  if (entry.pageId) return `page:${entry.pageId}`;
  if (entry.componentId) return `comp:${entry.componentId}`;
  return 'other';
}

function sourceLabel(entry: TokenUsageEntry): string {
  return entry.pageName ?? entry.componentName ?? 'Page';
}

function layerLabel(entry: TokenUsageEntry): string {
  const bits: string[] = [];
  if (entry.kind === 'prop') bits.push('Base');
  else if (entry.kind === 'breakpoint-override') bits.push(`Breakpoint ${entry.breakpointId ?? ''}`.trim());
  else if (entry.kind === 'state-prop') bits.push(`State ${entry.state ?? ''}`.trim());
  else {
    bits.push('Instance override');
    if (entry.state) bits.push(`state ${entry.state}`);
    if (entry.pseudo) bits.push(`pseudo ${entry.pseudo}`);
  }
  if (entry.slotName) bits.push(`slot ${entry.slotName}`);
  return bits.join(' · ');
}

/** Dependency graph (Q5: graph now; S7: transitive blast radius + hub ranking). */
function TokenGraph({
  token,
  entries,
  aliasTokens,
  aliasEntries,
  onSelectToken,
  onJump,
}: {
  token: Token;
  entries: readonly TokenUsageEntry[];
  aliasTokens: readonly Token[];
  aliasEntries: readonly { tokenId: string; entries: readonly TokenUsageEntry[] }[];
  onSelectToken: (tokenId: string) => void;
  onJump?: (entry: TokenUsageEntry) => void;
}) {
  const aliasName = useMemo(() => new Map(aliasTokens.map((alias) => [alias.id, alias.name])), [aliasTokens]);
  const sources = useMemo(() => {
    const map = new Map<string, { key: string; label: string; tokenId?: string }>();
    for (const entry of entries) {
      const key = sourceKey(entry);
      if (!map.has(key)) map.set(key, { key, label: sourceLabel(entry) });
    }
    for (const alias of aliasTokens) {
      map.set(`token:${alias.id}`, { key: `token:${alias.id}`, label: `Alias · ${alias.name}`, tokenId: alias.id });
    }
    return [...map.values()].slice(0, 12);
  }, [entries, aliasTokens]);
  const allEntries = useMemo(() => {
    const direct = entries.map((entry) => ({ entry, key: sourceKey(entry) }));
    const viaAlias = aliasEntries.flatMap((alias) =>
      alias.entries.map((entry) => ({ entry, key: `token:${alias.tokenId}` })),
    );
    return [...direct, ...viaAlias];
  }, [entries, aliasEntries]);
  const shownEntries = allEntries.slice(0, 18);
  const rows = Math.max(sources.length, shownEntries.length, 1);
  const rowH = 34;
  const height = rows * rowH + 8;
  const hubY = (rows * rowH) / 2 + 4;
  const sourceY = (index: number) => index * rowH + 4;
  const entryY = (index: number) => index * rowH + 4;
  const sourceIndex = new Map(sources.map((source, index) => [source.key, index]));

  return (
    <div className="token-graph" style={{ height }}>
      <svg className="token-graph-edges" width={680} height={height} viewBox={`0 0 680 ${height}`} aria-hidden>
        {sources.map((source, index) => (
          <line key={`h-${source.key}`} x1={200} y1={hubY + 14} x2={240} y2={sourceY(index) + 14} className="token-graph-edge" />
        ))}
        {shownEntries.map(({ key }, index) => {
          const from = sourceIndex.get(key);
          if (from === undefined) return null;
          return (
            <line
              key={`e-${index}`}
              x1={420}
              y1={sourceY(from) + 14}
              x2={460}
              y2={entryY(index) + 14}
              className="token-graph-edge"
            />
          );
        })}
      </svg>
      <button
        type="button"
        className="token-graph-node is-hub"
        style={{ left: 20, top: hubY }}
        title={`${token.id} — ${token.value}`}
        onClick={() => onSelectToken(token.id)}
      >
        {token.name}
      </button>
      {sources.map((source, index) => (
        <button
          key={source.key}
          type="button"
          className="token-graph-node"
          style={{ left: 240, top: sourceY(index) }}
          title={source.label}
          onClick={() => source.tokenId && onSelectToken(source.tokenId)}
        >
          {source.label}
        </button>
      ))}
      {shownEntries.map(({ entry }, index) => (
        <button
          key={`${entry.tokenId}-${entry.nodeId}-${entry.property}-${index}`}
          type="button"
          className="token-graph-node"
          style={{ left: 460, top: entryY(index) }}
          title={`${entry.nodeName} · ${entry.property} · ${layerLabel(entry)}${
            entry.tokenId !== token.id ? ` · via ${aliasName.get(entry.tokenId) ?? entry.tokenId}` : ''
          }`}
          onClick={() => onJump?.(entry)}
        >
          {entry.nodeName} · {entry.property}
        </button>
      ))}
    </div>
  );
}

/**
 * Design-token editor as a Godot-style resource inspector (SPEC-0007 S3):
 * searchable list, one-token editing with draft commit-on-blur, where-used
 * pane with jumps, and a dependency graph in the maximized drawer. Token
 * ids stay immutable (renaming would break TokenRefs) — shown read-only.
 */
export function TokenPanel({ bare = false, groups, onUpsert, onRemove, usages, onJump, presets = [], presetUses, selectedNode = null, onApplyPreset, onCreatePreset }: TokenPanelProps) {
  const flat: TokenWithGroup[] = useMemo(
    () => groups.flatMap((group) => group.tokens.map((token) => ({ ...token, groupId: group.id, groupName: group.name }))),
    [groups],
  );
  const tokenIds = useMemo(() => new Set(flat.map((token) => token.id)), [flat]);

  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(() => groups[0]?.tokens[0]?.id ?? null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [graph, setGraph] = useState(false);
  const [drafts, setDrafts] = useState({ name: '', value: '', description: '' });
  const revertRef = useRef(false);
  const whereUsedRef = useRef<HTMLHeadingElement | null>(null);
  const deleteRef = useRef<HTMLButtonElement | null>(null);

  const selected: TokenWithGroup | null =
    flat.find((token) => token.id === selectedId) ?? flat[0] ?? null;

  // Reset text drafts whenever the selected token changes.
  useEffect(() => {
    setDrafts({
      name: selected?.name ?? '',
      value: selected?.value ?? '',
      description: selected?.description ?? '',
    });
    setConfirmDelete(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  const matches = (token: TokenWithGroup, groupName: string) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return [token.name, token.id, token.value, token.description ?? '', groupName].some((field) =>
      field.toLowerCase().includes(q),
    );
  };
  const visibleGroups = groups
    .map((group) => ({
      group,
      tokens: group.tokens.filter((token) => matches({ ...token, groupId: group.id, groupName: group.name }, group.name)),
    }))
    .filter((entry) => entry.tokens.length > 0);
  const filtering = query.trim() !== '';

  const entriesFor = (tokenId: string): readonly TokenUsageEntry[] => usages.get(tokenId) ?? [];

  const commit = (patch: Partial<Token>) => {
    if (!selected) return;
    try {
      setError('');
      onUpsert(selected.groupId, { ...selected, ...patch });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save that token.');
    }
  };

  const commitField = (field: 'name' | 'value' | 'description', raw: string) => {
    if (!selected) return;
    if (field === 'description') {
      if (raw !== (selected.description ?? '')) commit({ description: raw || undefined });
    } else if (raw !== selected[field]) {
      commit({ [field]: raw } as Partial<Token>);
    }
  };

  const fieldHandlers = (field: 'name' | 'value' | 'description') => ({
    value: drafts[field],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      setDrafts((current) => ({ ...current, [field]: event.target.value })),
    onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
      if (revertRef.current) {
        revertRef.current = false;
        return;
      }
      commitField(field, event.currentTarget.value);
    },
    onKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        event.currentTarget.blur();
      } else if (event.key === 'Escape' && selected) {
        revertRef.current = true;
        setDrafts((current) => ({ ...current, [field]: field === 'description' ? (selected.description ?? '') : selected[field] }));
        event.currentTarget.blur();
      }
    },
  });

  const selectToken = (tokenId: string) => {
    setSelectedId(tokenId);
    setCreating(false);
    setError('');
  };

  const focusWhereUsed = () => {
    whereUsedRef.current?.scrollIntoView({ block: 'nearest' });
    whereUsedRef.current?.focus();
  };

  const doDelete = () => {
    if (!selected) return;
    const deletedId = selected.id;
    onRemove(deletedId);
    setConfirmDelete(false);
    const next = flat.find((token) => token.id !== deletedId);
    setSelectedId(next?.id ?? null);
    setStatus(`Token deleted: ${deletedId}. Undo with Ctrl+Z.`);
  };

  const duplicateSelected = () => {
    if (!selected) return;
    const base = `${selected.groupId}/${slugPart(selected.name)}-copy`;
    let candidate = base;
    let suffix = 2;
    while (tokenIds.has(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    try {
      setError('');
      onUpsert(selected.groupId, {
        ...selected,
        id: candidate,
        name: `${selected.name} copy`,
      });
      setSelectedId(candidate);
      setStatus(`Duplicated as ${candidate}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not duplicate that token.');
    }
  };

  const onRowKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, tokenId: string) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const visibleIds = visibleGroups.flatMap((entry) => entry.tokens.map((token) => token.id));
    const index = visibleIds.indexOf(tokenId);
    const nextId = visibleIds[index + (event.key === 'ArrowDown' ? 1 : -1)];
    if (!nextId) return;
    event.preventDefault();
    selectToken(nextId);
    requestAnimationFrame(() => document.getElementById(`token-row-${nextId}`)?.focus());
  };

  // -- Create state ------------------------------------------------------------
  const [cName, setCName] = useState('');
  const [cGroupChoice, setCGroupChoice] = useState('');
  const [cNewGroup, setCNewGroup] = useState('');
  const [cValue, setCValue] = useState('');
  const [cType, setCType] = useState('color');
  const [cDescription, setCDescription] = useState('');
  const isNewGroup = cGroupChoice === '__new__';
  const createGroupId = isNewGroup ? slugPart(cNewGroup || 'group') : cGroupChoice || groups[0]?.id || 'color';
  const derivedId = `${createGroupId}/${slugPart(cName || 'token')}`;
  const derivedCollision =
    tokenIds.has(derivedId) ||
    flat.some((token) => token.id !== derivedId && tokenCssVar(token.id) === tokenCssVar(derivedId));

  const handleCreate = () => {
    try {
      setError('');
      onUpsert(createGroupId, {
        id: derivedId,
        name: cName.trim() || 'Token',
        value: cValue.trim() || (cType === 'color' ? '#000000' : ''),
        type: cType || undefined,
        description: cDescription.trim() || undefined,
      });
      setCreating(false);
      setQuery('');
      setCName('');
      setCValue('');
      setCDescription('');
      setSelectedId(derivedId);
      setStatus(`Created token ${derivedId}.`);
      requestAnimationFrame(() => document.getElementById(`token-row-${derivedId}`)?.focus());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that token.');
    }
  };

  const selectedEntries = selected ? entriesFor(selected.id) : [];
  const aliasTokens: Token[] = useMemo(() => {
    if (!selected) return [];
    const ids = new Set(transitiveTokenAliases(flat, selected.id));
    return flat.filter((token) => ids.has(token.id));
  }, [flat, selected]);
  const blast = useMemo(
    () => (selected ? tokenBlastRadius(flat, usages, selected.id) : null),
    [flat, usages, selected],
  );
  const hubRanking = useMemo(
    () =>
      rankTokenHubs(flat, usages)
        .filter((hub) => hub.totalUses > 0)
        .slice(0, 5),
    [flat, usages],
  );
  const tokenNames = useMemo(() => new Map(flat.map((token) => [token.id, token.name])), [flat]);
  const totalUses = blast?.totalUses ?? selectedEntries.length;
  const aliasTokenCount = blast?.aliasIds.length ?? 0;
  const aliasTarget: TokenWithGroup | undefined = useMemo(() => {
    const match = drafts.value.trim().match(/^var\((--[\w-]+)\)$/);
    if (!match) return undefined;
    return flat.find((token) => tokenCssVar(token.id) === match[1]);
  }, [drafts.value, flat]);
  const orphans = useMemo(
    () => [...usages.entries()].filter(([tokenId]) => !tokenIds.has(tokenId)),
    [usages, tokenIds],
  );

  const [creatingPreset, setCreatingPreset] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [presetChecks, setPresetChecks] = useState<Record<string, boolean>>({});
  const presetCandidates = useMemo(() => {
    if (!selectedNode) return [];
    const def = resolveNodeDef(selectedNode.type);
    const cssNames = new Set(def.properties.filter((p) => p.css).map((p) => p.name));
    const out: { scope: string; property: string; value: PropertyValue }[] = [];
    for (const [property, value] of Object.entries(selectedNode.props)) {
      if (cssNames.has(property)) out.push({ scope: 'base', property, value });
    }
    if (selectedNode.stateProps) {
      for (const [state, values] of Object.entries(selectedNode.stateProps)) {
        for (const [property, value] of Object.entries(values ?? {})) {
          if (cssNames.has(property)) out.push({ scope: state, property, value });
        }
      }
    }
    return out;
  }, [selectedNode]);

  const openPresetCreate = () => {
    setPresetName('');
    setPresetChecks(Object.fromEntries(presetCandidates.map((c) => [`${c.scope}:${c.property}`, true])));
    setCreatingPreset(true);
  };

  const submitPreset = () => {
    if (!selectedNode || !onCreatePreset) return;
    const props: Record<string, PropertyValue> = {};
    const stateProps: StylePreset['stateProps'] = {};
    for (const candidate of presetCandidates) {
      if (!presetChecks[`${candidate.scope}:${candidate.property}`]) continue;
      if (candidate.scope === 'base') props[candidate.property] = candidate.value;
      else {
        const bucket = (stateProps[candidate.scope as keyof NonNullable<StylePreset['stateProps']>] ??= {});
        bucket[candidate.property] = candidate.value;
      }
    }
    onCreatePreset({
      name: presetName.trim() || 'Preset',
      elementType: selectedNode.type,
      props,
      ...(Object.keys(stateProps).length > 0 ? { stateProps } : {}),
    });
    setCreatingPreset(false);
  };

  const groupedEntries = useMemo(() => {
    const map = new Map<string, { label: string; entries: TokenUsageEntry[] }>();
    for (const entry of selectedEntries) {
      const key = sourceKey(entry);
      const group = map.get(key);
      if (group) group.entries.push(entry);
      else map.set(key, { label: sourceLabel(entry), entries: [entry] });
    }
    return [...map.values()];
  }, [selectedEntries]);

  const jumpButton = (entry: TokenUsageEntry, index: number) => (
    <li key={`${entry.nodeId}-${entry.property}-${index}`}>
      <button type="button" className="token-usage-row" onClick={() => onJump?.(entry)}>
        <span className="token-usage-node">{entry.nodeName}</span>
        <span className="token-usage-prop">{entry.property}</span>
        <span className="token-usage-layer">{layerLabel(entry)}</span>
      </button>
    </li>
  );

  const content = (
    <div className="token-resource-editor">
      {/* -- List pane -- */}
      <div className="token-list-pane">
        <div className="token-list-header">
          <label className="sr-only" htmlFor="token-search">Search tokens</label>
          <input
            id="token-search"
            type="search"
            placeholder="Search tokens…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button
            type="button"
            className="button ghost"
            data-create-token
            onClick={() => {
              setCreating(true);
              setError('');
              setStatus('');
            }}
          >
            + New token
          </button>
        </div>
        {flat.length === 0 ? (
          <p className="panel-hint">
            No tokens yet. Add your first below — properties can then reference it instead of repeating raw values.
          </p>
        ) : visibleGroups.length === 0 ? (
          <div>
            <p className="panel-hint">No tokens match “{query}”.</p>
            <button type="button" className="button ghost" onClick={() => setQuery('')}>
              Clear search
            </button>
          </div>
        ) : (
          visibleGroups.map(({ group, tokens }) => (
            <div key={group.id} className="token-group-section">
              <h3 className="token-group-title">
                {group.name}{' '}
                <span className="token-group-count">
                  {filtering ? `${tokens.length} of ${group.tokens.length}` : tokens.length}
                </span>
              </h3>
              <ul className="token-listbox" aria-label={`Tokens in ${group.name}`}>
                {tokens.map((token) => {
                  const refs = entriesFor(token.id).length;
                  const isSelected = !creating && selected?.id === token.id;
                  return (
                    <li key={token.id}>
                      <button
                        type="button"
                        id={`token-row-${token.id}`}
                        aria-current={isSelected ? 'true' : undefined}
                        className={`token-list-row${isSelected ? ' is-selected' : ''}`}
                        onClick={() => selectToken(token.id)}
                        onKeyDown={(event) => onRowKeyDown(event, token.id)}
                      >
                        {token.type === 'color' && (
                          <span className="token-swatch" style={{ background: token.value }} aria-hidden />
                        )}
                        <span className="token-row-name">{token.name}</span>
                        <span className="token-row-value">{token.value}</span>
                        {refs > 0 && <span className="token-row-refs">{refs} refs</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>

      {/* -- Style presets (SPEC-0006 R18) -- */}
      <div className="token-presets-section">
        <h3 className="token-group-title">Style presets</h3>
        {presets.length === 0 ? (
          <p className="panel-hint">No presets yet. Select a node and create one from its current style.</p>
        ) : (
          <ul className="token-listbox">
            {presets.map((preset) => {
              const uses = presetUses?.get(preset.id) ?? 0;
              const eligible = selectedNode?.type === preset.elementType;
              return (
                <li key={preset.id} className="token-preset-row">
                  <span className="token-row-name">{preset.name}</span>
                  <span className="token-row-value">
                    {preset.elementType}
                    {uses > 0 ? ` · ${uses} use${uses === 1 ? '' : 's'}` : ''}
                  </span>
                  <button
                    type="button"
                    className="button ghost"
                    disabled={!eligible || !onApplyPreset}
                    aria-label={`Apply preset ${preset.name}`}
                    title={
                      eligible
                        ? 'Write the preset values onto the selected node'
                        : `Select a ${preset.elementType} node first`
                    }
                    onClick={() => onApplyPreset?.(preset.id)}
                  >
                    Apply
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {onCreatePreset &&
          (creatingPreset ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                submitPreset();
              }}
            >
              <div className="token-field">
                <label htmlFor="preset-name">Preset name</label>
                <input
                  id="preset-name"
                  type="text"
                  value={presetName}
                  autoFocus
                  onChange={(event) => setPresetName(event.target.value)}
                  placeholder="Primary button"
                />
              </div>
              <div className="token-preset-checks">
                {presetCandidates.map((candidate) => {
                  const key = `${candidate.scope}:${candidate.property}`;
                  return (
                    <label key={key} className="token-preset-check">
                      <input
                        type="checkbox"
                        checked={Boolean(presetChecks[key])}
                        onChange={(event) =>
                          setPresetChecks((current) => ({ ...current, [key]: event.target.checked }))
                        }
                      />
                      <span>
                        {candidate.scope === 'base' ? 'Base' : candidate.scope} · {candidate.property}:{' '}
                        {formatPropertyValue(candidate.value)}
                      </span>
                    </label>
                  );
                })}
              </div>
              <div className="token-inspector-actions">
                <button type="submit" className="button ghost">Create preset</button>
                <button type="button" className="button ghost" onClick={() => setCreatingPreset(false)}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              className="button ghost"
              disabled={!selectedNode}
              title={selectedNode ? 'Bundle the selected node’s current style as a preset' : 'Select a node first'}
              onClick={openPresetCreate}
            >
              + New preset from selected
            </button>
          ))}
      </div>

      {/* -- Inspector pane -- */}
      <div className="token-inspector-pane">
        {creating ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              handleCreate();
            }}
          >
            <h3 className="token-inspector-title">New token</h3>
            <div className="token-field">
              <label htmlFor="new-token-type">Type</label>
              <select
                id="new-token-type"
                value={cType}
                onChange={(event) => setCType(event.target.value)}
              >
                <option value="">No type</option>
                {TOKEN_TYPES.filter((t) => t !== '').map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="token-field">
              <label htmlFor="new-token-name">Name</label>
              <input
                id="new-token-name"
                type="text"
                value={cName}
                onChange={(event) => setCName(event.target.value)}
                placeholder="Primary"
                autoFocus
              />
            </div>
            <div className="token-field">
              <label htmlFor="new-token-group">Group</label>
              <select
                id="new-token-group"
                value={cGroupChoice}
                onChange={(event) => setCGroupChoice(event.target.value)}
              >
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>{group.name}</option>
                ))}
                <option value="__new__">New group…</option>
              </select>
            </div>
            {isNewGroup && (
              <div className="token-field">
                <label htmlFor="new-token-group-name">New group name</label>
                <input
                  id="new-token-group-name"
                  type="text"
                  value={cNewGroup}
                  onChange={(event) => setCNewGroup(event.target.value)}
                  placeholder="Color"
                />
              </div>
            )}
            <p className="panel-hint">
              Token id: <code>{derivedId}</code>
              {derivedCollision && (
                <span className="token-collision" role="alert"> — already exists or collides as a CSS variable</span>
              )}
            </p>
            <div className="token-field">
              <label htmlFor="new-token-value">Value</label>
              <input
                id="new-token-value"
                type="text"
                value={cValue}
                onChange={(event) => setCValue(event.target.value)}
                placeholder={cType === 'color' ? '#7b6cf6' : '16px'}
              />
            </div>
            <div className="token-field">
              <label htmlFor="new-token-description">Description</label>
              <input
                id="new-token-description"
                type="text"
                value={cDescription}
                onChange={(event) => setCDescription(event.target.value)}
                placeholder="Optional"
              />
            </div>
            {error && <p className="field-error" role="alert">{error}</p>}
            <div className="token-inspector-actions">
              <button type="submit" className="button ghost">Create token</button>
              <button
                type="button"
                className="button ghost"
                onClick={() => {
                  setCreating(false);
                  setError('');
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : selected ? (
          <div>
            <div className="token-inspector-header">
              {selected.type === 'color' && (
                <span className="token-swatch" style={{ background: selected.value }} aria-hidden />
              )}
              <h3 className="token-inspector-title">{selected.groupName} / {selected.name}</h3>
            </div>
            <div className="token-field">
              <label htmlFor="token-edit-name">Name</label>
              <input id="token-edit-name" type="text" {...fieldHandlers('name')} />
            </div>
            <div className="token-field">
              <span className="token-field-label" id="token-edit-id-label">Token ID</span>
              <span className="token-id-row">
                <code aria-labelledby="token-edit-id-label">{selected.id}</code>
                <button
                  type="button"
                  className="button ghost token-copy-var"
                  aria-label={`Copy CSS variable for ${selected.id}`}
                  onClick={() => {
                    try {
                      void navigator.clipboard?.writeText(tokenCssVar(selected.id));
                    } catch {
                      // Clipboard unavailable; the id text itself is selectable.
                    }
                  }}
                >
                  Copy var
                </button>
              </span>
              <span className="panel-hint">Ids can’t change — references would break.</span>
            </div>
            <div className="token-field">
              <label htmlFor="token-edit-type">Type</label>
              <select
                id="token-edit-type"
                value={selected.type ?? ''}
                onChange={(event) => commit({ type: event.target.value || undefined })}
              >
                <option value="">No type</option>
                {TOKEN_TYPES.filter((t) => t !== '').map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
                {selected.type && !(TOKEN_TYPES as readonly string[]).includes(selected.type) && (
                  <option value={selected.type}>{selected.type}</option>
                )}
              </select>
            </div>
            <div className="token-field">
              <label htmlFor="token-edit-value">Value</label>
              <span className="token-value-row">
                {selected.type === 'color' && /^#[0-9a-fA-F]{3,8}$/.test(drafts.value.trim()) && (
                  <>
                    <label className="sr-only" htmlFor="token-edit-color">Colour picker</label>
                    <input
                      id="token-edit-color"
                      type="color"
                      className="token-color-input"
                      value={drafts.value.trim()}
                      onChange={(event) => {
                        setDrafts((current) => ({ ...current, value: event.target.value }));
                        commit({ value: event.target.value });
                      }}
                    />
                  </>
                )}
                <input id="token-edit-value" type="text" {...fieldHandlers('value')} />
              </span>
              {aliasTarget && (
                <span className="panel-hint">
                  Alias of <code>{aliasTarget.id}</code> = {aliasTarget.value}
                </span>
              )}
              <span className="token-value-row">
                <label className="sr-only" htmlFor="token-edit-alias">Alias another token</label>
                <select
                  id="token-edit-alias"
                  value=""
                  onChange={(event) => {
                    const targetId = event.target.value;
                    if (!targetId) return;
                    const aliasValue = `var(${tokenCssVar(targetId)})`;
                    setDrafts((current) => ({ ...current, value: aliasValue }));
                    commit({ value: aliasValue });
                  }}
                >
                  <option value="">Alias a token…</option>
                  <optgroup label="Same type">
                    {flat
                      .filter((token) => token.id !== selected.id && (token.type ?? '') === (selected.type ?? ''))
                      .map((token) => (
                        <option key={token.id} value={token.id}>
                          {token.name} ({token.id})
                        </option>
                      ))}
                  </optgroup>
                  <optgroup label="Other tokens">
                    {flat
                      .filter((token) => token.id !== selected.id && (token.type ?? '') !== (selected.type ?? ''))
                      .map((token) => (
                        <option key={token.id} value={token.id}>
                          {token.name} ({token.id})
                        </option>
                      ))}
                  </optgroup>
                </select>
              </span>
            </div>
            <div className="token-field">
              <label htmlFor="token-edit-description">Description</label>
              <input
                id="token-edit-description"
                type="text"
                placeholder="Optional"
                {...fieldHandlers('description')}
              />
            </div>
            {error && <p className="field-error" role="alert">{error}</p>}
            <div className="token-inspector-actions">
              <button
                type="button"
                className="button ghost"
                aria-label={`${totalUses} references — focus references list`}
                onClick={focusWhereUsed}
              >
                {totalUses} {totalUses === 1 ? 'reference' : 'references'}
              </button>
              <button
                type="button"
                className="button ghost"
                aria-label={`Duplicate token ${selected.id}`}
                onClick={duplicateSelected}
              >
                Duplicate
              </button>
              <button
                type="button"
                className="button ghost token-delete-button"
                ref={deleteRef}
                aria-label={`Delete token ${selected.id}`}
                onClick={() => {
                  if (totalUses > 0) setConfirmDelete(true);
                  else doDelete();
                }}
              >
                Delete
              </button>
            </div>
            {confirmDelete && (
              <div className="token-delete-confirm" role="alert">
                <p>
                  Delete <code>{selected.id}</code>? {totalUses}{' '}
                  {totalUses === 1 ? 'reference' : 'references'} will fall back to no value
                  {aliasTokenCount > 0
                    ? ` (including uses of ${aliasTokenCount} alias token${aliasTokenCount === 1 ? '' : 's'})`
                    : ''}
                  .
                </p>
                <div className="token-inspector-actions">
                  <button type="button" className="button ghost" onClick={focusWhereUsed}>
                    Review references
                  </button>
                  <button
                    type="button"
                    className="button ghost token-delete-confirm-button"
                    aria-label={`Confirm delete token ${selected.id}`}
                    onClick={doDelete}
                  >
                    Delete token
                  </button>
                  <button
                    type="button"
                    className="button ghost"
                    onClick={() => {
                      setConfirmDelete(false);
                      deleteRef.current?.focus();
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            {status && <p className="panel-hint" role="status">{status}</p>}
          </div>
        ) : (
          <div>
            <p className="panel-hint">No token selected.</p>
            <button
              type="button"
              className="button ghost"
              onClick={() => {
                setCreating(true);
                setError('');
              }}
            >
              Create first token
            </button>
          </div>
        )}
      </div>

      {/* -- Where-used pane -- */}
      <aside className="token-where-pane" aria-label="Token references">
        <div className="token-where-header">
          <h3 className="token-inspector-title" tabIndex={-1} ref={whereUsedRef}>
            Where used{selected ? ` · ${selectedEntries.length}` : ''}
          </h3>
          <button
            type="button"
            className="button ghost"
            aria-pressed={graph}
            disabled={!selected}
            onClick={() => setGraph((value) => !value)}
          >
            Graph
          </button>
        </div>
        {creating ? (
          <p className="panel-hint">References appear here once the token exists.</p>
        ) : !selected ? (
          <p className="panel-hint">Select a token to see where it is used.</p>
        ) : graph ? (
          <>
            <TokenGraph
              token={selected}
              entries={blast?.directEntries ?? selectedEntries}
              aliasTokens={aliasTokens}
              aliasEntries={blast?.aliasEntries ?? []}
              onSelectToken={selectToken}
              onJump={onJump}
            />
            <p className="panel-hint">
              Blast radius: {blast?.directEntries.length ?? 0} direct use
              {(blast?.directEntries.length ?? 0) === 1 ? '' : 's'} · {blast?.aliasIds.length ?? 0} alias token
              {(blast?.aliasIds.length ?? 0) === 1 ? '' : 's'} · {blast?.totalUses ?? 0} affected in total. Click a
              usage to jump; maximize the drawer for a wider graph.
            </p>
            {hubRanking.length > 0 && (
              <div className="token-hub-ranking">
                <h4 className="token-group-title">Top hubs by blast radius</h4>
                <ol className="token-listbox">
                  {hubRanking.map((hub) => (
                    <li key={hub.tokenId}>
                      <button
                        type="button"
                        className="token-usage-row"
                        onClick={() => selectToken(hub.tokenId)}
                        title={`${hub.directUses} direct · ${hub.aliasUses} via aliases`}
                      >
                        <span className="token-usage-node">{tokenNames.get(hub.tokenId) ?? hub.tokenId}</span>
                        <span className="token-usage-prop">
                          {hub.totalUses} affected{hub.aliasUses > 0 ? ` (${hub.aliasUses} via aliases)` : ''}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </>
        ) : selectedEntries.length === 0 ? (
          <p className="panel-hint">Not used yet. Bind this token from a node’s Raw/Token picker.</p>
        ) : (
          groupedEntries.map((group) => (
            <div key={group.label} className="token-usage-group">
              <h4 className="token-group-title">
                {group.label} <span className="token-group-count">· {group.entries.length}</span>
              </h4>
              <ul>{group.entries.map(jumpButton)}</ul>
            </div>
          ))
        )}
        {orphans.length > 0 && (
          <div className="token-usage-group token-orphans">
            <h4 className="token-group-title">Orphaned references</h4>
            {orphans.map(([tokenId, entries]) => (
              <div key={tokenId}>
                <p className="token-orphan-id">
                  <code>{tokenId}</code> <span className="token-group-count">· {entries.length} — token missing</span>
                </p>
                <ul>{entries.map(jumpButton)}</ul>
              </div>
            ))}
          </div>
        )}
      </aside>
    </div>
  );

  if (bare) {
    return <div className="token-panel">{content}</div>;
  }
  return (
    <CollapsibleSection id="tokens" title="Design tokens" className="token-panel" ariaLabel="Design tokens">
      {content}
    </CollapsibleSection>
  );
}
