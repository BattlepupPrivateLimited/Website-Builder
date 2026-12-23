import { composeChrome } from '../core/chrome';
import { expandCollectionTemplate } from '../core/collections';
import { expandComponentInstances } from '../core/components';
import { uid } from '../core/document';
import { resolveEffectiveProps, sortBreakpoints } from '../core/breakpoints';
import { collectAssetReferenceCounts, normalizeAssetRef, relativizeAssetRef } from '../core/assets';
import { printFormatLabel } from '../core/project';
import { isRadialContainer, radialChildDeclarations, radialInputFrom } from '../core/radial';
import { naturalDisplay } from './display';
export { naturalDisplay };
import { slugify } from '../lib/download';
import { isInlineNodeType, resolveNodeDef } from '../core/registry';
import { formatPropertyValue, tokensToCss } from '../core/tokens';
import { sanitizeUrl, URL_ATTRIBUTE_NAMES } from '../core/urls';
import { INTERACTIVE_STATES, isPseudoType, PropertyHint, type PageFile, type ProjectFile, type SceneNode } from '../core/types';
import { sanitizeSnippetHtml } from '../core/snippets';
import { trackKeyframes } from '../core/animations';
import { buildRuntimeScript, type RuntimeActionEntry, type RuntimeAnimation } from './runtime';
import {
  pseudoStyleDeclarations,
  resolveAttributes,
  resolveContent,
  resolveStyle,
  stateStyleDeclarations,
} from './style';

/**
 * Multi-page static site export (M4, SPEC-0003): shared `styles.css` with
 * token custom properties, per-page-prefixed node classes and `min-width`
 * media-query diffs, one HTML file per page, `404.html`, `robots.txt`, a
 * conditional `sitemap.xml`, and the project's asset files. No runtime JS.
 *
 * Component instances are expanded once per CSS level (base + each enabled
 * breakpoint) so instance breakpoint overrides land in the right media
 * query; the HTML structure comes from the base expansion.
 */

const VOID_TAGS = new Set(['img', 'input', 'br', 'hr', 'link', 'meta', 'source']);

export interface SiteExport {
  files: Record<string, string | Uint8Array>;
  /** Non-fatal problems (missing local asset files), shown to the user (Q17). */
  warnings: string[];
}

function escapeHtml(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replaceAll('"', '&quot;');
}

function sanitizeClassPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '-') || 'x';
}

/** Per-page class prefix: home -> `n-home-…`, `blog/post` -> `n-blog-post-…` (Q12). */
export function pageClassPrefix(slug: string): string {
  return `n-${slug === '' ? 'home' : sanitizeClassPart(slug.replace(/\//g, '-'))}-`;
}

function nodeClassName(slug: string, nodeId: string): string {
  return `${pageClassPrefix(slug)}${sanitizeClassPart(nodeId)}`;
}

function pageOutputPath(slug: string): string {
  return slug === '' ? 'index.html' : `${slug}/index.html`;
}

function pageDepth(slug: string): number {
  return slug === '' ? 0 : slug.split('/').length;
}

interface ExpandedPage {
  page: PageFile;
  /** Base-level expanded tree (drives HTML structure). */
  baseRoot: SceneNode;
  /** Style declarations per node id per level (0 = base, then enabled bps ascending). */
  stylesByLevel: Map<string, Record<string, string>>[];
  classByNodeId: Map<string, string>;
  /**
   * Pseudo/state rules per level, keyed `<nodeId>|<suffix>` where suffix
   * is `::before`/`::after` or `:hover`/`:focus`/`:active` (M6 #42).
   */
  extraRulesByLevel: Map<string, Record<string, string>>[];
}

function walkNodes(root: SceneNode, visit: (node: SceneNode) => void): void {
  visit(root);
  for (const child of root.children) walkNodes(child, visit);
}

const CSS_PROPERTY_NAME = /^(--[a-zA-Z0-9_-]+|-?[a-zA-Z][a-zA-Z0-9-]*)$/;

/**
 * Drop declarations that could break out of the shared stylesheet when a
 * project is imported from elsewhere (review fix #4): values containing
 * braces, angle brackets, backslashes/newlines, or a declaration-like
 * `; name:` injection sequence. Legitimate `url(data:…;base64,…)` values
 * (semicolon not followed by `name:`) survive.
 */
function safeDeclarations(
  style: Record<string, string>,
  warnings: string[],
  warned: Set<string>,
  context: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(style)) {
    const unsafe =
      !CSS_PROPERTY_NAME.test(name) ||
      /[{}<>\n\r\\]/.test(value) ||
      value.includes('/*') ||
      /;\s*-{0,2}[a-zA-Z_][a-zA-Z0-9_-]*\s*:/.test(value);
    if (unsafe) {
      const key = `${context}:${name}`;
      if (!warned.has(key)) {
        warned.add(key);
        warnings.push(`Dropped unsafe CSS declaration "${name}" on page "${context}" during export.`);
      }
      continue;
    }
    out[name] = value;
  }
  return out;
}

