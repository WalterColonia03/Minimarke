import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();

function getGitSha() {
  if (process.env.GITHUB_SHA && /^[0-9a-f]{40}$/i.test(process.env.GITHUB_SHA)) {
    return process.env.GITHUB_SHA;
  }
  try {
    return execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return 'unknown-sha';
  }
}

function getRunId() {
  return process.env.GITHUB_RUN_ID || `local-${new Date().toISOString().replace(/[:.]/g, '-')}`;
}

function getEnvironment() {
  if (process.env.GITHUB_EVENT_NAME === 'pull_request') return 'ci-pr';
  if (process.env.GITHUB_ACTIONS === 'true') return 'ci-main';
  return 'local';
}

function extractStableIds(text) {
  const matchAll = (re) => [...new Set((text.match(re) || []).map((s) => s.toUpperCase()))];
  const screens = [...new Set([...text.matchAll(/\[SCREEN:(\/[a-z0-9/_-]*)\]/gi)].map((m) => m[1]))];
  return {
    PU: matchAll(/\bPU-[A-Z]+-\d+\b/g),
    PI: matchAll(/\bPI-[A-Z]+-\d+\b/g),
    CP: matchAll(/\bCP-[A-Z]+-\d+\b/g),
    CA: matchAll(/\bCA-[A-Z]+-\d+(?:-OBJ)?\b/g),
    E2E: matchAll(/\bE2E-[A-Z]+-\d+\b/g),
    UAT: matchAll(/\bUAT-[A-Z]+-\d+\b/g),
    QA_OBJ: matchAll(/\bQA-OBJ-\d+\b/g),
    UI_SCREENS: screens,
  };
}

export default class PlaywrightSummaryReporter {
  constructor() {
    this.startedAt = Date.now();
    this.byTestId = new Map();
  }

  onBegin() {
    this.startedAt = Date.now();
    this.byTestId.clear();
  }

  onTestEnd(test, result) {
    const fullName = test.titlePath().filter(Boolean).join(' ');
    const outcome = test.outcome(); // 'expected' | 'unexpected' | 'flaky' | 'skipped'
    const retries = Number(result.retry || 0);
    let status = 'failed';
    if (outcome === 'expected' || outcome === 'flaky' || result.status === 'passed') status = 'passed';
    else if (outcome === 'skipped' || result.status === 'skipped') status = 'skipped';
    const flaky = outcome === 'flaky' || (status === 'passed' && retries > 0);
    const ids = extractStableIds(fullName);
    const primaryId = ids.E2E[0] || ids.UAT[0] || ids.CP[0] || test.title;

    this.byTestId.set(test.id, {
      id: primaryId,
      name: fullName,
      status,
      retries,
      flaky,
      durationMs: Math.round(Number(result.duration || 0)),
      ids,
    });
  }

  onEnd(result) {
    const tests = [...this.byTestId.values()];
    const accIds = {
      PU: new Set(),
      PI: new Set(),
      CP: new Set(),
      CA: new Set(),
      E2E: new Set(),
      UAT: new Set(),
      QA_OBJ: new Set(),
      UI_SCREENS: new Set(),
    };

    for (const t of tests) {
      if (t.status === 'passed' && !t.flaky) {
        for (const key of Object.keys(accIds)) {
          for (const id of t.ids[key]) accIds[key].add(id);
        }
      }
    }

    const counts = {
      total: tests.length,
      passed: tests.filter((t) => t.status === 'passed' && !t.flaky).length,
      failed: tests.filter((t) => t.status === 'failed').length,
      skipped: tests.filter((t) => t.status === 'skipped').length,
      flaky: tests.filter((t) => t.flaky).length,
      pending: 0,
    };

    const jobConclusion =
      result?.status === 'passed' && counts.total > 0 && counts.failed === 0 ? 'success' : 'failure';

    const summary = {
      schemaVersion: '1.0.0',
      layer: 'e2e',
      sha: getGitSha(),
      runId: getRunId(),
      attempt: Number(process.env.GITHUB_RUN_ATTEMPT || 1),
      environment: getEnvironment(),
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - this.startedAt,
      jobConclusion,
      counts,
      executedIds: Object.fromEntries(Object.entries(accIds).map(([k, s]) => [k, [...s].sort()])),
      testResults: tests.map(({ ids: _ids, ...rest }) => rest),
      artifacts: {
        junit: 'reports/e2e/junit.xml',
        raw: 'reports/e2e/results.json',
        html: 'reports/e2e/html/index.html',
        coverage: null,
      },
    };

    const outDir = path.join(ROOT, 'reports', 'e2e');
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  }
}
