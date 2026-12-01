# Ejecución reproducible, aislamiento de arranque, BD de pruebas y Docker

> **Propósito:** Documentar con evidencia verificable los tres manifiestos y lockfiles, el aislamiento de efectos de arranque en `server/app.js` y `api/index.js`, la guardia destructiva de base de datos efímera de pruebas, los Dockerfiles multietapa, `.dockerignore`, la topología de `docker compose up --build` y la política sobre registros de imágenes de contenedores.  
> **Referencias normativas del proyecto:** [`AGENTS.md`](../../AGENTS.md) · [`03-cicd-docker-despliegue.md`](../Prompts/03-cicd-docker-despliegue.md) · [`definition-of-done.md`](../revision/definition-of-done.md) (`DOD-TIPO-D`, `DOD-TIPO-E`).

---

## 1. Separación de planos y referencia Git

- **Código base estudiado:** `BeennSn/minimarket` @ `d9a0153786dec603f433ae0b0ced213d9f472ecb` (`leído en código`).
- **Líneas base documentales previas:** Fase 01 (`120bc270b77333d8702fcfd493f48e769217429f`) y Fase 02 (`ec097201eee6f8d9ad7c8c8cf97cb11b596ccaf5`), conservadas intactas.
- **Estado actual (infraestructura Fase 03):** Implementación sellada en la rama `fase-03-cicd` (`SHA_IMPL_F03`: `e613f2207bae566876b250001f4ae785db7a5449`, `54` archivos) orientada al repositorio autorizado del curso `WalterColonia03/Minimarke` (`leído en código` / `observado en ejecución` según cada tabla).
- **Decisión de negocio / arquitectura:** [`DEC-TEC-01`](../revision/decisiones.md) (`propuesta` en Fase 02, aplicada en infraestructura reproducible de Fase 03 sin alterar reglas comerciales pendientes).

---

## 2. Los tres manifiestos, lockfiles y remediación de `file:..`

### 2.1 Diagnóstico inicial (`d9a0153786dec603f433ae0b0ced213d9f472ecb`, `leído en código`)

El repositorio mantiene **tres subproyectos con manifiestos y lockfiles independientes**, con responsabilidades distintas:

| Manifiesto y lockfile | Rol real en ejecución | Hallazgos detectados en `d9a01537` | Remediación aplicada en Fase 03 (`CHG-02` / `H-TEC-21`) |
| --- | --- | --- | --- |
| `package.json` + `package-lock.json` (raíz) | Dependencias runtime de backend consumidas por `api/index.js` (Vercel), `server/server.js`, `scripts/db/` y herramientas de pruebas (`devDependencies`) en CI/local. | Incluía `node-cron` sin uso; carecía de scripts de pruebas, migraciones, bootstrap y guardia. | Retiro de `node-cron` sin uso; incorporación de `devDependencies` de pruebas (`vitest`, `@vitest/coverage-v8`, `supertest`, `@playwright/test`) y scripts raíz (`test:*`, `db:*`). |
| `server/package.json` + `server/package-lock.json` | Manifiesto independiente del subproyecto servidor (desarrollo local con `nodemon`). | Incluía dependencia autorreferencial **`"minimarket": "file:.."`** (`link: true`, 0 imports), `node-cron` y `axios` sin uso. | Eliminación de `"minimarket": "file:.."`, `node-cron` y `axios` sin uso; regeneración limpia de `server/package-lock.json`. |
| `client/package.json` + `client/package-lock.json` | Frontend React 18 + Vite 5 (`vite build` → `client/dist`). | Incluía dependencia autorreferencial **`"minimarket": "file:.."`** (`link: true`, 0 imports). Además, `@zxing/library@0.22.0` declara `"engines": { "node": ">= 24.0.0" }`. | Eliminación de `"minimarket": "file:.."`; regeneración limpia de `client/package-lock.json`; estandarización de **Node 24** (`node:24-alpine` en Docker y Node `24` en CI) para compatibilidad sin `EBADENGINE`. |

### 2.2 Instalación limpia y rutas de compilación (`resultado observado al ejecutar`)

Ejecutado en `fase-03-cicd` con **`Node v24.13.0`** y **`npm 11.6.2`** sobre los tres manifiestos y lockfiles saneados:

