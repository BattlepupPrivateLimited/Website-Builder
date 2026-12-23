import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  overrideCounts,
  resolveEffectiveProps,
  resolveProperty,
} from '../core/breakpoints';
import { parseGroupsInput } from '../core/groups';
import { blockedProperties, isCssOverrideKey } from '../core/css-overrides';
import { uid } from '../core/document';
import { isInspectorProperty } from '../core/properties';
import { isInlineNodeType, resolveNodeDef } from '../core/registry';
import {
  INTERACTIVE_STATES,
  isPseudoType,
  PropertyUsage,
  type Breakpoint,
  type InteractiveState,
  type NodeAction,
  type PropertyDef,
  type SceneNode,
  type TokenGroup,
} from '../core/types';
import { InspectorField } from './InspectorField';
import { CssOverridesSection } from './CssOverridesSection';
import { NumberField } from './NumberField';
import { AlignGrid, AnchorGrid } from './AlignGrid';
import { ArrangeControls } from './ArrangeControls';
import { isPositionedNode } from './arrange-position';
import type { AlignCell, ArrangeCommand } from './arrange-catalog';

interface InspectorPageOption {
  id: string;
  slug: string;
  name: string;
}

interface InspectorNodeOption {
  id: string;
  name: string;
  label: string;
}

type MoveOp = 'up' | 'down' | 'indent' | 'outdent';
type AlignOp =
  | `align-${AlignCell}`
  | 'distribute-h'
  | 'distribute-v'
  | 'bring-forward'
  | 'send-backward';

interface InspectorProps {
  node: SceneNode;
  canDelete: boolean;
  breakpoints: Breakpoint[];
  activeBreakpointId: string | null;
  onActivateBreakpoint: (breakpointId: string | null) => void;
  /** When set (print designs), the scope selector disables and this note explains why. */
  scopeNote?: string;
  /** Edit a base prop (base mode). */
  onChange: (property: string, value: unknown) => void;
  /** Remove a base prop entirely (typed CSS override rows). */
  onRemoveProperty?: (property: string) => void;
  /** Edit a prop at the active breakpoint (writes an override). */
  onChangeAtBreakpoint: (breakpointId: string, property: string, value: unknown) => void;
  onClearOverride: (breakpointId: string, property: string) => void;
  onRename: (name: string) => void;
  onDelete: () => void;
  /** Project token groups for Raw/Token pickers (SPEC-0002). */
  tokenGroups?: readonly TokenGroup[];
  /** Parent node's effective display, for contextual item groups (M6 #40). */
  parentDisplay?: string;
  /** Grandfathered nesting warning for this node (M6 #38). */
  constraintWarning?: string;
  /** Reorder controls (M6 #39): hierarchy equivalents in the inspector. */
  onMove?: (op: MoveOp) => void;
  /** Enable/disable ::before/::after pseudo nodes (M6 #42). */
  onTogglePseudo?: (kind: 'before' | 'after', enabled: boolean) => void;
  /** Write interaction state styles (M6 #42). */
  onStateChange?: (state: InteractiveState, property: string, value: unknown) => void;
  /** Replace the node's action list (M6 #44). */
  onActionsChange?: (actions: NodeAction[]) => void;
  /** Same-page nodes for the action target picker (id-based, rename-safe). */
  pageNodes?: readonly InspectorNodeOption[];
  /** Project pages for navigate-to-page. */
  pages?: readonly InspectorPageOption[];
  /** Page animation clips for play-animation actions (SPEC-0008 A6). */
  clips?: readonly { id: string; name: string }[];
  /** Form controls by HTML id for label-for pickers (SPEC-0006 M7.7). */
  controlOptions?: readonly { id: string; label: string }[];
  /** Collection fields of the active page's template (M10) for bind-field pickers. */
  collectionFieldOptions?: readonly { id: string; label: string }[];
  /** Editor groups / unique-name edits for the selected node (SPEC-0008 G5/G11). */
  onEditorMeta?: (patch: { groups?: string[]; uniqueName?: boolean }) => void;
  /** Names claimed by 2+ unique-name nodes on this page (collision warning). */
  uniqueNameCollisions?: readonly string[];
  /** Align/distribute/z-order ops for positioned nodes (M6 #41). */
  onAlign?: (op: AlignOp) => void;
  /** Toggle editor visibility for this node (hierarchy eye equivalent). */
  onToggleHidden?: () => void;
  /** Field to focus after a canvas double-click (signal forces repeats). */
  focusProperty?: { property: string; signal: number };
  /** Quick align/expand/layout commands (Arrange section). */
  onArrange?: (command: ArrangeCommand) => void;
  /**
   * Wrap this node's text into a phrasing run child (SPEC-0006 R19). The run
   * type is a built-in inline element: strong, em, code or link.
   */
  onWrapInline?: (type: 'strong' | 'em' | 'code' | 'link') => void;
  /** Merge phrasing runs back into the parent text and remove them. */
  onUnwrapInline?: () => void;
}

