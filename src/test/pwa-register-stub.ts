/**
 * Test-time stand-in for `virtual:pwa-register/react` (aliased in
 * vite.config's vitest config). The real module only exists inside the
 * VitePWA plugin pipeline; tests exercise the toast through an explicit
 * `vi.mock` instead. This stub keeps unrelated suites (App, axe) inert.
 */
export function useRegisterSW() {
  return {
    needRefresh: [false, () => {}] as const,
    offlineReady: [false, () => {}] as const,
    updateServiceWorker: async (_reloadPage?: boolean) => {},
  };
}