function expandPage(project: ProjectFile, page: PageFile, warnings: string[] = [], warnedCss = new Set<string>()): ExpandedPage {
  const enabled = sortBreakpoints(project.breakpoints).filter((bp) => bp.enabled);
  const levels: (string | null)[] = [null, ...enabled.map((bp) => bp.id)];

  // Shared chrome (SPEC-0006 R4/M7.6): core helper composes header/footer
  // instances around the page root (canvas uses the same composition).
  const { root: effectiveRoot, missing: missingChrome } = composeChrome(project, page, page.root, uid);
  for (const missingId of missingChrome) {
    warnings.push(`Chrome component "${missingId}" was not found (skipped in export).`);
  }

  const expandedLevels = levels.map((level) => {
    try {
      return expandComponentInstances(effectiveRoot, project.components, project.breakpoints, level);
    } catch (error) {
      throw new Error(`Page "${page.name}": ${error instanceof Error ? error.message : 'component expansion failed'}`);
    }
  });

  const classByNodeId = new Map<string, string>();
  walkNodes(expandedLevels[0], (node) => {
    if (!classByNodeId.has(node.id)) classByNodeId.set(node.id, nodeClassName(page.slug, node.id));
  });

  const stylesByLevel = expandedLevels.map((root, levelIndex) => {
    const level = levels[levelIndex];
    const byId = new Map<string, SceneNode>();
    walkNodes(root, (node) => byId.set(node.id, node));
    const styles = new Map<string, Record<string, string>>();
    for (const [id, className] of classByNodeId) {
      void className;
      const node = byId.get(id);
      if (!node) continue;
      const def = resolveNodeDef(node.type);
      const props = resolveEffectiveProps(node, project.breakpoints, level);
      styles.set(id, safeDeclarations(resolveStyle(def, node, props), warnings, warnedCss, page.slug || 'home'));
    }
    // Radial placement (SPEC-0008 A2): parent-aware per level, composed with
    // each child's own transform; pseudo children are not ring members.
    const applyRadial = (node: SceneNode): void => {
      const eff = resolveEffectiveProps(node, project.breakpoints, level);
      if (isRadialContainer(node, eff)) {
        const input = radialInputFrom(eff);
        const kids = node.children.filter((child) => !isPseudoType(child.type));
        kids.forEach((child, index) => {
          const decls = styles.get(child.id);
          if (!decls) return;
          const place = radialChildDeclarations(index, kids.length, input);
          decls.position = place.position;
          decls.left = place.left;
          decls.top = place.top;
          decls.transform = place.transform + (decls.transform ? ` ${decls.transform}` : '');
        });
      }
      for (const child of node.children) applyRadial(child);
    };
    applyRadial(root);
    return styles;
  });

  const extraRulesByLevel = expandedLevels.map((root, levelIndex) => {
    const level = levels[levelIndex];
    const extras = new Map<string, Record<string, string>>();
    const heightContext = page.slug || 'home';
    walkNodes(root, (node) => {
      if (isPseudoType(node.type)) return;
      const def = resolveNodeDef(node.type);
      for (const state of INTERACTIVE_STATES) {
        const decls = stateStyleDeclarations(def, node, state);
        if (Object.keys(decls).length > 0) {
          extras.set(
            `${node.id}|:${state}`,
            safeDeclarations(decls, warnings, warnedCss, heightContext),
          );
        }
      }
      for (const child of node.children) {
        if (!isPseudoType(child.type)) continue;
        const suffix = child.type === 'pseudo-before' ? '::before' : '::after';
        const props = resolveEffectiveProps(child, project.breakpoints, level);
        const decls = pseudoStyleDeclarations(child, props);
        if (Object.keys(decls).length > 0) {
          extras.set(
            `${node.id}|${suffix}`,
            safeDeclarations(decls, warnings, warnedCss, heightContext),
          );
        }
      }
    });
    return extras;
  });

  return { page, baseRoot: expandedLevels[0], stylesByLevel, classByNodeId, extraRulesByLevel };
}

function cssRule(selector: string, declarations: Record<string, string>): string {
  const body = Object.entries(declarations)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');
  return `${selector} {\n${body}\n}`;
}