| Proyecto / destino | Comando de instalación / build | Versión Node / npm | Qué y dónde se instaló / generó | Resultado observado |
| --- | --- | --- | --- | --- |
| Raíz (`./`) | `npm ci` | `Node v24.13.0` / `npm 11.6.2` | `node_modules/` raíz: `213` paquetes agregados (`214` auditados) — 11 deps runtime backend + 5 `devDependencies` (`concurrently`, `vitest`, `@vitest/coverage-v8`, `supertest`, `@playwright/test`), `0` enlaces `file:..` | **`exit 0`** en **`10.1 s`** (`observado en ejecución`) |
| Cliente (`client/`) | `npm ci --prefix client` | `Node v24.13.0` / `npm 11.6.2` | `client/node_modules/`: `259` paquetes agregados (`261` auditados) — React 18 / Vite 5 / Tailwind sin `"minimarket": "file:.."` | **`exit 0`** en **`16.4 s`** (`observado en ejecución`) |
| Build cliente (`client/`) | `npm run build --prefix client` | `Node v24.13.0` / `npm 11.6.2` | `client/dist/`: `vite v5.4.21` transformó `3013` módulos → `client/dist/index.html` (`575 B`), `client/dist/assets/*`, `CodigoQrYape.jpg` y `qr_yape.svg` | **`exit 0`** en **`11.84 s`** (`13.1 s` pared, `observado en ejecución`) |
| Servidor (`server/`) | `npm ci --prefix server` | `Node v24.13.0` / `npm 11.6.2` | `server/node_modules/`: `147` paquetes agregados (`149` auditados) — 11 deps runtime backend + `nodemon`, sin `"minimarket": "file:.."`, sin `node-cron` ni `axios` | **`exit 0`** en **`4.6 s`** (`observado en ejecución`) |

> **Comprobación de eliminación de `file:..` (`observado en ejecución`):** `0` referencias a `"minimarket": "file:.."` ni entradas `link: true` en los tres `package.json` y los tres `package-lock.json`. `package.json` raíz fija `"engines": { "node": ">=24.0.0" }`.

---

## 3. Aislamiento de efectos de arranque (`server/app.js`, `server/server.js`, `api/index.js` y `/api/health`)

### 3.1 Problema en el código estudiado (`d9a01537`, `leído en código`)

Importar `server/app.js` ejecutaba efectos secundarios inmediatos incompatibles con pruebas aisladas y con despliegue seguro (`H-TEC-01`, `H-USU-20`):
1. Disparaba `sequelize.sync({ alter: true })` automáticamente al cargar el módulo (riesgo de bloqueos DDL y alteraciones destructivas en cold starts de producción).
2. Ejecutaba `seedAdmin()` con contraseña fija `'Admin123*'` para `admin@minimarket.com`.
3. Abría el puerto HTTP (`app.listen(PORT)`) salvo que `process.env.VERCEL` estuviera definido.
4. Solo activaba `trust proxy = 1` bajo `process.env.VERCEL`, rompiendo `express-rate-limit` detrás de Nginx en Docker.
5. `GET /` devolvía `200` estático sin consultar PostgreSQL (no acreditaba conexión real a la BD) y no existía `GET /api/health`.

### 3.2 Arquitectura separada implementada en Fase 03

- **Creación pura de la aplicación (`server/app.js`):** exporta `createApp()` y `app` **sin** ejecutar `sync({ alter: true })`, **sin** sembrar `'Admin123*'` y **sin** abrir puertos al importarse. Conserva ejecución directa `node server/app.js` únicamente bajo `if (require.main === module)`.
- **Arranque HTTP explícito (`server/server.js`):** punto de entrada dedicado para contenedores Docker y ejecución local (`node server/server.js`).
- **Punto de entrada serverless preservado (`api/index.js`):** mantiene compatibilidad con Vercel Serverless Functions invocando la app sin mutar esquema ni sembrar credenciales de demostración en el arranque.
- **Proxy, CORS y cabeceras base:** `TRUST_PROXY=1` / `true` (o `VERCEL`) habilita `trust proxy` para Nginx/Docker; `CORS_ORIGIN` acepta origen único o lista separada por comas; se desactiva `x-powered-by`; `SERVE_CLIENT_DIST=true` queda opt-in (apagado por defecto en Vercel y Docker `api`) para pruebas E2E integradas.
- **Verificación real de BD (`GET /api/health`):** ejecuta consulta real `SELECT 1` contra PostgreSQL (`checkDatabaseHealth()` en `server/config/db.js`). Responde `HTTP 200` (`database: "up"`) solo cuando PostgreSQL responde y `HTTP 503` (`database: "down"`) cuando la BD está caída. `GET /` se conserva como comprobación estática de proceso, pero **no** se usa para acreditar conectividad de BD.
- **TLS de base de datos (`DB_SSL`):** cuando `DB_SSL=true`, usa `rejectUnauthorized: true` por defecto, configurable vía `DB_SSL_REJECT_UNAUTHORIZED=false` solo de forma explícita y `DB_SSL_CA` / `DB_SSL_CA_PATH` (evitando deshabilitar verificación TLS de forma silenciosa en producción).
- **Rate limit en pruebas (`server/routes/auth.routes.js`):** mantiene `max = 10` en producción/desarrollo; en `NODE_ENV=test` admite techo por defecto `1000` (sobrescribible vía `RATE_LIMIT_MAX`) sin debilitar producción.
- **Verificación de importación aislada (`observado en ejecución`):**
  - Al importar `server/app.js` y `api/index.js` sin `DATABASE_URL`: no ejecutó `sync({ alter: true })`, ni `seedAdmin()`, ni `listen()`; `GET /` devolvió `200`, `GET /api/health` devolvió `503 { status: "error", database: "down" }` y la cabecera `x-powered-by` estuvo ausente.
  - Con `createApp({ serveClientDist: true })`: sirvió HTML `200` en `/`, `/ventas` y `/clientes`, y JSON `200` en `/api/health`.
  - `server/seeders/adminSeed.js` rechazó su invocación sin `BOOTSTRAP_ADMIN_EMAIL` y `BOOTSTRAP_ADMIN_PASSWORD` explícitas (eliminando `'Admin123*'`).

