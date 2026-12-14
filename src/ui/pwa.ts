/**
 * Pure PWA install-visibility logic (SPEC-0004 R2 Q4) — kept free of DOM/React
 * so the dismissal and installed rules are unit-testable without a browser.
 */

export const INSTALL_DISMISSED_KEY = 'website-builder:install-dismissed';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface InstallVisibilityState {
  /** A deferred `beforeinstallprompt` prompt is waiting. */
  canPrompt: boolean;
  /** The user dismissed the install affordance (persisted). */
  dismissed: boolean;
  /** Already installed/running standalone. */
  installed: boolean;
}

/** The Install button is shown only while a prompt is available and neither
 *  dismissed nor already installed. */
export function installButtonVisible(state: InstallVisibilityState): boolean {
  return state.canPrompt && !state.dismissed && !state.installed;
}

export function readInstallDismissed(
  storage: StorageLike | null | undefined,
): boolean {
  try {
    return storage?.getItem(INSTALL_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeInstallDismissed(
  storage: StorageLike | null | undefined,
): void {
  try {
    storage?.setItem(INSTALL_DISMISSED_KEY, '1');
  } catch {
    // Storage may be unavailable (private mode); dismissal is best-effort.
  }
}

/** True when running as an installed app: `display-mode: standalone` media
 *  query, or iOS Safari's `navigator.standalone`. */
export function isStandaloneDisplay(
  mediaStandalone: boolean,
  navigatorStandalone: boolean,
): boolean {
  return mediaStandalone || navigatorStandalone;
}
