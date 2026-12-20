/**
 * Exported interaction runtime (SPEC-0005 Req 18, M6 #44): a small script
 * emitted as `runtime.js` only when at least one node action exists in
 * the exported site. Action-free sites ship zero JS, as before.
 *
 * The script reads its per-page action table from an embedded JSON config
 * keyed by the `data-page` attribute of the `<script>` tag that loaded
 * it. Selectors are the exported node classes (`n-<page>-<id>`).
 */
export interface RuntimeAnimation {
  /** CSS selector for the animated element(s). */
  target: string;
  /** WAAPI keyframes (camelCase properties, offset/easing members). */
  keyframes: Array<Record<string, string | number>>;
  duration: number;
  iterations: number | 'infinite';
}

export interface RuntimeActionEntry {
  /** CSS selector for the source (trigger) element. */
  source: string;
  trigger: 'click' | 'hover' | 'load' | 'submit';
  kind: 'show' | 'hide' | 'toggle' | 'scroll-to' | 'navigate' | 'play-animation';
  /** WAAPI animations to play (play-animation kind, SPEC-0008 A6). */
  animations?: RuntimeAnimation[];
  /** CSS selector for the target element (show/hide/toggle/scroll-to). */
  target?: string;
  /** Display value restored by show/toggle (the node's natural display). */
  display?: string;
  /** Resolved href for navigate (page-relative or sanitized URL). */
  href?: string;
}

const RUNTIME_BODY = `(function () {
  var config = __WB_CONFIG__;
  var script = document.currentScript;
  var pageKey = script && script.getAttribute ? script.getAttribute('data-page') || '' : '';
  var actions = config[pageKey] || [];
  function perform(action) {
    if (action.kind === 'navigate') {
      if (action.href) window.location.href = action.href;
      return;
    }
    if (action.kind === 'play-animation') {
      (action.animations || []).forEach(function (anim) {
        document.querySelectorAll(anim.target).forEach(function (el) {
          if (el.animate) {
            el.animate(anim.keyframes, {
              duration: anim.duration,
              iterations: anim.iterations === 'infinite' ? Infinity : anim.iterations,
            });
          }
        });
      });
      return;
    }
    if (!action.target) return;
    var el = document.querySelector(action.target);
    if (!el) return;
    if (action.kind === 'show') {
      el.style.display = action.display || '';
    } else if (action.kind === 'hide') {
      el.style.display = 'none';
    } else if (action.kind === 'toggle') {
      el.style.display = window.getComputedStyle(el).display === 'none' ? action.display || '' : 'none';
    } else if (action.kind === 'scroll-to') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
  actions.forEach(function (action) {
    var sources = document.querySelectorAll(action.source);
    if (action.trigger === 'load') {
      sources.forEach(function () { perform(action); });
      return;
    }
    sources.forEach(function (el) {
      if (action.trigger === 'click') {
        el.addEventListener('click', function () { perform(action); });
      } else if (action.trigger === 'hover') {
        el.addEventListener('mouseenter', function () { perform(action); });
      } else if (action.trigger === 'submit') {
        el.addEventListener('submit', function (event) {
          event.preventDefault();
          perform(action);
        });
      }
    });
  });
})();\n`;

/**
 * Build `runtime.js` for the given per-page action tables. Returns ''
 * when every table is empty (callers then omit the file entirely).
 */
export function buildRuntimeScript(entriesByPage: Record<string, RuntimeActionEntry[]>): string {
  const nonEmpty = Object.fromEntries(
    Object.entries(entriesByPage).filter(([, entries]) => entries.length > 0),
  );
  if (Object.keys(nonEmpty).length === 0) return '';
  const json = JSON.stringify(nonEmpty).replace(/</g, '\\u003c');
  return RUNTIME_BODY.replace('__WB_CONFIG__', json);
}
