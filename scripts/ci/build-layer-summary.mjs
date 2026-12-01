#!/usr/bin/env node
/**
 * scripts/ci/build-layer-summary.mjs
 *
 * Normaliza los resultados reales de una capa de CI/prueba hacia el contrato
 * común `reports/<layer>/summary.json` (y opcionalmente `junit.xml` para build).
 *
 * Uso:
 *   node scripts/ci/build-layer-summary.mjs --layer=unit --input=reports/unit/results.json --junit=reports/unit/junit.xml --coverage=reports/coverage/coverage-summary.json
 *   node scripts/ci/build-layer-summary.mjs --layer=integration --input=reports/integration/results.json --junit=reports/integration/junit.xml
 *   node scripts/ci/build-layer-summary.mjs --layer=e2e --input=reports/e2e/results.json --junit=reports/e2e/junit.xml --html=reports/e2e/html/index.html
 *   node scripts/ci/build-layer-summary.mjs --layer=client-build --dist=client/dist --duration-ms=1234 --status=success
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();

function parseArgs(argv) {
  const args = {};
  for (const token of argv) {
    if (!token.startsWith('--')) continue;
    const eq = token.indexOf('=');
    if (eq === -1) {
      args[token.slice(2)] = true;
    } else {
      args[token.slice(2, eq)] = token.slice(eq + 1);
    }
  }
  return args;
}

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

function mergeExecutedIds(tests) {
  const acc = {
    PU: new Set(),
    PI: new Set(),
    CP: new Set(),
    CA: new Set(),
    E2E: new Set(),
    UAT: new Set(),
    QA_OBJ: new Set(),
    UI_SCREENS: new Set(),
  };

  // Only passed & non-flaky tests credit executedIds for gates
  for (const t of tests) {
    if (t.status !== 'passed' || t.flaky) continue;
    for (const key of Object.keys(acc)) {
      for (const id of t.ids[key] || []) {
        acc[key].add(id);
      }
    }
  }

  return Object.fromEntries(Object.entries(acc).map(([k, set]) => [k, [...set].sort()]));
}

function parseVitestJson(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`No existe archivo de resultados Vitest: ${filePath}`);
  }
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const tests = [];
  let durationMs = 0;

  if (typeof raw.startTime === 'number' && Array.isArray(raw.testResults)) {
    let maxEnd = raw.startTime;
    for (const suite of raw.testResults) {
      if (typeof suite.endTime === 'number' && suite.endTime > maxEnd) maxEnd = suite.endTime;
    }
    durationMs = Math.max(0, Math.round(maxEnd - raw.startTime));
  }

  for (const suite of raw.testResults || []) {
    for (const assertion of suite.assertionResults || []) {
      const fullName = assertion.fullName || [...(assertion.ancestorTitles || []), assertion.title].join(' ');
      const retries = Number(assertion.retryReasons?.length || assertion.meta?.retries || 0);
      let status = assertion.status || 'failed';
      if (status === 'pending' || status === 'todo') status = 'pending';
      else if (status === 'skipped' || status === 'disabled') status = 'skipped';
      else if (status !== 'passed') status = 'failed';
      const flaky = status === 'passed' && retries > 0;
      const ids = extractStableIds(fullName);
      const primaryId =
        ids.PU[0] || ids.PI[0] || ids.E2E[0] || ids.UAT[0] || ids.CP[0] || assertion.title;
      tests.push({
        id: primaryId,
        name: fullName,
        status,
        retries,
        flaky,
        durationMs: Math.round(Number(assertion.duration || 0)),
        ids,
      });
    }
  }

  // Catch suite-level load/import errors that produced 0 assertions
  const suiteLoadErrors = [];
  for (const suite of raw.testResults || []) {
    if (suite.status === 'failed' && (!suite.assertionResults || suite.assertionResults.length === 0)) {
      suiteLoadErrors.push(suite.message || `Error al cargar suite ${suite.name}`);
      tests.push({
        id: path.basename(suite.name || 'suite-error'),
        name: `Suite load error: ${path.basename(suite.name || 'unknown')}`,
        status: 'failed',
        retries: 0,
        flaky: false,
        durationMs: 0,
        ids: extractStableIds(''),
      });
    }
  }

  return { tests, durationMs, suiteLoadErrors };
}

function walkPlaywrightSuites(suites, titleStack, out) {
  for (const suite of suites || []) {
    const nextStack = suite.title ? [...titleStack, suite.title] : titleStack;
    for (const spec of suite.specs || []) {
      const specTitle = [...nextStack, spec.title].join(' ');
      for (const testObj of spec.tests || []) {
        const results = testObj.results || [];
        const last = results[results.length - 1] || {};
        const retries = Math.max(0, results.length - 1);
        let status = 'failed';
        if (testObj.status === 'expected' || last.status === 'passed') {
          status = 'passed';
        } else if (testObj.status === 'flaky') {
          status = 'passed';
        } else if (testObj.status === 'skipped' || last.status === 'skipped') {
          status = 'skipped';
        } else {
          status = 'failed';
        }
        const flaky = testObj.status === 'flaky' || (status === 'passed' && retries > 0);
        const ids = extractStableIds(specTitle);
        const primaryId =
          ids.E2E[0] || ids.UAT[0] || ids.CP[0] || spec.title;
        out.push({
          id: primaryId,
          name: specTitle,
          status,
          retries,
          flaky,
          durationMs: Math.round(results.reduce((acc, r) => acc + Number(r.duration || 0), 0)),
          ids,
        });
      }
    }
    walkPlaywrightSuites(suite.suites, nextStack, out);
  }
}

function parsePlaywrightJson(filePath) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`No existe archivo de resultados Playwright: ${filePath}`);
  }
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const tests = [];
  walkPlaywrightSuites(raw.suites, [], tests);
  const durationMs = Math.round(Number(raw.stats?.duration || 0));
  return { tests, durationMs, suiteLoadErrors: [] };
}

function countFilesRecursive(dir) {
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) count += countFilesRecursive(full);
    else if (entry.isFile()) count += 1;
  }
  return count;
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function writeBuildJunit(junitPath, ok, message, durationMs) {
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites name="client-build" tests="1" failures="${ok ? 0 : 1}" errors="0" skipped="0" time="${(durationMs / 1000).toFixed(3)}">`,
    `  <testsuite name="client-build" tests="1" failures="${ok ? 0 : 1}" errors="0" skipped="0" time="${(durationMs / 1000).toFixed(3)}">`,
    `    <testcase classname="client-build" name="[BUILD-CLIENT-01] Compilación limpia de client/dist" time="${(durationMs / 1000).toFixed(3)}">`,
    ...(ok ? [] : [`      <failure message="${escapeXml(message)}">${escapeXml(message)}</failure>`]),
    '    </testcase>',
    '  </testsuite>',
    '</testsuites>',
    '',
  ].join('\n');
  fs.writeFileSync(junitPath, xml, 'utf8');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const layer = args.layer;
  if (!layer) {
    console.error('Uso: build-layer-summary.mjs --layer=<unit|integration|e2e|client-build> [...]');
    process.exit(1);
  }

  const outDir = path.join(ROOT, 'reports', layer);
  fs.mkdirSync(outDir, { recursive: true });
  const summaryPath = path.join(outDir, 'summary.json');

  let tests = [];
  let durationMs = Number(args['duration-ms'] || 0);
  let extra = {};
  let jobConclusion = 'success';

  if (layer === 'client-build') {
    const distDir = path.resolve(ROOT, args.dist || 'client/dist');
    const indexHtml = path.join(distDir, 'index.html');
    const fileCount = countFilesRecursive(distDir);
    const ok = args.status !== 'failure' && fs.existsSync(indexHtml) && fileCount > 0;
    jobConclusion = ok ? 'success' : 'failure';
    tests = [
      {
        id: 'BUILD-CLIENT-01',
        name: '[BUILD-CLIENT-01] Compilación limpia de client/dist con index.html y assets',
        status: ok ? 'passed' : 'failed',
        retries: 0,
        flaky: false,
        durationMs,
        ids: extractStableIds(''),
      },
    ];
    extra = { distFiles: fileCount, hasIndexHtml: fs.existsSync(indexHtml) };
    writeBuildJunit(
      path.join(outDir, 'junit.xml'),
      ok,
      ok ? 'OK' : `Build cliente incompleto o fallido (files=${fileCount}, indexHtml=${fs.existsSync(indexHtml)})`,
      durationMs
    );
  } else if (layer === 'unit' || layer === 'integration') {
    const inputPath = path.resolve(ROOT, args.input || `reports/${layer}/results.json`);
    const parsed = parseVitestJson(inputPath);
    tests = parsed.tests;
    durationMs = parsed.durationMs;
    extra = { suiteLoadErrors: parsed.suiteLoadErrors };
  } else if (layer === 'e2e') {
    const inputPath = path.resolve(ROOT, args.input || 'reports/e2e/results.json');
    const parsed = parsePlaywrightJson(inputPath);
    tests = parsed.tests;
    durationMs = parsed.durationMs;
  } else {
    console.error(`Capa no soportada: ${layer}`);
    process.exit(1);
  }

  const counts = {
    total: tests.length,
    passed: tests.filter((t) => t.status === 'passed' && !t.flaky).length,
    failed: tests.filter((t) => t.status === 'failed').length,
    skipped: tests.filter((t) => t.status === 'skipped').length,
    flaky: tests.filter((t) => t.flaky).length,
    pending: tests.filter((t) => t.status === 'pending').length,
  };

  if (counts.total === 0 || counts.failed > 0 || args.status === 'failure') {
    jobConclusion = 'failure';
  }

  let coverageSummary = null;
  if (args.coverage) {
    const covPath = path.resolve(ROOT, args.coverage);
    if (fs.existsSync(covPath)) {
      try {
        const covJson = JSON.parse(fs.readFileSync(covPath, 'utf8'));
        coverageSummary = covJson.total || null;
      } catch {
        coverageSummary = null;
      }
    }
  }

  const summary = {
    schemaVersion: '1.0.0',
    layer,
    sha: getGitSha(),
    runId: getRunId(),
    attempt: Number(process.env.GITHUB_RUN_ATTEMPT || 1),
    environment: getEnvironment(),
    timestamp: new Date().toISOString(),
    durationMs,
    jobConclusion,
    counts,
    executedIds: mergeExecutedIds(tests),
    testResults: tests.map(({ ids: _ids, ...rest }) => rest),
    coverage: coverageSummary,
    ...extra,
    artifacts: {
      junit: args.junit || `reports/${layer}/junit.xml`,
      raw: args.input || (layer === 'client-build' ? null : `reports/${layer}/results.json`),
      html: args.html || null,
      coverage: args.coverage || null,
    },
  };

  fs.writeFileSync(summaryPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  console.log(
    `[summary:${layer}] sha=${summary.sha.slice(0, 8)} conclusion=${jobConclusion} total=${counts.total} passed=${counts.passed} failed=${counts.failed} skipped=${counts.skipped} flaky=${counts.flaky} pending=${counts.pending}`
  );
}

main();