const GROUP_ORDER = [
  'Content',
  'Layout',
  'Flex Item',
  'Grid Container',
  'Grid Item',
  'Size',
  'Spacing',
  'Per-side spacing',
  'Appearance',
  'Typography',
  'Positioning',
  'Transform',
  'General',
  'Advanced',
];

const FLEX_ONLY_CONTAINER_PROPS = new Set(['direction', 'flex-wrap']);
const GRID_ONLY_CONTAINER_PROPS = new Set([
  'columns',
  'grid-template-columns',
  'grid-template-rows',
  'grid-auto-flow',
  'justify-items',
]);
/** Container props shared by flexbox and grid. */
const FLEX_OR_GRID_CONTAINER_PROPS = new Set([
  'justify',
  'align',
  'align-content',
  'gap',
  'row-gap',
  'column-gap',
]);
const FLEX_ONLY_ITEM_PROPS = new Set(['flex-grow', 'flex-shrink', 'flex-basis']);
const GRID_ONLY_ITEM_PROPS = new Set([
  'grid-column',
  'grid-row',
  'grid-column-start',
  'grid-column-end',
  'grid-row-start',
  'grid-row-end',
  'grid-area',
  'justify-self',
]);
/** Item props shared by flexbox and grid. */
const FLEX_OR_GRID_ITEM_PROPS = new Set(['align-self', 'order']);

function isFlexDisplay(display: string): boolean {
  return display === 'flex' || display === 'inline-flex';
}

function isGridDisplay(display: string): boolean {
  return display === 'grid' || display === 'inline-grid';
}

function groupOf(property: PropertyDef): string {
  // Advanced-flagged properties always fold into the Advanced group.
  if ((property.usage ?? 0) & PropertyUsage.Advanced) return 'Advanced';
  return property.group ?? 'General';
}

/**
 * Property search predicate: case-insensitive substring over the label, the
 * machine name, the resolved group and the tooltip, so "background", "radius",
 * "pad" or "appearance" all narrow the inspector.
 */
export function matchesPropertyQuery(property: PropertyDef, needle: string): boolean {
  if (!needle) return true;
  const haystack = `${property.label} ${property.name} ${groupOf(property)} ${property.tooltip ?? ''}`;
  return haystack.toLowerCase().includes(needle);
}

function groupProperties(properties: PropertyDef[]): [string, PropertyDef[]][] {
  const groups = new Map<string, PropertyDef[]>();
  for (const property of properties) {
    const group = groupOf(property);
    const list = groups.get(group) ?? [];
    list.push(property);
    groups.set(group, list);
  }
  const orderOf = (group: string) => {
    const index = GROUP_ORDER.indexOf(group);
    return index === -1 ? GROUP_ORDER.length : index;
  };
  return [...groups.entries()].sort(([a], [b]) => orderOf(a) - orderOf(b));
}

type AnchorEdge = 'top' | 'right' | 'bottom' | 'left';

/** Edges pinned by an anchor value (stretch pins all four; center pins none). */
function pinnedAnchorEdges(anchor: string): AnchorEdge[] {
  if (anchor === 'stretch') return ['top', 'right', 'bottom', 'left'];
  if (!anchor) return [];
  const edges: AnchorEdge[] = [];
  if (anchor.startsWith('top-')) edges.push('top');
  if (anchor.startsWith('bottom-')) edges.push('bottom');
  if (anchor.startsWith('center-') || anchor === 'center') {
    if (anchor.endsWith('-left')) edges.push('left');
    if (anchor.endsWith('-right')) edges.push('right');
  }
  if (anchor === 'top-left' || anchor === 'bottom-left') edges.push('left');
  if (anchor === 'top-right' || anchor === 'bottom-right') edges.push('right');
  return edges;
}

const OFFSET_EDGE_PROPS: Record<string, AnchorEdge> = {
  'offset-top': 'top',
  'offset-right': 'right',
  'offset-bottom': 'bottom',
  'offset-left': 'left',
};

/**
 * Props consumed from base props at export (never breakpoint-overridden).
 * Content properties (`PropertyDef.content`) are structural too: their value
 * becomes element text, not CSS, so a media-query override would never export.
 */