---

## 4. Base de datos efímera de pruebas, guardia destructiva y esquema reproducible

### 4.1 Guardia estricta de BD de pruebas (`scripts/db/guard.js`)

En el código original, `server/scripts/limpiar_bd.js` (`npm run db:reset`) ejecutaba `TRUNCATE ... RESTART IDENTITY CASCADE` directamente sobre `DATABASE_URL` sin verificación alguna. Un sufijo `_test` en el nombre resulta insuficiente.

Antes de importar la app en pruebas destructivas o ejecutar cualquier limpieza/reset, `scripts/db/guard.js` exige simultáneamente:
1. `NODE_ENV === 'test'`.
2. Existencia explícita de `DATABASE_URL` y de las tres variables de identidad esperada para esa ejecución concreta: `TEST_DB_EXPECTED_HOST`, `TEST_DB_EXPECTED_NAME` y `TEST_DB_EXPECTED_USER`.
3. Coincidencia exacta de host, nombre de base de datos y usuario extraídos de `DATABASE_URL` contra los tres valores esperados (aborta ante ausencia o diferencia).
4. **Verificación de identidad efectiva mediante conexión de lectura** (`BEGIN TRANSACTION READ ONLY` + `SELECT current_database(), current_user`) a PostgreSQL, abortando inmediatamente si la identidad real reportada por el servidor difiere de la esperada.

- **Verificación observada (`tests/unit/db-guard.pu-tec-01.test.mjs` y `scripts/db/guard.js`):** `guard.js` rechazó correctamente ejecuciones con `NODE_ENV !== 'test'`, ausencia de `TEST_DB_EXPECTED_*` y host distinto; contra `db-test` efímero (`127.0.0.1:5434`, `minimarket_test` / `minimarket_tester`) validó por lectura y permitió continuar.

> **Prohibición estricta:** Nunca reutilizar bases de datos de desarrollo, Preview o producción para la suite destructiva (`PI-*` / `E2E-*`). Cada job de CI y cada ejecución local usa una instancia efímera dedicada con credenciales exclusivas.

### 4.2 Migraciones versionadas y actores mínimos de ensayo

- **Migración inicial versionada (`scripts/db/migrate.js` + `scripts/db/migrations/0001_initial_schema.sql` y `.down.sql`):** CLI `node scripts/db/migrate.js [up|status|down]` (`npm run db:migrate`, `npm run db:migrate:status`). Crea la tabla `schema_migrations` y aplica de forma determinista e idempotente las 16 tablas, 12 `ENUM`, claves foráneas, índice único parcial `turnos_usuario_abierto_unico` y restricción `CHECK (stock >= 0)`, sin depender jamás de `sequelize.sync({ alter: true })`. En `NODE_ENV=test` o en `down` exige `assertSafeTestDatabase()`. Verificado idempotente en 2 corridas consecutivas sobre `db-test` (`17` tablas = `16` de aplicación + `schema_migrations`).
- **Actores mínimos y configuración sintética (`scripts/db/bootstrap-test-actors.js` y `scripts/db/reset-test-db.js`):** protegidos por `guard.js`; preparan idempotentemente las **6 cuentas sintéticas** definidas en Fase 02 (`CTA-SA`, `CTA-ADM`, `CTA-ALM`, `CTA-VEN1`, `CTA-VEN2`, `CTA-GER`, contraseña parametrizable por `TEST_ACTORS_PASSWORD`) y `Configuracion(id=1)` sintética (`MINIMARKET ENSAYO S.A.C.`) requeridos por fixtures, integración y Playwright.
- **Cambio de datos en entornos persistentes:** toda alteración de esquema futura exige migración compatible hacia adelante/atrás y ensayo previo del procedimiento de recuperación en una copia desechable (ver [`respaldo-recuperacion-y-alertas.md`](respaldo-recuperacion-y-alertas.md)).

