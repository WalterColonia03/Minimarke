# Workflows CI/CD, entornos, secretos (sin valores) y protección de ramas

> **Propósito:** Documentar la arquitectura completa de los workflows `.github/workflows/ci.yml` y `.github/workflows/cd.yml`, sus permisos mínimos, versiones fijadas, caché por lockfile, matriz de entornos y nombres de secretos/variables (sin valores), reglas de rama protegida / rulesets en GitHub, política de artefactos, duraciones observadas y acciones exactas pendientes del propietario en remoto.  
> **Referencias oficiales vigentes consultadas:**
> - [About protected branches — GitHub Docs](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
> - [About rulesets — GitHub Docs](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)
> - [Troubleshooting required status checks — GitHub Docs](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks)
> - [Control the concurrency of workflows and jobs — GitHub Docs](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency)

---

## 1. Separación de planos y política de seguridad en CI/CD

- **Estado actual (`leído en código`):** Los workflows `.github/workflows/ci.yml` y `.github/workflows/cd.yml` separan estrictamente la **CI de Pull Requests sin secretos** del **CD confiable sobre la rama principal** tras validar el SHA y las compuertas de publicación.
- **Resultado observado al ejecutar:** En la sección 6 se registran la validación local de YAML/Actions, las corridas locales equivalentes de cada job (`reports/<capa>/summary.json`) y lo observado realmente respecto a GitHub remoto (distinguiendo lo verificado en local de los pasos pendientes del propietario en la sección 7).
- **Decisión de negocio / gobierno:** Toda configuración remota en GitHub (`WalterColonia03/Minimarke`) y en Vercel requiere autorización explícita del propietario del repositorio/proyecto. `BeennSn/minimarket` (`origin`) jamás se modifica ni recibe `push`.

---

## 2. Arquitectura de `.github/workflows/ci.yml` (CI de PR y `main`)

### 2.1 Disparadores, concurrencia y reglas clave

- **Eventos:** `pull_request` (sin acceso a secretos de despliegue), `push` en `main` y `workflow_dispatch`.
- **Sin filtros `paths` ni `paths-ignore`:** Conforme a la documentación oficial de GitHub (*Troubleshooting required status checks*), omitir un workflow entero mediante filtros de ruta deja los *required status checks* bloqueados indefinidamente en estado `Expected/Pending`. Además, el trabajo documental y los incrementos de código deben pasar siempre por el mismo flujo de control.
- **Concurrencia:** `group: ci-${{ github.workflow }}-${{ github.ref }}` con `cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}` (cancela ejecuciones obsoletas en PRs para ahorrar minutos, pero no cancela integraciones en `main`).
- **Permisos mínimos:** `permissions: {}` a nivel global del workflow; `contents: read` declarado únicamente en los jobs que requieren leer el repositorio.
- **Herramientas y acciones fijadas:** Node `24`, PostgreSQL `16-alpine`, `vercel@66.5.0` y **todas** las GitHub Actions fijadas a **commit SHAs completos de 40 caracteres** verificados vía `git ls-remote` contra GitHub (`25` invocaciones en `ci.yml` y `15` en `cd.yml`, sin tags mutables sin pin):
  - `actions/checkout@11d5960a326750d5838078e36cf38b85af677262` (`v4.4.0`)
  - `actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020` (`v4.4.0`)
  - `actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02` (`v4.6.2`)
  - `actions/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093` (`v4.3.0`)
  Caché npm vinculada explícitamente a los lockfiles (`package-lock.json`, `client/package-lock.json`, `server/package-lock.json`).

### 2.2 Jobs independientes, aislamiento y consumo de artefactos

Cada job corre en una máquina virtual independiente (`ubuntu-latest`) y **no duplica compilaciones sin documentar dónde se consumen**:

| Job en `ci.yml` | Depende de | Qué instala y ejecuta | Dónde se consume su salida / artefacto | Artefacto de reporte (`if: always()`) |
| --- | --- | --- | --- | --- |
| `docs-and-qa` | — | Node 24 (sin `npm ci` pesado ni secretos); ejecuta `npm run test:docs` (`scripts/ci/validate-docs-and-qa.mjs`). | Consumido por `ci-gate` (`reports/docs-qa/summary.json`). | `report-docs-qa-<sha>-<run_id>` |
| `client-build` | — | `npm --prefix client ci` + `npm --prefix client run build` → genera `client/dist/`. | Sube artefacto `dist-client-<sha>-<run_id>` consumido directamente por `e2e-playwright` (evita compilar el cliente dos veces). | `report-client-build-<sha>-<run_id>` + `dist-client-<sha>-<run_id>` |
| `unit-tests` | — | `npm ci` (raíz) + `npm ci --prefix server` + `npm run test:unit` (Vitest + cobertura V8 + resumen estandarizado). | Consumido por `ci-gate` (`reports/unit/summary.json`). | `report-unit-<sha>-<run_id>` |
| `integration-pg` | — | Servicio `postgres:16-alpine` efímero con credenciales exclusivas del job; `npm ci` (raíz); migración + guardia estricta (`TEST_DB_EXPECTED_*`) + `npm run test:integration`. | Consumido por `ci-gate` (`reports/integration/summary.json`). | `report-integration-<sha>-<run_id>` |
| `e2e-playwright` | `client-build` | Descarga `dist-client-<sha>-<run_id>` (no reconstruye cliente); `npm ci` (raíz) + Chromium Playwright; servicio `postgres:16-alpine` efímero exclusivo; ejecuta `npm run test:e2e` con `SERVE_CLIENT_DIST=true`. | Consumido por `ci-gate` (`reports/e2e/summary.json`). | `report-e2e-<sha>-<run_id>` |
| `ci-gate` *(Required Check)* | Los 5 anteriores (`if: always()`) | Descarga los 5 reportes por capa, recibe `needs.*.result` y ejecuta `node scripts/ci/release-gate.mjs --mode=ci-increment --expected-sha="$EXPECTED_SHA"`. | Publica veredicto en `$GITHUB_STEP_SUMMARY` y falla si falta o falla cualquier capa crítica. | `report-release-gate-<sha>-<run_id>` |

> **Por qué `ci-gate` usa `if: always()`:** GitHub Docs documenta que un required status check con resultado `skipped` se evalúa como satisfactorio. Al ejecutar `ci-gate` con `if: always()` y validar explícitamente los estados `needs.*.result` y los `summary.json` de las 5 capas, cualquier capa crítica ausente, vacía, fallida, cancelada u omitida provoca `exit 1` real y bloquea el merge.

---

## 3. Arquitectura de `.github/workflows/cd.yml` (CD confiable separado de PRs)

- **Disparadores:** `workflow_run` tras finalizar `CI` en `main` (o `workflow_dispatch` manual controlado). Nunca se dispara en `pull_request` desde forks ni expone secretos de despliegue a PRs.
- **Serialización estricta:** `concurrency: { group: cd-vercel-production, cancel-in-progress: false }` (conforme a GitHub Docs, impide interrumpir un despliegue activo; con el comportamiento estándar de 1 activo + 1 pendiente se evita encolar múltiples SHAs obsoletos).
- **Jobs encadenados:**
  1. **`release-gate`:** verifica con `git ls-remote` que `TARGET_SHA` sigue siendo el `HEAD` actual de `main` (bloquea promoción de SHAs obsoletos), descarga reportes del run de CI para ese mismo SHA y ejecuta `scripts/ci/release-gate.mjs --mode=release`. Mientras Fase 04 no esté completa y el Acta no esté aprobada, este job **falla explícitamente** manteniendo cerrado el despliegue.
  2. **`deploy-preview` (`environment: preview`):** usa secretos únicamente del entorno GitHub `preview`, fija `vercel@66.5.0`, ejecuta `vercel pull --environment=preview` → `vercel build` → `vercel deploy --prebuilt`, registra URL/ID y ejecuta `scripts/ci/smoke-test.mjs` de solo lectura (con `x-vercel-protection-bypass` acotado estrictamente al origen validado). Cualquier fallo detiene `deploy-production`.
  3. **`deploy-production` (`environment: production`):** revalida que `TARGET_SHA === HEAD(main)`, registra el despliegue previo estable, ejecuta `vercel pull --environment=production` → `vercel build --prod` → `vercel deploy --prebuilt --prod` y corre `smoke-test.mjs` final. Ante smoke rojo post-publicación registra incidente y dispara protocolo de rollback (ver detalle completo en [`despliegue-vercel-y-rollback.md`](despliegue-vercel-y-rollback.md)).

---

## 4. Alcance de entornos y matriz de variables/secretos (SOLO NOMBRES, CERO VALORES)

### 4.1 Alcance de cada entorno

| Entorno | Infraestructura y BD | Qué corre aquí | Secretos remotos | Habilitación actual (Fase 03) |
| --- | --- | --- | --- | --- |
| `local-docker` | Docker Compose local (`postgres:16-alpine` en `127.0.0.1:5433`, volumen desechable) | Verificación completa UI + SPA + API + BD y simulacro de alerta | Ninguno (credenciales locales sintéticas) | Activo en copia de trabajo local |
| `ci-ephemeral` | Contenedores `postgres:16-alpine` efímeros por job (`tmpfs` en local: `5434`/`5435`) | `PU-*`, `PI-*`, `E2E-*`, guardia destructiva y simulacro backup/restore | Ninguno (credenciales efímeras por ejecución) | Activo en local y definido en `ci.yml` |
| `preview` (GitHub Environment) | Proyecto Vercel Preview + BD PostgreSQL aislada propia de preproducción | Despliegue preproducción + smoke de solo lectura | Secretos exclusivos de `preview` en GitHub Environments | **Cerrado** por `release-gate` y pendiente de proyecto/BD autorizados |
| `production` (GitHub Environment) | Proyecto Vercel Production + BD PostgreSQL propia de producción | Despliegue final de demo autorizado o producción + smoke final + rollback | Secretos exclusivos de `production` (opcional: revisor manual requerido) | **Cerrado** por `release-gate` y pendiente de autorización explícita |

### 4.2 Inventario completo de variables de entorno y secretos (sin valores)

> **Regla de seguridad (`AGENTS.md`):** Ningún valor de secreto, token ni cadena `DATABASE_URL` con credenciales reales se guarda en código, workflows, ejemplos ni reportes.

| Nombre de variable / secreto | Tipo | Dónde se configura | Entornos donde aplica | Uso verificado en código / workflows |
| --- | --- | --- | --- | --- |
| `DATABASE_URL` | Secreto (BD) | `.env` local (no rastreado) / Vercel Env / CI job efímero | Todos (distinta por entorno) | Conexión PostgreSQL en `server/config/db.js` y `scripts/db/*` |
| `DB_SSL` | Variable | Vercel Env / Docker / CI | `preview`, `production`, `local-docker` (`false`) | Activa TLS hacia PostgreSQL (`server/config/db.js`) |
| `DB_SSL_REJECT_UNAUTHORIZED` | Variable | Vercel Env | `preview`, `production` | Verifica certificado TLS (`true` por defecto si `DB_SSL=true`) |
| `DB_SSL_CA`, `DB_SSL_CA_PATH` | Secreto / Variable | Vercel Env (si proveedor exige CA propia) | `preview`, `production` | Certificado CA en formato PEM (contenido o ruta) para conexión PostgreSQL |
| `DB_POOL_MAX`, `DB_POOL_ACQUIRE_MS`, `DB_POOL_IDLE_MS` | Variables | Vercel Env / Compose | Todos | Límites conservadores del pool Sequelize (`3`, `10000`, `5000` por defecto) |
| `JWT_SECRET` | Secreto | Vercel Env / Compose local sintético / CI efímero | Todos (distinta por entorno) | Firma y verificación de JWT (`auth.controller.js`, `auth.middleware.js`) |
| `JWT_EXPIRES_IN` | Variable | Vercel Env / Compose | Todos | Expiración de JWT (`12h` en `.env.example`; defecto código `'7d'`, pendiente `DEC-AUT-01`) |
| `CORS_ORIGIN` | Variable | Vercel Env / Compose | Todos | Origen o lista de orígenes permitidos en `server/app.js` |
| `TRUST_PROXY` | Variable | Compose / servidores tras proxy | `local-docker`, contenedores | Activa `trust proxy = 1` detrás de Nginx sin depender de `VERCEL` |
| `HOST`, `PORT` | Variables | Compose / local | `local-docker`, local | Dirección (`0.0.0.0`) y puerto HTTP (`3000`) de `server/server.js` |
| `NODE_ENV` | Variable | Runtime / CI / Compose | Todos | `test` obligatorio para `scripts/db/guard.js`; `production` en runtime |
| `SERVE_CLIENT_DIST` | Variable | Solo runner E2E Playwright (`true`) | `ci-ephemeral` | Permite servir `client/dist` desde Express en pruebas E2E (apagado en Vercel y Docker `api`) |
| `RATE_LIMIT_MAX` | Variable | Solo pruebas (`ci-ephemeral`) | `ci-ephemeral` | Ajusta techo de `express-rate-limit` (`10` en prod/dev; `1000` por defecto en `NODE_ENV=test`) |
| `VITE_API_URL` | Variable build | `Dockerfile.web` / Vercel Env | Build frontend (`client/`) | Prefijo base de Axios (`client/src/utils/axios.js`, defecto `'/api'`) |
| `APIS_PERU_TOKEN` | Secreto | Vercel Env (solo si habilitado) | `preview`, `production` | Consulta DNI/RUC (`server/services/consulta.service.js`); simulado en CI |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Variables / Secreto | Vercel Env (solo si habilitado) | `preview`, `production` | Envío de correo de recuperación (`server/services/mail.service.js`); simulado en CI |
| `TEST_DB_EXPECTED_HOST`, `TEST_DB_EXPECTED_NAME`, `TEST_DB_EXPECTED_USER` | Variables | Job `integration-pg` / `e2e-playwright` / test local | `ci-ephemeral` | Identidad esperada exigida por `scripts/db/guard.js` antes de cualquier reset |
| `SOURCE_DB_EXPECTED_*`, `RESTORE_DB_EXPECTED_*` (`HOST`, `NAME`, `USER`) | Variables | Simulacro `scripts/db/backup-restore.mjs` | `ci-ephemeral` | Guardia de identidad esperada para BD origen y BD destino aislada de restauración |
| `TEST_ACTORS_PASSWORD` | Variable sintética | Solo `ci-ephemeral` / pruebas locales | `ci-ephemeral` | Contraseña sintética de las 6 cuentas de ensayo sembradas por `scripts/db/bootstrap-test-actors.js` |
| `E2E_PORT` | Variable | Job `e2e-playwright` (`4173`) | `ci-ephemeral` | Puerto local del servidor aislado `tests/e2e/start-e2e-server.mjs` |
| `PGPASSWORD` | Secreto efímero | Entorno de proceso `scripts/db/backup-restore.mjs` | `ci-ephemeral` / backup aislado | Autenticación `pg_dump`/`psql` sin exponer credenciales en argumentos CLI |
| `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_ROLE` | Secretos / Vars CLI | Solo ejecución manual de `server/seeders/adminSeed.js` | Manual bajo demanda | Evita credenciales fijas `'Admin123*'` en arranque (`H-USU-20`) |
| `VERCEL_TOKEN` | Secreto GitHub Env (`secrets`) | GitHub Environments (`preview`, `production`) | `preview`, `production` | Autenticación Vercel CLI (`vercel@66.5.0`) en `cd.yml` (nunca en PRs) |
| `VERCEL_ORG_ID` | Secreto GitHub Env (`secrets`) | GitHub Environments (`preview`, `production`) | `preview`, `production` | ID de equipo/organización autorizado en Vercel |
| `VERCEL_PROJECT_ID` | Secreto GitHub Env (`secrets`) | GitHub Environments (`preview`, `production`) | `preview`, `production` | ID del proyecto del curso autorizado en Vercel |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | Secreto GitHub Env (`secrets`) | GitHub Environment `preview` (solo si Deployment Protection está activa) | `preview` | Cabecera `x-vercel-protection-bypass` enviada solo al origen validado |
| `PREVIEW_ALLOWED_HOSTS`, `PRODUCTION_ALLOWED_HOSTS` | Variables GitHub Env (`vars`) | GitHub Environments (`preview`, `production`) | `preview`, `production` | Lista explícita de hosts/sufijos adicionales permitidos por `scripts/ci/smoke-test.mjs` antes de enviar cabeceras |
| `PRODUCTION_PUBLIC_URL` | Variable GitHub Env (`vars`) | GitHub Environment `production` | `production` | Dominio público final autorizado para verificación smoke post-despliegue y post-rollback |

> **Coherencia verificada (`leído en código`):** Todos los nombres de variables de esta tabla han sido contrastados directamente contra `.env.example`, `scripts/db/*`, `scripts/ci/*`, `.github/workflows/ci.yml` y `.github/workflows/cd.yml` (cero valores secretos presentes).

---

## 5. Protección de rama (`main`) y verificaciones requeridas en GitHub

Para exigir el control de CI en la rama principal del repositorio autorizado del curso (`WalterColonia03/Minimarke`), se debe aplicar una **Repository Ruleset** (preferida sobre Branch Protection clásica por permitir vincular la app fuente `GitHub Actions`) o una **Branch Protection Rule** sobre `main`:

| Regla en `main` (`WalterColonia03/Minimarke`) | Valor requerido | Motivo técnico |
| --- | --- | --- |
| **Require a pull request before merging** | Activado (mínimo 1 aprobación si hay revisión por pares) | Ningún cambio entra directo a `main` sin pasar por `ci.yml` sin secretos. |
| **Require status checks to pass** | Activado + **Require branches to be up to date (`strict`)** | Garantiza que el SHA integrado pasa todas las compuertas sobre el `main` vigente. |
| **Required status checks exactos** | `ci-gate` *(y opcionalmente las 5 capas: `docs-and-qa`, `client-build`, `unit-tests`, `integration-pg`, `e2e-playwright`)* con fuente `GitHub Actions` | `ci-gate` corre con `if: always()` y bloquea capas faltantes, vacías, omitidas, canceladas o fallidas. |
| **Block force pushes** | Activado | Preserva el historial compartido (`AGENTS.md`). |
| **Restrict deletions** | Activado | Evita borrado accidental de la rama principal. |
| **GitHub Environments (`preview` y `production`)** | `Deployment branches and tags`: solo rama `main` | Impide que ramas no integradas o PRs accedan a secretos de Vercel. |
| **Required reviewers en `production`** | Opcional según exigencia del curso | Permite compuerta manual de operaciones antes de promover a producción. |

---

## 6. Política de reportes, artefactos y duraciones

- **Convención de nombres de artefactos:** `report-<capa>-<sha>-<run_id>` (donde `<capa>` ∈ `{docs-qa, client-build, unit, integration, e2e, release-gate}`).
- **Conservación en fallo:** todos los pasos `actions/upload-artifact` usan `if: always()`, garantizando evidencia consultable tanto en verde como en rojo.
- **Formato común por capa (`reports/<capa>/summary.json`):** registra `schemaVersion`, `layer`, `sha`, `runId`, `environment`, `durationMs`, `jobConclusion`, conteos separados (`total`, `passed`, `failed`, `skipped`, `flaky`, `pending`), IDs ejecutados (`PU`, `PI`, `CP`, `CA`, `E2E`, `UAT`) y rutas a reportes JUnit/JSON/HTML/cobertura (saneados, sin secretos ni PII).

### Duraciones y reportes observados (`resultado observado al ejecutar`, `reports/*/summary.json`)

Ejecutado localmente en `fase-03-cicd` (sobre base `ec097201eee6f8d9ad7c8c8cf97cb11b596ccaf5`, sellado en Commit 1 `e613f2207bae566876b250001f4ae785db7a5449`; `Node v24.13.0`, `npm 11.6.2`, `db-test` PostgreSQL `16.16` en `127.0.0.1:5434`, Playwright `1.65.1` / Chromium `159.0.8154.6`):

| Capa / workflow | Comando / Job | Duración observada | Resultado real | Ruta / artefacto del reporte |
| --- | --- | :---: | --- | --- |
| Validación YAML y seguridad Workflows | Python PyYAML + comprobación de `permissions`, 40 SHAs pineados (`25` `ci.yml` + `15` `cd.yml`), 0 secretos en PR, `if: always()` | `< 1 s` | **`exit 0`** (válido) | `.github/workflows/ci.yml`, `.github/workflows/cd.yml` |
| Validación sintaxis scripts CI | `node --check scripts/ci/*.mjs` | `< 1 s` | **`exit 0`** (todos los scripts válidos) | `scripts/ci/*.mjs` |
| `docs-and-qa` | `npm run test:docs` | **`1506 ms`** | **`exit 0`** (`4/4`: `DOC-LINKS-01`, `DOC-F01-IDS`, `DOC-F02-TRACE`, `SEC-HYGIENE-01`) | `reports/docs-qa/summary.json`, `reports/docs-qa/junit.xml` |
| `client-build` | `npm run build --prefix client` + `build-layer-summary.mjs --layer=client-build` | **`11.84 s`** (`13.1 s` pared) | **`exit 0`** (`1/1`, `45` archivos en `client/dist`, `hasIndexHtml: true`) | `reports/client-build/summary.json`, `reports/client-build/junit.xml` |
| `unit-tests` | `npm run test:unit` | **`863 ms`** | **`exit 0`** (`4/4` archivos, **`13/13`** pruebas; cobertura V8: `72.5 %` Stmts / `68.3 %` Branch / `73.33 %` Funcs / `71.14 %` Lines) | `reports/unit/summary.json`, `results.json`, `junit.xml`, `reports/coverage/` |
| `integration-pg` | `npm run test:integration` (contra `db-test` `127.0.0.1:5434`) | **`8.05 s`** | **`exit 0`** (`4/4` archivos, **`9/9`** pruebas; `PI-TEC-01`, `PI-VEN-02`, `PI-AUT-01`, `PI-VEN-01`) | `reports/integration/summary.json`, `results.json`, `junit.xml` |
| `e2e-playwright` | `npm run test:e2e` (Chromium `159.0.8154.6` + `client/dist` + `db-test`) | **`6.7 s`** | **`exit 0`** (**`2/2`** pruebas; `UAT-VEN-01`, deep-links `/ventas`, `/clientes`, botón Atrás) | `reports/e2e/summary.json`, `results.json`, `junit.xml`, `reports/e2e/html/index.html` |
| `smoke-test` (local) | `node scripts/ci/smoke-test.mjs --url=http://127.0.0.1:4174 --allow-http-localhost --allowed-hosts=127.0.0.1` | `< 1 s` | **`exit 0`** (`5/5` lecturas; guardias `http://example.com` y `https://evil.example.net` → **`exit 1`**) | `reports/smoke/local-summary.json` |
| `ci-gate` (`ci-increment`) | `node scripts/ci/release-gate.mjs --mode=ci-increment` | `< 1 s` | **`exit 0`** (`CI del incremento: PASS`, `5/5` capas verdes; veredicto explícito **`NO HABILITADA PARA DESPLIEGUE`**) | `reports/release-gate/summary.json`, `summary.md`, `junit.xml` |
| `release-gate` (`release`) | `node scripts/ci/release-gate.mjs --mode=release --target=academic\|commercial` | `< 1 s` | **`exit 1`** esperado (`academic`: `7` bloqueadores; `commercial`: `18` bloqueadores) | `reports/release-gate/summary.json`, `summary.md` |

### Duraciones y reportes observados en remoto — GitHub Actions (`WalterColonia03/Minimarke`, SHA `ac7d09f56d5b6fcc17c861a74041f90b4bee3c9e`)

Tras el `git push curso` del propietario (`main`, `fase-01`, `codex/fase-02-revision`, `fase-03-cicd`), se observaron vía GitHub REST API las dos corridas remotas reales sobre `ubuntu-latest` (`observado en ejecución`):

#### 1. Workflow `CI` (`push` a `main`, Run [`46721194941`](https://github.com/WalterColonia03/Minimarke/actions/runs/46721194941)) — `completed` / **`success`** (`98 s`, `2026-12-01T18:59:48Z → 19:01:26Z`)

| Job en `ci.yml` | Estado / Conclusión | Ventana UTC | Duración remota | Artefacto conservado (`if: always()`) |
| --- | --- | :---: | :---: | --- |
| `docs-and-qa` | `success` | `18:59:51Z → 18:59:57Z` | **`6 s`** | `report-docs-qa-ac7d09f56d5b6fcc17c861a74041f90b4bee3c9e-46721194941` (`1833 B`) |
| `unit-tests` | `success` | `18:59:51Z → 19:00:08Z` | **`17 s`** | `report-unit-ac7d09f56d5b6fcc17c861a74041f90b4bee3c9e-46721194941` (`171526 B`) |
| `client-build` | `success` | `18:59:51Z → 19:00:19Z` | **`28 s`** | `report-client-build-...-46721194941` (`959 B`) + `dist-client-...-46721194941` (`885288 B`) |
| `integration-pg` | `success` | `18:59:52Z → 19:00:24Z` | **`32 s`** | `report-integration-ac7d09f56d5b6fcc17c861a74041f90b4bee3c9e-46721194941` (`4473 B`) |
| `e2e-playwright` | `success` | `19:00:21Z → 19:01:11Z` | **`50 s`** | `report-e2e-ac7d09f56d5b6fcc17c861a74041f90b4bee3c9e-46721194941` (`202661 B`) |
| `ci-gate` | `success` | `19:01:13Z → 19:01:26Z` | **`13 s`** | `report-release-gate-ac7d09f56d5b6fcc17c861a74041f90b4bee3c9e-46721194941` (`5150 B`) |

#### 2. Workflow `CD` (`workflow_run` tras `CI` verde en `main`, Run [`46721543407`](https://github.com/WalterColonia03/Minimarke/actions/runs/46721543407)) — `completed` / **`failure` esperado** (`40 s`, `2026-12-01T19:01:30Z → 19:02:10Z`)

| Job en `cd.yml` | Estado / Conclusión | Duración remota | Comportamiento observado | Artefacto conservado (`if: always()`) |
| --- | --- | :---: | --- | --- |
| `release-gate` | **`failure`** *(bloqueo esperado)* | **`37 s`** | Falló en el paso `Enforce strict Release Gate (closed until Phase 04 & Acta SHA are complete)` manteniendo cerrada la publicación | `report-cd-release-gate-ac7d09f56d5b6fcc17c861a74041f90b4bee3c9e-46721543407` (`5151 B`) |
| `deploy-preview` | `skipped` | — | Detenido automáticamente por el fallo de `release-gate` (cero despliegue Preview) | — |
| `deploy-production` | `skipped` | — | Detenido automáticamente (cero publicación en Vercel) | — |

---

## 7. Ajustes exactos pendientes del propietario en GitHub remoto

Verificado vía `GET /repos/WalterColonia03/Minimarke/branches/main` sobre `ac7d09f56d5b6fcc17c861a74041f90b4bee3c9e`: la rama `main` ya existe en remoto y `ci-gate` ya fue reportado por GitHub Actions, pero **`protected: false`** sigue pendiente de configuración administrativa en la cuenta del propietario:

1. **Activar Ruleset en `Settings → Rules → Rulesets`** (o Branch Protection en `Settings → Branches`) sobre `main` aplicando la tabla de la sección 5 y seleccionando el check **`ci-gate`** (fuente `GitHub Actions`, ya disponible tras el Run `46721194941`).
2. **Crear dos Environments en `Settings → Environments`:**
   - `preview`: limitar despliegue a `main`; cargar **Secrets** `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` (y `VERCEL_AUTOMATION_BYPASS_SECRET` si Deployment Protection está activa en Vercel) y **Variable** `PREVIEW_ALLOWED_HOSTS`.
   - `production`: limitar despliegue a `main`; cargar **Secrets** `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, **Variables** `PRODUCTION_ALLOWED_HOSTS` y `PRODUCTION_PUBLIC_URL`, y si el curso lo exige configurar `Required reviewers`.
3. **No habilitar despliegue automático sin completar Fase 04:** como demostró el Run remoto `46721543407`, `cd.yml` permanece bloqueado en `release-gate` hasta que Fase 04 complete las pruebas requeridas y el Acta de apertura esté actualizada para el SHA candidato.