function isStructuralProperty(property: PropertyDef | string): boolean {
  if (typeof property !== 'string' && property.content) return true;
  const name = typeof property === 'string' ? property : property.name;
  return (
    name === 'href-page-id' ||
    name === 'href-fragment' ||
    name === 'provider' ||
    name === 'bind-field' ||
    name === 'honeypot'
  );
}

/**
 * Contextual visibility (Req 20): flex-only and grid-only controls follow the
 * node's display (container props) or its parent's display (item props).
 * Shared props (gap/justify/align/align-content, align-self/order) show for
 * both. An unknown parent (`undefined`) keeps item props visible; an explicit
 * empty parent display (the page root) hides them. Per-edge offset props
 * (R15) show only for edges pinned by the node's anchor.
 */
export function isContextuallyVisible(
  property: PropertyDef,
  display: string,
  parentDisplay?: string,
  anchor = '',
): boolean {
  const name = property.name;
  const edge = OFFSET_EDGE_PROPS[name];
  if (edge) return pinnedAnchorEdges(anchor).includes(edge);
  const ownFlex = isFlexDisplay(display);
  const ownGrid = isGridDisplay(display);
  if (FLEX_ONLY_CONTAINER_PROPS.has(name)) return ownFlex;
  if (GRID_ONLY_CONTAINER_PROPS.has(name)) return ownGrid;
  if (FLEX_OR_GRID_CONTAINER_PROPS.has(name)) return ownFlex || ownGrid;

  const parentFlex = parentDisplay === undefined || isFlexDisplay(parentDisplay);
  const parentGrid = parentDisplay === undefined || isGridDisplay(parentDisplay);
  if (FLEX_ONLY_ITEM_PROPS.has(name)) return parentFlex;
  if (GRID_ONLY_ITEM_PROPS.has(name)) return parentGrid;
  if (FLEX_OR_GRID_ITEM_PROPS.has(name)) return parentFlex || parentGrid;
  return true;
}

const ACTION_TRIGGERS: NodeAction['trigger'][] = ['click', 'hover', 'load', 'submit'];

/** Godot signal vocabulary for trigger options (SPEC-0008 G4). */
const TRIGGER_LABELS: Record<NodeAction['trigger'], string> = {
  click: 'click (pressed)',
  hover: 'hover (mouse entered)',
  load: 'load (page ready)',
  submit: 'submit (form sent)',
};
const ACTION_KINDS: NodeAction['kind'][] = [
  'show',
  'hide',
  'toggle',
  'scroll-to',
  'navigate',
  'play-animation',
  'carousel-prev',
  'carousel-next',
  'carousel-go-to',
];

interface InspectorGroupProps {
  id: string;
  title: string;
  /** Advanced starts folded; every other section starts expanded. */
  defaultCollapsed?: boolean;
  ariaLabel?: string;
  children: ReactNode;
}

/** One collapsible inspector section with an accessible header toggle. */
function InspectorGroup({
  id,
  title,
  defaultCollapsed = false,
  ariaLabel,
  children,
}: InspectorGroupProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const bodyId = `inspector-group-${id}`;
  return (
    <section className="inspector-group" aria-label={ariaLabel}>
      <h3 className="inspector-group-title">
        <button
          type="button"
          className="inspector-group-toggle"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          onClick={() => setCollapsed((current) => !current)}
        >
          <span>{title}</span>
          <span aria-hidden>{collapsed ? '▸' : '▾'}</span>
        </button>
      </h3>
      {!collapsed && (
        <div id={bodyId} className="inspector-group-body">
          {children}
        </div>
      )}
    </section>
  );
}

