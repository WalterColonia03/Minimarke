import { randomBytes } from 'node:crypto';
import { defineConfig, devices } from '@playwright/test';

const e2ePort = Number(process.env.E2E_PORT || 4173);
const externalBaseUrl = process.env.E2E_BASE_URL || '';
// Los datos sintéticos y el servidor local pertenecen a la misma ejecución.
if (!externalBaseUrl && !process.env.JWT_SECRET) {
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
}
const baseURL = externalBaseUrl || `http://127.0.0.1:${e2ePort}`;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /.*\.spec\.(js|mjs)$/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  outputDir: 'reports/e2e/test-results',
  reporter: [
    ['list'],
    ['junit', { outputFile: 'reports/e2e/junit.xml' }],
    ['json', { outputFile: 'reports/e2e/results.json' }],
    ['html', { outputFolder: 'reports/e2e/html', open: 'never' }],
    ['./scripts/ci/playwright-summary-reporter.mjs'],
  ],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: externalBaseUrl
    ? undefined
    : {
        command: 'node tests/e2e/start-e2e-server.mjs',
        url: `${baseURL}/api/health`,
        reuseExistingServer: false,
        timeout: 60_000,
        stdout: 'pipe',
        stderr: 'pipe',
        env: {
          ...process.env,
          NODE_ENV: 'test',
          E2E_PORT: String(e2ePort),
          SERVE_CLIENT_DIST: 'true',
        },
      },
});
