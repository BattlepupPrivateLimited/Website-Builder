/**
 * LHCI config (SPEC-0004 requirements 3–4): desktop preset — this is a
 * desktop-first editor — with warn-level assertions only. CI never blocks
 * on Lighthouse; scores are the signal. Local run:
 *   (build with BASE_PATH=/Website-Builder/ first, then) npm run lighthouse
 */
module.exports = {
  ci: {
    collect: {
      url: ['http://127.0.0.1:4173/Website-Builder/'],
      startServerCommand:
        'npm run preview -- --port 4173 --host 127.0.0.1 --strictPort',
      startServerReadyPattern: 'Local:',
      startServerReadyTimeout: 60000,
      numberOfRuns: 1,
      settings: {
        preset: 'desktop',
      },
    },
    assert: {
      assertions: {
        'categories:performance': ['warn', { minScore: 0.9 }],
        'categories:accessibility': ['warn', { minScore: 0.95 }],
        'categories:best-practices': ['warn', { minScore: 0.95 }],
        'categories:seo': ['warn', { minScore: 0.95 }],
      },
    },
    upload: {
      target: 'temporary-public-storage',
    },
  },
};
