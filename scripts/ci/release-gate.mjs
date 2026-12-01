#!/usr/bin/env node
/**
 * scripts/ci/release-gate.mjs
 *
 * Control final de publicación (Release Gate) y verificador de integridad por
 * incremento del proyecto Minimarket.
 *
 * Modos:
 *  - --mode=ci-increment : usado en `.github/workflows/ci.yml` (`ci-gate`).
 *      Falla (exit 1) si cualquier capa crítica está ausente, vacía, fallida,
 *      cancelada u omitida, si hay SHA inconsistente o tests fallidos/omitidos/
 *      inestables, o si faltan las pruebas base del incremento.
 *      Si el incremento pasa, sale con exit 0 pero evalúa e imprime de forma
 *      explícita si la versión sigue `NO HABILITADA PARA DESPLIEGUE` mientras
 *      falten requisitos de Fase 04 / Acta.
 *
 *  - --mode=release --target=academic|commercial : usado en `.github/workflows/cd.yml`
 *      y en validaciones estrictas de publicación.
 *      Falla (exit 1) ante cualquier bloqueo de Nivel A o Nivel B (CP negativos
 *      obligatorios, E2E 5 roles + venta conciliada, UAT QA, cobertura catálogo
 *      UI o vínculo vigente al Acta de apertura del mismo SHA).
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();
const POLICY_PATH = path.join(ROOT, 'scripts', 'ci', 'release-gate-policy.json');

function parseArgs(argv) {
  const args = {};
  for (const token of argv) {
    if (!token.startsWith('--')) continue;
    const eq = token.indexOf('=');
    if (eq === -1) args[token.slice(2)] = true;
    else args[token.slice(2, eq)] = token.slice(eq + 1);
  }
  return args;
}

function getExpectedSha(cliSha) {
  if (cliSha) return cliSha.trim();
  if (process.env.EXPECTED_SHA) return process.env.EXPECTED_SHA.trim();
  if (process.env.GITHUB_SHA && /^[0-9a-f]{40}$/i.test(process.env.GITHUB_SHA)) {
    return process.env.GITHUB_SHA;
  }
  try {
    return execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return 'unknown-sha';
  }
}

function envKeyForLayer(layer) {
  return `LAYER_STATUS_${layer.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
}

function parseActaFromMarkdown(actaPath) {
  if (!fs.existsSync(actaPath)) {
    return { found: false, valid: false, error: `Acta ausente: ${path.relative(ROOT, actaPath)}`, data: null };
  }
  const content = fs.readFileSync(actaPath, 'utf8');
  const match = content.match(/<!--\s*release-gate-acta:start\s*-->([\s\S]*?)<!--\s*release-gate-acta:end\s*-->/i);
  if (!match) {
    return {
      found: true,
      valid: false,
      error: 'El archivo acta-de-apertura.md no contiene bloque <!-- release-gate-acta:start --> ... <!-- release-gate-acta:end -->',
      data: null,
    };
  }
  const block = match[1]
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
  try {
    const data = JSON.parse(block);
    return { found: true, valid: true, error: null, data };
  } catch (err) {
    return {
      found: true,
      valid: false,
      error: `JSON inválido en bloque del Acta: ${err.message}`,
      data: null,
    };
  }
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function writeJunit(junitPath, cases) {
  const failures = cases.filter((c) => !c.passed).length;
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites name="release-gate" tests="${cases.length}" failures="${failures}" errors="0" skipped="0">`,
    `  <testsuite name="release-gate" tests="${cases.length}" failures="${failures}" errors="0" skipped="0">`,
  ];
  for (const c of cases) {
    lines.push(`    <testcase classname="release-gate" name="${escapeXml(c.name)}">`);
    if (!c.passed) {
      lines.push(`      <failure message="${escapeXml(c.detail)}">${escapeXml(c.detail)}</failure>`);
    }
    lines.push('    </testcase>');
  }
  lines.push('  </testsuite>');
  lines.push('</testsuites>');
  fs.writeFileSync(junitPath, `${lines.join('\n')}\n`, 'utf8');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const mode = args.mode || 'ci-increment';
  const target = args.target || 'academic';
  const reportsRoot = path.resolve(ROOT, args['reports-dir'] || 'reports');
  const expectedSha = getExpectedSha(args['expected-sha']);
  const policy = JSON.parse(fs.readFileSync(POLICY_PATH, 'utf8'));

  const layerResults = {};
  const levelABlockers = [];

  // Aggregate passed (non-flaky) IDs across all valid layers matching expectedSha
  const aggregatePassedIds = {
    PU: new Set(),
    PI: new Set(),
    CP: new Set(),
    CA: new Set(),
    E2E: new Set(),
    UAT: new Set(),
    QA_OBJ: new Set(),
    UI_SCREENS: new Set(),
  };

  for (const layer of policy.criticalLayers) {
    const summaryFile = path.join(reportsRoot, layer, 'summary.json');
    const ciJobStatus = (process.env[envKeyForLayer(layer)] || '').toLowerCase();

    if (ciJobStatus && ciJobStatus !== 'success') {
      levelABlockers.push(`Capa crítica "${layer}" terminó en estado CI "${ciJobStatus}" (no "success")`);
    }

    if (!fs.existsSync(summaryFile)) {
      layerResults[layer] = {
        present: false,
        jobConclusion: ciJobStatus || 'missing',
        sha: null,
        counts: { total: 0, passed: 0, failed: 0, skipped: 0, flaky: 0, pending: 0 },
      };
      levelABlockers.push(`Capa crítica "${layer}" ausente: no existe ${path.relative(ROOT, summaryFile)}`);
      continue;
    }

    let summary;
    try {
      summary = JSON.parse(fs.readFileSync(summaryFile, 'utf8'));
    } catch (err) {
      layerResults[layer] = { present: true, jobConclusion: 'invalid-json', error: err.message };
      levelABlockers.push(`Capa crítica "${layer}" tiene summary.json corrupto: ${err.message}`);
      continue;
    }

    const effectiveConclusion = ciJobStatus || summary.jobConclusion || 'unknown';
    const counts = summary.counts || { total: 0, passed: 0, failed: 0, skipped: 0, flaky: 0, pending: 0 };

    layerResults[layer] = {
      present: true,
      jobConclusion: effectiveConclusion,
      sha: summary.sha || null,
      runId: summary.runId || null,
      durationMs: summary.durationMs ?? null,
      counts,
      executedIds: summary.executedIds || {},
      catalog: summary.catalog || null,
    };

    if (effectiveConclusion !== 'success') {
      levelABlockers.push(`Capa crítica "${layer}" con conclusión "${effectiveConclusion}"`);
    }
    if (policy.incrementRequirements.failOnShaMismatch && summary.sha !== expectedSha) {
      levelABlockers.push(
        `Capa crítica "${layer}" reporta SHA "${summary.sha}" distinto del SHA esperado "${expectedSha}"`
      );
    }
    if (policy.incrementRequirements.failOnEmptyLayer && Number(counts.total || 0) <= 0) {
      levelABlockers.push(`Capa crítica "${layer}" vacía (counts.total = ${counts.total})`);
    }
    if (policy.incrementRequirements.failOnAnyTestFailure && Number(counts.failed || 0) > 0) {
      levelABlockers.push(`Capa crítica "${layer}" tiene ${counts.failed} prueba(s) fallida(s)`);
    }
    if (policy.incrementRequirements.failOnAnySkippedTest && Number(counts.skipped || 0) > 0) {
      levelABlockers.push(`Capa crítica "${layer}" tiene ${counts.skipped} prueba(s) omitida(s) (skip no permitido)`);
    }
    if (policy.incrementRequirements.failOnAnyFlakyTest && Number(counts.flaky || 0) > 0) {
      levelABlockers.push(`Capa crítica "${layer}" tiene ${counts.flaky} prueba(s) inestable(s) (flaky)`);
    }

    // Collect executed IDs only when SHA matches and layer succeeded
    if (summary.sha === expectedSha && effectiveConclusion === 'success') {
      for (const key of Object.keys(aggregatePassedIds)) {
        for (const id of summary.executedIds?.[key] || []) {
          aggregatePassedIds[key].add(id);
        }
      }
    }
  }

  // Verify initial increment required test IDs (Phase 03 active regression suite)
  const reqInitial = policy.incrementRequirements.requiredInitialIds || {};
  for (const [layer, requiredIds] of Object.entries(reqInitial)) {
    const lr = layerResults[layer];
    if (!lr || !lr.present || lr.jobConclusion !== 'success') continue;
    const executedInLayer = new Set([
      ...(lr.executedIds?.PU || []),
      ...(lr.executedIds?.PI || []),
      ...(lr.executedIds?.E2E || []),
      ...(lr.executedIds?.UAT || []),
      ...(lr.executedIds?.CP || []),
    ]);
    for (const reqId of requiredIds) {
      if (!executedInLayer.has(reqId)) {
        levelABlockers.push(`Prueba obligatoria del incremento "${reqId}" no fue ejecutada y aprobada en capa "${layer}"`);
      }
    }
  }

  // Level B: Release eligibility (Academic & Commercial)
  const docsCatalog = layerResults['docs-qa']?.catalog || null;
  const mandatoryNegativeCps =
    docsCatalog?.mandatoryNegativeCps?.length > 0
      ? docsCatalog.mandatoryNegativeCps
      : policy.releaseRequirements.mandatoryNegativeCpsFallback;
  const requiredE2eRoles =
    docsCatalog?.requiredE2eRoles?.length > 0
      ? docsCatalog.requiredE2eRoles
      : policy.releaseRequirements.requiredE2eRoles;
  const requiredUatQa =
    docsCatalog?.requiredUatQa?.length > 0
      ? docsCatalog.requiredUatQa
      : policy.releaseRequirements.requiredUatQa;
  const totalUiScreens =
    docsCatalog?.uiCatalogScreens?.length || policy.releaseRequirements.requiredUiScreensCount;

  const missingNegativeCps = mandatoryNegativeCps.filter((cp) => !aggregatePassedIds.CP.has(cp));
  const e2ePassed = new Set(layerResults.e2e?.executedIds?.E2E || []);
  const missingE2eRoles = requiredE2eRoles.filter((id) => !e2ePassed.has(id));
  const missingUatQa = requiredUatQa.filter((id) => !aggregatePassedIds.UAT.has(id));
  const verifiedUiScreens = [...aggregatePassedIds.UI_SCREENS].sort();

  const actaPath = path.resolve(ROOT, args['acta-path'] || policy.releaseRequirements.actaFilePath);
  const acta = parseActaFromMarkdown(actaPath);

  const academicBlockers = [...levelABlockers];
  if (missingNegativeCps.length > 0) {
    academicBlockers.push(
      `CP negativos obligatorios sin ejecución aprobada en este SHA (${mandatoryNegativeCps.length - missingNegativeCps.length}/${mandatoryNegativeCps.length}): faltan ${missingNegativeCps.join(', ')}`
    );
  }
  if (missingE2eRoles.length > 0) {
    academicBlockers.push(
      `Recorridos E2E de los 5 roles y venta conciliada incompletos (${requiredE2eRoles.length - missingE2eRoles.length}/${requiredE2eRoles.length}): faltan ${missingE2eRoles.join(', ')}`
    );
  }
  if (missingUatQa.length > 0) {
    academicBlockers.push(
      `Ronda QA minucioso UAT-QA-01..13 incompleta (${requiredUatQa.length - missingUatQa.length}/${requiredUatQa.length}): faltan ${missingUatQa.join(', ')}`
    );
  }
  if (verifiedUiScreens.length < totalUiScreens) {
    academicBlockers.push(
      `Cobertura de pantallas del catálogo de interfaz incompleta (${verifiedUiScreens.length}/${totalUiScreens} pantallas verificadas en E2E)`
    );
  }

  const actaSha = acta.valid ? (acta.data.candidateSha || acta.data.sha || null) : null;
  const academicVerdictObj = acta.valid ? (acta.data.verdicts?.academicDeployment || acta.data.academicDeployment || {}) : {};
  const commercialVerdictObj = acta.valid ? (acta.data.verdicts?.commercialOpening || acta.data.commercialOpening || {}) : {};

  if (!acta.valid) {
    academicBlockers.push(`Acta de apertura inválida o ausente: ${acta.error}`);
  } else {
    if (actaSha !== expectedSha) {
      academicBlockers.push(
        `Acta de apertura apunta a candidateSha "${actaSha || 'sin-sha'}" y no al SHA candidato "${expectedSha}"`
      );
    }
    const acadStatus = academicVerdictObj.status || academicVerdictObj.verdict || 'pendiente';
    if (acadStatus !== 'apto') {
      academicBlockers.push(
        `Dictamen 1 (Demostración académica) en Acta figura como "${acadStatus}" (requiere "apto")`
      );
    }
    if (!(academicVerdictObj.signedBy || academicVerdictObj.responsableHumano)) {
      academicBlockers.push('Falta firma/responsable humano (signedBy) en Dictamen 1 (Demostración académica)');
    }
  }

  const commercialBlockers = [...academicBlockers];
  if (acta.valid) {
    const commStatus = commercialVerdictObj.status || commercialVerdictObj.verdict || 'no_apto';
    if (commStatus !== 'apto') {
      commercialBlockers.push(
        `Dictamen 2 (Apertura comercial) en Acta figura como "${commStatus}" (requiere "apto" con firma humana)`
      );
    }
    if (!(commercialVerdictObj.signedBy || commercialVerdictObj.responsableHumano)) {
      commercialBlockers.push('Falta firma/responsable humano (signedBy) en Dictamen 2 (Apertura comercial)');
    }
    if (commercialVerdictObj.usesDeclaredDoubles === true) {
      commercialBlockers.push('Apertura comercial no puede declarar usesDeclaredDoubles=true (los dobles solo sirven para demostración académica)');
    }
    const condsById = new Map();
    if (Array.isArray(acta.data.conditions)) {
      for (const c of acta.data.conditions) {
        if (c?.id) condsById.set(c.id, c);
      }
    } else if (acta.data.condiciones && typeof acta.data.condiciones === 'object') {
      for (const [k, v] of Object.entries(acta.data.condiciones)) condsById.set(k, v);
    }
    for (const condKey of policy.releaseRequirements.requiredCommercialConditions) {
      const c = condsById.get(condKey);
      const st = c?.status || c?.estado || 'ausente';
      if (!c || (st !== 'apto' && st !== 'verificado') || !(c.owner || c.responsable)) {
        commercialBlockers.push(
          `Condición de apertura comercial "${condKey}" (${c?.name || 'sin nombre'}) en estado "${st}" (requiere "apto"/"verificado" con responsable y sin bloqueadores)`
        );
      }
    }
    const pendingDec = Number(
      commercialVerdictObj.pendingCriticalDecisionsCount ?? acta.data.pendingCommercialDecisions ?? 1
    );
    if (pendingDec > 0) {
      commercialBlockers.push(
        `Existen ${pendingDec} decisión(es) comerciales DEC-* pendientes de aprobación humana`
      );
    }
    const unverifiedExt = Number(
      commercialVerdictObj.unverifiedExternalServicesCount ?? acta.data.unverifiedExternalServices ?? 1
    );
    if (unverifiedExt > 0) {
      commercialBlockers.push(
        `Existen ${unverifiedExt} prestación(es) externa(s) sin acreditación real (los dobles académicos no habilitan tienda real)`
      );
    }
  } else {
    commercialBlockers.push('Las 7 condiciones del Acta de apertura comercial están sin verificar');
  }

  const levelAPassed = levelABlockers.length === 0;
  const academicEligible = academicBlockers.length === 0;
  const commercialEligible = commercialBlockers.length === 0;

  let releaseStatusLabel = 'NO HABILITADA PARA DESPLIEGUE';
  if (commercialEligible) releaseStatusLabel = 'HABILITADA PARA APERTURA COMERCIAL';
  else if (academicEligible) releaseStatusLabel = 'HABILITADA PARA DESPLIEGUE ACADÉMICO (BLOQUEADA PARA APERTURA COMERCIAL)';

  const report = {
    schemaVersion: '1.0.0',
    mode,
    target,
    sha: expectedSha,
    runId: process.env.GITHUB_RUN_ID || `local-${new Date().toISOString().replace(/[:.]/g, '-')}`,
    timestamp: new Date().toISOString(),
    incrementCiStatus: levelAPassed ? 'PASS' : 'FAIL',
    releaseStatus: releaseStatusLabel,
    releaseEligible: target === 'commercial' ? commercialEligible : academicEligible,
    dictamenes: {
      demostracionAcademica: {
        verdict: academicEligible ? 'APTO' : 'NO APTO / BLOQUEADO',
        blockersCount: academicBlockers.length,
        blockers: academicBlockers,
      },
      aperturaComercial: {
        verdict: commercialEligible ? 'APTO' : 'NO APTO / BLOQUEADO',
        blockersCount: commercialBlockers.length,
        blockers: commercialBlockers,
      },
    },
    criticalLayers: layerResults,
    levelABlockers,
    qaMetrics: {
      mandatoryNegativeCpsExecuted: mandatoryNegativeCps.length - missingNegativeCps.length,
      mandatoryNegativeCpsTotal: mandatoryNegativeCps.length,
      missingNegativeCps,
      e2eRolesExecuted: requiredE2eRoles.length - missingE2eRoles.length,
      e2eRolesTotal: requiredE2eRoles.length,
      missingE2eRoles,
      uatQaExecuted: requiredUatQa.length - missingUatQa.length,
      uatQaTotal: requiredUatQa.length,
      uiCatalogScreensVerified: verifiedUiScreens.length,
      uiCatalogScreensTotal: totalUiScreens,
      catalogTotalsFase01: docsCatalog?.fase01 || null,
      actaLinked: acta.valid && actaSha === expectedSha,
    },
  };

  const outDir = path.join(reportsRoot, 'release-gate');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'summary.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  const mdLines = [
    `# Control de Publicación (Release Gate) · \`${expectedSha.slice(0, 12)}\``,
    '',
    `- **Modo ejecutado:** \`${mode}\` (objetivo: \`${target}\`)`,
    `- **Estado CI del incremento (5 capas críticas):** **${report.incrementCiStatus}**`,
    `- **Estado de publicación:** **${releaseStatusLabel}**`,
    `- **Dictamen 1 · Demostración académica:** **${report.dictamenes.demostracionAcademica.verdict}** (${academicBlockers.length} bloqueador(es))`,
    `- **Dictamen 2 · Apertura comercial:** **${report.dictamenes.aperturaComercial.verdict}** (${commercialBlockers.length} bloqueador(es))`,
    '',
    '## Capas críticas',
    '',
    '| Capa | Presente | Conclusión | SHA coincide | Total | Pasadas | Fallidas | Omitidas | Inestables |',
    '|---|---|---|---|---:|---:|---:|---:|---:|',
  ];

  for (const layer of policy.criticalLayers) {
    const lr = layerResults[layer];
    const c = lr.counts || {};
    mdLines.push(
      `| \`${layer}\` | ${lr.present ? 'Sí' : 'No'} | \`${lr.jobConclusion}\` | ${lr.sha === expectedSha ? 'Sí' : 'No'} | ${c.total ?? 0} | ${c.passed ?? 0} | ${c.failed ?? 0} | ${c.skipped ?? 0} | ${c.flaky ?? 0} |`
    );
  }

  mdLines.push(
    '',
    '## Cobertura de publicación y QA',
    '',
    `- **CP negativos obligatorios:** ${report.qaMetrics.mandatoryNegativeCpsExecuted} / ${report.qaMetrics.mandatoryNegativeCpsTotal}`,
    `- **E2E de 5 roles + venta conciliada:** ${report.qaMetrics.e2eRolesExecuted} / ${report.qaMetrics.e2eRolesTotal}`,
    `- **Ronda QA minucioso (\`UAT-QA-01..13\`):** ${report.qaMetrics.uatQaExecuted} / ${report.qaMetrics.uatQaTotal}`,
    `- **Pantallas catálogo UI verificadas en E2E:** ${report.qaMetrics.uiCatalogScreensVerified} / ${report.qaMetrics.uiCatalogScreensTotal}`,
    `- **Acta de apertura vinculada al SHA:** ${report.qaMetrics.actaLinked ? 'Sí' : 'No'}`,
    ''
  );

  if (levelABlockers.length > 0) {
    mdLines.push('## Bloqueadores de Nivel A (CI del incremento)', '');
    for (const b of levelABlockers) mdLines.push(`- ${b}`);
    mdLines.push('');
  }

  if (academicBlockers.length > 0) {
    mdLines.push('## Bloqueadores de publicación académica (Fase 04 / Acta)', '');
    for (const b of academicBlockers) mdLines.push(`- ${b}`);
    mdLines.push('');
  }

  if (commercialBlockers.length > 0) {
    mdLines.push('## Bloqueadores adicionales de apertura comercial', '');
    for (const b of commercialBlockers.filter((x) => !academicBlockers.includes(x))) {
      mdLines.push(`- ${b}`);
    }
    mdLines.push('');
  }

  const mdContent = `${mdLines.join('\n')}\n`;
  fs.writeFileSync(path.join(outDir, 'summary.md'), mdContent, 'utf8');

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, mdContent, 'utf8');
  }

  const junitCases = [
    {
      name: '[GATE-LEVEL-A] 5 capas críticas presentes, no vacías, sin fallos/omisiones/flaky y mismo SHA',
      passed: levelAPassed,
      detail: levelABlockers.join(' | ') || 'OK',
    },
    {
      name: '[GATE-ACADEMIC] Dictamen 1 · Demostración académica (CP negativos, 5 roles E2E, catálogo UI, Acta)',
      passed: academicEligible,
      detail: academicBlockers.join(' | ') || 'OK',
    },
    {
      name: '[GATE-COMMERCIAL] Dictamen 2 · Apertura comercial (7 condiciones Acta con firma humana)',
      passed: commercialEligible,
      detail: commercialBlockers.join(' | ') || 'OK',
    },
  ];
  writeJunit(path.join(outDir, 'junit.xml'), junitCases);

  console.log('\n============================================================');
  console.log(`RELEASE GATE (${mode} · target=${target} · SHA=${expectedSha.slice(0, 12)})`);
  console.log(`  CI del incremento:     ${report.incrementCiStatus}`);
  console.log(`  Estado publicación:    ${releaseStatusLabel}`);
  console.log(`  Dictamen académico:    ${report.dictamenes.demostracionAcademica.verdict}`);
  console.log(`  Dictamen comercial:    ${report.dictamenes.aperturaComercial.verdict}`);
  console.log(`  CP negativos:          ${report.qaMetrics.mandatoryNegativeCpsExecuted}/${report.qaMetrics.mandatoryNegativeCpsTotal}`);
  console.log(`  E2E 5 roles + COM-01:  ${report.qaMetrics.e2eRolesExecuted}/${report.qaMetrics.e2eRolesTotal}`);
  console.log(`  Pantallas catálogo UI: ${report.qaMetrics.uiCatalogScreensVerified}/${report.qaMetrics.uiCatalogScreensTotal}`);
  console.log('============================================================\n');

  if (mode === 'release') {
    const ok = target === 'commercial' ? commercialEligible : academicEligible;
    if (!ok) {
      console.error(`PUBLICACIÓN BLOQUEADA (${target}): ${releaseStatusLabel}`);
      const list = target === 'commercial' ? commercialBlockers : academicBlockers;
      for (const b of list) console.error(`  - ${b}`);
      process.exit(1);
    }
    process.exit(0);
  }

  // mode === 'ci-increment'
  if (!levelAPassed) {
    console.error('CI DEL INCREMENTO FALLIDA (Nivel A):');
    for (const b of levelABlockers) console.error(`  - ${b}`);
    process.exit(1);
  }

  if (!academicEligible) {
    console.log(
      'AVISO EXPLÍCITO: La CI del incremento pasó verde, pero la versión permanece NO HABILITADA PARA DESPLIEGUE mientras Fase 04 y el Acta del SHA sigan pendientes.'
    );
  }
  process.exit(0);
}

main();
