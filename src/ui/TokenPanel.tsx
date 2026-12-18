import { useState } from 'react';
import { tokenCssVar } from '../core/tokens';
import type { Token, TokenGroup } from '../core/types';
import { slugify } from '../lib/download';
import { CollapsibleSection } from './CollapsibleSection';

interface TokenPanelProps {
  /** Bottom-drawer mount (SPEC-0007): render without the section chrome. */
  bare?: boolean;
  groups: readonly TokenGroup[];
  /** Upsert a token into a group. Throwing rejects the edit (shown inline). */
  onUpsert: (groupId: string, token: Token) => void;
  onRemove: (tokenId: string) => void;
  /** Live TokenRef count for the delete warning. */
  usageFor: (tokenId: string) => number;
}

const TOKEN_TYPES = ['color', 'spacing', 'font-size', 'radius', 'shadow', ''] as const;

/** Slug for token ids / new group ids: "Brand Primary" -> "brand-primary". */
function slugPart(value: string): string {
  return slugify(value) || 'token';
}

function TokenRow({
  token,
  groupId,
  usage,
  onUpsert,
  onRemove,
}: {
  token: Token;
  groupId: string;
  usage: number;
  onUpsert: TokenPanelProps['onUpsert'];
  onRemove: TokenPanelProps['onRemove'];
}) {
  const [error, setError] = useState('');
  const commit = (patch: Partial<Token>) => {
    try {
      setError('');
      onUpsert(groupId, { ...token, ...patch });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save that token.');
    }
  };
  const handleDelete = () => {
    if (usage > 0 && !window.confirm(`Delete token "${token.id}"? ${usage} ${usage === 1 ? 'property references' : 'properties reference'} it and will fall back to no value.`)) {
      return;
    }
    onRemove(token.id);
  };

  return (
    <li className="token-row">
      <div className="token-row-main">
        {token.type === 'color' && (
          <span className="token-swatch" style={{ background: token.value }} aria-hidden />
        )}
        <label className="sr-only" htmlFor={`token-name-${token.id}`}>Name for {token.id}</label>
        <input
          id={`token-name-${token.id}`}
          className="token-name"
          type="text"
          value={token.name}
          onChange={(event) => commit({ name: event.target.value })}
        />
        {token.type === 'color' && /^#[0-9a-fA-F]{3,8}$/.test(token.value.trim()) && (
          <>
            <label className="sr-only" htmlFor={`token-color-${token.id}`}>Colour value for {token.id}</label>
            <input
              id={`token-color-${token.id}`}
              type="color"
              className="token-color-input"
              value={token.value.trim()}
              onChange={(event) => commit({ value: event.target.value })}
            />
          </>
        )}
        <label className="sr-only" htmlFor={`token-value-${token.id}`}>Value for {token.id}</label>
        <input
          id={`token-value-${token.id}`}
          className="token-value"
          type="text"
          value={token.value}
          onChange={(event) => commit({ value: event.target.value })}
        />
        <button
          type="button"
          className="token-delete"
          aria-label={`Delete token ${token.id}`}
          onClick={handleDelete}
        >
          ×
        </button>
      </div>
      <div className="token-row-meta">
        <code className="token-id" title={tokenCssVar(token.id)}>{token.id}</code>
        <label className="sr-only" htmlFor={`token-type-${token.id}`}>Type for {token.id}</label>
        <select
          id={`token-type-${token.id}`}
          className="token-type"
          value={token.type ?? ''}
          onChange={(event) => commit({ type: event.target.value || undefined })}
        >
          <option value="">No type</option>
          {TOKEN_TYPES.filter((t) => t !== '').map((type) => (
            <option key={type} value={type}>{type}</option>
          ))}
          {token.type && !(TOKEN_TYPES as readonly string[]).includes(token.type) && (
            <option value={token.type}>{token.type}</option>
          )}
        </select>
        <label className="sr-only" htmlFor={`token-desc-${token.id}`}>Description for {token.id}</label>
        <input
          id={`token-desc-${token.id}`}
          className="token-desc"
          type="text"
          placeholder="Description"
          value={token.description ?? ''}
          onChange={(event) => commit({ description: event.target.value || undefined })}
        />
      </div>
      {usage > 0 && <p className="token-usage">{usage} {usage === 1 ? 'reference' : 'references'}</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </li>
  );
}

