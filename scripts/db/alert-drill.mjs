#!/usr/bin/env node
/**
 * alert-drill.mjs
 * Simulacro de alerta operativa contra GET /api/health (caída de PostgreSQL -> 503 -> recuperación -> 200).
 * Registra latencia de detección, payload de alerta estructurado y tiempo de recuperación en JSON saneado.
 */

import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { spawnSync } from 'node:child_process';

const parseArgs = (argv) => {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      args[key] = true;
    } else {
      args[key] = next;
      i += 1;
    }
  }
  return args;
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const probeHealth = async (url, timeoutMs = 4000) => {
  const start = performance.now();
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let body = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = { raw: text.slice(0, 200) };
    }
    return {
      ok: res.status === 200 && body?.status === 'ok' && body?.database === 'up',
      status: res.status,
      body,
      latencyMs: Math.round(performance.now() - start),
      timestamp: new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err.message,
      latencyMs: Math.round(performance.now() - start),
      timestamp: new Date().toISOString(),
    };
  }
};

const waitUntil = async (fn, { timeoutMs = 30000, intervalMs = 500 }) => {
  const start = performance.now();
  let last = null;
  while (performance.now() - start < timeoutMs) {
    last = await fn();
    if (last.matched) {
      return { ...last, elapsedMs: Math.round(performance.now() - start) };
    }
    await sleep(intervalMs);
  }
  return { matched: false, last, elapsedMs: Math.round(performance.now() - start) };
};

const runCompose = (composeFile, subArgs) => {
  const res = spawnSync('docker', ['compose', '-f', composeFile, ...subArgs], {
    encoding: 'utf8',
  });
  if (res.status !== 0) {
    throw new Error(`docker compose ${subArgs.join(' ')} falló: ${res.stderr || res.error?.message}`);
  }
  return res.stdout.trim();
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  const healthUrl = args.url || process.env.HEALTH_URL || 'http://127.0.0.1:8080/api/health';
  const mode = args.mode || 'probe';
  const composeFile = args['compose-file'] || 'docker-compose.yml';
  const service = args.service || 'db';
  const reportPath = path.resolve(args.report || 'reports/ops/alert-drill.json');

  const parsedUrl = new URL(healthUrl);
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new Error(`Protocolo inválido en --url: ${parsedUrl.protocol}`);
  }

  if (mode === 'probe') {
    const result = await probeHealth(healthUrl);
    console.log(JSON.stringify({ mode, healthUrl: parsedUrl.origin + parsedUrl.pathname, ...result }, null, 2));
    process.exit(result.ok ? 0 : 1);
  }

  if (mode !== 'docker-compose') {
    throw new Error(`Modo no soportado "${mode}". Usa: probe | docker-compose.`);
  }

  const events = [];

  // 1. Verificar estado inicial saludable (200 / database: up)
  const baseline = await probeHealth(healthUrl);
  events.push({ phase: 'baseline', ...baseline });
  if (!baseline.ok) {
    throw new Error(`La línea base en ${healthUrl} no está saludable (status=${baseline.status}).`);
  }

  // 2. Inducir fallo controlado deteniendo el contenedor PostgreSQL aislado
  const faultStart = performance.now();
  runCompose(composeFile, ['stop', service]);

  const alertWait = await waitUntil(
    async () => {
      const p = await probeHealth(healthUrl);
      const isExpectedDown = p.status === 503 && p.body?.database === 'down';
      return { matched: isExpectedDown, probe: p };
    },
    { timeoutMs: 20000, intervalMs: 500 }
  );

  const detectionMs = Math.round(performance.now() - faultStart);
  events.push({
    phase: 'alert_triggered',
    severity: 'CRITICAL',
    alertCode: 'HEALTH_DATABASE_DOWN',
    detectionMs,
    ...(alertWait.probe || alertWait.last?.probe || {}),
  });

  // 3. Restaurar servicio PostgreSQL y comprobar recuperación automática
  const recoveryStart = performance.now();
  runCompose(composeFile, ['start', service]);

  const recoveryWait = await waitUntil(
    async () => {
      const p = await probeHealth(healthUrl);
      return { matched: p.ok, probe: p };
    },
    { timeoutMs: 30000, intervalMs: 500 }
  );

  const recoveryMs = Math.round(performance.now() - recoveryStart);
  events.push({
    phase: 'alert_resolved',
    recoveryMs,
    ...(recoveryWait.probe || recoveryWait.last?.probe || {}),
  });

  const report = {
    timestamp: new Date().toISOString(),
    mode,
    composeFile,
    targetService: service,
    healthUrl: parsedUrl.origin + parsedUrl.pathname,
    detectionMs,
    recoveryMs,
    passed: Boolean(baseline.ok && alertWait.matched && recoveryWait.matched),
    events,
  };

  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

  if (!report.passed) {
    console.error('❌ Simulacro de alerta FALLIDO. Revisa el reporte generado.');
    process.exit(1);
  }

  console.log(
    `✅ Simulacro de alerta EXITOSO | baseline=200 | alerta=503 en ${detectionMs}ms | recuperación=200 en ${recoveryMs}ms | reporte=${path.relative(process.cwd(), reportPath)}`
  );
};

main().catch((err) => {
  console.error(`❌ Error en simulacro de alerta: ${err.message}`);
  process.exit(1);
});