function fmtPct(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function fmtSecs(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

/** Resolve an authored node id to its expanded class (exact, else unique __suffix). */
function animationClassFor(page: ExpandedPage, nodeId: string): string | undefined {
  const exact = page.classByNodeId.get(nodeId);
  if (exact) return exact;
  const suffix = `__${nodeId}`;
  const matches = [...page.classByNodeId.entries()]
    .filter(([id]) => id.endsWith(suffix))
    .map(([, className]) => className);
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * CSS animation blocks (SPEC-0008 A5): one `@keyframes` per (clip, node
 * class) merging that node's tracks, `animation` bindings for autoplay
 * clips only, and a reduced-motion override for every bound class.
 * Non-autoplay keyframes are emitted unbound (trigger playback is A6).
 */
function animationCssBlocks(expanded: ExpandedPage[]): string[] {
  const blocks: string[] = [];
  const animatedClasses: string[] = [];
  for (const page of expanded) {
    const clips = page.page.animations ?? [];
    if (clips.length === 0) continue;
    const byId = new Map<string, SceneNode>();
    walkNodes(page.baseRoot, (node) => byId.set(node.id, node));
    const expandedIdByClass = new Map<string, string>();
    for (const [id, className] of page.classByNodeId) expandedIdByClass.set(className, id);

    for (const clip of clips) {
      if (clip.duration <= 0) continue;
      const classNames = new Set<string>();
      for (const track of clip.tracks) {
        const className = animationClassFor(page, track.nodeId);
        if (className) classNames.add(className);
      }
      for (const className of classNames) {
        const expandedId = expandedIdByClass.get(className);
        const node = expandedId ? byId.get(expandedId) : undefined;
        if (!node) continue;
        const def = resolveNodeDef(node.type);
        const stops = new Map<number, { decls: Record<string, string>; timing?: string }>();
        for (const track of clip.tracks) {
          if (animationClassFor(page, track.nodeId) !== className) continue;
          const cssName = def.properties.find((p) => p.name === track.property)?.css;
          if (!cssName) continue;
          for (const key of track.keys) {
            const stop = stops.get(key.at) ?? { decls: {} };
            stop.decls[cssName] = formatPropertyValue(key.value);
            if (key.easing && !stop.timing) stop.timing = key.easing;
            stops.set(key.at, stop);
          }
        }
        if (stops.size === 0) continue;
        const sorted = [...stops.entries()].sort((a, b) => a[0] - b[0]);
        const name = `wb-${sanitizeClassPart(clip.id)}-${className}`;
        const lines = sorted.map(([at, stop], index) => {
          const decls = { ...stop.decls };
          if (index < sorted.length - 1) {
            decls['animation-timing-function'] = stop.timing ?? 'linear';
          }
          return cssRule(`  ${fmtPct((at / clip.duration) * 100)}%`, decls);
        });
        blocks.push(`@keyframes ${name} {\n${lines.join('\n')}\n}`);
        if (clip.autoplay) {
          blocks.push(
            cssRule(`.${className}`, {
              animation: `${name} ${fmtSecs(clip.duration)}s ${clip.loop ? 'infinite' : '1'}`,
            }),
          );
          if (!animatedClasses.includes(className)) animatedClasses.push(className);
        }
      }
    }
  }
  if (animatedClasses.length > 0) {
    blocks.push(
      `@media (prefers-reduced-motion: reduce) {\n  ${animatedClasses.map((c) => `.${c}`).join(', ')} {\n    animation: none;\n  }\n}`,
    );
  }
  return blocks;
}

function buildStylesheet(
  project: ProjectFile,
  expanded: ExpandedPage[],
  options: { animations?: boolean } = {},
): string {
  const enabled = sortBreakpoints(project.breakpoints).filter((bp) => bp.enabled);
  const blocks: string[] = [];
  const tokenCss = tokensToCss(project.tokens);
  if (tokenCss) blocks.push(tokenCss);
  // Zero browser-default spacing so the exported page matches the canvas.
  // Generated node classes are more specific than this reset, so authored
  // margins/padding still win.
  blocks.push('*,\n*::before,\n*::after {\n  box-sizing: border-box;\n  margin: 0;\n  padding: 0;\n}');
  // Give the Body root a definite containing block so its `min-height: 100%`
  // fills the viewport (children can then expand into the leftover space).
  blocks.push('html {\n  height: 100%;\n}');
  blocks.push('body {\n  margin: 0;\n}');

  const selectorFor = (page: ExpandedPage, key: string): string => {
    const sep = key.indexOf('|');
    const id = key.slice(0, sep);
    const suffix = key.slice(sep + 1);
    const className = page.classByNodeId.get(id);
    return className ? `.${className}${suffix}` : '';
  };
  const diffOf = (prev: Record<string, string>, curr: Record<string, string>): Record<string, string> => {
    const diff: Record<string, string> = {};
    for (const [name, value] of Object.entries(curr)) {
      if (prev[name] !== value) diff[name] = value;
    }
    // A declaration present at the narrower level but gone here must be
    // reset explicitly, or the cascade keeps the old value.
    for (const name of Object.keys(prev)) {
      if (!(name in curr)) diff[name] = 'initial';
    }
    return diff;
  };

  for (const page of expanded) {
    for (const [id, className] of page.classByNodeId) {
      // Emit the rule even when empty so every class in the HTML resolves.
      const base = page.stylesByLevel[0].get(id) ?? {};
      blocks.push(cssRule(`.${className}`, base));
    }
    for (const [key, decls] of page.extraRulesByLevel[0]) {
      const selector = selectorFor(page, key);
      if (selector) blocks.push(cssRule(selector, decls));
    }
  }
  enabled.forEach((bp, bpIndex) => {
    const level = bpIndex + 1;
    const rules: string[] = [];
    for (const page of expanded) {
      for (const [id, className] of page.classByNodeId) {
        const prev = page.stylesByLevel[level - 1].get(id) ?? {};
        const curr = page.stylesByLevel[level].get(id) ?? {};
        const diff = diffOf(prev, curr);
        if (Object.keys(diff).length > 0) rules.push(cssRule(`  .${className}`, diff));
      }
      const extraKeys = new Set([
        ...page.extraRulesByLevel[level - 1].keys(),
        ...page.extraRulesByLevel[level].keys(),
      ]);
      for (const key of extraKeys) {
        const prev = page.extraRulesByLevel[level - 1].get(key) ?? {};
        const curr = page.extraRulesByLevel[level].get(key) ?? {};
        const diff = diffOf(prev, curr);
        const selector = selectorFor(page, key);
        if (selector && Object.keys(diff).length > 0) rules.push(cssRule(`  ${selector}`, diff));
      }
    }
    if (rules.length > 0) {
      blocks.push(`@media (min-width: ${bp.width}px) {\n${rules.join('\n')}\n}`);
    }
  });
  if (options.animations !== false) {
    blocks.push(...animationCssBlocks(expanded));
  }
  return `${blocks.join('\n\n')}\n`;
}

interface RenderContext {
  slug: string;
  depth: number;
  classByNodeId: Map<string, string>;
  assetPaths: ReadonlySet<string>;
  warnings: string[];
  warnedRefs: Set<string>;
  /** Project page id -> slug, for typed link destinations (SPEC-0006 R1). */
  slugByPageId: ReadonlyMap<string, string>;
  /** Page slug -> element HTML ids present on that page (fragment checks). */
  idsBySlug: ReadonlyMap<string, ReadonlySet<string>>;
  /** Print export (SPEC-0007 S6): embed these asset bytes as data URIs. */
  embedAssetBytes?: Readonly<Record<string, Uint8Array>>;
  assetMimeByPath?: ReadonlyMap<string, string>;
  /** Print export: typed page links strip to "#" with a warning. */
  printMode?: boolean;
}

function stringProp(node: SceneNode, name: string): string {
  const value = node.props[name];
  return typeof value === 'string' ? value.trim() : '';
}

function warnOnce(ctx: Pick<RenderContext, 'warnings' | 'warnedRefs'>, key: string, message: string): void {
  if (ctx.warnedRefs.has(key)) return;
  ctx.warnedRefs.add(key);
  ctx.warnings.push(message);
}

/** Warn when a link fragment matches no element id on the target page. */
function validateFragment(ctx: RenderContext, targetSlug: string, fragment: string): void {
  if (!fragment) return;
  const ids = ctx.idsBySlug.get(targetSlug);
  if (ids && !ids.has(fragment)) {
    warnOnce(
      ctx,
      `frag:${targetSlug}#${fragment}`,
      `Link fragment "#${fragment}" matches no element id on page "${targetSlug || 'home'}".`,
    );
  }
}

/** Tags whose `src` may carry data: media (image contexts are inert). */
const DATA_MEDIA_TAGS = new Set(['img', 'source', 'video', 'audio']);
/** Tags where data:image/svg is inert (loaded as an image, never a document). */
const SVG_DATA_TAGS = new Set(['img', 'source']);

const MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  pdf: 'application/pdf',
  json: 'application/json',
  txt: 'text/plain',
};

function mimeForPath(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXTENSION[ext] ?? 'application/octet-stream';
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Asset URL for export: depth-relativised path, or an embedded data URI in print mode. */
function assetUrlFor(path: string, ctx: RenderContext): string {
  if (ctx.embedAssetBytes) {
    const bytes = ctx.embedAssetBytes[path];
    if (!bytes) {
      warnOnce(
        ctx,
        `embed:${path}`,
        `Asset "${path}" has no file bytes to embed in the print export (it will link to "#" in the file).`,
      );
      return '#';
    }
    const mime = ctx.assetMimeByPath?.get(path) ?? mimeForPath(path);
    return `data:${mime};base64,${bytesToBase64(bytes)}`;
  }
  if (!ctx.assetPaths.has(path) && !ctx.warnedRefs.has(path)) {
    ctx.warnedRefs.add(path);
    ctx.warnings.push(`Referenced asset "${path}" is not in the project (it will 404 in the exported site).`);
  }
  return relativizeAssetRef(path, ctx.depth);
}

function rewriteAssetAttr(name: string, value: string, ctx: RenderContext, tag: string): string {
  if (name === 'srcset') return rewriteSrcset(value, ctx);
  if (!URL_ATTRIBUTE_NAMES.has(name)) return value;
  const path = normalizeAssetRef(value);
  if (path) return assetUrlFor(path, ctx);
  // Scheme allowlist for everything else (review fix #4): javascript: etc.
  // never ship in exported HTML. data: media is gated by tag (SPEC-0006 R9):
  // iframe/embed documents must not receive data: URLs, and SVG data is
  // allowed only in inert image contexts (the favicon path opts in itself).
  const safe = sanitizeUrl(value, {
    allowDataMedia: name === 'poster' || DATA_MEDIA_TAGS.has(tag),
  });
  const svgBlocked =
    safe !== null && /^data:image\/svg/i.test(safe) && name !== 'poster' && !SVG_DATA_TAGS.has(tag);
  if (safe === null || svgBlocked) {
    warnOnce(
      ctx,
      `url:${value.slice(0, 60)}`,
      `Dropped unsafe URL "${value.slice(0, 60)}" in attribute ${name} during export.`,
    );
    return '#';
  }
  return safe;
}

/**
 * Rewrite a srcset candidate list (SPEC-0006 R9): whitespace tokenisation
 * (data URIs contain commas but no spaces), each URL asset-relativised or
 * scheme-sanitised like `src`, unsafe candidates dropped with a warning.
 */
function rewriteSrcset(value: string, ctx: RenderContext): string {
  const tokens = value.split(/\s+/).filter(Boolean);
  const candidates: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    let url = tokens[i++];
    const descriptors: string[] = [];
    if (url.endsWith(',')) {
      url = url.replace(/,+$/, '');
    } else {
      while (i < tokens.length) {
        const token = tokens[i++];
        if (token.endsWith(',')) {
          const descriptor = token.replace(/,+$/, '');
          if (descriptor) descriptors.push(descriptor);
          break;
        }
        descriptors.push(token);
      }
    }
    if (!url) continue;
    const path = normalizeAssetRef(url);
    let rewritten: string;
    if (path) {
      rewritten = assetUrlFor(path, ctx);
    } else {
      const safe = sanitizeUrl(url, { allowDataMedia: true });
      if (!safe) {
        warnOnce(
          ctx,
          `srcset:${url.slice(0, 60)}`,
          `Dropped unsafe srcset candidate "${url.slice(0, 60)}" during export.`,
        );
        continue;
      }
      rewritten = safe;
    }
    candidates.push(descriptors.length ? `${rewritten} ${descriptors.join(' ')}` : rewritten);
  }
  return candidates.join(', ');
}

function renderNode(node: SceneNode, ctx: RenderContext, indent: number, inline = false): string {
  const def = resolveNodeDef(node.type);
  const pad = '  '.repeat(indent);
  const className = ctx.classByNodeId.get(node.id) ?? nodeClassName(ctx.slug, node.id);
  const attributes = resolveAttributes(def, node);
  const content = resolveContent(def, node);
  // Rich-HTML content (SPEC-0006 R22) is sanitized, not escaped, before it
  // reaches the page; every other content prop stays plain text.
  const contentProperty = def.properties.find((property) => property.content);
  const richContent = contentProperty?.hint === PropertyHint.RichHtml;

  // Form providers (SPEC-0006 M7.7): Netlify/Formspree markup injected here;
  // `provider`/`honeypot` are consumed props (no attr of their own).
  const formInjected: string[] = [];
  if (def.tag === 'form') {
    const provider = stringProp(node, 'provider');
    if (provider === 'netlify') {
      attributes['data-netlify'] = 'true';
      if (!attributes.name) attributes.name = `form-${sanitizeClassPart(node.id)}`;
      formInjected.push(`<input type="hidden" name="form-name" value="${escapeAttr(attributes.name)}" />`);
      if (node.props.honeypot === true) {
        attributes['data-honeypot'] = 'bot-field';
        formInjected.push('<input type="hidden" name="bot-field" />');
      }
    } else if (provider === 'formspree' && node.props.honeypot === true) {
      formInjected.push('<input type="hidden" name="_gotcha" />');
    }
  }

  // Typed link destination (SPEC-0006 R1): a consumed page-id prop resolves
  // to a depth-correct href here; the authored href string stays the
  // external/asset fallback. A fragment without a page targets this page.
  const linkPageId = stringProp(node, 'href-page-id');
  const linkFragment = stringProp(node, 'href-fragment');
  let overrideHref: string | null = null;
  let isCurrentPageLink = false;
  if (linkPageId) {
    const targetSlug = ctx.slugByPageId.get(linkPageId);
    if (targetSlug !== undefined) {
      overrideHref = pageHref(ctx.slug, targetSlug);
      if (linkFragment) overrideHref += `#${linkFragment}`;
      validateFragment(ctx, targetSlug, linkFragment);
      isCurrentPageLink = targetSlug === ctx.slug;
      if (ctx.printMode) {
        warnOnce(
          ctx,
          `printlink:${linkPageId}`,
          'Links are not exported in print designs (href set to "#").',
        );
        overrideHref = '#';
        isCurrentPageLink = false;
      }
    } else {
      warnOnce(
        ctx,
        `page:${linkPageId}`,
        `Link points to missing page "${linkPageId}" (it will link to "#" in the exported site).`,
      );
      overrideHref = '#';
    }
  } else if (linkFragment) {
    overrideHref = `#${linkFragment}`;
    validateFragment(ctx, ctx.slug, linkFragment);
    isCurrentPageLink = true;
  }

  const attrParts = [`class="${escapeAttr(className)}"`];
  for (const [name, value] of Object.entries(attributes)) {
    if (name === 'href' && overrideHref === null && value.startsWith('#') && value.length > 1) {
      validateFragment(ctx, ctx.slug, value.slice(1));
    }
    const rendered =
      name === 'href' && overrideHref !== null ? overrideHref : rewriteAssetAttr(name, value, ctx, def.tag);
    attrParts.push(`${name}="${escapeAttr(rendered)}"`);
  }
  if (overrideHref !== null && !('href' in attributes)) {
    attrParts.push(`href="${escapeAttr(overrideHref)}"`);
  }
  if (isCurrentPageLink && !('aria-current' in attributes)) attrParts.push('aria-current="page"');
  if (def.tag === 'iframe' && !('sandbox' in attributes)) attrParts.push('sandbox=""');
  const open = `<${def.tag} ${attrParts.join(' ')}`;
  if (VOID_TAGS.has(def.tag)) return inline ? `${open} />` : `${pad}${open} />`;

  // Mixed content (SPEC-0006 R19): the parent's text prop is the leading run;
  // phrasing children follow it in document order with no block whitespace.
  // Block children keep the ordinary indented layout.
  const inlineParts: string[] = [];
  if (content) inlineParts.push(richContent ? sanitizeSnippetHtml(content).html : escapeHtml(content));
  const blockParts: string[] = [];
  // Pseudo nodes never become elements; they exist only as CSS rules.
  for (const child of node.children) {
    if (isPseudoType(child.type)) continue;
    if (isInlineNodeType(child.type)) inlineParts.push(renderNode(child, ctx, 0, true));
    else blockParts.push(renderNode(child, ctx, indent + 1));
  }
  if (inline) return `${open}>${inlineParts.join('')}${blockParts.join('')}</${def.tag}>`;

  const inner: string[] = [...blockParts];
  if (inlineParts.length > 0) inner.unshift(`${pad}  ${inlineParts.join('')}`);
  if (formInjected.length > 0) {
    inner.splice(0, 0, ...formInjected.map((injected) => `${pad}  ${injected}`));
  }
  if (inner.length === 0) return `${pad}${open}></${def.tag}>`;
  return `${pad}${open}>\n${inner.join('\n')}\n${pad}</${def.tag}>`;
}

function relFromPage(path: string, depth: number): string {
  const normalized = normalizeAssetRef(path) ?? path;
  if (normalizeAssetRef(path)) return relativizeAssetRef(normalized, depth);
  return path;
}

function settingsBaseUrl(project: ProjectFile): string | null {
  const raw = project.settings.baseUrl?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    // Normalized href (userinfo/query/fragment dropped by rebuild below).
    return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

/** og:image must be absolute when a baseUrl exists (review fix #14). */
function socialImageUrl(project: ProjectFile, value: string, depth: number): string {
  const assetPath = normalizeAssetRef(value);
  if (assetPath) {
    const encoded = assetPath.split('/').map(encodeURIComponent).join('/');
    const base = settingsBaseUrl(project);
    return base ? `${base}/${encoded}` : relativizeAssetRef(assetPath, depth);
  }
  const safe = sanitizeUrl(value);
  if (!safe) return '';
  if (/^https?:\/\//i.test(safe)) return safe;
  const base = settingsBaseUrl(project);
  return base ? `${base}/${safe.replace(/^\/+/, '')}` : relFromPage(safe, depth);
}

interface PageHtmlOptions {
  titleOverride?: string;
  /** Runtime key (`data-page`) when this page ships interaction actions. */
  runtimeKey?: string;
  /** 404 page: robots noindex, no canonical/description/og copy (SPEC-0006 R8). */
  noindex?: boolean;
  /** Slug canonical/og:url point at (root alias points at the real home slug). */
  canonicalSlug?: string;
}

/** Relative href from a page at `fromDepth` to another page's output file. */
function pageHref(fromSlug: string, toSlug: string): string {
  const target = toSlug === '' ? 'index.html' : `${toSlug}/index.html`;
  return `${'../'.repeat(pageDepth(fromSlug))}${target}`;
}

/**
 * Collect runtime entries for one expanded page (M6 #44). Targets are
 * same-page node ids; navigate resolves page ids to relative hrefs and
 * URLs through the sanitizer (unsafe schemes produce no entry action).
 */
function collectRuntimeEntries(
  project: ProjectFile,
  expanded: ExpandedPage,
  depthSlug: string,
  warnCtx?: Pick<RenderContext, 'warnings' | 'warnedRefs' | 'assetPaths'>,
): RuntimeActionEntry[] {
  const slugByPageId = new Map(project.pages.map((entry) => [entry.id, entry.slug]));
  const byId = new Map<string, SceneNode>();
  walkNodes(expanded.baseRoot, (node) => byId.set(node.id, node));
  const entries: RuntimeActionEntry[] = [];
  walkNodes(expanded.baseRoot, (node) => {
    if (!node.actions) return;
    const sourceClass = expanded.classByNodeId.get(node.id);
    if (!sourceClass) return;
    for (const action of node.actions) {
      const entry: RuntimeActionEntry = {
        source: `.${sourceClass}`,
        trigger: action.trigger,
        kind: action.kind,
      };
      if (action.kind === 'navigate') {
        if (action.pageId && slugByPageId.has(action.pageId)) {
          entry.href = pageHref(depthSlug, slugByPageId.get(action.pageId) as string);
        } else if (action.url) {
          // Same relativise-or-sanitise treatment as attributes (SPEC-0006
          // R9): an authored asset path must resolve from this page's depth.
          const assetPath = normalizeAssetRef(action.url);
          if (assetPath) {
            if (warnCtx && !warnCtx.assetPaths.has(assetPath)) {
              warnOnce(
                warnCtx,
                assetPath,
                `Referenced asset "${assetPath}" is not in the project (it will 404 in the exported site).`,
              );
            }
            entry.href = relativizeAssetRef(assetPath, pageDepth(depthSlug));
          } else {
            const safe = sanitizeUrl(action.url);
            if (!safe) {
              if (warnCtx) {
                warnOnce(
                  warnCtx,
                  `navurl:${action.url.slice(0, 60)}`,
                  `Dropped unsafe navigate URL "${action.url.slice(0, 60)}" during export.`,
                );
              }
              continue;
            }
            entry.href = safe;
          }
        } else {
          continue;
        }
      } else if (action.kind === 'play-animation') {
        const clip = expanded.page.animations?.find((c) => c.id === action.targetId);
        if (!clip) {
          if (warnCtx) {
            warnOnce(
              warnCtx,
              `anim:${action.targetId ?? ''}`,
              `Play-animation action targets missing clip "${action.targetId ?? ''}" (skipped in export).`,
            );
          }
          continue;
        }
        const animations: RuntimeAnimation[] = [];
        for (const track of clip.tracks) {
          const className = animationClassFor(expanded, track.nodeId);
          if (!className) continue;
          const expandedId = [...expanded.classByNodeId.entries()].find(([, c]) => c === className)?.[0];
          const node = expandedId ? byId.get(expandedId) : undefined;
          if (!node) continue;
          const cssName = resolveNodeDef(node.type).properties.find((p) => p.name === track.property)?.css;
          if (!cssName) continue;
          const keyframes = trackKeyframes(track, cssName, clip.duration);
          if (keyframes.length === 0) continue;
          animations.push({
            target: `.${className}`,
            keyframes,
            duration: clip.duration * 1000,
            iterations: clip.loop ? 'infinite' : 1,
          });
        }
        if (animations.length === 0) continue;
        entry.animations = animations;
      } else if (
        action.kind === 'carousel-prev' ||
        action.kind === 'carousel-next' ||
        action.kind === 'carousel-go-to'
      ) {
        if (!action.targetId) continue;
        const trackClass = animationClassFor(expanded, action.targetId);
        if (!trackClass) continue;
        const trackExpandedId = [...expanded.classByNodeId.entries()].find(([, c]) => c === trackClass)?.[0];
        const trackNode = trackExpandedId ? byId.get(trackExpandedId) : undefined;
        entry.target = `.${trackClass}`;
        entry.loop = trackNode?.props['carousel-loop'] === true;
        if (action.kind === 'carousel-go-to') entry.index = action.index ?? 0;
        const dots: { index: number; selector: string }[] = [];
        walkNodes(expanded.baseRoot, (n) => {
          for (const inner of n.actions ?? []) {
            if (inner.kind !== 'carousel-go-to' || inner.targetId !== action.targetId) continue;
            const srcClass = expanded.classByNodeId.get(n.id);
            if (srcClass) dots.push({ index: inner.index ?? 0, selector: `.${srcClass}` });
          }
        });
        entry.dots = dots.filter(
          (dot, i) => dots.findIndex((o) => o.index === dot.index && o.selector === dot.selector) === i,
        );
      } else {
        if (!action.targetId) continue;
        const targetClass = expanded.classByNodeId.get(action.targetId);
        const targetNode = byId.get(action.targetId);
        if (!targetClass || !targetNode) continue;
        entry.target = `.${targetClass}`;
        if (action.kind === 'show' || action.kind === 'toggle') {
          entry.display = naturalDisplay(targetNode);
        }
      }
      entries.push(entry);
    }
  });
  return entries;
}

function renderPageHtml(
  project: ProjectFile,
  expanded: ExpandedPage,
  ctx: RenderContext,
  options: PageHtmlOptions = {},
): string {
  const { page } = expanded;
  const depth = ctx.depth;
  const title = options.titleOverride ?? (page.title?.trim() ? page.title : page.name);
  const description = options.noindex
    ? ''
    : page.description?.trim()
      ? page.description
      : project.settings.description?.trim()
        ? project.settings.description
        : '';
  const baseUrl = settingsBaseUrl(project);
  const canonicalSlug = options.canonicalSlug ?? page.slug;
  const canonicalUrl =
    baseUrl && !options.noindex
      ? `${baseUrl}/${canonicalSlug ? `${canonicalSlug.split('/').map(encodeURIComponent).join('/')}/` : ''}`
      : null;
  const lines: string[] = [
    '<!doctype html>',
    `<html lang="${escapeAttr(project.settings.language || 'en')}">`,
    '<head>',
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1" />',
    `  <title>${escapeHtml(title)}</title>`,
  ];
  if (description) {
    lines.push(`  <meta name="description" content="${escapeAttr(description)}" />`);
  }
  if (options.noindex) {
    lines.push('  <meta name="robots" content="noindex" />');
  }
  if (canonicalUrl) {
    lines.push(`  <link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`);
    lines.push(`  <meta property="og:title" content="${escapeAttr(title)}" />`);
    if (description) {
      lines.push(`  <meta property="og:description" content="${escapeAttr(description)}" />`);
    }
    lines.push('  <meta property="og:type" content="website" />');
    lines.push(`  <meta property="og:url" content="${escapeAttr(canonicalUrl)}" />`);
  }
  if (project.settings.favicon) {
    const favicon = sanitizeUrl(relFromPage(project.settings.favicon, depth), { allowDataMedia: true }) ?? '';
    if (favicon) {
      lines.push(`  <link rel="icon" href="${escapeAttr(favicon)}" />`);
    }
  }
  lines.push(`  <link rel="stylesheet" href="${escapeAttr(depth > 0 ? `${'../'.repeat(depth)}styles.css` : 'styles.css')}" />`);
  const ogImage = !options.noindex && page.socialImage ? socialImageUrl(project, page.socialImage, depth) : '';
  if (ogImage) {
    lines.push(`  <meta property="og:image" content="${escapeAttr(ogImage)}" />`);
  }
  lines.push('</head>');
  // The page root is the real <body> (its class/style live on it), so render
  // it directly instead of wrapping it in a second body element.
  const rootHtml = renderNode(expanded.baseRoot, ctx, 0);
  const scriptLine =
    options.runtimeKey !== undefined
      ? `  <script src="${escapeAttr(depth > 0 ? `${'../'.repeat(depth)}runtime.js` : 'runtime.js')}" data-page="${escapeAttr(options.runtimeKey)}"></script>`
      : '';
  lines.push(
    scriptLine ? rootHtml.replace(/<\/body>$/, `${scriptLine}\n</body>`) : rootHtml,
    '</html>',
    '',
  );
  return lines.join('\n');
}

/**
 * Publish-readiness warnings (SPEC-0006 M7.7, reviewer F5/F8): duplicate
 * element ids, dangling label `for`, unlabeled controls, skipped heading
 * levels, multiple `<h1>`/`<main>`. Guidance only — warnings never block
 * export, and common patterns (h2-first pages, no `<main>`) stay silent.
 */
function collectPublishWarnings(expanded: ExpandedPage, warnings: string[], warned: Set<string>): void {
  const ctx = expanded.page.slug || 'home';
  const warn = (key: string, message: string) => {
    const dedupeKey = `${ctx}:${key}`;
    if (warned.has(dedupeKey)) return;
    warned.add(dedupeKey);
    warnings.push(message);
  };
  const idCounts = new Map<string, number>();
  const labelFors = new Set<string>();
  const controls: { id: string; name: string; tag: string; type: string; inLabel: boolean }[] = [];
  const headings: number[] = [];
  let mainCount = 0;

  const walk = (node: SceneNode, inLabel: boolean): void => {
    const def = resolveNodeDef(node.type);
    const id = stringProp(node, 'id');
    if (id) idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
    if (def.tag === 'label') {
      const forValue = stringProp(node, 'for');
      if (forValue) labelFors.add(forValue);
    }
    if (def.tag === 'main') mainCount += 1;
    const headingMatch = /^h([1-6])$/.exec(def.tag);
    if (headingMatch) headings.push(Number(headingMatch[1]));
    const tabIndexValue = node.props['tabindex'];
    if (typeof tabIndexValue === 'number' && tabIndexValue > 0) {
      warn(
        `tab:${node.id}`,
        `Positive tab index (${tabIndexValue}) on page "${ctx}" breaks reading order — prefer DOM order.`,
      );
    }
    if (def.tag === 'input' || def.tag === 'select' || def.tag === 'textarea') {
      controls.push({
        id,
        name: stringProp(node, 'name'),
        tag: def.tag,
        type: def.tag === 'input' ? stringProp(node, 'type') || 'text' : def.tag,
        inLabel,
      });
    }
    const childInLabel = inLabel || def.tag === 'label';
    for (const child of node.children) walk(child, childInLabel);
  };
  walk(expanded.baseRoot, false);

  for (const [id, count] of idCounts) {
    if (count > 1) warn(`dup:${id}`, `Duplicate element id "${id}" appears ${count} times on page "${ctx}".`);
  }
  for (const forValue of labelFors) {
    if (!idCounts.has(forValue)) {
      warn(`label:${forValue}`, `Label on page "${ctx}" points to missing control id "${forValue}".`);
    }
  }
  for (const control of controls) {
    if (['hidden', 'submit', 'button', 'reset', 'image'].includes(control.type)) continue;
    const labeled = control.inLabel || (control.id !== '' && labelFors.has(control.id));
    if (!labeled) {
      warn(
        `ctl:${control.id || control.name || control.tag}`,
        `Form control <${control.tag}>${control.name ? ` name="${control.name}"` : ''} on page "${ctx}" has no associated label.`,
      );
    }
  }
  if (headings.length > 0 && headings[0] > 2) {
    warn('first-heading', `First heading on page "${ctx}" is <h${headings[0]}> (expected <h1> or <h2>).`);
  }
  let h1Count = 0;
  headings.forEach((level, index) => {
    if (level === 1) h1Count += 1;
    if (index > 0 && level > headings[index - 1] + 1) {
      warn(
        `skip:${index}`,
        `Heading level skips from <h${headings[index - 1]}> to <h${level}> on page "${ctx}".`,
      );
    }
  });
  if (h1Count > 1) warn('multi-h1', `Page "${ctx}" has ${h1Count} <h1> elements (expected at most one).`);
  if (mainCount > 1) warn('main', `Page "${ctx}" has ${mainCount} <main> elements (expected at most one).`);
}

/**
 * Export the whole project as a static file tree. Asset files are copied
 * for manifest entries that have bytes; missing referenced assets produce
 * warnings but never block the export (Q17).
 */
export function exportSite(
  project: ProjectFile,
  pages: Record<string, PageFile>,
  assetBytes: Record<string, Uint8Array>,
): SiteExport {
  const orderedPages: PageFile[] = [];
  const expansionWarnings: string[] = [];
  // Reserved slugs: every authored page slug (templates included — their
  // base becomes the item prefix, and a collision means a skipped item).
  const reservedSlugs = new Set<string>();
  for (const entry of project.pages) {
    const page = pages[entry.id];
    if (page && page.kind !== 'print') reservedSlugs.add(page.slug);
  }
  for (const entry of project.pages) {
    const page = pages[entry.id];
    if (!page) throw new Error(`Missing page file for entry "${entry.id}".`);
    // Print designs are not web pages (SPEC-0007 R9): excluded from the site
    // tree, sitemap and home/404 alias at this single filtering point.
    if (page.kind === 'print') continue;
    // Collection templates (M10): replaced by one generated page per item.
    if (page.collectionTemplate) {
      const { pages: generated, warnings } = expandCollectionTemplate(project, page, reservedSlugs);
      expansionWarnings.push(...warnings);
      orderedPages.push(...generated);
      continue;
    }
    orderedPages.push(page);
  }
  if (orderedPages.length === 0) throw new Error('Cannot export a project with no web pages.');

  const warnings: string[] = [...expansionWarnings];
  const manifestPaths = new Set((project.assets ?? []).map((a) => a.path));

  // Missing-bytes / dangling-reference warnings (deduplicated by path).
  const refCounts = collectAssetReferenceCounts(
    project,
    Object.fromEntries(orderedPages.map((page) => [page.id, page])),
  );
  const warnedRefs = new Set<string>();
  for (const path of [...refCounts.keys()].sort()) {
    if (!manifestPaths.has(path)) {
      warnedRefs.add(path);
      warnings.push(`Referenced asset "${path}" is not in the project (it will 404 in the exported site).`);
    }
  }
  for (const asset of project.assets ?? []) {
    if (!assetBytes[asset.path] && !warnedRefs.has(asset.path)) {
      warnedRefs.add(asset.path);
      warnings.push(`Asset "${asset.path}" has no file and cannot be included in the export.`);
    }
  }

  const expanded = orderedPages.map((page) => expandPage(project, page, warnings));

  // Typed link destinations (SPEC-0006 R1/R2): page id -> slug resolution and
  // per-page element ids for fragment validation, over the expanded trees.
  const slugByPageId = new Map(project.pages.map((entry) => [entry.id, entry.slug]));
  const idsBySlug = new Map<string, ReadonlySet<string>>();
  for (const exp of expanded) {
    const ids = new Set<string>();
    walkNodes(exp.baseRoot, (node) => {
      const id = stringProp(node, 'id');
      if (id) ids.add(id);
    });
    idsBySlug.set(exp.page.slug, ids);
  }

  const publishWarned = new Set<string>();
  for (const exp of expanded) collectPublishWarnings(exp, warnings, publishWarned);

  // Sanitized class names must stay unique across the shared stylesheet
  // (slugs a-b vs a/b, ids with separators) — fail loudly instead of
  // silently merging unrelated rules (review fix #13).
  const classOwners = new Map<string, string>();
  for (const exp of expanded) {
    for (const [id, className] of exp.classByNodeId) {
      const owner = `${JSON.stringify(exp.page.slug)}:${id}`;
      const existing = classOwners.get(className);
      if (existing && existing !== owner) {
        throw new Error(
          `CSS class collision: "${className}" would be generated for both ${existing} and ${owner}. Rename a page slug or node id.`,
        );
      }
      classOwners.set(className, owner);
    }
  }

  const files: Record<string, string | Uint8Array> = {};
  files['styles.css'] = buildStylesheet(project, expanded);

  const homePage = orderedPages.find((p) => p.slug === '') ?? orderedPages[0];
  const homeExpanded = expanded[orderedPages.indexOf(homePage)];

  // Interaction runtime (M6 #44): collected per page; the file is only
  // emitted when at least one page has actions (zero JS otherwise).
  const runtimeEntries: Record<string, RuntimeActionEntry[]> = {};
  for (const exp of expanded) {
    runtimeEntries[exp.page.slug] = collectRuntimeEntries(project, exp, exp.page.slug, {
      warnings,
      warnedRefs,
      assetPaths: manifestPaths,
    });
  }

  for (const exp of expanded) {
    const ctx: RenderContext = {
      slug: exp.page.slug,
      depth: pageDepth(exp.page.slug),
      classByNodeId: exp.classByNodeId,
      assetPaths: manifestPaths,
      warnings,
      warnedRefs,
      slugByPageId,
      idsBySlug,
    };
    files[pageOutputPath(exp.page.slug)] = renderPageHtml(project, exp, ctx, {
      runtimeKey: (runtimeEntries[exp.page.slug]?.length ?? 0) > 0 ? exp.page.slug : undefined,
    });
  }

  // Root-depth alias of the home page: serves both the fallback index.html
  // (when no '' slug exists, Q20) and 404.html (Q11). Its classes use the
  // `home` prefix; when the home slug is '' those are the page's own classes
  // and no extra stylesheet entry is needed.
  const rootClasses = new Map<string, string>();
  for (const id of homeExpanded.classByNodeId.keys()) rootClasses.set(id, nodeClassName('', id));
  // The alias must not collide with another page's n-home- classes either
  // (e.g. a page literally slugged "home" sharing a node id).
  if (homePage.slug !== '') {
    for (const [id, className] of rootClasses) {
      const owner = classOwners.get(className);
      if (owner && owner !== `${JSON.stringify(homePage.slug)}:${id}`) {
        throw new Error(`CSS class collision: "${className}" would be generated for both ${owner} and the home alias. Rename a page slug or node id.`);
      }
    }
  }
  const rootExp: ExpandedPage = { ...homeExpanded, page: { ...homePage, slug: '' }, classByNodeId: rootClasses };
  // The root alias shares the home tree, so its fragment targets are the
  // home page's ids under the '' key (SPEC-0006 R1 alias safety).
  if (homePage.slug !== '' && !idsBySlug.has('')) {
    idsBySlug.set('', idsBySlug.get(homePage.slug) ?? new Set<string>());
  }
  const rootCtx: RenderContext = {
    slug: '',
    depth: 0,
    classByNodeId: rootClasses,
    assetPaths: manifestPaths,
    warnings,
    warnedRefs,
    slugByPageId,
    idsBySlug,
  };
  // The root alias renders home classes under the `home` prefix, so its
  // runtime entries get their own key and selectors.
  const aliasEntries =
    homePage.slug === ''
      ? []
      : collectRuntimeEntries(project, rootExp, '', { warnings, warnedRefs, assetPaths: manifestPaths });
  if (homePage.slug !== '') {
    runtimeEntries['__root__'] = aliasEntries;
    files['index.html'] = renderPageHtml(project, rootExp, rootCtx, {
      runtimeKey: aliasEntries.length > 0 ? '__root__' : undefined,
      canonicalSlug: homePage.slug,
    });
    files['styles.css'] = buildStylesheet(project, [...expanded, rootExp]);
  }
  files['404.html'] = renderPageHtml(project, rootExp, rootCtx, {
    titleOverride: `404 — ${project.name}`,
    noindex: true,
    runtimeKey:
      homePage.slug === ''
        ? (runtimeEntries['']?.length ?? 0) > 0
          ? ''
          : undefined
        : aliasEntries.length > 0
          ? '__root__'
          : undefined,
  });

  const runtimeScript = buildRuntimeScript(runtimeEntries);
  if (runtimeScript) files['runtime.js'] = runtimeScript;

  for (const asset of project.assets ?? []) {
    const bytes = assetBytes[asset.path];
    if (bytes) files[asset.path] = bytes;
  }

  const baseUrl = settingsBaseUrl(project);
  const robots = ['User-agent: *', 'Allow: /', ...(baseUrl ? ['', `Sitemap: ${baseUrl}/sitemap.xml`] : [])];
  files['robots.txt'] = `${robots.join('\n')}\n`;
  if (baseUrl) {
    const urls = orderedPages.map((page) => {
      const loc = page.slug === '' ? `${baseUrl}/` : `${baseUrl}/${page.slug}/`;
      return `  <url><loc>${escapeHtml(loc)}</loc></url>`;
    });
    files['sitemap.xml'] = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls,
      '</urlset>',
      '',
    ].join('\n');
  }

  return { files, warnings };
}

export interface PrintExport {
  filename: string;
  html: string;
  warnings: string[];
}

function fmtMm(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/**
 * Standalone print-design export (SPEC-0007 S6): one self-contained HTML
 * file — token vars and base-layer node classes inlined, `@page` trim +
 * margin, the sheet sized to the content box, project assets embedded as
 * data URIs, interactions and page links stripped with warnings. No
 * runtime JS. Throws for non-print pages.
 */
export function exportPrintPage(
  project: ProjectFile,
  page: PageFile,
  assetBytes: Record<string, Uint8Array>,
): PrintExport {
  if (page.kind !== 'print' || !page.printFormat) {
    throw new Error(`Page "${page.name}" is not a print design.`);
  }
  const format = page.printFormat;
  const warnings: string[] = [];
  const warnedRefs = new Set<string>();

  // Base layer only: a breakpoint-free clone keeps media diffs out entirely.
  const printProject: ProjectFile = { ...project, breakpoints: [] };
  delete printProject.chrome; // site chrome never appears on a printed sheet
  const expanded = expandPage(printProject, page, warnings);

  let actionCount = 0;
  walkNodes(expanded.baseRoot, (node) => {
    actionCount += node.actions?.length ?? 0;
  });
  if (actionCount > 0) {
    warnings.push(
      `Stripped ${actionCount} interaction${actionCount === 1 ? '' : 's'} — print designs are static.`,
    );
  }

  const ids = new Set<string>();
  walkNodes(expanded.baseRoot, (node) => {
    const id = stringProp(node, 'id');
    if (id) ids.add(id);
  });
  const ctx: RenderContext = {
    slug: page.slug,
    depth: pageDepth(page.slug),
    classByNodeId: expanded.classByNodeId,
    assetPaths: new Set((project.assets ?? []).map((asset) => asset.path)),
    warnings,
    warnedRefs,
    slugByPageId: new Map(project.pages.map((entry) => [entry.id, entry.slug])),
    idsBySlug: new Map([[page.slug, ids]]),
    embedAssetBytes: assetBytes,
    assetMimeByPath: new Map(
      (project.assets ?? []).flatMap((asset) => (asset.mime ? [[asset.path, asset.mime] as const] : [])),
    ),
    printMode: true,
  };

  const css = buildStylesheet(printProject, [expanded], { animations: false });
  const contentW = format.widthMm - format.marginMm * 2;
  const contentH = format.heightMm - format.marginMm * 2;
  const rootHtml = renderNode(expanded.baseRoot, ctx, 0).replace('<body class="', '<body class="print-sheet ');
  const title = page.title?.trim() ? page.title : page.name;
  const html = [
    '<!doctype html>',
    `<html lang="${escapeAttr(project.settings.language || 'en')}">`,
    '<head>',
    '  <meta charset="utf-8" />',
    `  <title>${escapeHtml(title)}</title>`,
    '  <style>',
    css +
      `@page { size: ${fmtMm(format.widthMm)}mm ${fmtMm(format.heightMm)}mm; margin: ${fmtMm(format.marginMm)}mm; }\n` +
      '* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }\n' +
      `.print-sheet { width: ${fmtMm(contentW)}mm; height: ${fmtMm(contentH)}mm; overflow: hidden; }\n` +
      '@media screen { .print-sheet { margin: 24px auto; } }\n' +
      '@media print { .print-sheet { margin: 0; break-inside: avoid; } }',
    '  </style>',
    '</head>',
    rootHtml,
    '</html>',
    '',
  ].join('\n');

  const filename = `${slugify(page.name) || 'print-design'}-${slugify(printFormatLabel(format))}.html`;
  return { filename, html, warnings };
}
