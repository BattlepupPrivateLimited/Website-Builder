/**
 * URL scheme guard for authored attribute values (M4 review fix): exported
 * sites and the editor canvas must never emit `javascript:`/`vbscript:`/
 * `blob:` (or other non-allowlisted schemes) from imported project data.
 * Relative references, fragments and http/https/mailto/tel pass; `data:`
 * media URLs (image/video/audio/font) pass only where media is expected.
 */

const LEADING_CONTROLS = /^[\u0000-\u0020]+/;
const SCHEME = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;

export function sanitizeUrl(value: string, options: { allowDataMedia?: boolean } = {}): string | null {
  const cleaned = value.replace(LEADING_CONTROLS, '');
  // Browsers strip tab/CR/LF anywhere in a URL before scheme parsing.
  const probe = cleaned.replace(/[\t\n\r]/g, '');
  const match = SCHEME.exec(probe);
  if (!match) return cleaned; // relative, fragment, protocol-relative-ish
  const scheme = match[1].toLowerCase();
  if (scheme === 'http' || scheme === 'https' || scheme === 'mailto' || scheme === 'tel') return cleaned;
  if (scheme === 'data' && options.allowDataMedia && /^data:(image|video|audio|font)\//i.test(probe)) {
    return cleaned;
  }
  return null;
}

/** Attribute names whose values are URLs in exported/canvas HTML. */
export const URL_ATTRIBUTE_NAMES = new Set(['src', 'href', 'action', 'poster', 'cite', 'formaction', 'srcset']);
