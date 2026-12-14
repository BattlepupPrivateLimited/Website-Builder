import { describe, expect, it } from 'vitest';
import {
  INSTALL_DISMISSED_KEY,
  installButtonVisible,
  isStandaloneDisplay,
  readInstallDismissed,
  writeInstallDismissed,
} from './pwa';

describe('installButtonVisible', () => {
  it('shows only when a prompt is available and neither dismissed nor installed', () => {
    expect(installButtonVisible({ canPrompt: true, dismissed: false, installed: false })).toBe(true);
    expect(installButtonVisible({ canPrompt: false, dismissed: false, installed: false })).toBe(false);
    expect(installButtonVisible({ canPrompt: true, dismissed: true, installed: false })).toBe(false);
    expect(installButtonVisible({ canPrompt: true, dismissed: false, installed: true })).toBe(false);
  });
});

describe('install dismissal storage', () => {
  it('round-trips through storage', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    };
    expect(readInstallDismissed(storage)).toBe(false);
    writeInstallDismissed(storage);
    expect(map.get(INSTALL_DISMISSED_KEY)).toBe('1');
    expect(readInstallDismissed(storage)).toBe(true);
  });

  it('tolerates unavailable storage', () => {
    expect(readInstallDismissed(null)).toBe(false);
    expect(() => writeInstallDismissed(null)).not.toThrow();
    const throwing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(readInstallDismissed(throwing)).toBe(false);
    expect(() => writeInstallDismissed(throwing)).not.toThrow();
  });
});

describe('isStandaloneDisplay', () => {
  it('covers display-mode media and iOS navigator.standalone', () => {
    expect(isStandaloneDisplay(true, false)).toBe(true);
    expect(isStandaloneDisplay(false, true)).toBe(true);
    expect(isStandaloneDisplay(false, false)).toBe(false);
  });
});
