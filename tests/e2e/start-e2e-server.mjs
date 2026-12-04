#!/usr/bin/env node
/**
 * tests/e2e/start-e2e-server.mjs
 *
 * Levanta una instancia aislada de la aplicación (frontend compilado en
 * `client/dist` + Express `/api` sobre PostgreSQL efímero de pruebas) para
 * Playwright. Exige la guardia estricta de BD de test antes de resetear datos.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();

async function main() {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('start-e2e-server.mjs exige NODE_ENV=test');
  }
  if (!process.env.JWT_SECRET) {
    process.env.JWT_SECRET = 'e2e-synthetic-jwt-secret-not-for-prod';
  }

  const distIndex = path.join(ROOT, 'client', 'dist', 'index.html');
  if (!fs.existsSync(distIndex)) {
    throw new Error(`Falta build de frontend en ${distIndex}. Ejecute "npm run build" antes de E2E.`);
  }

  // 1. Verificar guardia estricta + esquema + 6 actores sintéticos antes de iniciar servidor
  const { resetTestDatabase } = require(path.join(ROOT, 'scripts', 'db', 'reset-test-db.js'));
  await resetTestDatabase({ env: process.env });

  // 2. Arrancar Express sirviendo client/dist + /api sin sync/seed automático
  const { createApp } = require(path.join(ROOT, 'server', 'app.js'));
  const port = Number(process.env.E2E_PORT || 4173);
  const host = '127.0.0.1';
  const app = createApp({ serveClientDist: true, cobrosHistoricos: true });

  const server = app.listen(port, host, () => {
    console.log(`[e2e-server] Listening on http://${host}:${port} (SERVE_CLIENT_DIST=true)`);
  });

  const shutdown = (signal) => {
    console.log(`[e2e-server] Shutting down on ${signal}`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error(`[e2e-server] Fatal: ${err.message}`);
  process.exit(1);
});
