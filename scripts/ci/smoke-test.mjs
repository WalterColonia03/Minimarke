#!/usr/bin/env node
/**
 * scripts/ci/smoke-test.mjs
 *
 * Smoke test de SOLO LECTURA para entornos autorizados (local Docker, Preview o Production).
 *
 * Reglas de seguridad aplicadas:
 *  - Valida esquema (https: obligatorio salvo --allow-http-localhost en 127.0.0.1/localhost)
 *    y origen/host permitido antes de realizar cualquier solicitud.
 *  - Si existe VERCEL_AUTOMATION_BYPASS_SECRET, adjunta `x-vercel-protection-bypass`
 *    EXCLUSIVAMENTE cuando `new URL(reqUrl).origin === validatedTargetOrigin`.
 *  - Usa `redirect: 'manual'` y valida el origen de cada salto `Location` (aborta si
 *    una redirección intenta salir del origen autorizado).
 *  - Jamás imprime ni guarda secretos ni cabeceras de autenticación/bypass en logs o JSON.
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
    if (eq === -1) args[token.slice(2)] = true;
    else args[token.slice(2, eq)] = token.slice(eq + 1);
  }
  return args;
}

function getGitSha() {
  if (process.env.TARGET_SHA) return process.env.TARGET_SHA.trim();
  if (process.env.GITHUB_SHA && /^[0-9a-f]{40}$/i.test(process.env.GITHUB_SHA)) {
    return process.env.GITHUB_SHA;
  }
  try {
    return execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return 'unknown-sha';
  }
}

function isHostAllowed(hostname, allowedPatterns, allowLocalhost) {
  const lower = hostname.toLowerCase();
  if (allowLocalhost && (lower === '127.0.0.1' || lower === 'localhost')) {
    return true;
  }
  if (!allowedPatterns || allowedPatterns.length === 0) {
    return lower.endsWith('.vercel.app');
  }
  return allowedPatterns.some((pattern) => {
    const p = pattern.trim().toLowerCase();
    if (!p) return false;
    if (p.startsWith('*.')) {
      const suffix = p.slice(1); // '.vercel.app'
      return lower.endsWith(suffix) && lower.length > suffix.length;
    }
    return lower === p;
  });
}

function validateTargetOrigin(rawUrl, allowedHostsRaw, allowHttpLocalhost) {
  if (!rawUrl) {
    throw new Error('Falta URL objetivo (--url o variable SMOKE_TARGET_URL)');
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`URL objetivo inválida: "${rawUrl}"`);
  }
  if (parsed.username || parsed.password) {
    throw new Error('Se prohíben credenciales embebidas en la URL objetivo');
  }
  const isLocalHost = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  if (parsed.protocol !== 'https:') {
    if (!(allowHttpLocalhost && parsed.protocol === 'http:' && isLocalHost)) {
      throw new Error(`Protocolo no permitido "${parsed.protocol}". Se exige https: en entornos remotos.`);
    }
  }
  const allowedPatterns = allowedHostsRaw ? allowedHostsRaw.split(',').map((s) => s.trim()).filter(Boolean) : [];
  if (!isHostAllowed(parsed.hostname, allowedPatterns, allowHttpLocalhost)) {
    throw new Error(
      `Origen no autorizado "${parsed.hostname}". Configure --allowed-hosts con el dominio autorizado del equipo.`
    );
  }
  return parsed.origin;
}

async function safeGet(validatedOrigin, pathname, bypassSecret, timeoutMs = 15000) {
  let currentUrl = new URL(pathname, `${validatedOrigin}/`).toString();
  const maxRedirects = 3;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const currentParsed = new URL(currentUrl);
    const headers = {
      Accept: 'application/json, text/html;q=0.9, */*;q=0.8',
    };

    // Strict origin-scoped bypass header: ONLY attach when origin matches validatedOrigin
    if (bypassSecret && currentParsed.origin === validatedOrigin) {
      headers['x-vercel-protection-bypass'] = bypassSecret;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res;
    try {
      res = await fetch(currentUrl, {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      const nextUrl = new URL(location, currentUrl);
      if (nextUrl.origin !== validatedOrigin) {
        throw new Error(
          `Redirección bloqueada fuera del origen autorizado: "${nextUrl.origin}" !== "${validatedOrigin}"`
        );
      }
      currentUrl = nextUrl.toString();
      continue;
    }

    return res;
  }

  throw new Error(`Demasiadas redirecciones (> ${maxRedirects}) en ${pathname}`);
}

async function runCheck(id, name, fn) {
  const t0 = Date.now();
  try {
    const detail = await fn();
    return { id, name, status: 'passed', durationMs: Date.now() - t0, detail };
  } catch (err) {
    return { id, name, status: 'failed', durationMs: Date.now() - t0, error: err.message };
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const rawUrl = args.url || process.env.SMOKE_TARGET_URL || '';
  const envName = args.env || process.env.SMOKE_ENV || 'local';
  const allowedHosts = args['allowed-hosts'] || process.env.SMOKE_ALLOWED_HOSTS || '';
  const allowHttpLocalhost = Boolean(args['allow-http-localhost'] || process.env.SMOKE_ALLOW_HTTP_LOCALHOST === 'true');
  const outPath = path.resolve(ROOT, args.out || `reports/smoke/${envName}-summary.json`);
  const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET || '';

  const validatedOrigin = validateTargetOrigin(rawUrl, allowedHosts, allowHttpLocalhost);
  const startedAt = Date.now();

  const checks = [];

  // 1. Root SPA page
  checks.push(
    await runCheck('SMOKE-UI-ROOT', 'GET / sirve la aplicación SPA compilada (200 HTML)', async () => {
      const res = await safeGet(validatedOrigin, '/', bypassSecret);
      const ct = res.headers.get('content-type') || '';
      const body = await res.text();
      if (res.status !== 200) throw new Error(`Esperado HTTP 200, recibido ${res.status}`);
      if (!ct.toLowerCase().includes('text/html')) throw new Error(`Content-Type inesperado: ${ct}`);
      if (!body.includes('id="root"')) throw new Error('HTML no contiene contenedor #root de React');
      return { status: res.status, contentType: ct.split(';')[0] };
    })
  );

  // 2. SPA deep-link /ventas (H-TEC-21)
  checks.push(
    await runCheck('SMOKE-SPA-VENTAS', 'GET /ventas deep-link SPA devuelve 200 HTML (no 404)', async () => {
      const res = await safeGet(validatedOrigin, '/ventas', bypassSecret);
      const ct = res.headers.get('content-type') || '';
      const body = await res.text();
      if (res.status !== 200) throw new Error(`Esperado HTTP 200, recibido ${res.status}`);
      if (!ct.toLowerCase().includes('text/html')) throw new Error(`Content-Type inesperado: ${ct}`);
      if (!body.includes('id="root"')) throw new Error('Deep-link /ventas no devolvió index.html de SPA');
      return { status: res.status, contentType: ct.split(';')[0] };
    })
  );

  // 3. SPA deep-link /clientes (H-TEC-21)
  checks.push(
    await runCheck('SMOKE-SPA-CLIENTES', 'GET /clientes deep-link SPA devuelve 200 HTML (no 404)', async () => {
      const res = await safeGet(validatedOrigin, '/clientes', bypassSecret);
      const ct = res.headers.get('content-type') || '';
      const body = await res.text();
      if (res.status !== 200) throw new Error(`Esperado HTTP 200, recibido ${res.status}`);
      if (!ct.toLowerCase().includes('text/html')) throw new Error(`Content-Type inesperado: ${ct}`);
      if (!body.includes('id="root"')) throw new Error('Deep-link /clientes no devolvió index.html de SPA');
      return { status: res.status, contentType: ct.split(';')[0] };
    })
  );

  // 4. API health with real PostgreSQL query
  checks.push(
    await runCheck('SMOKE-API-HEALTH', 'GET /api/health acredita conectividad real con PostgreSQL (200)', async () => {
      const res = await safeGet(validatedOrigin, '/api/health', bypassSecret);
      const body = await res.json();
      if (res.status !== 200) throw new Error(`Esperado HTTP 200, recibido ${res.status} (${JSON.stringify(body)})`);
      if (body?.status !== 'ok' || body?.database !== 'up') {
        throw new Error(`Respuesta /api/health no acredita BD viva: ${JSON.stringify(body)}`);
      }
      return { status: res.status, apiStatus: body.status, database: body.database };
    })
  );

  // 5. Protected API route responds 401 without token (read-only auth middleware verification)
  checks.push(
    await runCheck('SMOKE-API-AUTH-401', 'GET /api/auth/me sin token rechaza con 401 (routers protegidos activos)', async () => {
      const res = await safeGet(validatedOrigin, '/api/auth/me', bypassSecret);
      const body = await res.json().catch(() => ({}));
      if (res.status !== 401) throw new Error(`Esperado HTTP 401, recibido ${res.status}`);
      return { status: res.status, mensaje: body.mensaje || null };
    })
  );

  const failed = checks.filter((c) => c.status === 'failed');
  const summary = {
    schemaVersion: '1.0.0',
    layer: `smoke-${envName}`,
    sha: getGitSha(),
    runId: process.env.GITHUB_RUN_ID || `local-${new Date().toISOString().replace(/[:.]/g, '-')}`,
    environment: envName,
    targetOrigin: validatedOrigin,
    deploymentId: process.env.DEPLOYMENT_ID || null,
    bypassScopedToOrigin: Boolean(bypassSecret),
    timestamp: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    jobConclusion: failed.length === 0 ? 'success' : 'failure',
    counts: {
      total: checks.length,
      passed: checks.length - failed.length,
      failed: failed.length,
    },
    checks,
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');

  console.log(`\n=== Smoke de lectura (${envName} · ${validatedOrigin}) ===`);
  for (const c of checks) {
    console.log(`  [${c.status.toUpperCase()}] ${c.id}: ${c.name} (${c.durationMs} ms)${c.error ? ` — ${c.error}` : ''}`);
  }
  console.log(`  Reporte: ${path.relative(ROOT, outPath)}\n`);

  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`[smoke-test] ERROR: ${err.message}`);
  process.exit(1);
});
