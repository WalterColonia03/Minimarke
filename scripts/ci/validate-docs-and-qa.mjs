#!/usr/bin/env node
/**
 * scripts/ci/validate-docs-and-qa.mjs
 *
 * Validador determinista de integridad documental, trazabilidad Fase 01/02,
 * referencias QA (mensajes, excepciones y 22 CP negativos obligatorios),
 * catálogo de interfaz y controles básicos de higiene de secretos.
 *
 * Genera:
 *  - reports/docs-qa/summary.json
 *  - reports/docs-qa/junit.xml
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();
const CLI_ARGS = process.argv.slice(2);
function getArgValues(prefix) {
  return CLI_ARGS.filter((a) => a.startsWith(prefix)).map((a) => a.slice(prefix.length)).filter(Boolean);
}
const EXTRA_DOCS = getArgValues('--extra-doc=').map((p) => path.resolve(ROOT, p));
const CUSTOM_REPORTS_DIR = getArgValues('--reports-dir=')[0];
const REPORTS_DIR = CUSTOM_REPORTS_DIR ? path.resolve(ROOT, CUSTOM_REPORTS_DIR) : path.join(ROOT, 'reports', 'docs-qa');
const startedAt = Date.now();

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

function toPosix(p) {
  return p.split(path.sep).join('/');
}

function walkMarkdown(dir) {
  return walkFiles(dir, ['.md']);
}

function walkFiles(dir, extensions) {
  if (!fs.existsSync(dir)) return [];
  const exts = new Set(extensions.map((e) => e.toLowerCase()));
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkFiles(full, extensions));
    } else if (entry.isFile() && exts.has(path.extname(entry.name).toLowerCase())) {
      files.push(full);
    }
  }
  return files.sort();
}

function slugifyHeading(rawText) {
  let text = rawText
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .trim()
    .toLowerCase();

  // GitHub-compatible heading slug: keep letters (unicode), digits, spaces, hyphens
  text = text
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-');
  return text;
}

function stripFencedCodeKeepLines(content) {
  const lines = content.split(/\r?\n/);
  let inFence = false;
  let fenceChar = '';
  const out = [];
  for (const line of lines) {
    const fenceMatch = line.match(/^\s*(```+|~~~+)/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = marker;
      } else if (marker === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      out.push('');
      continue;
    }
    out.push(inFence ? '' : line);
  }
  return out;
}

function extractAnchors(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = stripFencedCodeKeepLines(raw);
  const anchors = new Set();
  const explicitIds = [];
  const headingSlugCounts = new Map();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    // Explicit HTML anchors <a id="..."> or <a name="...">
    const idRe = /<a\s+(?:id|name)=["']([^"']+)["']/gi;
    let m;
    while ((m = idRe.exec(line)) !== null) {
      const id = m[1].trim().toLowerCase();
      anchors.add(id);
      explicitIds.push({ id, line: i + 1 });
    }

    // Markdown headings
    const headingMatch = line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/);
    if (headingMatch) {
      const baseSlug = slugifyHeading(headingMatch[1]);
      if (baseSlug) {
        const count = headingSlugCounts.get(baseSlug) || 0;
        const slug = count === 0 ? baseSlug : `${baseSlug}-${count}`;
        headingSlugCounts.set(baseSlug, count + 1);
        anchors.add(slug);
      }
    }
  }

  return { raw, lines, anchors, explicitIds };
}

function extractRelativeLinks(lines) {
  const links = [];
  for (let i = 0; i < lines.length; i += 1) {
    // Remove inline code spans so code examples don't trigger link checks
    const sanitized = lines[i].replace(/`[^`]*`/g, '');
    const linkRe = /(?<!!)\[[^\]]*\]\(([^)]+)\)/g;
    let m;
    while ((m = linkRe.exec(sanitized)) !== null) {
      let target = m[1].trim();
      // Remove optional title after space: path "title"
      if (target.startsWith('<') && target.includes('>')) {
        target = target.slice(1, target.indexOf('>')).trim();
      } else {
        target = target.split(/\s+/)[0];
      }
      if (!target) continue;
      if (/^(https?:|mailto:|tel:|file:|conversation:|data:)/i.test(target)) continue;
      links.push({ target, line: i + 1 });
    }
  }
  return links;
}

function findUniqueExplicitIdsByPrefix(parsedFiles, prefixRegex) {
  const seen = new Map();
  const duplicates = [];
  for (const [filePath, info] of parsedFiles.entries()) {
    for (const { id, line } of info.explicitIds) {
      if (prefixRegex.test(id)) {
        const upper = id.toUpperCase();
        if (seen.has(upper)) {
          duplicates.push({
            id: upper,
            first: seen.get(upper),
            duplicate: `${toPosix(path.relative(ROOT, filePath))}:${line}`,
          });
        } else {
          seen.set(upper, `${toPosix(path.relative(ROOT, filePath))}:${line}`);
        }
      }
    }
  }
  return { ids: [...seen.keys()].sort(), map: seen, duplicates };
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildJunitXml(checks, durationMs) {
  const failures = checks.filter((c) => c.status === 'failed').length;
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<testsuites name="docs-qa" tests="${checks.length}" failures="${failures}" errors="0" skipped="0" time="${(durationMs / 1000).toFixed(3)}">`,
    `  <testsuite name="validate-docs-and-qa" tests="${checks.length}" failures="${failures}" errors="0" skipped="0" time="${(durationMs / 1000).toFixed(3)}">`,
  ];
  for (const check of checks) {
    lines.push(`    <testcase classname="docs-qa" name="${escapeXml(check.name)}" time="0.001">`);
    if (check.status === 'failed') {
      const msg = check.errors.slice(0, 15).join('\n');
      lines.push(`      <failure message="${escapeXml(check.summary)}">${escapeXml(msg)}</failure>`);
    }
    lines.push('    </testcase>');
  }
  lines.push('  </testsuite>');
  lines.push('</testsuites>');
  return `${lines.join('\n')}\n`;
}

function main() {
  const checks = [];
  const allErrors = [];

  function recordCheck(id, name, errors, details = {}) {
    const status = errors.length === 0 ? 'passed' : 'failed';
    const summary =
      status === 'passed'
        ? 'OK'
        : `${errors.length} error(es): ${errors[0]}`;
    checks.push({ id, name, status, summary, errors, details });
    for (const e of errors) {
      allErrors.push(`[${id}] ${e}`);
    }
  }

  const fase01Dir = path.join(ROOT, 'docs', 'ingenieria-inversa', 'actual');
  const fase02Dir = path.join(ROOT, 'docs', 'revision');
  const fase03Dir = path.join(ROOT, 'docs', 'operaciones');

  const fase01Files = walkMarkdown(fase01Dir);
  const fase02Files = walkMarkdown(fase02Dir);
  const fase03Files = walkMarkdown(fase03Dir);
  const extraDocFiles = EXTRA_DOCS.filter((p) => fs.existsSync(p));
  const allDocFiles = [...fase01Files, ...fase02Files, ...fase03Files, ...extraDocFiles];

  const parsedAll = new Map();
  const parsedFase01 = new Map();
  const parsedFase02 = new Map();

  for (const f of allDocFiles) {
    const info = extractAnchors(f);
    parsedAll.set(f, info);
    if (f.startsWith(fase01Dir)) parsedFase01.set(f, info);
    if (f.startsWith(fase02Dir)) parsedFase02.set(f, info);
  }

  // 1. Relative links and anchors across Phase 01, Phase 02, and Phase 03 (if present)
  {
    const errors = [];
    let checkedLinks = 0;
    for (const [filePath, info] of parsedAll.entries()) {
      const relSource = toPosix(path.relative(ROOT, filePath));
      const links = extractRelativeLinks(info.lines);
      for (const { target, line } of links) {
        checkedLinks += 1;
        const hashIdx = target.indexOf('#');
        const rawFilePart = hashIdx >= 0 ? target.slice(0, hashIdx) : target;
        const anchorPart = hashIdx >= 0 ? decodeURIComponent(target.slice(hashIdx + 1)).toLowerCase() : '';

        const resolvedTarget = rawFilePart
          ? path.resolve(path.dirname(filePath), decodeURIComponent(rawFilePart))
          : filePath;

        if (!fs.existsSync(resolvedTarget)) {
          errors.push(`${relSource}:${line} -> archivo destino inexistente: "${target}"`);
          continue;
        }
        if (anchorPart) {
          // Support GitHub line-range anchors like #L62 or #L62-L75
          const lineRangeMatch = anchorPart.match(/^l(\d+)(?:-l(\d+))?$/);
          if (lineRangeMatch) {
            const startLine = Number(lineRangeMatch[1]);
            const endLine = lineRangeMatch[2] ? Number(lineRangeMatch[2]) : startLine;
            const totalLines = fs.readFileSync(resolvedTarget, 'utf8').split(/\r?\n/).length;
            if (startLine < 1 || endLine < startLine || endLine > totalLines) {
              errors.push(
                `${relSource}:${line} -> rango de líneas fuera de límites "#${anchorPart}" en "${toPosix(path.relative(ROOT, resolvedTarget))}" (total: ${totalLines} líneas)`
              );
            }
            continue;
          }
          let targetInfo = parsedAll.get(resolvedTarget);
          if (!targetInfo && fs.statSync(resolvedTarget).isFile() && resolvedTarget.toLowerCase().endsWith('.md')) {
            targetInfo = extractAnchors(resolvedTarget);
            parsedAll.set(resolvedTarget, targetInfo);
          }
          if (targetInfo && !targetInfo.anchors.has(anchorPart)) {
            errors.push(`${relSource}:${line} -> ancla inexistente "#${anchorPart}" en "${toPosix(path.relative(ROOT, resolvedTarget))}"`);
          }
        }
      }
    }
    recordCheck('DOC-LINKS-01', '[DOC-LINKS-01] Enlaces relativos y anclas Markdown/HTML íntegros', errors, {
      filesScanned: allDocFiles.length,
      linksChecked: checkedLinks,
    });
  }

  // 2. Phase 01 baseline map IDs (44 FL/RN/CA, 18 CA-MSG/CP-MSG, 18 pantallas, UI/CAM/MSG without duplicates)
  let mandatoryNegativeCps = [];
  let f01Counts = {};
  {
    const errors = [];
    const flujosFile = path.join(fase01Dir, 'flujos.md');
    const reglasFile = path.join(fase01Dir, 'reglas.md');
    const criteriosFile = path.join(fase01Dir, 'criterios-y-casos.md');
    const matrizFile = path.join(fase01Dir, 'matriz.md');
    const catalogoFile = path.join(fase01Dir, 'catalogo-interfaz.md');
    const mensajesFile = path.join(fase01Dir, 'mensajes.md');
    const pantallasDir = path.join(fase01Dir, 'pantallas');

    for (const reqFile of [flujosFile, reglasFile, criteriosFile, matrizFile, catalogoFile, mensajesFile]) {
      if (!fs.existsSync(reqFile)) {
        errors.push(`Archivo obligatorio de Fase 01 ausente: ${toPosix(path.relative(ROOT, reqFile))}`);
      }
    }

    const flRes = findUniqueExplicitIdsByPrefix(new Map([[flujosFile, parsedFase01.get(flujosFile) || { explicitIds: [] }]]), /^fl-[a-z]+-\d+$/);
    const rnRes = findUniqueExplicitIdsByPrefix(new Map([[reglasFile, parsedFase01.get(reglasFile) || { explicitIds: [] }]]), /^rn-[a-z]+-\d+$/);
    const caAllRes = findUniqueExplicitIdsByPrefix(new Map([[criteriosFile, parsedFase01.get(criteriosFile) || { explicitIds: [] }]]), /^ca-[a-z]+-\d+$/);
    const cpAllRes = findUniqueExplicitIdsByPrefix(new Map([[criteriosFile, parsedFase01.get(criteriosFile) || { explicitIds: [] }]]), /^cp-[a-z]+-\d+$/);

    const caFuncIds = caAllRes.ids.filter((id) => !id.startsWith('CA-MSG-'));
    const caMsgIds = caAllRes.ids.filter((id) => id.startsWith('CA-MSG-'));
    const cpMsgIds = cpAllRes.ids.filter((id) => id.startsWith('CP-MSG-'));

    for (const dup of [...flRes.duplicates, ...rnRes.duplicates, ...caAllRes.duplicates, ...cpAllRes.duplicates]) {
      errors.push(`ID duplicado en Fase 01: ${dup.id} (${dup.first} y ${dup.duplicate})`);
    }
    if (flRes.ids.length !== 44) errors.push(`Se esperaban 44 FL-* en flujos.md, encontrados: ${flRes.ids.length}`);
    if (rnRes.ids.length !== 44) errors.push(`Se esperaban 44 RN-* en reglas.md, encontrados: ${rnRes.ids.length}`);
    if (caFuncIds.length !== 44) errors.push(`Se esperaban 44 CA-* funcionales en criterios-y-casos.md, encontrados: ${caFuncIds.length}`);
    if (caMsgIds.length !== 18) errors.push(`Se esperaban 18 CA-MSG-* en criterios-y-casos.md, encontrados: ${caMsgIds.length}`);
    if (cpMsgIds.length !== 18) errors.push(`Se esperaban 18 CP-MSG-* en criterios-y-casos.md, encontrados: ${cpMsgIds.length}`);

    // Verify matriz.md references all 44 FL-* and 18 CA-MSG-*
    const matrizRaw = fs.existsSync(matrizFile) ? fs.readFileSync(matrizFile, 'utf8') : '';
    for (const fl of flRes.ids) {
      if (!matrizRaw.includes(fl)) errors.push(`Flujo ${fl} ausente en docs/ingenieria-inversa/actual/matriz.md`);
    }
    for (const cm of caMsgIds) {
      if (!matrizRaw.includes(cm)) errors.push(`Criterio de mensaje ${cm} ausente en docs/ingenieria-inversa/actual/matriz.md`);
    }

    // Verify catalogo-interfaz.md covers all 5 roles
    const catalogoRaw = fs.existsSync(catalogoFile) ? fs.readFileSync(catalogoFile, 'utf8') : '';
    for (const rol of ['SuperAdmin', 'Administrador', 'Almacenero', 'Vendedor', 'Gerente']) {
      if (!new RegExp(`^##\\s+${rol}\\b`, 'm').test(catalogoRaw)) {
        errors.push(`Rol obligatorio "${rol}" ausente como sección en catalogo-interfaz.md`);
      }
    }

    // Verify 18 pantalla files & UI/CAM/MSG uniqueness + FL/CP traceability per MSG row
    const pantallaFiles = walkMarkdown(pantallasDir);
    if (pantallaFiles.length !== 18) {
      errors.push(`Se esperaban 18 fichas en pantallas/*.md, encontradas: ${pantallaFiles.length}`);
    }
    const pantallasMap = new Map(pantallaFiles.map((f) => [f, parsedFase01.get(f)]));
    const uiRes = findUniqueExplicitIdsByPrefix(pantallasMap, /^ui-\d+-\d+$/);
    const camRes = findUniqueExplicitIdsByPrefix(pantallasMap, /^cam-\d+-\d+$/);
    const msgRes = findUniqueExplicitIdsByPrefix(pantallasMap, /^msg-\d+-\d+$/);

    for (const dup of [...uiRes.duplicates, ...camRes.duplicates, ...msgRes.duplicates]) {
      errors.push(`ID duplicado en pantallas/*.md: ${dup.id} (${dup.first} y ${dup.duplicate})`);
    }
    if (uiRes.ids.length < 356) errors.push(`Controles UI-* incompletos: ${uiRes.ids.length} (esperado >= 356)`);
    if (camRes.ids.length < 118) errors.push(`Campos CAM-* incompletos: ${camRes.ids.length} (esperado >= 118)`);
    if (msgRes.ids.length < 2265) errors.push(`Mensajes MSG-* incompletos: ${msgRes.ids.length} (esperado >= 2265)`);

    let msgRowsMissingTrace = 0;
    for (const pFile of pantallaFiles) {
      const info = parsedFase01.get(pFile);
      for (let i = 0; i < info.lines.length; i += 1) {
        const line = info.lines[i];
        if (/<a id="msg-\d+-\d+"><\/a>/i.test(line)) {
          if (!/FL-[A-Z]+-\d+/.test(line) || !/CP-[A-Z]+-\d+/.test(line)) {
            msgRowsMissingTrace += 1;
            if (msgRowsMissingTrace <= 10) {
              errors.push(`Fila MSG sin enlace FL/CP en ${toPosix(path.relative(ROOT, pFile))}:${i + 1}`);
            }
          }
        }
      }
    }

    // Extract mandatory negative CPs dynamically from criterios-y-casos.md
    if (fs.existsSync(criteriosFile)) {
      const critRaw = fs.readFileSync(criteriosFile, 'utf8');
      const blocks = critRaw.split(/(?=<a id="cp-[a-z0-9-]+"><\/a>)/i);
      const negSet = new Set();
      for (const block of blocks) {
        const idMatch = block.match(/^<a id="(cp-[a-z0-9-]+)"><\/a>/i);
        if (!idMatch) continue;
        if (/\*\*Partición:\*\*\s*negativo\b/i.test(block)) {
          negSet.add(idMatch[1].toUpperCase());
        }
      }
      mandatoryNegativeCps = [...negSet].sort();
      if (mandatoryNegativeCps.length !== 22) {
        errors.push(`Se esperaban 22 CP con Partición: negativo en criterios-y-casos.md, encontrados: ${mandatoryNegativeCps.length}`);
      }
    }

    f01Counts = {
      FL: flRes.ids.length,
      RN: rnRes.ids.length,
      CA_FUNC: caFuncIds.length,
      CA_MSG: caMsgIds.length,
      CP_TOTAL: cpAllRes.ids.length,
      CP_NEGATIVE_MANDATORY: mandatoryNegativeCps.length,
      PANTALLAS_FICHAS: pantallaFiles.length,
      UI: uiRes.ids.length,
      CAM: camRes.ids.length,
      MSG: msgRes.ids.length,
    };

    recordCheck('DOC-F01-IDS', '[DOC-F01-IDS] Integridad de IDs del mapa Fase 01 y catálogo de mensajes/interfaz', errors, f01Counts);
  }

  // 3. Phase 02 review IDs & 100% traceability in trazabilidad-objetivo.md
  let f02Counts = {};
  let requiredE2eRoles = [];
  let requiredUatQa = [];
  let uiCatalogScreens = [];
  {
    const errors = [];
    const dictamenFile = path.join(fase02Dir, 'dictamen.md');
    const erratasFile = path.join(fase02Dir, 'fe-de-erratas-mapa.md');
    const decisionesFile = path.join(fase02Dir, 'decisiones.md');
    const objetivoFile = path.join(fase02Dir, 'objetivo.md');
    const planFile = path.join(fase02Dir, 'plan-de-correccion.md');
    const puFile = path.join(fase02Dir, 'pruebas-unitarias.md');
    const uatFile = path.join(fase02Dir, 'pruebas-de-usuario.md');
    const trazFile = path.join(fase02Dir, 'trazabilidad-objetivo.md');
    const dodFile = path.join(fase02Dir, 'definition-of-done.md');

    for (const reqFile of [dictamenFile, erratasFile, decisionesFile, objetivoFile, planFile, puFile, uatFile, trazFile, dodFile]) {
      if (!fs.existsSync(reqFile)) {
        errors.push(`Archivo obligatorio de Fase 02 ausente: ${toPosix(path.relative(ROOT, reqFile))}`);
      }
    }

    const hRes = findUniqueExplicitIdsByPrefix(new Map([[dictamenFile, parsedFase02.get(dictamenFile) || { explicitIds: [] }]]), /^h-[a-z]+-\d+$/);
    const mapRes = findUniqueExplicitIdsByPrefix(new Map([[erratasFile, parsedFase02.get(erratasFile) || { explicitIds: [] }]]), /^map-[a-z]+-\d+$/);
    const decRes = findUniqueExplicitIdsByPrefix(new Map([[decisionesFile, parsedFase02.get(decisionesFile) || { explicitIds: [] }]]), /^dec-[a-z]+-\d+$/);
    const caObjRes = findUniqueExplicitIdsByPrefix(new Map([[objetivoFile, parsedFase02.get(objetivoFile) || { explicitIds: [] }]]), /^ca-(?:[a-z]+-\d+-obj|msg-obj-\d+)$/);
    const chgRes = findUniqueExplicitIdsByPrefix(new Map([[planFile, parsedFase02.get(planFile) || { explicitIds: [] }]]), /^chg-\d+$/);
    const puRes = findUniqueExplicitIdsByPrefix(new Map([[puFile, parsedFase02.get(puFile) || { explicitIds: [] }]]), /^pu-[a-z]+-\d+$/);
    const piRes = findUniqueExplicitIdsByPrefix(new Map([[puFile, parsedFase02.get(puFile) || { explicitIds: [] }]]), /^pi-[a-z]+-\d+$/);
    const e2eRes = findUniqueExplicitIdsByPrefix(new Map([[uatFile, parsedFase02.get(uatFile) || { explicitIds: [] }]]), /^e2e-[a-z]+-\d+$/);
    const uatRes = findUniqueExplicitIdsByPrefix(new Map([[uatFile, parsedFase02.get(uatFile) || { explicitIds: [] }]]), /^uat-[a-z]+-\d+$/);

    for (const dup of [
      ...hRes.duplicates,
      ...mapRes.duplicates,
      ...decRes.duplicates,
      ...caObjRes.duplicates,
      ...chgRes.duplicates,
      ...puRes.duplicates,
      ...piRes.duplicates,
      ...e2eRes.duplicates,
      ...uatRes.duplicates,
    ]) {
      errors.push(`ID duplicado en Fase 02: ${dup.id} (${dup.first} y ${dup.duplicate})`);
    }

    if (hRes.ids.length !== 66) errors.push(`Se esperaban 66 H-* en dictamen.md, encontrados: ${hRes.ids.length}`);
    if (mapRes.ids.length !== 34) errors.push(`Se esperaban 34 MAP-* en fe-de-erratas-mapa.md, encontrados: ${mapRes.ids.length}`);
    if (decRes.ids.length !== 32) errors.push(`Se esperaban 32 DEC-* en decisiones.md, encontrados: ${decRes.ids.length}`);
    if (caObjRes.ids.length !== 47) errors.push(`Se esperaban 47 CA-*-OBJ en objetivo.md, encontrados: ${caObjRes.ids.length}`);
    if (chgRes.ids.length !== 28) errors.push(`Se esperaban 28 CHG-* en plan-de-correccion.md, encontrados: ${chgRes.ids.length}`);
    if (puRes.ids.length !== 28) errors.push(`Se esperaban 28 PU-* en pruebas-unitarias.md, encontrados: ${puRes.ids.length}`);
    if (piRes.ids.length !== 19) errors.push(`Se esperaban 19 PI-* en pruebas-unitarias.md, encontrados: ${piRes.ids.length}`);
    if (e2eRes.ids.length !== 6) errors.push(`Se esperaban 6 E2E-* en pruebas-de-usuario.md, encontrados: ${e2eRes.ids.length}`);
    if (uatRes.ids.length !== 26) errors.push(`Se esperaban 26 UAT-* en pruebas-de-usuario.md, encontrados: ${uatRes.ids.length}`);

    // Extract 32 QA-OBJ-* and 17 screen routes from objetivo.md
    const objRaw = fs.existsSync(objetivoFile) ? fs.readFileSync(objetivoFile, 'utf8') : '';
    const qaObjMatches = new Set((objRaw.match(/\*\*`QA-OBJ-\d+`\*\*/g) || []).map((s) => s.replace(/[*`]/g, '')));
    if (qaObjMatches.size !== 32) {
      errors.push(`Se esperaban 32 QA-OBJ-* en objetivo.md, encontrados: ${qaObjMatches.size}`);
    }

    // Extract the 17 routes from objetivo.md section 3.1
    const sec31 = objRaw.split(/###\s+3\.1\s+Matriz de pantallas/)[1]?.split(/###\s+3\.2/)[0] || '';
    const routeSet = new Set();
    for (const line of sec31.split(/\r?\n/)) {
      const m = line.match(/^\|\s*\*\*[^|]+\*\*\s*\(`(\/[^`]+)`\)/);
      if (m) routeSet.add(m[1]);
    }
    uiCatalogScreens = [...routeSet];
    if (uiCatalogScreens.length !== 17) {
      errors.push(`Se esperaban 17 pantallas en objetivo.md §3.1, encontradas: ${uiCatalogScreens.length}`);
    }

    // Verify 100% traceability in trazabilidad-objetivo.md
    const trazRaw = fs.existsSync(trazFile) ? fs.readFileSync(trazFile, 'utf8') : '';
    const mustTraceGroups = [
      ['H-*', hRes.ids],
      ['MAP-*', mapRes.ids],
      ['DEC-*', decRes.ids],
      ['CA-*-OBJ', caObjRes.ids],
      ['PU-*', puRes.ids],
      ['PI-*', piRes.ids],
      ['E2E-*', e2eRes.ids],
      ['UAT-*', uatRes.ids],
      ['CP negativos obligatorios', mandatoryNegativeCps],
    ];
    for (const [label, list] of mustTraceGroups) {
      for (const id of list) {
        if (!trazRaw.includes(id)) {
          errors.push(`${label}: ID "${id}" huérfano / ausente en docs/revision/trazabilidad-objetivo.md`);
        }
      }
    }

    // Verify QA prompt mandatory anchors (H-QA-01..03 and UAT-QA-01..13)
    for (const hqa of ['H-QA-01', 'H-QA-02', 'H-QA-03']) {
      if (!hRes.ids.includes(hqa)) errors.push(`Hallazgo QA obligatorio ausente en dictamen.md: ${hqa}`);
      if (!objRaw.includes(hqa)) errors.push(`Hallazgo QA obligatorio ausente en objetivo.md: ${hqa}`);
    }
    requiredE2eRoles = e2eRes.ids;
    requiredUatQa = uatRes.ids.filter((id) => id.startsWith('UAT-QA-'));
    if (requiredUatQa.length !== 13) {
      errors.push(`Se esperaban 13 guiones UAT-QA-01..13 en pruebas-de-usuario.md, encontrados: ${requiredUatQa.length}`);
    }

    f02Counts = {
      H: hRes.ids.length,
      MAP: mapRes.ids.length,
      DEC: decRes.ids.length,
      CA_OBJ: caObjRes.ids.length,
      CHG: chgRes.ids.length,
      PU: puRes.ids.length,
      PI: piRes.ids.length,
      E2E: e2eRes.ids.length,
      UAT: uatRes.ids.length,
      QA_OBJ: qaObjMatches.size,
      UI_SCREENS: uiCatalogScreens.length,
    };

    recordCheck('DOC-F02-TRACE', '[DOC-F02-TRACE] Integridad de IDs Fase 02, QA mensajes/excepciones y trazabilidad 100 %', errors, f02Counts);
  }

  // 4. Hygiene: no tracked .env files and no leaked secret patterns in docs/ or tests/
  {
    const errors = [];
    try {
      const tracked = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
        .split(/\r?\n/)
        .filter(Boolean);
      for (const file of tracked) {
        const base = path.basename(file);
        if ((base === '.env' || base.startsWith('.env.')) && base !== '.env.example') {
          errors.push(`Archivo secreto rastreado en Git: ${file}`);
        }
      }
    } catch {
      // Outside git repo, skip git ls-files check
    }

    const secretPatterns = [
      { name: 'GitHub PAT', re: /\b(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
      { name: 'Private Key', re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
      { name: 'External Postgres URI with credentials', re: /postgres(?:ql)?:\/\/[^/\s:@]+:[^/\s@]+@(?!127\.0\.0\.1|localhost|db\b|db-test\b|db-restore\b|postgres\b|host-aislado|example\.test)[A-Za-z0-9.-]+/i },
    ];

    const scanTargets = [
      ...allDocFiles,
      ...walkFiles(path.join(ROOT, 'tests'), ['.md', '.mjs', '.js', '.ts', '.json']),
    ];
    for (const f of scanTargets) {
      const content = fs.readFileSync(f, 'utf8');
      for (const pat of secretPatterns) {
        if (pat.re.test(content)) {
          errors.push(`Posible secreto (${pat.name}) detectado en ${toPosix(path.relative(ROOT, f))}`);
        }
      }
    }
    recordCheck('SEC-HYGIENE-01', '[SEC-HYGIENE-01] Cero .env rastreados y cero patrones de secretos en documentación/pruebas', errors);
  }

  const durationMs = Date.now() - startedAt;
  const passedCount = checks.filter((c) => c.status === 'passed').length;
  const failedCount = checks.filter((c) => c.status === 'failed').length;
  const overallOk = failedCount === 0;

  const summary = {
    schemaVersion: '1.0.0',
    layer: 'docs-qa',
    sha: getGitSha(),
    runId: getRunId(),
    attempt: Number(process.env.GITHUB_RUN_ATTEMPT || 1),
    environment: getEnvironment(),
    timestamp: new Date().toISOString(),
    durationMs,
    jobConclusion: overallOk ? 'success' : 'failure',
    counts: {
      total: checks.length,
      passed: passedCount,
      failed: failedCount,
      skipped: 0,
      flaky: 0,
      pending: 0,
    },
    executedIds: {
      PU: [],
      PI: [],
      CP: [],
      CA: [],
      E2E: [],
      UAT: [],
      QA_OBJ: [],
      UI_SCREENS: [],
    },
    testResults: checks.map((c) => ({
      id: c.id,
      name: c.name,
      classification: 'control documental y QA',
      status: c.status,
      retries: 0,
      flaky: false,
      summary: c.summary,
    })),
    catalog: {
      fase01: f01Counts,
      fase02: f02Counts,
      mandatoryNegativeCps,
      requiredE2eRoles,
      requiredUatQa,
      uiCatalogScreens,
    },
    errors: allErrors,
    artifacts: {
      junit: 'reports/docs-qa/junit.xml',
      raw: 'reports/docs-qa/summary.json',
      html: null,
      coverage: null,
    },
  };

  fs.mkdirSync(REPORTS_DIR, { recursive: true });
  fs.writeFileSync(path.join(REPORTS_DIR, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  fs.writeFileSync(path.join(REPORTS_DIR, 'junit.xml'), buildJunitXml(checks, durationMs), 'utf8');

  console.log(`\n=== Validación Documental y QA (${summary.sha.slice(0, 8)}) ===`);
  for (const c of checks) {
    console.log(`  [${c.status.toUpperCase()}] ${c.name} — ${c.summary}`);
  }
  console.log(`  CP negativos obligatorios catalogados: ${mandatoryNegativeCps.length} (${mandatoryNegativeCps.join(', ')})`);
  console.log(`  Pantallas catálogo UI: ${uiCatalogScreens.length} | Controles UI: ${f01Counts.UI} | Campos CAM: ${f01Counts.CAM} | Mensajes MSG: ${f01Counts.MSG}`);
  console.log(`  Duración: ${durationMs} ms | Reporte: reports/docs-qa/summary.json\n`);

  if (!overallOk) {
    console.error('Errores detectados:');
    for (const err of allErrors.slice(0, 40)) {
      console.error(`  - ${err}`);
    }
    if (allErrors.length > 40) {
      console.error(`  ... y ${allErrors.length - 40} error(es) adicional(es) en reports/docs-qa/summary.json`);
    }
    process.exit(1);
  }
}

main();