/**
 * Design-token editor (SPEC-0002 Q2/Q13): permanent left-panel section.
 * Token ids are immutable after creation (renaming would break TokenRefs);
 * group is existing-or-new; type is a select; invalid values surface the
 * core validation error inline.
 */
export function TokenPanel({ bare = false, groups, onUpsert, onRemove, usageFor }: TokenPanelProps) {
  const [name, setName] = useState('');
  const [groupChoice, setGroupChoice] = useState('');
  const [newGroup, setNewGroup] = useState('');
  const [value, setValue] = useState('');
  const [type, setType] = useState('color');
  const [error, setError] = useState('');

  const isNewGroup = groupChoice === '__new__';
  const groupId = isNewGroup ? slugPart(newGroup || 'group') : groupChoice || groups[0]?.id || 'color';
  const tokenId = `${groupId}/${slugPart(name || 'token')}`;

  const handleAdd = () => {
    try {
      setError('');
      // upsertToken creates a missing group with name === id (the slug), so
      // the typed display name and the slug coincide for simple names.
      onUpsert(groupId, {
        id: tokenId,
        name: name.trim() || 'Token',
        value: value.trim() || '#000000',
        type: type || undefined,
      });
      setName('');
      setValue('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not add that token.');
    }
  };

  const content = (
    <>
      {groups.length === 0 && (
        <p className="panel-hint">No tokens yet. Add your first below — properties can then reference it instead of repeating raw values.</p>
      )}
      {groups.map((group) => (
        <div key={group.id} className="token-group">
          <h3 className="token-group-title">{group.name}</h3>
          <ul className="token-list">
            {group.tokens.map((token) => (
              <TokenRow
                key={token.id}
                token={token}
                groupId={group.id}
                usage={usageFor(token.id)}
                onUpsert={onUpsert}
                onRemove={onRemove}
              />
            ))}
          </ul>
        </div>
      ))}

      <form
        className="token-add-form"
        onSubmit={(event) => {
          event.preventDefault();
          handleAdd();
        }}
      >
        <h3 className="token-group-title">Add token</h3>
        <label className="token-form-label" htmlFor="new-token-name">Name</label>
        <input
          id="new-token-name"
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Primary"
        />
        <label className="token-form-label" htmlFor="new-token-group">Group</label>
        <select
          id="new-token-group"
          value={groupChoice}
          onChange={(event) => setGroupChoice(event.target.value)}
        >
          {groups.map((group) => (
            <option key={group.id} value={group.id}>{group.name}</option>
          ))}
          <option value="__new__">New group…</option>
        </select>
        {isNewGroup && (
          <>
            <label className="token-form-label" htmlFor="new-token-group-name">New group name</label>
            <input
              id="new-token-group-name"
              type="text"
              value={newGroup}
              onChange={(event) => setNewGroup(event.target.value)}
              placeholder="Color"
            />
          </>
        )}
        <p className="panel-hint">Token id: <code>{tokenId}</code></p>
        <label className="token-form-label" htmlFor="new-token-value">Value</label>
        <input
          id="new-token-value"
          type="text"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={type === 'color' ? '#7b6cf6' : '16px'}
        />
        <label className="token-form-label" htmlFor="new-token-type">Type</label>
        <select id="new-token-type" value={type} onChange={(event) => setType(event.target.value)}>
          <option value="">No type</option>
          {TOKEN_TYPES.filter((t) => t !== '').map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        {error && <p className="field-error" role="alert">{error}</p>}
        <button type="submit" className="button ghost token-add-button">Add token</button>
      </form>
    </>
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
