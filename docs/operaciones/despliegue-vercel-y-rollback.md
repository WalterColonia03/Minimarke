# Despliegue continuo en Vercel, smoke seguro y procedimiento de rollback

> **Propósito:** Documentar la vía única de publicación mediante GitHub Actions + Vercel CLI, la configuración validada de `vercel.json`, el registro del proyecto/rama/dominio autorizado del curso, la verificación smoke con bypass acotado estrictamente al origen, la prevención de SHAs obsoletos y el runbook completo de reversión y recuperación de datos.  
> **Referencias oficiales vigentes consultadas:**
> - [Vercel for GitHub — Vercel Docs](https://vercel.com/docs/git/vercel-for-github)
> - [How can I use GitHub Actions with Vercel — Vercel KB](https://vercel.com/kb/guide/how-can-i-use-github-actions-with-vercel)
> - [Git Configuration (`vercel.json`) — Vercel Docs](https://vercel.com/docs/project-configuration/git-configuration)
> - [Promoting a Deployment — Vercel Docs](https://vercel.com/docs/deployments/promoting-a-deployment)
> - [Vercel CLI: `vercel rollback`](https://vercel.com/docs/cli/rollback) · [Vercel CLI: `vercel promote`](https://vercel.com/docs/cli/promote)
> - [Protection Bypass for Automation — Vercel Docs](https://vercel.com/docs/security/deployment-protection/protection-bypass-automation)

---

## 1. Registro del destino autorizado del equipo del curso

> **Regla de gobierno (`AGENTS.md` y `03-cicd-docker-despliegue.md`):** Nunca usar el dominio publicado del proyecto original (`BeennSn/minimarket`) como entorno de ensayo ni modificar proyectos previos sin autorización explícita del propietario para el destino concreto.

| Campo de registro | Estado en Fase 03 | Nivel de evidencia / decisión |
| --- | --- | --- |
| **Repositorio fuente autorizado del curso** | `https://github.com/WalterColonia03/Minimarke.git` (remoto local `curso`) | `observado en ejecución` (`git ls-remote` accesible y vacío al inicio de Fase 03) |
| **Cuenta / Team Vercel detectada en CLI** | Usuario `waltercolonia03` · Team `waltercolonia03s-projects` · Plan **`hobby`** · Vercel CLI `66.5.0` | `observado en ejecución` (solo lectura en diagnóstico) |
| **Proyecto Vercel del equipo del curso** | **Sin vincular / pendiente de designación explícita del propietario** *(los proyectos previos en la cuenta no se tocaron)* | `pendiente` (Propietario del curso debe crear o autorizar el proyecto específico para `WalterColonia03/Minimarke`) |
| **Rama autorizada para CD** | `main` (vía exclusiva `.github/workflows/cd.yml` tras `CI` verde y `release-gate`) | `propuesta` (técnica Fase 03) |
| **Dominio Preview / Preproducción** | URL efímera exacta devuelta por `vercel deploy --prebuilt` del proyecto autorizado | `pendiente` (hasta vinculación del proyecto) |
| **Dominio Producción / Demo final** | Pendiente de registro tras autorización del proyecto Vercel del curso | `pendiente` (Propietario del curso) |
| **Política de alojamiento alternativo** | Docker reproduce servicios en local y CI. Si el profesor exigiera desplegar imagen en contenedor, se documentará el destino autorizado y se desplegará por digest `@sha256:...`. GitLab no se requiere salvo exigencia expresa del curso. | `leído en código` / `propuesta` |

---

## 2. Validación de `vercel.json` y vía única de publicación

### 2.1 Diagnóstico inicial (`d9a01537`, `leído en código`) y ajustes de Fase 03

| Aspecto de `vercel.json` | Estado en `d9a01537` | Estado actualizado en Fase 03 | Problema resuelto |
| --- | --- | --- | --- |
| **Integración Git paralela** | No declarada (Vercel desplegaba automáticamente en cada push si Git estaba conectado). | `"git": { "deploymentEnabled": false }` | **Impide despliegues paralelos por push** en todas las ramas; garantiza una **única vía automática** desde GitHub Actions. |
| **Esquema JSON** | Ausente | `"$schema": "https://openapi.vercel.sh/vercel.json"` | Permite validación formal de configuración en CI/editores. |
| **Instalación y build** | `installCommand: "npm install && cd client && npm install"`, `buildCommand: "cd client && npm run build"`, `outputDirectory: "client/dist"` | `installCommand: "npm ci --omit=dev && npm ci --include=dev --prefix client"`, `buildCommand: "npm run build --prefix client"`, `outputDirectory: "client/dist"` (`leído en código`, `vercel.json:6-8`). | Evita dependencia circular rota; garantiza instalación determinista vía lockfiles (`api/index.js` consume deps runtime raíz sin `devDependencies` de testing y `client/dist` compila con sus `devDependencies` Vite). |
| **Función serverless (`api/index.js`)** | `functions["api/index.js"]` con `maxDuration: 30` (sin aislamiento de arranque en `server/app.js`). | Se conserva `api/index.js` + `maxDuration: 30`, ahora importando `createApp()` **sin** `sync({ alter: true })` ni `seedAdmin()`. | Elimina mutaciones DDL y siembra `'Admin123*'` en cada cold start serverless (`H-TEC-01`, `H-USU-20`). |
| **Reescrituras (API + SPA fallback)** | Solo `/api/(.*) -> /api` (recargar `/ventas` o `/clientes` devolvía `404`). | Conserva `/api/(.*) -> /api` y añade SPA fallback `/((?!api(?:/|$)).*) -> /index.html`. | Corrige `404` en deep-links y recargas del navegador (`H-TEC-21`). |

> **Nota oficial de Vercel sobre `git.deploymentEnabled: false`:** Vercel evalúa esta propiedad a partir de que el archivo `vercel.json` que la contiene ya está commiteado en la rama de destino. Como salvaguarda adicional al crear el proyecto del curso en Vercel, mantener desconectados los despliegues automáticos o confirmar en `Project Settings → Git` que ningún push dispara builds paralelos fuera de `.github/workflows/cd.yml`.

---

## 3. Secuencia de despliegue continuo (`cd.yml`)

### 3.1 Preproducción (Preview aislado)

1. **Requisitos previos obligatorios:** `CI` verde sobre el mismo `TARGET_SHA` en `main`, `TARGET_SHA === HEAD(main)` verificado contra el remoto (bloquea SHAs obsoletos) y `release-gate.mjs --mode=release` en verde.
2. **Entorno y recursos aislados:** el job `deploy-preview` corre bajo el GitHub Environment `preview` con sus propios secretos (`VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, opcional `VERCEL_AUTOMATION_BYPASS_SECRET`). En Vercel, las variables de entorno del alcance **Preview** apuntan a una **BD PostgreSQL aislada de preproducción** (nunca compartida con producción ni con la suite destructiva de CI).
3. **Secuencia oficial Vercel CLI (instalación global fijada `npm install -g vercel@66.5.0`, sin contaminar `./node_modules`):**
   ```bash
   vercel pull --yes --environment=preview --token="$VERCEL_TOKEN"
   vercel build --token="$VERCEL_TOKEN"
   vercel deploy --prebuilt --yes --json --token="$VERCEL_TOKEN"
   ```
4. **Registro obligatorio:** extraer de la salida JSON (o `vercel inspect "$PREVIEW_URL" --json`) tanto `PREVIEW_URL` como `DEPLOYMENT_ID`, registrarlos junto con `SHA` y `environment: preview` en `$GITHUB_STEP_SUMMARY` y pasar `DEPLOYMENT_ID` vía `env:` a `scripts/ci/smoke-test.mjs`.

### 3.2 Smoke de solo lectura con validación de origen y bypass seguro (`scripts/ci/smoke-test.mjs`)

El smoke test sobre `PREVIEW_URL` (y sobre `PRODUCTION_PUBLIC_URL` o la URL exacta de despliegue) ejecuta **únicamente peticiones de solo lectura** (no crea ventas, usuarios ni muta BD):
- `GET /` → HTTP `200` y HTML de la aplicación cliente.
- `GET /ventas` y `GET /clientes` → HTTP `200` y HTML del SPA fallback (no `404`).
- `GET /api/health` → HTTP `200` con JSON `{ status: "ok", database: "up" }` (acredita conexión real a PostgreSQL del entorno).
- `GET /api/auth/me` (sin token) → HTTP `401` (acredita middleware de autenticación activo sin exponer datos).

**Controles estrictos de seguridad para `x-vercel-protection-bypass`:**
1. **Validación previa de origen y dominio:** antes de emitir cualquier petición con secreto, `smoke-test.mjs` parsea `targetUrl` con `new URL(...)`, exige protocolo `https:` y valida que el `hostname` coincida con la lista explícita de hosts/sufijos permitidos (`PREVIEW_ALLOWED_HOSTS` / `PRODUCTION_ALLOWED_HOSTS`). Si no coincide, aborta inmediatamente.
2. **Acotamiento estricto al origen:** la cabecera `x-vercel-protection-bypass` se adjunta **únicamente** cuando `new URL(requestUrl).origin === validatedTargetOrigin`. Nunca se configura una cabecera global (`extraHTTPHeaders` / cliente HTTP global) que pueda filtrarse a terceros.
3. **Control de redirecciones:** las peticiones se hacen con `redirect: 'manual'` (si existe redirección, se valida el `Location` y jamás se reenvía el encabezado a un origen diferente).
4. **Prohibición de query params y trazas limpias:** nunca se pasa `?x-vercel-protection-bypass=...` en la URL ni se imprimen cabeceras o valores secretos en consola, reportes JSON ni artefactos de CI.

### 3.3 Promoción a Producción / entorno final de demo autorizado

> **Advertencia oficial de Vercel:** un build `preview` y un build `production` pueden diferir en variables de entorno y configuración; por ello Producción ejecuta su propia secuencia `pull`/`build --prod`/`deploy --prebuilt --prod` usando el mismo `TARGET_SHA` verificado.

1. **Detención ante fallo previo:** si `release-gate` o `deploy-preview` (incluido su smoke) fallan, `deploy-production` **no se ejecuta** y la versión activa en producción se conserva intacta.
2. **Serialización y protección contra SHA obsoleto:**
   - `concurrency: { group: cd-vercel-production, cancel-in-progress: false }` serializa todas las publicaciones sin abortar un despliegue a medias.
   - Al inicio de `deploy-production` se revalida que `TARGET_SHA === HEAD(main)` vía `git ls-remote` (evita promover un SHA obsoleto tras espera en cola o re-run manual).
3. **Secuencia oficial Vercel CLI (`environment: production`, `npm install -g vercel@66.5.0`) y registro del despliegue previo estable:**
   - Primero se ejecuta `vercel pull --yes --environment=production --token="$VERCEL_TOKEN"` (generando `.vercel/project.json` en el runner limpio).
   - Antes de desplegar, se consulta el despliegue estable activo en producción mediante `vercel ls --environment production --status READY --yes --json --token="$VERCEL_TOKEN"` (parseado en Node para registrar `previous_url` y `previous_id`).
   - Luego se compila y publica el artefacto precompilado extrayendo `PROD_DEPLOY_URL` y `DEPLOYMENT_ID`:
   ```bash
   vercel pull --yes --environment=production --token="$VERCEL_TOKEN"
   vercel ls --environment production --status READY --yes --json --token="$VERCEL_TOKEN"
   vercel build --prod --token="$VERCEL_TOKEN"
   vercel deploy --prebuilt --prod --yes --json --token="$VERCEL_TOKEN"
   ```
4. **Smoke final de solo lectura:** se ejecuta `scripts/ci/smoke-test.mjs` pasando `DEPLOYMENT_ID` vía `env:` sobre el despliegue/dominio de producción y se registra `SHA`, `environment: production`, `deploymentId` y resultado del smoke.
5. **Revisión manual opcional:** si el curso exige aprobación humana antes de publicar, se activa `Required reviewers` en el GitHub Environment `production` sin modificar el código del workflow.

---

## 4. Manejo de incidentes, rollback en Vercel y recuperación de datos

### 4.1 Fallo previo a producción vs smoke rojo post-publicación

| Momento del fallo | Impacto sobre tráfico | Acción automática y operativa obligatoria |
| --- | --- | --- |
| **Fallo en `release-gate` o `deploy-preview` / smoke Preview** | Cero impacto en producción (la versión activa nunca cambió). | Detener pipeline (`deploy-production` no corre), archivar reportes de error y corregir mediante nuevo PR. |
| **Smoke rojo después de `vercel deploy --prebuilt --prod`** | **Riesgo real:** esa versión **ya pudo recibir tráfico** de usuarios o cajas. | 1. **Detener nuevas promociones** (job termina en rojo, abriendo alerta de incidente).<br>2. **Registrar incidente** (SHA fallido, `deploymentId`, hora UTC/Lima, endpoint fallido y estado de BD).<br>3. **Ejecutar reversión autorizada** hacia la versión estable conocida (`vercel rollback`).<br>4. **Verificar nuevamente** UI (`/`), SPA (`/ventas`), API (`/api/health` → `200`) y lectura de datos.<br>5. **Evaluar BD:** si hubo migraciones o cambios de datos incompatibles, aplicar el procedimiento de la sección 4.3. |

### 4.2 Comandos oficiales de reversión (`vercel rollback`) y reanudación (`vercel promote`)

```bash
# 1. Reversión instantánea a la versión estable previa (sin reconstruir; --yes evita prompt interactivo en CI)
# En plan Hobby: omitir argumento o usar únicamente el despliegue de producción inmediatamente anterior.
# En plan Pro/Enterprise: admite cualquier deployment-id o URL de producción previa elegible.
vercel rollback --yes --timeout 3m --token="$VERCEL_TOKEN"
# (Con ID explícito cuando aplique:)
vercel rollback <PREVIOUS_PROD_DEPLOYMENT_ID> --yes --timeout 3m --token="$VERCEL_TOKEN"

# 2. Verificar estado del rollback
vercel rollback status --token="$VERCEL_TOKEN"

# 3. Ejecutar nuevamente el smoke de solo lectura sobre el dominio de producción restaurado
node scripts/ci/smoke-test.mjs --url="$PRODUCTION_PUBLIC_URL" --env=production-rollback --allowed-hosts="*.vercel.app,$PRODUCTION_ALLOWED_HOSTS"

# 4. IMPORTANTE: Mientras el proyecto está en estado de rollback, Vercel desactiva la
# auto-asignación de nuevos despliegues a producción. Una vez corregida la causa raíz
# en un nuevo SHA verde, restaurar el flujo normal promoviendo el nuevo despliegue verificado:
vercel promote <FIXED_DEPLOYMENT_ID_OR_URL> --yes --timeout 3m --token="$VERCEL_TOKEN"
```

> **Limitación verificada de la cuenta detectada (`plan hobby`):** En el plan `hobby` de `waltercolonia03s-projects`, `vercel rollback` solo permite volver al despliegue de producción **inmediatamente anterior** (intentar un despliegue más antiguo devuelve error solicitando plan Pro). Por tanto, nunca se deben encadenar múltiples despliegues rotos sobre producción; ante el primer smoke rojo, el pipeline detiene nuevas promociones de inmediato.

### 4.3 Recuperación de datos ante migraciones incompatibles

> **Principio operativo crítico:** Reasignar un dominio en Vercel, ejecutar `vercel rollback` o hacer `git revert` **NO revierte la base de datos PostgreSQL** ni deshace escrituras realizadas mientras la versión defectuosa recibió tráfico.

1. **Prevención (regla expandir-y-contraer):** toda migración en `scripts/db/migrations/` debe ser compatible hacia atrás con la versión previa de la API durante la ventana de despliegue (primero añadir columnas/tablas opcionales; nunca eliminar o renombrar columnas en uso en el mismo despliegue).
2. **Respaldo previo obligatorio:** antes de aplicar cualquier migración sobre un entorno persistente, generar y verificar un respaldo fechado (ver [`respaldo-recuperacion-y-alertas.md`](respaldo-recuperacion-y-alertas.md)).
3. **Si una migración incompatible ya se aplicó:**
   - Poner la operación en ventana controlada / detener nuevas escrituras.
   - Si no hubo escrituras posteriores irrecuperables y existe migración `down` ensayada en copia desechable, aplicarla tras tomar respaldo del estado actual.
   - Si hubo corrupción o pérdida estructural, restaurar la copia de seguridad verificada más reciente en una instancia aislada, validar integridad y conciliación de **caja** (`turnos`, `movimientos_caja`) e **inventario** (`productos.stock`, `entradas_mercaderia.cantidad_restante`, `bajas_inventario`), y conmutar la conexión solo tras cuadrar saldos.

---

## 5. Estado de verificación en Fase 03 (`resultado observado al ejecutar`)

| Comprobación | Entorno | Resultado observado |
| --- | --- | --- |
| Validación de `vercel.json` (`$schema`, `git.deploymentEnabled: false`, `installCommand`, SPA fallback, `/api`, `api/index.js`) | Local (`fase-03-cicd`, `vercel.json` y `tests/integration/health-boot.pi-tec-01.test.mjs`) | **`observado en ejecución`:** `vercel.json` configurado con `"git": { "deploymentEnabled": false }`, `"installCommand": "npm ci --omit=dev && npm ci --include=dev --prefix client"`, rewrites `/api/(.*) -> /api` y `/((?!api(?:/|$)).*) -> /index.html`; `api/index.js` verificado al importarse sin `sync({ alter: true })` ni `seedAdmin()`. |
| Guardia de vía única (impedir despliegue paralelo por push) | Local (`.github/workflows/cd.yml` paso `Verify Preview environment secrets and single-path vercel.json` + `vercel.json`) | **`observado en ejecución` / `leído en código`:** `vercel.json` fija `"git": { "deploymentEnabled": false }` y el paso `Verify Preview environment secrets and single-path vercel.json` en `.github/workflows/cd.yml` aborta con `exit 1` si `git.deploymentEnabled !== false`. Verificación remota real por push en Vercel queda pendiente hasta vincular el proyecto autorizado del curso. |
| Validación de `scripts/ci/smoke-test.mjs` (validación de origen + rechazo de terceros/HTTP inseguro) | Local (`fase-03-cicd`, `reports/smoke/local-summary.json`) | **`observado en ejecución`:** contra servidor aislado `http://127.0.0.1:4174` con `--allow-http-localhost --allowed-hosts=127.0.0.1` → **`exit 0`** (`5/5` lecturas: `/`, `/ventas`, `/clientes`, `/api/health`, `/api/auth/me` `401`; reporte `reports/smoke/local-summary.json`). Guardias negativos: `http://example.com` → **`exit 1`**; host no autorizado `https://evil.example.net` → **`exit 1`**. |
| Validación YAML y seguridad de `.github/workflows/cd.yml` | Local (`fase-03-cicd`, `.github/workflows/cd.yml`) | **`observado en ejecución`:** PyYAML + reglas de seguridad **`exit 0`** (`3` jobs, `15` acciones fijadas por SHA de 40 caracteres, `permissions: {}`, `concurrency: cancel-in-progress: false`, cero interpolación `${{ ... }}` en `run:`, validación regex de `TARGET_SHA` y `CI_RUN_ID`, guarda contra SHA obsoleto, `VERCEL_CLI_VERSION: 66.5.0` instalada globalmente, registro de `DEPLOYMENT_ID`, `vercel ls --environment production --status READY --yes --json`, rollback `--yes` y bypass confinado a `deploy-preview`). |
| Despliegue remoto a Preview / Production en Vercel | Remoto (`waltercolonia03s-projects`, plan `hobby`) | **No ejecutado intencionalmente en Fase 03:** bloqueado por (1) `release-gate` cerrado hasta completar Fase 04 y (2) ausencia de proyecto/BD/dominio de curso explícitamente autorizado por el propietario (ningún proyecto previo de la cuenta fue vinculado ni alterado). |
