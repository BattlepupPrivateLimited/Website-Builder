/**
 * Core data model for the builder.
 *
 * The scene is a tree of `SceneNode`s. Every node has a stable id and a `type`
 * that points at a `NodeDef` in the registry. Node definitions expose their
 * editable values through Godot-style property descriptors (type + hint +
 * usage flags), so the inspector, serializer and renderer all share one
 * contract instead of hard-coding HTML/CSS knowledge everywhere.
 */

export type ValueType = 'string' | 'text' | 'number' | 'boolean' | 'color' | 'enum';

/** Editor-facing hints, inspired by Godot's PROPERTY_HINT_*. */
export enum PropertyHint {
  None = 'none',
  /** Number range. hintString: "min,max,step". */
  Range = 'range',
  /** Dropdown. hintString: "value:Label,value:Label". */
  Enum = 'enum',
  /** Colour picker. */
  Color = 'color',
  /** Artist-friendly CSS length ("16px", "50%", "auto"). */
  CssLength = 'css-length',
  /** Multi-line text box. */
  Multiline = 'multiline',
  /** URL / file path. */
  Url = 'url',
}

/** Godot-style usage flags. Combine with bitwise OR. */
export enum PropertyUsage {
  None = 0,
  /** Included when the document is serialized. */
  Storage = 1 << 0,
  /** Visible in the inspector. */
  Editor = 1 << 1,
  /** Stored, but never shown in the inspector. */
  NoInspector = 1 << 2,
  /** Can be animated by a future timeline. */
  Animate = 1 << 3,
  /** Inspector shows the value but does not allow editing. */
  ReadOnly = 1 << 4,
  /** Hidden behind the "Advanced" fold in the inspector. */
  Advanced = 1 << 5,
}

/** The flag combination used by almost every property. */
export const INSPECTOR_USAGE = PropertyUsage.Storage | PropertyUsage.Editor;

export interface PropertyDef<T = unknown> {
  /** Machine name. Also the key used inside `node.props`. */
  name: string;
  /** Artist-facing label, e.g. "Background". */
  label: string;
  type: ValueType;
  default: T;
  hint?: PropertyHint;
  hintString?: string;
  usage?: PropertyUsage;
  /** Inspector section, e.g. "Appearance". Defaults to "General". */
  group?: string;
  tooltip?: string;
  /** CSS declaration written by this property, e.g. "background-color". */
  css?: string;
  /** HTML attribute written by this property, e.g. "src". */
  attr?: string;
  /** When true the value becomes the element's text content. */
  content?: boolean;
  /**
   * Optional artist-friendly mapping from the stored value to the CSS value.
   * Example: a column count of 3 -> "repeat(3, minmax(0, 1fr))".
   */
  format?: (value: unknown) => string;
}

export interface NodeDef {
  /** Stable identifier, e.g. "layout/stack". */
  type: string;
  label: string;
  category: string;
  /** HTML tag used when rendering. */
  tag: string;
  description?: string;
  properties: PropertyDef[];
  /** Styles applied before properties, e.g. display:flex for a stack. */
  baseStyle?: Record<string, string>;
  /** Whether the node can contain children. Defaults to true. */
  allowChildren?: boolean;
  /** Defaults for newly created nodes. */
  defaults?: { name?: string; props?: Record<string, unknown> };
}

export interface SceneEditorState {
  locked?: boolean;
  hidden?: boolean;
  collapsed?: boolean;
}

export interface SceneNode {
  id: string;
  type: string;
  name: string;
  props: Record<string, unknown>;
  children: SceneNode[];
  editor?: SceneEditorState;
}

export interface BuilderDocument {
  version: 1;
  name: string;
  root: SceneNode;
  updatedAt: string;
}