---

## 5. Topología Docker y Compose (`docker compose up --build`)

### 5.1 Artefactos de contenedorización

| Archivo | Propósito y decisiones técnicas |
| --- | --- |
| `.dockerignore` | Excluye `.git`, `**/node_modules`, `.env*`, `backups/`, `docs/`, `tests/`, `reports/`, `playwright-report/`, `test-results/`, `client/dist/`, `.vercel/`, `*.log`, **preservando explícitamente** `client/public/**` y `server/public/**` (activos `CodigoQrYape.jpg` y `qr_yape.svg`). |
| `Dockerfile.api` | Multietapa sobre `node:24-alpine`: etapa `deps` con `npm ci --omit=dev` (raíz) y etapa `runtime` no-root (`USER node`), ejecutando `node server/server.js` con `HEALTHCHECK` real a `http://127.0.0.1:3000/api/health`. Preserva `api/index.js` intacto en el repositorio. |
| `Dockerfile.web` | Multietapa `node:24-alpine` (`ARG VITE_API_URL=/api`, `npm ci` + `npm run build` en `client/`) → `nginx:1.27-alpine` sirviendo únicamente `client/dist` y `docker/nginx/default.conf`, sin Node ni código backend. |
| `docker/nginx/default.conf` | `server_tokens off`, resolución DNS dinámica Docker (`resolver 127.0.0.11`), proxy `/api` → `http://api:3000` (mismo origen para el navegador, sin CORS roto), caché inmutable para `/assets/`, `no-store` para `/index.html`, y `try_files $uri $uri/ /index.html;` para navegación directa (deep-link) a rutas SPA (`/ventas`, `/clientes`, `/caja/historial`, etc.). |
| `docker-compose.yml` | Entrada local documentada (`docker compose up --build`): servicios `db` (`postgres:16-alpine` con healthcheck `pg_isready` en `127.0.0.1:5433`), `db-init` (ejecuta `node scripts/db/migrate.js` y termina limpio), `api` (`TRUST_PROXY=1`, healthcheck `/api/health`, puerto diagnóstico `127.0.0.1:3000`) y `web` (`127.0.0.1:8080`, depende de `api` saludable). |
| `docker-compose.test.yml` | Infraestructura efímera `tmpfs` dedicada a pruebas destructivas y simulacro de recuperación: `db-test` (`127.0.0.1:5434`, BD `minimarket_test`, usuario `minimarket_tester`) y `db-restore` (`127.0.0.1:5435`, BD `minimarket_restore`, usuario `minimarket_restore_user`). |

### 5.2 Comandos locales reproducibles

```bash
# Levantar stack completo (PostgreSQL + migración + API + frontend Nginx)
docker compose up --build -d

# Verificar salud, frontend, deep-link SPA y consulta real a PostgreSQL
curl -i http://127.0.0.1:8080/
curl -i http://127.0.0.1:8080/ventas
curl -i http://127.0.0.1:8080/clientes
curl -i http://127.0.0.1:8080/api/health

# Apagar y eliminar volúmenes efímeros locales
docker compose down -v

# Levantar bases efímeras tmpfs para pruebas destructivas y simulacro de restauración
docker compose -f docker-compose.test.yml up -d
docker compose -f docker-compose.test.yml down -v
```

### 5.3 Verificación viva observada (`resultado observado al ejecutar`)

Ejecutado en la rama `fase-03-cicd` con **Docker `29.8.2`**, **Docker Compose `v5.6.0`** (Docker Desktop `4.95.0`, `linux/x86_64`), **PostgreSQL `16.16`** (`postgres:16-alpine`), **`node:24-alpine`** y **`nginx:1.27-alpine`**:

