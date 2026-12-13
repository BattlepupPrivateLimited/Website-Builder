import { registerNode } from '../core/registry';
import { basicNodeDefs } from './basic';

let registered = false;

/** Register the built-in element library exactly once. */
export function registerBuiltinNodes(): void {
  if (registered) return;
  for (const def of basicNodeDefs) registerNode(def);
  registered = true;
}
