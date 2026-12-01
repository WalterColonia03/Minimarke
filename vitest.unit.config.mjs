import { defineConfig } from 'vitest/config';
import VitestSummaryReporter from './scripts/ci/vitest-summary-reporter.mjs';

export default defineConfig({
  test: {
    name: 'unit',
    environment: 'node',
    include: ['tests/unit/**/*.test.{js,mjs}'],
    globals: false,
    clearMocks: true,
    restoreMocks: true,
    reporters: [
      'default',
      ['junit', { outputFile: 'reports/unit/junit.xml' }],
      ['json', { outputFile: 'reports/unit/results.json' }],
      new VitestSummaryReporter({
        layer: 'unit',
        junitPath: 'reports/unit/junit.xml',
        rawPath: 'reports/unit/results.json',
        coveragePath: 'reports/coverage/coverage-summary.json',
      }),
    ],
    coverage: {
      enabled: true,
      provider: 'v8',
      reportsDirectory: 'reports/coverage',
      reporter: ['text', 'html', 'lcov', 'json-summary'],
      include: [
        'server/services/caja.service.js',
        'server/middlewares/auth.middleware.js',
        'server/presenters/usuario.presenter.js',
        'client/src/utils/caja.js',
        'client/src/utils/roles.js',
        'scripts/db/guard.js',
      ],
      exclude: ['node_modules/**', 'tests/**', 'reports/**', 'client/dist/**'],
    },
  },
});
