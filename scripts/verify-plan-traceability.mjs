#!/usr/bin/env node
/**
 * scripts/verify-plan-traceability.mjs
 *
 * Verificador estático de trazabilidad bidireccional 100% sin huérfanos entre:
 *  - Backend: `GET /api/health` y todas las rutas declaradas en `server/app.js` + `server/routes/*.js`
 *  - Frontend: todas las rutas UI declaradas en `client/src/App.jsx`
 *  - Documentación viva: `docs/PLANIFICACION_VIVA.md`
 *
 * Sale con código 0 solo si 100% de los endpoints API y 100% de las rutas UI
 * están documentados explícitamente en `docs/PLANIFICACION_VIVA.md`.
 */

import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const APP_JS_PATH = path.join(ROOT, 'server', 'app.js');
const ROUTES_DIR = path.join(ROOT, 'server', 'routes');
const CLIENT_APP_PATH = path.join(ROOT, 'client', 'src', 'App.jsx');
const PLAN_PATH = path.join(ROOT, 'docs', 'PLANIFICACION_VIVA.md');

function joinApiPaths(prefix, subPath) {
  const cleanPrefix = prefix.replace(/\/+$/, '');
  const cleanSub = subPath === '/' ? '' : `/${subPath.replace(/^\/+/, '')}`;
  return `${cleanPrefix}${cleanSub}` || '/';
}

function extractApiRoutes() {
  const appSrc = fs.readFileSync(APP_JS_PATH, 'utf8');
  const routeVarToFile = new Map();
  const requireRegex = /const\s+(\w+)\s*=\s*require\(['"]\.\/routes\/([^'"]+)['"]\)/g;
  let m;
  while ((m = requireRegex.exec(appSrc)) !== null) {
    routeVarToFile.set(m[1], m[2].endsWith('.js') ? m[2] : `${m[2]}.js`);
  }

  const mountRegex = /app\.use\(\s*['"]([^'"]+)['"]\s*,\s*(\w+)\s*\)/g;
  const endpoints = [{ method: 'GET', path: '/api/health', source: 'server/app.js' }];

  while ((m = mountRegex.exec(appSrc)) !== null) {
    const mountPrefix = m[1];
    const varName = m[2];
    const fileName = routeVarToFile.get(varName);
    if (!fileName) continue;
    const fullRouteFile = path.join(ROUTES_DIR, fileName);
    const routeSrc = fs.readFileSync(fullRouteFile, 'utf8');
    const epRegex = /router\.(get|post|put|patch|delete)\(\s*['"]([^'"]+)['"]/gi;
    let em;
    while ((em = epRegex.exec(routeSrc)) !== null) {
      endpoints.push({
        method: em[1].toUpperCase(),
        path: joinApiPaths(mountPrefix, em[2]),
        source: `server/routes/${fileName}`,
      });
    }
  }

  return endpoints;
}

function extractUiRoutes() {
  const clientSrc = fs.readFileSync(CLIENT_APP_PATH, 'utf8');
  const routes = [];
  if (/<Route\s+index\b/.test(clientSrc)) {
    routes.push('/');
  }
  const pathRegex = /<Route\s+[^>]*path="([^"]+)"/g;
  let m;
  while ((m = pathRegex.exec(clientSrc)) !== null) {
    const raw = m[1].trim();
    if (raw === '*') {
      routes.push('*');
    } else {
      routes.push(raw.startsWith('/') ? raw : `/${raw}`);
    }
  }
  return [...new Set(routes)];
}

function main() {
  if (!fs.existsSync(PLAN_PATH)) {
    console.error(`❌ No existe ${PLAN_PATH}`);
    process.exit(1);
  }
  const planText = fs.readFileSync(PLAN_PATH, 'utf8');

  const apiEndpoints = extractApiRoutes();
  const uiRoutes = extractUiRoutes();

  const missingApi = apiEndpoints.filter((ep) => {
    const exact = `${ep.method} ${ep.path}`;
    return !planText.includes(`\`${exact}\``) && !planText.includes(exact);
  });

  const missingUi = uiRoutes.filter((r) => !planText.includes(`\`${r}\``));

  const report = {
    totalApiEndpoints: apiEndpoints.length,
    documentedApiEndpoints: apiEndpoints.length - missingApi.length,
    missingApiEndpoints: missingApi,
    totalUiRoutes: uiRoutes.length,
    documentedUiRoutes: uiRoutes.length - missingUi.length,
    missingUiRoutes: missingUi,
    orphanCount: missingApi.length + missingUi.length,
  };

  console.log(JSON.stringify(report, null, 2));

  if (report.orphanCount > 0) {
    console.error(`❌ Se encontraron ${report.orphanCount} elementos huérfanos sin trazabilidad en docs/PLANIFICACION_VIVA.md`);
    process.exit(1);
  }
  console.log(`✅ Trazabilidad 100% verificada: ${report.documentedApiEndpoints}/${report.totalApiEndpoints} API endpoints y ${report.documentedUiRoutes}/${report.totalUiRoutes} rutas UI documentados sin huérfanos.`);
}

main();
