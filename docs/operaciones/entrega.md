# Entrega de Fase 03 — Instalación de CI/CD, Docker y Controles de Publicación (`minimarket`)

> **Propósito:** Acta de cierre de la Fase 03 (`docs/Prompts/03-cicd-docker-despliegue.md`), registrando la trazabilidad Git completa, el inventario de infraestructura y documentación operativa instalada, los comandos y resultados reales ejecutados localmente, la validación de workflows YAML/Actions, lo observado realmente en remoto frente a los ajustes pendientes del propietario, los riesgos abiertos y el checklist de entrada para la Fase 04.

---

## 1. Identidad Git, distinción de SHAs y límites respetados

| Atributo | Registro verificado | Estado de evidencia |
| --- | --- | --- |
| **Repositorio original estudiado (intocable)** | `https://github.com/BeennSn/minimarket.git` (`origin`, nunca recibe `push`) | `observado en ejecución` |
| **Repositorio autorizado del curso** | `https://github.com/WalterColonia03/Minimarke.git` (remoto `curso`) | `observado en ejecución` |
| **SHA de código estudiado (`main` original)** | `d9a0153786dec603f433ae0b0ced213d9f472ecb` | `leído en código` |
| **SHA de línea base Fase 01 (`fase-01`)** | `120bc270b77333d8702fcfd493f48e769217429f` | `leído en código` |
| **SHA de entrega Fase 02 (`codex/fase-02-revision`)** | `ec097201eee6f8d9ad7c8c8cf97cb11b596ccaf5` | `observado en ejecución` |
| **Rama y SHA de implementación Fase 03 (`Commit 1`)** | Rama `fase-03-cicd` · `e613f2207bae566876b250001f4ae785db7a5449` (`54` archivos de CI/CD, Docker, aislamiento de arranque, guardia BD y pruebas base) | `observado en ejecución` |
| **SHA publicado y verificado en GitHub Actions remoto (`curso/main`)** | `ac7d09f56d5b6fcc17c861a74041f90b4bee3c9e` (sobre commit documental previo `6f6b655b4263d27a09f8b702a4423e76e9a7114c`); el commit documental final que incorpora los enlaces de las corridas remotas es consultable con `git log -1 --format=%H -- docs/operaciones/entrega.md` | `observado en ejecución` |
| **Carpetas preservadas intactas** | `docs/ingenieria-inversa/actual/`, `docs/origen/`, `docs/Prompts/`, `docs/revision/`, `PROYECTO_CONTEXTO.md`, `binary-exploring-narwhal.md` e historial Git original | `observado en ejecución` |
| **Seguridad y límites de alcance** | Cero valores de secretos o `.env` reales abiertos/publicados (`SEC-HYGIENE-01` verde); cero datos personales reales; sin cambios funcionales de negocio pendientes de `DEC-*`; sin sprints, backlog Scrum, puntos, estimaciones ni costos (`AGENTS.md`) | `observado en ejecución` |

---

## 2. Índice navegable de documentación operativa (`docs/operaciones/` — 7 archivos)

