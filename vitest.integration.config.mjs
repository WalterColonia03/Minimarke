import { defineConfig } from 'vitest/config';
import VitestSummaryReporter from './scripts/ci/vitest-summary-reporter.mjs';

export default defineConfig({
  test: {
    name: 'integration',
    environment: 'node',
    include: ['tests/integration/**/*.test.{js,mjs}'],
    globals: false,
    fileParallelism: false,
    sequence: {
      concurrent: false,
    },
    testTimeout: 30000,
    hookTimeout: 30000,
    reporters: [
      'default',
      ['junit', { outputFile: 'reports/integration/junit.xml' }],
      ['json', { outputFile: 'reports/integration/results.json' }],
      new VitestSummaryReporter({
        layer: 'integration',
        junitPath: 'reports/integration/junit.xml',
        rawPath: 'reports/integration/results.json',
        coveragePath: null,
      }),
    ],
  },
});