| Verificación requerida | Comando ejecutado | Resultado esperado | Resultado observado |
| --- | --- | --- | --- |
| Validación de Compose y daemon Docker | `docker --version`, `docker compose version`, `docker compose config --quiet` | Daemon operativo y YAML válido | **`exit 0`** · Docker `29.8.2`, Compose `v5.6.0`; `docker-compose.yml` y `docker-compose.test.yml` válidos |
| Arranque completo `docker compose up --build` | `docker compose up --build -d --wait` | `db` healthy, `db-init` exit 0, `api` healthy, `web` healthy | **`exit 0`** en **`65434 ms`** (build en frío) · Imágenes: `minimarket-web:local` **`77.4 MB`** (solo Nginx + `client/dist`) y `minimarket-api:local` **`299 MB`** (`uid=1000(node)`, `npm ci --omit=dev`). `db-init`: `Migraciones aplicadas: 0001_initial_schema \| total=1` (`Exited (0)`) |
| Página principal (`client/dist`) | `GET http://127.0.0.1:8080/` | HTTP `200` HTML de Vite | **`200 text/html`** (`Cache-Control: no-store, no-cache, must-revalidate`) |
| Deep-links SPA directos y estáticos | `GET http://127.0.0.1:8080/ventas`, `/clientes`, `/caja/historial`, `/CodigoQrYape.jpg`, `/qr_yape.svg` | HTTP `200` HTML (`index.html`, `0` errores `404`) y estáticos públicos | **`200 text/html`** en las 3 rutas SPA (`0` `404`); `CodigoQrYape.jpg` `200 image/jpeg` (`107214 B`); `qr_yape.svg` `200 image/svg+xml` |
| API y salud real BD (`/api/health`) | `GET http://127.0.0.1:8080/api/health` | HTTP `200` con `database: "up"` | **`200`** `{"status":"ok","database":"up","timestamp":"2026-12-01T18:16:50.705Z"}`, sin cabecera `x-powered-by` |
| Rutas API, CORS y `TRUST_PROXY=1` tras Nginx | `GET /api/auth/me`, `GET /api/no-existe`, `POST /api/auth/login` (con `Origin: http://localhost:8080`), `GET http://127.0.0.1:3000/` | Separación `/api` vs SPA, CORS correcto y rate-limit funcional tras Nginx | `/api/auth/me` → `401 {"mensaje":"Token requerido"}`; `/api/no-existe` → `404` Express (no cae a `index.html`); `POST /api/auth/login` → `401 {"mensaje":"Credenciales incorrectas"}` + `Access-Control-Allow-Origin: http://localhost:8080`; `:3000/` → `200 {"status":"ok","message":"Minimarket API running"}` |
| Consulta real al esquema PostgreSQL | Consulta de lectura en `db` | 16 tablas + `schema_migrations` sin semilla automática | **`schema_migrations = 0001_initial_schema`**, **`16` tablas de aplicación** (`17` totales), **`usuarios_count = 0`** (confirmando ausencia de `'Admin123*'` en arranque) |
| Limpieza controlada | `docker compose down -v` | Cierre y liberación de volúmenes/puertos | **`exit 0`** (puertos `5433/3000/8080` liberados) |
| Instancias efímeras `tmpfs` (`docker-compose.test.yml`) y desmontaje final | `docker compose -f docker-compose.test.yml up -d` → pruebas/simulacros → `docker compose -f docker-compose.test.yml down -v` + `docker ps/volume/network ls --filter name=minimarket` | `db-test` (`5434`) y `db-restore` (`5435`) `healthy` durante pruebas y limpieza total al cerrar | **`healthy`** durante pruebas (PostgreSQL `16.16` en `tmpfs`, verificado con `SELECT current_database(), current_user`); desmontaje final **`exit 0`** (`0` contenedores, `0` volúmenes, `0` redes `minimarket`) |

---

## 6. Política de publicación de imágenes en registro de contenedores

- **Estado actual / decisión técnica:** En la arquitectura seleccionada para el curso, **Docker/Compose reproduce servicios en local y CI**, mientras que el despliegue web objetivo se realiza mediante **GitHub Actions + Vercel CLI** (ver [`despliegue-vercel-y-rollback.md`](despliegue-vercel-y-rollback.md)).
- **Regla aplicada:** Conforme a [`03-cicd-docker-despliegue.md`](../Prompts/03-cicd-docker-despliegue.md), **no se publica ninguna imagen en un registro externo (GHCR / Docker Hub)** porque el despliegue seleccionado no la consume ni existe un requisito del curso que exija registro de contenedores.
- **Si el docente exigiera desplegar contenedores:** se deberá habilitar explícitamente un registro autorizado (p. ej. GHCR del repositorio del curso), construir una sola vez por SHA, firmar/referenciar la imagen por su **digest inmutable (`@sha256:...`)** probado en CI y desplegar exactamente ese digest en el destino de contenedores autorizado por el propietario.