| # | Documento | Alcance cubierto |
| :---: | --- | --- |
| 1 | [`entrega.md`](entrega.md) | Cierre de Fase 03, identidad Git, comandos y resultados reales (local vs remoto), riesgos, decisiones pendientes y entrada de Fase 04 *(este documento)*. |
| 2 | [`ejecucion-y-docker.md`](ejecucion-y-docker.md) | Los 3 manifiestos/lockfiles y remediación de `file:..`, aislamiento de arranque (`server/app.js`, `server/server.js`, `api/index.js`, `/api/health`), guardia destructiva de BD efímera, Dockerfiles multietapa, `.dockerignore`, `docker compose up --build` y política de registro de imágenes. |
| 3 | [`cicd-y-entornos.md`](cicd-y-entornos.md) | Workflows `.github/workflows/ci.yml` y `.github/workflows/cd.yml`, jobs independientes, 40 acciones fijadas por SHA, caché por lockfile, permisos mínimos, separación PR sin secretos vs CD, matriz completa de variables/secretos **sin valores**, protección de rama (`main`) y pasos exactos pendientes del propietario en GitHub. |
| 4 | [`despliegue-vercel-y-rollback.md`](despliegue-vercel-y-rollback.md) | Registro del destino autorizado del curso, `vercel.json` (`git.deploymentEnabled: false` + SPA fallback), flujo Preview → smoke con `x-vercel-protection-bypass` acotado a origen → Production (`vercel pull`/`build`/`deploy --prebuilt`), serialización, bloqueo de SHA obsoleto, rollback (`vercel rollback`/`vercel promote`, límite plan Hobby vs Pro) y recuperación de BD ante migraciones incompatibles. |
| 5 | [`control-de-publicacion-y-qa.md`](control-de-publicacion-y-qa.md) | Control final de publicación (`release-gate`), distinción CI verde de incremento vs `NO HABILITADA PARA DESPLIEGUE`, aplicación de `revision-qa-mensajes-y-excepciones.md` (IDs, 22 CP negativos obligatorios, conteo separado de omitidos/inestables/vacíos), cobertura de catálogo UI y 5 roles, y demostraciones rojas (`DR-01..DR-05`). |
| 6 | [`acta-de-apertura.md`](acta-de-apertura.md) | Plantilla y registro vivo del Acta de apertura (`guion-aceptacion-minimarket.md` §4) vinculado al SHA mediante bloque JSON `release-gate-acta`, con las 7 condiciones y los **dos dictámenes independientes** (`Demostración académica` vs `Apertura comercial`). |
| 7 | [`respaldo-recuperacion-y-alertas.md`](respaldo-recuperacion-y-alertas.md) | Simulacro extremo a extremo de alerta ante indisponibilidad API/BD (`/api/health` `503` → `200`) y respaldo + restauración en PostgreSQL aislado con RTO medido (`381 ms`) y conciliación exacta antes/después de **caja e inventario**. |

---

## 3. Inventario de infraestructura implementada en Fase 03

| Área | Archivos creados o actualizados en `fase-03-cicd` | Estado |
| --- | --- | --- |
| **Manifiestos, higiene y entorno** | `package.json`, `package-lock.json`, `client/package.json`, `client/package-lock.json`, `server/package.json`, `server/package-lock.json`, `.gitignore`, `.env.example`, `vercel.json` | Verificado en local (`npm ci` en 3 proyectos y `vite build`) |
| **Arranque aislado y salud BD (`CHG-02`)** | `server/app.js`, `server/server.js`, `server/config/db.js`, `api/index.js`, `server/routes/auth.routes.js`, `server/seeders/adminSeed.js`, `server/scripts/sincronizar_bd.js`, `server/scripts/limpiar_bd.js` | Verificado en local (`PI-TEC-01` e importación aislada) |
| **Base de datos efímera, migraciones y recuperación** | `scripts/db/guard.js`, `scripts/db/migrate.js`, `scripts/db/migrations/0001_initial_schema.sql`, `scripts/db/migrations/0001_initial_schema.down.sql`, `scripts/db/bootstrap-test-actors.js`, `scripts/db/reset-test-db.js`, `scripts/db/backup-restore.mjs`, `scripts/db/alert-drill.mjs` | Verificado en local (`PU-TEC-GUARD-01` y `reports/ops/*.json`) |
| **Docker y Compose** | `.dockerignore`, `Dockerfile.api`, `Dockerfile.web`, `docker/nginx/default.conf`, `docker-compose.yml`, `docker-compose.test.yml` | Verificado en vivo (`docker compose up --build -d --wait`) |
| **Workflows CI/CD, controles QA y suites del 1.er incremento** | `.github/workflows/ci.yml`, `.github/workflows/cd.yml`, `scripts/ci/validate-docs-and-qa.mjs`, `scripts/ci/build-layer-summary.mjs`, `scripts/ci/vitest-summary-reporter.mjs`, `scripts/ci/playwright-summary-reporter.mjs`, `scripts/ci/release-gate.mjs`, `scripts/ci/release-gate-policy.json`, `scripts/ci/smoke-test.mjs`, `vitest.unit.config.mjs`, `vitest.integration.config.mjs`, `playwright.config.mjs`, `tests/unit/*` (4 archivos), `tests/integration/*` (5 archivos), `tests/e2e/*` (2 archivos) | Verificado en local (`reports/*/summary.json`) |
| **Documentación operativa** | Los 7 documentos listados en la sección 2 (`docs/operaciones/*.md`) | Consolidado con evidencia real |

