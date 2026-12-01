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
    PU: matchAll(/\bPU-[A-Z0-9]+(?:-[A-Z0-9]+)*-\d+\b/g),
    PI: matchAll(/\bPI-[A-Z0-9]+(?:-[A-Z0-9]+)*-\d+\b/g),
    CP: matchAll(/\bCP-[A-Z]+-\d+\b/g),
    CA: matchAll(/\bCA-[A-Z]+-\d+(?:-OBJ)?\b/g),
    E2E: matchAll(/\bE2E-[A-Z]+-\d+\b/g),
    UAT: matchAll(/\bUAT-[A-Z]+-\d+\b/g),
    QA_OBJ: matchAll(/\bQA-OBJ-\d+\b/g),
    UI_SCREENS: screens,
  };
}

export default class VitestSummaryReporter {
  constructor(options = {}) {
    this.layer = options.layer || 'unit';
    this.junitPath = options.junitPath || `reports/${this.layer}/junit.xml`;
    this.rawPath = options.rawPath || `reports/${this.layer}/results.json`;
    this.coveragePath = options.coveragePath || null;
    this.startedAt = Date.now();
  }

  onTestRunStart() {
    this.startedAt = Date.now();
  }

  onTestRunEnd(testModules = [], unhandledErrors = []) {
    const tests = [];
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

    for (const mod of testModules) {
      let modTestCount = 0;
      for (const tc of mod.children.allTests()) {
        modTestCount += 1;
        const res = tc.result();
        const diag = tc.diagnostic?.() || {};
        const retries = Number(diag.retryCount || 0);
        const state = res?.state || 'failed';
        let status = 'failed';
        if (state === 'passed') status = 'passed';
        else if (state === 'skipped') status = 'skipped';
        else if (state === 'pending') status = 'pending';
        const flaky = status === 'passed' && retries > 0;
        const fullName = tc.fullName || tc.name;
        const ids = extractStableIds(fullName);
        const primaryId =
          ids.PU[0] || ids.PI[0] || ids.E2E[0] || ids.UAT[0] || ids.CP[0] || tc.name;

        tests.push({
          id: primaryId,
          name: fullName,
          status,
          retries,
          flaky,
          durationMs: Math.round(Number(diag.duration || 0)),
        });

        if (status === 'passed' && !flaky) {
          for (const key of Object.keys(accIds)) {
            for (const id of ids[key]) accIds[key].add(id);
          }
        }
      }

      // Catch module-level import/setup errors that produced 0 test cases
      const modErrors = typeof mod.errors === 'function' ? mod.errors() : [];
      if (modTestCount === 0 && modErrors.length > 0) {
        tests.push({
          id: path.basename(mod.moduleId || 'module-error'),
          name: `Module error: ${path.basename(mod.moduleId || 'unknown')}`,
          status: 'failed',
          retries: 0,
          flaky: false,
          durationMs: 0,
        });
      }
    }

    const counts = {
      total: tests.length,
      passed: tests.filter((t) => t.status === 'passed' && !t.flaky).length,
      failed: tests.filter((t) => t.status === 'failed').length + (unhandledErrors?.length || 0),
      skipped: tests.filter((t) => t.status === 'skipped').length,
      flaky: tests.filter((t) => t.flaky).length,
      pending: tests.filter((t) => t.status === 'pending').length,
    };

    const jobConclusion = counts.total > 0 && counts.failed === 0 ? 'success' : 'failure';

    let coverageSummary = null;
    if (this.coveragePath) {
      const fullCov = path.resolve(ROOT, this.coveragePath);
      if (fs.existsSync(fullCov)) {
        try {
          coverageSummary = JSON.parse(fs.readFileSync(fullCov, 'utf8')).total || null;
        } catch {
          coverageSummary = null;
        }
      }
    }

    const summary = {
      schemaVersion: '1.0.0',
      layer: this.layer,
      sha: getGitSha(),
      runId: getRunId(),
      attempt: Number(process.env.GITHUB_RUN_ATTEMPT || 1),
      environment: getEnvironment(),
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - this.startedAt,
      jobConclusion,
      counts,
      executedIds: Object.fromEntries(Object.entries(accIds).map(([k, s]) => [k, [...s].sort()])),
      testResults: tests,
      coverage: coverageSummary,
      artifacts: {
        junit: this.junitPath,
        raw: this.rawPath,
        html: null,
        coverage: this.coveragePath,
      },
    };

    const outDir = path.join(ROOT, 'reports', this.layer);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  }
}