function groupId(group: string): string {
  return group.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/**
 * Property inspector with breakpoint editing (M2 #14, ADR-0003/0005): the
 * scope selector picks Base or a breakpoint; at a breakpoint, fields show
 * effective (cascaded) values, source badges (overridden here / inherited
 * from …), per-breakpoint override counts, and an overrides-only filter.
 * Edits at a breakpoint write overrides; Reset clears the active override.
 *
 * M6 additions: contextual layout groups, Hover/Focus/Active state tabs,
 * ::before/::after enable toggles, interaction actions editor, move and
 * align controls, and grandfathered constraint warnings.
 */
export function Inspector({
  node,
  canDelete,
  breakpoints,
  activeBreakpointId,
  onActivateBreakpoint,
  scopeNote,
  onChange,
  onRemoveProperty,
  onChangeAtBreakpoint,
  onClearOverride,
  onRename,
  onDelete,
  tokenGroups,
  parentDisplay,
  constraintWarning,
  onMove,
  onTogglePseudo,
  onStateChange,
  onActionsChange,
  pageNodes,
  pages,
  clips,
  controlOptions,
  collectionFieldOptions,
  onEditorMeta,
  uniqueNameCollisions,
  onAlign,
  onToggleHidden,
  focusProperty,
  onArrange,
  onWrapInline,
  onUnwrapInline,
}: InspectorProps) {
  const def = resolveNodeDef(node.type);
  const [overridesOnly, setOverridesOnly] = useState(false);
  const [propertyQuery, setPropertyQuery] = useState('');
  const [stateTab, setStateTab] = useState<'default' | InteractiveState>('default');
  // The search is scoped to the selected node: carrying a query across
  // selection would silently hide fields on the next node, so reset it.
  useEffect(() => {
    setOverridesOnly(false);
    setPropertyQuery('');
    setStateTab('default');
  }, [node.id]);

  const enabled = breakpoints.filter((bp) => bp.enabled);
  // A disabled active breakpoint cannot be edited (resolution skips it):
  // fall back to Base editing instead of orphaning the scope selector.
  const active = enabled.find((bp) => bp.id === activeBreakpointId) ?? null;
  const activeId = active?.id ?? null;

  const inspectorNames = useMemo(
    () => new Set(def.properties.filter(isInspectorProperty).map((p) => p.name)),
    [def],
  );
  const counts = useMemo(() => {
    const result: Record<string, number> = {};
    for (const bpId of Object.keys(overrideCounts(node))) {
      const visible = Object.keys(node.overrides?.[bpId] ?? {}).filter(
        (key) => inspectorNames.has(key) || isCssOverrideKey(key),
      ).length;
      if (visible > 0) result[bpId] = visible;
    }
    return result;
  }, [node, inspectorNames]);

  const effectiveProps = useMemo(
    () => resolveEffectiveProps(node, breakpoints, activeId),
    [node, breakpoints, activeId],
  );

  // Typed CSS overrides shadow the abstractions that write the same
  // declaration; the blocked controls are disabled rather than silently losing.
  const blocked = useMemo(() => blockedProperties(def, effectiveProps), [def, effectiveProps]);

  const isOverriddenHere = (property: string) =>
    active !== null &&
    resolveProperty(node, breakpoints, active.id, property).source === active.id;

  const ownDisplay = String(effectiveProps.display ?? def.baseStyle?.display ?? '');
  const ownAnchor = String(effectiveProps.anchor ?? '');
  // Positioning controls only make sense for a placed node; stack order is
  // always available (z-index also applies to flex/grid items).
  const positioned = isPositionedNode(node, effectiveProps);

  // One filter model: contextual visibility AND the search query AND the
  // overrides-only toggle (overridden at the active breakpoint; disabled at Base).
  const inspectorProperties = def.properties.filter(isInspectorProperty);
  const needle = propertyQuery.trim().toLowerCase();
  const visibleProperties = inspectorProperties.filter((property) => {
    if (!isContextuallyVisible(property, ownDisplay, parentDisplay, ownAnchor)) return false;
    if (!matchesPropertyQuery(property, needle)) return false;
    if (!overridesOnly || !active) return true;
    return isOverriddenHere(property.name);
  });
  const groups = groupProperties(visibleProperties);

  const badgeFor = (property: PropertyDef): { text: string; tone: 'accent' | 'muted' } | null => {
    if (!active) return null;
    const { source } = resolveProperty(node, breakpoints, active.id, property.name);
    if (source === active.id) return { text: 'Overridden here', tone: 'accent' };
    if (source !== 'base') {
      const sourceBp = breakpoints.find((bp) => bp.id === source);
      return { text: `Inherited from ${sourceBp?.name ?? source}`, tone: 'muted' };
    }
    return null;
  };

  const hasBefore = node.children.some((child) => child.type === 'pseudo-before');
  const hasAfter = node.children.some((child) => child.type === 'pseudo-after');
  const hasContentProperty = def.properties.some((property) => property.content);
  const inlineRunCount = node.children.filter((child) => isInlineNodeType(child.type)).length;
  const actions = node.actions ?? [];

  const updateAction = (index: number, patch: Partial<NodeAction>) => {
    if (!onActionsChange) return;
    onActionsChange(actions.map((a, i) => (i === index ? { ...a, ...patch } : a)));
  };

  const writeProperty = (property: string, value: unknown) => {
    if (stateTab !== 'default') {
      onStateChange?.(stateTab, property, value);
    } else if (active && !isStructuralProperty(property)) {
      onChangeAtBreakpoint(active.id, property, value);
    } else {
      onChange(property, value);
    }
  };

  const renderField = (property: PropertyDef) => {
    if (stateTab !== 'default') {
      const stateValue = node.stateProps?.[stateTab]?.[property.name];
      return (
        <InspectorField
          key={`${stateTab}:${property.name}`}
          property={property}
          value={stateValue ?? effectiveProps[property.name]}
          badgeText={stateValue !== undefined ? `Set in ${stateTab} state` : undefined}
          badgeTone="accent"
          tokenGroups={tokenGroups}
          pages={pages}
          controlOptions={property.name === 'bind-field' ? collectionFieldOptions : controlOptions}
          onChange={(value) => onStateChange?.(stateTab, property.name, value)}
        />
      );
    }
    // Structural props (link destinations, form provider, content text) are
    // consumed from base props at export, so they always read/write base
    // regardless of scope — a breakpoint override here would silently never
    // export.
    const isStructural = isStructuralProperty(property);
    const badge = isStructural ? null : badgeFor(property);
    const overriddenHere = !isStructural && active !== null && badge?.tone === 'accent';
    const blockedBy = stateTab === 'default' ? blocked.get(property.name) : undefined;
    return (
      <InspectorField
        key={property.name}
        property={property}
        value={isStructural ? node.props[property.name] : effectiveProps[property.name]}
        badgeText={badge?.text}
        badgeTone={badge?.tone}
        blockedText={blockedBy ? `Blocked by ${blockedBy.key}` : undefined}
        tokenGroups={tokenGroups}
        pages={pages}
        controlOptions={property.name === 'bind-field' ? collectionFieldOptions : controlOptions}
        focusSignal={
          focusProperty?.property === property.name ? focusProperty.signal : undefined
        }
        onReset={
          overriddenHere && active
            ? () => onClearOverride(active.id, property.name)
            : undefined
        }
        onChange={(value) =>
          active && !isStructural
            ? onChangeAtBreakpoint(active.id, property.name, value)
            : onChange(property.name, value)
        }
      />
    );
  };

  return (
    <div className="inspector">
      <div className="inspector-header">
        <input
          className="node-name-input"
          value={node.name}
          onChange={(event) => onRename(event.target.value)}
          aria-label="Node name"
        />
        <div className="node-meta">
          <span>{def.category}</span>
          <span className="node-meta-sep">/</span>
          <span>{def.label}</span>
          <span className="node-meta-sep">/</span>
          <span>{active ? `Editing: ${active.name}` : 'Base props'}</span>
        </div>
        {constraintWarning && (
          <p className="constraint-warning" role="alert">
            ⚠ {constraintWarning}
          </p>
        )}
        {hasContentProperty && (onWrapInline || onUnwrapInline) && (
          <div className="node-inline-runs">
            <span className="field-label" id="inline-runs-label">
              Inline runs
            </span>
            <span className="node-inline-actions" role="group" aria-labelledby="inline-runs-label">
              {onWrapInline &&
                (
                  [
                    ['strong', 'Bold'],
                    ['em', 'Italic'],
                    ['code', 'Code'],
                    ['link', 'Link'],
                  ] as const
                ).map(([type, label]) => (
                  <button
                    key={type}
                    type="button"
                    className="button ghost"
                    onClick={() => onWrapInline(type)}
                    title={`Wrap this node's text in a ${type} run`}
                  >
                    {label}
                  </button>
                ))}
              {onUnwrapInline && inlineRunCount > 0 && (
                <button
                  type="button"
                  className="button ghost"
                  onClick={onUnwrapInline}
                  title="Merge inline runs back into the parent text"
                >
                  Merge runs
                </button>
              )}
            </span>
            {inlineRunCount > 0 && (
              <p className="panel-hint">
                {inlineRunCount} run{inlineRunCount === 1 ? '' : 's'} render after the text, in order.
                Select a run in the hierarchy to edit its words or link.
              </p>
            )}
          </div>
        )}
        {onEditorMeta && (
          <div className="node-groups">
            <label className="field-label" htmlFor="node-groups-input">
              Groups
            </label>
            <span className="node-groups-row">
              <input
                id="node-groups-input"
                type="text"
                placeholder="nav, primary"
                defaultValue={(node.editor?.groups ?? []).join(', ')}
                key={`${node.id}:${(node.editor?.groups ?? []).join(',')}`}
                onBlur={(event) => onEditorMeta({ groups: parseGroupsInput(event.currentTarget.value) })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') (event.currentTarget as HTMLInputElement).blur();
                }}
              />
              <button
                type="button"
                className={`button ghost node-unique-toggle${node.editor?.uniqueName ? ' is-active-toggle' : ''}`}
                aria-pressed={Boolean(node.editor?.uniqueName)}
                aria-label="Unique name in page"
                title="Unique name (%) — must be the only name of its kind on this page"
                onClick={() => onEditorMeta({ uniqueName: !(node.editor?.uniqueName ?? false) })}
              >
                %
              </button>
            </span>
            {node.editor?.uniqueName && uniqueNameCollisions?.includes(node.name.trim()) && (
              <p className="field-error" role="alert">
                ⚠ “{node.name.trim()}” is already used by another unique node on this page.
              </p>
            )}
            <p className="field-hint">Comma-separated editor groups (search / Select group; never exported).</p>
          </div>
        )}
        {onMove && (
          <div className="node-move-actions" role="group" aria-label="Move node">
            <button type="button" className="button ghost" onClick={() => onMove('up')} aria-label="Move node up">
              ↑ Up
            </button>
            <button type="button" className="button ghost" onClick={() => onMove('down')} aria-label="Move node down">
              ↓ Down
            </button>
            <button type="button" className="button ghost" onClick={() => onMove('indent')} aria-label="Indent node">
              Indent
            </button>
            <button type="button" className="button ghost" onClick={() => onMove('outdent')} aria-label="Outdent node">
              Outdent
            </button>
          </div>
        )}
        <div className="node-header-actions">
          {onToggleHidden && (
            <button
              type="button"
              className="button ghost node-visibility-toggle"
              aria-pressed={!node.editor?.hidden}
              aria-label={node.editor?.hidden ? 'Show node in editor' : 'Hide node in editor (still exports)'}
              title={node.editor?.hidden ? 'Show in editor' : 'Hide in editor (still exports)'}
              onClick={onToggleHidden}
            >
              <span aria-hidden>{node.editor?.hidden ? '◌' : '◉'}</span>{' '}
              {node.editor?.hidden ? 'Show' : 'Hide'}
            </button>
          )}
          {canDelete && (
            <button type="button" className="button danger" onClick={onDelete}>
              Delete node
            </button>
          )}
        </div>
      </div>

      {inspectorProperties.length > 0 && (
        <div className="hierarchy-search inspector-search">
          <input
            type="search"
            value={propertyQuery}
            onChange={(event) => setPropertyQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || !propertyQuery) return;
              event.preventDefault();
              event.stopPropagation();
              setPropertyQuery('');
            }}
            placeholder="Search properties…"
            aria-label="Search properties"
          />
          {propertyQuery && (
            <button
              type="button"
              className="hierarchy-search-clear"
              aria-label="Clear property search"
              onClick={() => setPropertyQuery('')}
            >
              ×
            </button>
          )}
        </div>
      )}

      {onArrange && (
        <InspectorGroup id="arrange" title="Arrange" ariaLabel="Arrange">
          <ArrangeControls onCommand={onArrange} />
        </InspectorGroup>
      )}

      {onAlign && (
        <InspectorGroup id="align-order" title="Position & order" ariaLabel="Align and order">
          <div className="inspector-anchor-block">
            <span className="arrange-group-label">Anchor</span>
            <AnchorGrid value={ownAnchor} onPick={(anchor) => writeProperty('anchor', anchor)} />
          </div>
          {positioned && (
            <>
              <AlignGrid onPick={(cell) => onAlign(`align-${cell}`)} />
              <div className="node-move-actions" role="group" aria-label="Distribute">
                <button
                  type="button"
                  className="arrange-button"
                  title="Distribute horizontally"
                  aria-label="Distribute horizontally"
                  onClick={() => onAlign('distribute-h')}
                >
                  <span aria-hidden>↔</span>
                </button>
                <button
                  type="button"
                  className="arrange-button"
                  title="Distribute vertically"
                  aria-label="Distribute vertically"
                  onClick={() => onAlign('distribute-v')}
                >
                  <span aria-hidden>↕</span>
                </button>
              </div>
            </>
          )}
          <div className="node-move-actions" role="group" aria-label="Stack order">
            <button
              type="button"
              className="arrange-button"
              title="Bring forward (raise stack order)"
              aria-label="Bring forward"
              onClick={() => onAlign('bring-forward')}
            >
              <span aria-hidden>⤒</span>
            </button>
            <button
              type="button"
              className="arrange-button"
              title="Send backward (lower stack order)"
              aria-label="Send backward"
              onClick={() => onAlign('send-backward')}
            >
              <span aria-hidden>⤓</span>
            </button>
          </div>
          <p className="panel-hint">
            {positioned
              ? 'Align snaps this node to its parent frame; the arrows reorder the stack.'
              : 'Anchor or absolutely position this element to unlock align. The arrows reorder the stack.'}
          </p>
        </InspectorGroup>
      )}

      <div className="inspector-breakpoint-bar">
        <label className="inspector-scope-label" htmlFor="inspector-scope">
          Editing
        </label>
        <select
          id="inspector-scope"
          aria-label="Editing breakpoint"
          value={activeId ?? ''}
          disabled={scopeNote !== undefined}
          onChange={(event) => onActivateBreakpoint(event.target.value || null)}
        >
          <option value="">Base</option>
          {enabled.map((bp) => (
            <option key={bp.id} value={bp.id}>
              {bp.name} ({bp.width}px)
            </option>
          ))}
        </select>
        <label className="inspector-filter">
          <input
            type="checkbox"
            checked={overridesOnly}
            disabled={!active}
            onChange={(event) => setOverridesOnly(event.target.checked)}
          />
          Overrides only
        </label>
      </div>
      {scopeNote && <p className="panel-hint inspector-scope-note">{scopeNote}</p>}

      <div className="inspector-counts" role="group" aria-label="Override counts per breakpoint">
        {enabled.map((bp) => (
          <button
            key={bp.id}
            type="button"
            className={`override-chip${bp.id === activeId ? ' is-active' : ''}`}
            aria-current={bp.id === activeId || undefined}
            onClick={() => onActivateBreakpoint(bp.id)}
          >
            {bp.name} {counts[bp.id] ?? 0}
          </button>
        ))}
      </div>

      {onStateChange && (
        <div className="inspector-state-tabs" role="group" aria-label="Style state">
          {(['default', ...INTERACTIVE_STATES] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              aria-pressed={stateTab === tab}
              className={`override-chip${stateTab === tab ? ' is-active' : ''}`}
              onClick={() => setStateTab(tab)}
            >
              {tab === 'default' ? 'Default' : tab[0].toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>
      )}

      {visibleProperties.length === 0 &&
        (needle ? (
          <div className="inspector-empty inspector-no-results">
            <p>No properties match “{propertyQuery.trim()}”.</p>
            <button type="button" className="button ghost" onClick={() => setPropertyQuery('')}>
              Clear search
            </button>
          </div>
        ) : (
          <p className="inspector-empty">
            {overridesOnly
              ? 'No overridden properties for this scope.'
              : 'This node has no editable properties.'}
          </p>
        ))}

      {groups.map(([group, groupProps]) => (
        <InspectorGroup
          key={group}
          id={`prop-${groupId(group)}`}
          title={group}
          defaultCollapsed={group === 'Advanced'}
        >
          {group === 'Flex Item' && onArrange && (
            <div className="sizing-presets" role="group" aria-label="Sizing presets">
              <button
                type="button"
                className="anchor-preset-button"
                title="Fill the available space on both axes (flex-grow 1, basis 0%, stretch)"
                onClick={() => onArrange('size-fill')}
              >
                Fill
              </button>
              <button
                type="button"
                className="anchor-preset-button"
                title="Expand along the parent flex direction (flex-grow 1)"
                onClick={() => onArrange('size-expand')}
              >
                Expand
              </button>
              <button
                type="button"
                className="anchor-preset-button"
                title="Shrink-wrap content (no grow, no shrink, auto basis)"
                onClick={() => onArrange('size-shrink-wrap')}
              >
                Shrink-wraps
              </button>
            </div>
          )}
          {groupProps.map(renderField)}
        </InspectorGroup>
      ))}

      {stateTab === 'default' && (
        <InspectorGroup id="css-overrides" title="CSS Overrides" ariaLabel="CSS overrides">
          <CssOverridesSection
            def={def}
            props={effectiveProps}
            onChange={(key, value) => writeProperty(key, value)}
            onRemove={(key) => {
              if (active) onClearOverride(active.id, key);
              else onRemoveProperty?.(key);
            }}
          />
        </InspectorGroup>
      )}

      {onTogglePseudo && !isPseudoType(node.type) && (
        <InspectorGroup id="pseudo-elements" title="Pseudo elements" ariaLabel="Pseudo elements">
          <label className="component-expose-option">
            <input
              type="checkbox"
              checked={hasBefore}
              onChange={(event) => onTogglePseudo('before', event.target.checked)}
            />
            Enable ::before
          </label>
          <label className="component-expose-option">
            <input
              type="checkbox"
              checked={hasAfter}
              onChange={(event) => onTogglePseudo('after', event.target.checked)}
            />
            Enable ::after
          </label>
          <p className="panel-hint">Pseudo nodes appear in the hierarchy — select one to edit its content and styles.</p>
        </InspectorGroup>
      )}

      {onActionsChange && (
        <InspectorGroup id="interactions" title="Interactions" ariaLabel="Interactions">
          {actions.length === 0 && <p className="panel-hint">No actions yet. Add one to react to click, hover, load or submit.</p>}
          {actions.map((action, index) => (
            <div key={action.id} className="action-row">
              <label>
                Trigger
                <select
                  aria-label={`Action ${index + 1} trigger`}
                  value={action.trigger}
                  onChange={(event) =>
                    updateAction(index, { trigger: event.target.value as NodeAction['trigger'] })
                  }
                >
                  {ACTION_TRIGGERS.map((trigger) => (
                    <option key={trigger} value={trigger}>
                      {TRIGGER_LABELS[trigger]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Action
                <select
                  aria-label={`Action ${index + 1} kind`}
                  value={action.kind}
                  onChange={(event) => {
                    const kind = event.target.value as NodeAction['kind'];
                    updateAction(index, {
                      kind,
                      targetId:
                        kind === 'navigate' || (kind === 'play-animation') !== (action.kind === 'play-animation')
                          ? undefined
                          : action.targetId,
                      pageId: kind === 'navigate' ? action.pageId : undefined,
                      url: kind === 'navigate' ? action.url : undefined,
                    });
                  }}
                >
                  {ACTION_KINDS.map((kind) => (
                    <option key={kind} value={kind}>
                      {kind}
                    </option>
                  ))}
                </select>
              </label>
              {action.kind === 'play-animation' ? (
                <label>
                  Clip
                  <select
                    aria-label={`Action ${index + 1} clip`}
                    value={action.targetId ?? ''}
                    onChange={(event) => updateAction(index, { targetId: event.target.value || undefined })}
                  >
                    <option value="">Choose clip…</option>
                    {(clips ?? []).map((clip) => (
                      <option key={clip.id} value={clip.id}>
                        {clip.name}
                      </option>
                    ))}
                    {action.targetId && !(clips ?? []).some((clip) => clip.id === action.targetId) && (
                      <option value={action.targetId}>{action.targetId} (missing clip)</option>
                    )}
                  </select>
                </label>
              ) : action.kind === 'navigate' ? (
                <>
                  <label>
                    Destination
                    <select
                      aria-label={`Action ${index + 1} page`}
                      value={action.url !== undefined ? '__url__' : action.pageId ?? ''}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (value === '__url__') updateAction(index, { url: '', pageId: undefined });
                        else updateAction(index, { pageId: value || undefined, url: undefined });
                      }}
                    >
                      <option value="">Choose page…</option>
                      {(pages ?? []).map((page) => (
                        <option key={page.id} value={page.id}>
                          {page.name} (/{page.slug})
                        </option>
                      ))}
                      <option value="__url__">Custom URL…</option>
                    </select>
                  </label>
                  {action.url !== undefined && (
                    <label>
                      URL
                      <input
                        type="text"
                        aria-label={`Action ${index + 1} URL`}
                        value={action.url}
                        placeholder="https://…"
                        onChange={(event) => updateAction(index, { url: event.target.value })}
                      />
                    </label>
                  )}
                </>
              ) : (
                <>
                <label>
                  Target node
                  <select
                    aria-label={`Action ${index + 1} target`}
                    value={action.targetId ?? ''}
                    onChange={(event) => updateAction(index, { targetId: event.target.value || undefined })}
                  >
                    <option value="">Choose target…</option>
                    {(pageNodes ?? []).map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name} · {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                {action.kind === 'carousel-go-to' && (
                  <label>
                    Index
                    <NumberField
                      min={0}
                      step={1}
                      ariaLabel={`Action ${index + 1} index`}
                      value={action.index ?? 0}
                      onChange={(next) => updateAction(index, { index: Math.max(0, Math.trunc(next)) })}
                    />
                  </label>
                )}
                </>
              )}
              <button
                type="button"
                className="button ghost action-remove"
                aria-label={`Remove action ${index + 1}`}
                onClick={() => onActionsChange(actions.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            </div>
          ))}
          <button
            type="button"
            className="button ghost"
            onClick={() =>
              onActionsChange([
                ...actions,
                { id: uid(), trigger: 'click', kind: 'toggle' },
              ])
            }
          >
            + Add action
          </button>
        </InspectorGroup>
      )}
    </div>
  );
}