---

## 4. Comandos ejecutados y resultados reales observados

### 4.1 Verificación local (`resultado observado al ejecutar`)

Entorno verificado: `Node v24.13.0`, `npm 11.6.2`, `Git 2.56.0.windows.2`, `Docker 29.8.2`, `Docker Compose v5.6.0`, `PostgreSQL 16.16` (`postgres:16-alpine`), `Playwright 1.65.1` (`Chromium 159.0.8154.6`), `Vercel CLI 66.5.0`.

| Verificación | Comando exacto | Resultado real observado | Duración / Reporte |
| --- | --- | --- | --- |
| Instalación limpia 3 manifiestos (`0` enlaces `file:..`) | `npm ci`, `npm ci --prefix client`, `npm ci --prefix server` | **`exit 0`** en los 3 (`213` raíz, `259` cliente, `147` servidor) | `10.1 s` / `16.4 s` / `4.6 s` |
| Build del cliente SPA (Vite `5.4.21`) | `npm run build --prefix client` + `build-layer-summary.mjs --layer=client-build --dist=client/dist --status=success` | **`exit 0`** (`3013` módulos, `45` archivos en `client/dist`, `hasIndexHtml: true`) | `11.84 s` (`13.1 s` pared) · `reports/client-build/summary.json` |
| Arranque aislado (`server/app.js` y `api/index.js`) | Importación sin `DATABASE_URL` + pruebas `guard.js` y `adminSeed.js` | **`exit 0`**: cero `sync({alter:true})`, cero `'Admin123*'`, cero `listen()`, `GET /api/health` `503` sin BD y `200` con `db-test` | Ver [`ejecucion-y-docker.md`](ejecucion-y-docker.md) §3–§4 |
| Stack Docker Compose (`up --build`) y desmontaje limpio | `docker compose config --quiet` + `docker compose up --build -d --wait` + checks `/`, `/ventas`, `/clientes`, `/caja/historial`, `/api/health`, CORS, SQL + `docker compose down -v` + `docker compose -f docker-compose.test.yml down -v` | **`exit 0`** · `minimarket-web:local` (`77.4 MB`), `minimarket-api:local` (`299 MB`, `uid=1000`); `200` en `/` y 3 deep-links SPA; `200` `/api/health`; `16` tablas + `schema_migrations`, `usuarios_count = 0`; desmontaje final limpio (`0` contenedores, `0` volúmenes, `0` redes `minimarket`) | `65.4 s` (build frío) · [`ejecucion-y-docker.md`](ejecucion-y-docker.md) §5.3 |
| Simulacro de alerta (caída/recuperación BD) | `node scripts/db/alert-drill.mjs --mode docker-compose --url http://127.0.0.1:8080/api/health --service db --report reports/ops/alert-drill.json` | **`exit 0`** (`passed: true`): `baseline` `200` (`36 ms`) → `stop db` `503` (`CRITICAL / HEALTH_DATABASE_DOWN`) en **`4514 ms`** → `start db` `200` en **`1005 ms`** | `reports/ops/alert-drill.json` · [`respaldo-recuperacion-y-alertas.md`](respaldo-recuperacion-y-alertas.md) §2.1 |
| Simulacro de respaldo y restauración en PG aislado | `node scripts/db/backup-restore.mjs --seed-drill --docker-source-container minimarket-test-db-test-1 --docker-restore-container minimarket-test-db-restore-1 --report reports/ops/backup-restore-drill.json` | **`exit 0`** (`passed: true`): copia `45320 B` (`322 ms`, SHA-256 verificado), **`RTO = 381 ms`**, conciliación exacta de caja (`S/ 507.00`) e inventario (`7` uds., `invarianteStockIgualLotes: true`, `diffs: []`) | `reports/ops/backup-restore-drill.json` · [`respaldo-recuperacion-y-alertas.md`](respaldo-recuperacion-y-alertas.md) §3 |
| Validación YAML y seguridad de `.github/workflows/*.yml` | Python PyYAML + reglas de seguridad + `node --check scripts/ci/*.mjs` | **`exit 0`**: `ci.yml` (`6` jobs, `25` SHAs) y `cd.yml` (`3` jobs, `15` SHAs) válidos, `permissions: {}`, `0` secretos en PR, `if: always()` | [`cicd-y-entornos.md`](cicd-y-entornos.md) §2–§6 |
| Validación mapa/IDs/QA (`docs-and-qa`) | `npm run test:docs` | **`exit 0`** (`4/4`: `DOC-LINKS-01`, `DOC-F01-IDS`, `DOC-F02-TRACE`, `SEC-HYGIENE-01`; `22` CP negativos, `17` pantallas, `356` UI, `2265` MSG) | `1506 ms` · `reports/docs-qa/summary.json` |
| Pruebas unitarias (`unit-tests`) | `npm run test:unit` | **`exit 0`** (`4/4` archivos, **`13/13`** pruebas; V8: `72.5 %` Stmts / `68.3 %` Branch / `73.33 %` Funcs / `71.14 %` Lines) | `863 ms` · `reports/unit/summary.json` |
| Pruebas integración PostgreSQL (`integration-pg`) | `npm run test:integration` (contra `db-test` `127.0.0.1:5434` con `guard.js`) | **`exit 0`** (`4/4` archivos, **`9/9`** pruebas: `PI-TEC-01`, `PI-VEN-02`, `PI-AUT-01`, `PI-VEN-01`) | `8.05 s` · `reports/integration/summary.json` |
| Pruebas E2E Playwright (`e2e-playwright`) | `npm run test:e2e` (`client/dist` + `SERVE_CLIENT_DIST=true` + `db-test`) | **`exit 0`** (**`2/2`** pruebas: `UAT-VEN-01`, deep-links SPA, botón Atrás) | `6.7 s` · `reports/e2e/summary.json` |
| Smoke de solo lectura y guardias de origen | `node scripts/ci/smoke-test.mjs` (local `127.0.0.1:4174` + guardias negativos) | **`exit 0`** (`5/5` lecturas); `http://example.com` → **`exit 1`**; `https://evil.example.net` → **`exit 1`** | `reports/smoke/local-summary.json` |
| Control de publicación (`ci-gate` vs `release-gate`) | `release-gate.mjs --mode=ci-increment` y `--mode=release --target=academic\|commercial` | `ci-increment`: **`exit 0`** (`5/5` capas verdes) + veredicto **`NO HABILITADA PARA DESPLIEGUE`**; `release`: **`exit 1`** (`7` bloqueadores `academic`, `18` bloqueadores `commercial`) | `reports/release-gate/summary.md` |
| Demostraciones rojas (`DR-01..DR-05`) | Referencia rota, regresión unitaria, capa ausente/vacía/omitida/SHA distinto, `--mode=release` bloqueado y guardias Vercel/smoke | Todas confirmaron **`exit 1`** y fueron restauradas a verde dejando el árbol limpio | Ver [`control-de-publicacion-y-qa.md`](control-de-publicacion-y-qa.md) §4 |

