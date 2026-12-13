import { CUSTOM_CSS_PROPERTY } from '../core/properties';
import { registerNode } from '../core/registry';
import { basicNodeDefs } from './basic';
import { advancedCssProp } from './shared';

let registered = false;

/** Register the built-in element library exactly once. */
export function registerBuiltinNodes(): void {
  if (registered) return;
  for (const def of basicNodeDefs) {
    // Every built-in node gets the Advanced raw-CSS escape hatch (#17) unless
    // its definition already declares it.
    const properties = def.properties.some((p) => p.name === CUSTOM_CSS_PROPERTY)
      ? def.properties
      : [...def.properties, advancedCssProp];
    registerNode({ ...def, properties });
  }
  registered = true;
}