### 4.2 Qué se observó realmente en remoto vs ajustes pendientes del propietario

#### Evidencia real observada en GitHub Actions (`WalterColonia03/Minimarke`, SHA `ac7d09f56d5b6fcc17c861a74041f90b4bee3c9e`)

Tras el intento inicial en sesión no interactiva (`exit 128`), el propietario ejecutó ambos `git push curso` desde su sesión autenticada publicando las ramas `main`, `fase-01`, `codex/fase-02-revision` y `fase-03-cicd` en `https://github.com/WalterColonia03/Minimarke.git` (`origin` `BeennSn/minimarket` intacto). Se observaron vía GitHub REST API las siguientes corridas reales sobre `ubuntu-latest`:

| Workflow / comprobación remota | Run / Recurso | Resultado real observado | Duración y artefactos |
| --- | --- | --- | --- |
| **Workflow `CI`** (`push` a `main`) | Run [`46721194941`](https://github.com/WalterColonia03/Minimarke/actions/runs/46721194941) | `completed` / **`success`** · **`6/6` jobs en verde**: `docs-and-qa` (`6 s`), `unit-tests` (`17 s`), `client-build` (`28 s`), `integration-pg` (`32 s`), `e2e-playwright` (`50 s`), `ci-gate` (`13 s`) | **`98 s`** (`18:59:48Z → 19:01:26Z`) · **`7` artefactos conservados** (`report-docs-qa` `1833 B`, `report-client-build` `959 B`, `dist-client` `885288 B`, `report-unit` `171526 B`, `report-integration` `4473 B`, `report-e2e` `202661 B`, `report-release-gate` `5150 B`) |
| **Workflow `CD`** (`workflow_run` tras `CI` verde en `main`) | Run [`46721543407`](https://github.com/WalterColonia03/Minimarke/actions/runs/46721543407) | `completed` / **`failure` esperado (bloqueo Fase 03)**: `release-gate` falló (`37 s`) en el paso `Enforce strict Release Gate (closed until Phase 04 & Acta SHA are complete)`; `deploy-preview` y `deploy-production` quedaron `skipped` (**cero publicación en Vercel**) | **`40 s`** (`19:01:30Z → 19:02:10Z`) · **`1` artefacto conservado incluso al fallar (`if: always()`)**: `report-cd-release-gate-ac7d09f56d5b6fcc17c861a74041f90b4bee3c9e-46721543407` (`5151 B`) |
| **Protección de rama `main`** | `GET /repos/WalterColonia03/Minimarke/branches/main` | `sha: ac7d09f56d5b6fcc17c861a74041f90b4bee3c9e`, **`protected: false`** | Pendiente de activar Ruleset / Branch Protection por el propietario |

#### Tabla resumen de destinos remotos y ajustes pendientes del propietario

| Destino remoto | Estado observado realmente en Fase 03 | Acción exacta pendiente del propietario |
| --- | --- | --- |
| **GitHub `WalterColonia03/Minimarke`** | Push completado por el propietario (`main`, `fase-01`, `codex/fase-02-revision`, `fase-03-cicd`); **`CI` remoto `6/6` verde** (Run [`46721194941`](https://github.com/WalterColonia03/Minimarke/actions/runs/46721194941), `7` artefactos) y **`CD` remoto bloqueado en `release-gate`** (Run [`46721543407`](https://github.com/WalterColonia03/Minimarke/actions/runs/46721543407), artefacto preservado en fallo). En `GET /branches/main`, **`protected: false`**. (`origin` `BeennSn/minimarket` intocable). | 1. Activar Ruleset/Branch Protection en `main` exigiendo el check **`ci-gate`** (`GitHub Actions`, ya disponible tras el Run `46721194941`) ([`cicd-y-entornos.md`](cicd-y-entornos.md) §5 y §7).<br>2. Crear los GitHub Environments `preview` y `production` (limitados a `main`) con los nombres de secretos y variables listados en [`cicd-y-entornos.md`](cicd-y-entornos.md) §4.2 y §7.<br>3. Publicar el commit documental final de cierre en `curso` (`git push curso fase-03-cicd:refs/heads/main && git push curso fase-03-cicd`) si se desea sincronizar este registro remoto en GitHub. |
| **Vercel (`waltercolonia03s-projects`, plan `hobby`)** | Vercel CLI `66.5.0` autenticado; se listaron proyectos previos no vinculados a `Minimarke` y **ninguno fue vinculado ni modificado**. El despliegue remoto a Preview/Production **permaneció bloqueado** tanto por `release-gate` (verificado en Run `46721543407`) como por falta de designación explícita de proyecto/BD/dominio del curso. | 1. Crear o designar el proyecto Vercel específico del curso y provisionar BD PostgreSQL independientes para `preview` y `production`.<br>2. Confirmar que `git.deploymentEnabled: false` (ya en `vercel.json`) impide despliegues paralelos por push y cargar `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `VERCEL_AUTOMATION_BYPASS_SECRET` (en `preview`), `PREVIEW_ALLOWED_HOSTS`, `PRODUCTION_ALLOWED_HOSTS` y `PRODUCTION_PUBLIC_URL` en GitHub Environments.<br>3. Tras completar Fase 04 y aprobar el Acta del SHA, verificar el flujo remoto completo con esta misma configuración. |

---

## 5. Separación de planos: estado actual, riesgos abiertos y decisiones pendientes

### 5.1 Estado de los dos dictámenes independientes al cierre de Fase 03 ([`acta-de-apertura.md`](acta-de-apertura.md))

- **CI del incremento (`ci.yml` / `ci-gate`):** **`PASS` verificado en local (`5/5` capas críticas) y en remoto GitHub Actions (`6/6` jobs en verde en `98 s`, Run [`46721194941`](https://github.com/WalterColonia03/Minimarke/actions/runs/46721194941), `7` artefactos conservados)**.
- **Control final de publicación (`release-gate --mode=release`):** **`NO HABILITADA PARA DESPLIEGUE`** (`exit 1` verificado en local y en remoto Run [`46721543407`](https://github.com/WalterColonia03/Minimarke/actions/runs/46721543407), manteniendo `deploy-preview` y `deploy-production` en `skipped`).
- **Dictamen 1 · Demostración académica:** **`no_apto`** (`7` bloqueadores: `3/22` CP negativos, `0/6` E2E roles, `0/13` UAT-QA, `2/17` pantallas UI, `candidateSha` Acta, Dictamen 1 `no_apto` y falta `signedBy` humano en Dictamen 1).
- **Dictamen 2 · Apertura comercial / producción:** **`no_apto`** (`18` bloqueadores: los `7` académicos más `ACTA-01..ACTA-07`, Dictamen 2 `no_apto`, falta `signedBy` en Dictamen 2, `23 DEC-*` pendientes y `4` servicios externos sin acreditación real).

### 5.2 Riesgos abiertos y partes bloqueadas

1. **Fase 04 pendiente (bloquea publicación):** faltan `28 PU-*`, `19 PI-*`, `E2E-ROL-01..05`, `E2E-COM-01`, `UAT-QA-01..13`, `19/22` CP negativos obligatorios, `CHG-01` (`H-QA-03`) y la remediación de defectos técnicos críticos de Fase 02.
2. **Decisiones de negocio pendientes (`23 DEC-*` en [`decisiones.md`](../revision/decisiones.md)):** continúan bajo responsabilidad humana (fondo mínimo `DEC-CAJ-01`, UX `/caja/activo` `DEC-CAJ-02`, Yape `DEC-VEN-01`, rotulación/OSE SUNAT `DEC-DOC-01`, sesión `DEC-AUT-01`, `/clientes` `DEC-CLI-01`, configuración RUC/series `DEC-CFG-01`, entre otras).
3. **Límite de plan Hobby en Vercel:** `vercel rollback` en el plan `hobby` solo permite revertir al despliegue de producción inmediatamente anterior (detallado en [`despliegue-vercel-y-rollback.md`](despliegue-vercel-y-rollback.md) §4.2).
4. **Configuración administrativa remota pendiente:** la CI remota en GitHub Actions ya se verificó en verde (`Run 46721194941`) y el bloqueo CD en `release-gate` se verificó en rojo esperado (`Run 46721543407`); quedan pendientes por parte del propietario activar la protección de rama en `main` (`protected: false`), crear los Environments `preview`/`production` y designar el proyecto/BD de Vercel del curso para verificar el despliegue completo tras Fase 04.

---

## 6. Entrada verificada para la Fase 04 (`04-pruebas-automatizadas-y-demostracion.md`)

1. Partir del SHA cerrado de Fase 03 en el repositorio del curso, conservando intactos `ci.yml`, `cd.yml`, la guardia `scripts/db/guard.js`, `release-gate.mjs` y el flujo de PR sobre la rama protegida `main`.
2. Ejecutar primero el primer cambio elegible **`CHG-01`** (`H-QA-03`/`DEC-QA-03` `aceptada`) con `PU-MSG-01` y `UAT-QA-03` pasando por todo el pipeline CI.
3. Implementar las pruebas pendientes (`28 PU-*`, `19 PI-*` en PostgreSQL real, `E2E-ROL-01..05`, `E2E-COM-01`, `UAT-QA-01..13` y los `19` CP negativos obligatorios faltantes hasta completar `22/22`) más las correcciones técnicas sin bloqueo comercial (`CHG-04..CHG-13`, `CHG-25`) y las `CHG-14..24` cuyas `DEC-*` sean aceptadas por el docente/propietario.
4. Actualizar [`acta-de-apertura.md`](acta-de-apertura.md) vinculando el SHA candidato de Fase 04, completar la ronda libre de QA y verificar en verde el flujo remoto completo de CI/CD con esta misma configuración.
