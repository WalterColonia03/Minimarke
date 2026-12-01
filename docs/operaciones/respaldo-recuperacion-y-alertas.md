# Simulacro de alerta de disponibilidad, respaldo y restauración en infraestructura aislada

> **Propósito:** Documentar el procedimiento repetible y la evidencia real del simulacro de extremo a extremo exigido en [`03-cicd-docker-despliegue.md`](../Prompts/03-cicd-docker-despliegue.md) y [`guion-aceptacion-minimarket.md`](../Prompts/guion-aceptacion-minimarket.md) (§4, condición `ACTA-05` *Recuperación y soporte*): detección y alerta ante indisponibilidad de API/BD, migración compatible y recuperación desde copia de respaldo en PostgreSQL aislado con verificación posterior de **caja e inventario**.

---

## 1. Principios de aislamiento y alcance

- **Estado actual (`leído en código`):** El repositorio base `d9a01537` solo disponía de `server/scripts/backup.ps1` (solo Windows, exponía `DATABASE_URL` en argumentos CLI de `pg_dump`, sin restauración ni verificación de integridad) y carecía de endpoint `/api/health` con comprobación SQL real.
- **Solución implementada en Fase 03:**
  1. Endpoint `GET /api/health` con consulta SQL real `SELECT 1` (`200 { database: "up" }` vs `503 { database: "down" }`).
  2. Script de sondeo y alerta `scripts/db/alert-drill.mjs` que monitoriza `/api/health`, dispara y registra una alerta estructurada ante fallo (`503` / caída de conexión) y confirma la recuperación (`200`).
  3. Script multiplataforma `scripts/db/backup-restore.mjs` usando `pg_dump` / `psql` con `PGPASSWORD` en variables de entorno (nunca credenciales en argumentos CLI ni en logs), cálculo de digest SHA-256 del respaldo, restauración en una base PostgreSQL aislada independiente (`db-restore` en `docker-compose.test.yml`), medición de **RTO** (tiempo de recuperación) y **conciliación numérica exacta antes/después de caja e inventario**.
- **Seguridad:** Todo ensayo se ejecuta exclusivamente con datos sintéticos sobre contenedores efímeros (`docker-compose.yml` y `docker-compose.test.yml`), nunca contra bases de desarrollo, Preview o producción.

---

## 2. Procedimiento reproducible del simulacro de alerta (API / BD)

1. Levantar el entorno aislado con `docker compose up --build -d` y verificar `GET http://127.0.0.1:8080/api/health` → `HTTP 200` (`database: "up"`).
2. Iniciar el monitor de disponibilidad sobre `http://127.0.0.1:8080/api/health`.
3. Inducir la falla controlada de la base de datos:
   ```bash
   docker compose stop db
   ```
4. Observar y registrar:
   - Respuesta de `GET http://127.0.0.1:8080/api/health` → **`HTTP 503`** (`database: "down"`).
   - Emisión de la alerta estructurada con marca de tiempo, código HTTP y diagnóstico de indisponibilidad de BD (sin filtrar secretos).
5. Restablecer la base de datos:
   ```bash
   docker compose start db
   ```
6. Confirmar que `GET http://127.0.0.1:8080/api/health` vuelve a **`HTTP 200`** (`database: "up"`) y registrar el tiempo de detección y recuperación.

### 2.1 Resultado observado del simulacro de alerta (`resultado observado al ejecutar`)

- **Comando ejecutado (`reports/ops/alert-drill.json`):**
  ```bash
  node scripts/db/alert-drill.mjs --mode docker-compose --url http://127.0.0.1:8080/api/health --service db --report reports/ops/alert-drill.json
  ```
- **Resultado global:** **`exit 0`** · `passed: true` · Fecha/hora UTC: `2026-12-01T18:17:12.280Z` · Reporte saneado generado en `reports/ops/alert-drill.json` (0 secretos).

| Paso del simulacro | Fase / acción registrada | Estado HTTP y cuerpo saneado observado | Latencia / tiempo medido |
| --- | --- | --- | --- |
| 1. Línea base sana | `baseline` (`GET http://127.0.0.1:8080/api/health`) | **`HTTP 200`** · `{"status":"ok","database":"up","timestamp":"2026-12-01T18:17:06.752Z"}` | Latencia **`36 ms`** |
| 2. Caída inducida de BD | `docker compose stop db` → `alert_triggered` (`severity: "CRITICAL"`, `alertCode: "HEALTH_DATABASE_DOWN"`) | **`HTTP 503`** · `{"status":"error","database":"down","timestamp":"2026-12-01T18:17:07.303Z"}` | Detección total **`4514 ms`** (latencia sonda `3977 ms`) |
| 3. Recuperación de BD | `docker compose start db` → `alert_resolved` | **`HTTP 200`** · `{"status":"ok","database":"up","timestamp":"2026-12-01T18:17:12.244Z"}` | Recuperación total **`1005 ms`** (latencia sonda `38 ms`) |

---

## 3. Procedimiento reproducible de respaldo y restauración con conciliación de caja e inventario

1. Levantar las dos instancias PostgreSQL efímeras separadas definidas en `docker-compose.test.yml`:
   - **Origen (`db-test`, `127.0.0.1:5434`):** BD `minimarket_test`, usuario `minimarket_tester`.
   - **Destino aislado de restauración (`db-restore`, `127.0.0.1:5435`):** BD `minimarket_restore`, usuario `minimarket_restore_user`.
2. Aplicar migraciones versionadas (`0001_initial_schema.sql`) y sembrar un conjunto sintético conocido en `db-test` que incluya:
   - Usuarios sintéticos y `Configuracion(id=1)`.
   - Productos e ingresos por lote en `entradas_mercaderia` (inventario con saldos verificables).
   - Al menos un turno de caja abierto/cerrado con apertura, venta en efectivo/Yape y movimientos en `movimientos_caja` (caja con saldos verificables).
3. Ejecutar el simulacro automatizado (`npm run db:backup-drill` / `node scripts/db/backup-restore.mjs`):
   - Capturar instantánea de referencia de **caja** (`turnos`, `movimientos_caja`, suma de ingresos/egresos/efectivo esperado) e **inventario** (`productos.stock`, suma de `entradas_mercaderia.cantidad_restante`, `bajas_inventario`, `ajustes_inventario`) en `db-test`.
   - Generar copia con `pg_dump` (formato SQL/custom verificado) y calcular su hash `SHA-256` y tamaño.
   - Iniciar cronómetro RTO, restaurar la copia en `db-restore` limpia y detener cronómetro al completar la verificación de integridad.
   - Ejecutar la misma consulta de conciliación sobre `db-restore` y comparar valor por valor contra la instantánea de origen (debe haber **0 diferencias**).
4. Eliminar archivos temporales de respaldo local fuera de evidencia saneada y bajar contenedores con `docker compose -f docker-compose.test.yml down -v`.

### 3.1 Registro del ensayo de respaldo y restauración (`resultado observado al ejecutar`)

- **Comando ejecutado (`reports/ops/backup-restore-drill.json`, con `NODE_ENV=test`, `DB_SSL=false` y guardia `SOURCE_DB_EXPECTED_*` / `RESTORE_DB_EXPECTED_*`):**
  ```bash
  node scripts/db/backup-restore.mjs --seed-drill --docker-source-container minimarket-test-db-test-1 --docker-restore-container minimarket-test-db-restore-1 --report reports/ops/backup-restore-drill.json
  ```
- **Nota técnica de compatibilidad:** El modo `--docker-source-container` / `--docker-restore-container` ejecuta `pg_dump` y `psql` dentro de los contenedores `postgres:16-alpine` (pasando `PGPASSWORD` únicamente por variable de entorno, nunca en argumentos CLI), evitando incompatibilidades entre el `pg_dump` v18 del host Windows y PostgreSQL `16.16` del contenedor.

| Parámetro del acta de restauración | Valor observado (`reports/ops/backup-restore-drill.json`) |
| --- | --- |
| **Fecha y hora del ensayo (UTC)** | `2026-12-01T18:15:53.044Z` |
| **Archivo de copia generado** | `backups/drill_2026-12-01T18-15-52-278Z.sql` (no versionado; `backups/` en `.gitignore`) |
| **BD origen → BD destino aislada** | `minimarket_test` (`127.0.0.1:5434`, `minimarket_tester`) → `minimarket_restore` (`127.0.0.1:5435`, `minimarket_restore_user`) |
| **Tamaño, duración de volcado y SHA-256** | **`45320 B`** · **`322 ms`** · `SHA-256: 8aa0fb03cd31d327f50aee5676894fd2a2e7d1e386d53695ccd90dc5fcb0576f` |
| **Tiempo de recuperación medido (RTO)** | **`381 ms`** |
| **Estado de conciliación global** | **`passed: true`** · `match: true` · `invarianteStockIgualLotes: true` · `diffs: []` (`0` discrepancias) |

### 3.2 Conciliación antes / después de caja e inventario (`observado en ejecución`)

| Dimensión / métrica conciliada | Origen (`db-test`, antes) | Restaurado (`db-restore`, después) | Diferencia |
| --- | :---: | :---: | :---: |
| **Usuarios sintéticos (`usuarios_count`)** | `6` | `6` | `0` |
| **Caja · Turnos (`turnos_count` / `turnos_abiertos`)** | `1` / `1` | `1` / `1` | `0` / `0` |
| **Caja · Suma de aperturas (`suma_aperturas`)** | `S/ 500.00` | `S/ 500.00` | `S/ 0.00` |
| **Caja · Movimientos (`movimientos_caja_count`) y saldo efectivo (`saldo_efectivo_caja`)** | `2` mov. · `S/ 507.00` | `2` mov. · `S/ 507.00` | `0` · `S/ 0.00` |
| **Ventas · Completadas (`ventas_completadas_count` / `suma_ventas_completadas`)** | `1` · `S/ 7.00` | `1` · `S/ 7.00` | `0` · `S/ 0.00` |
| **Ventas · Correlativos (`correlativo_boleta` / `correlativo_factura`)** | `1` / `0` | `1` / `0` | `0` / `0` |
| **Inventario · Productos y stock total (`productos_count` / `suma_stock_productos`)** | `1` · `7` uds. | `1` · `7` uds. | `0` · `0` |
| **Inventario · Lotes vigentes (`entradas_count` / `suma_lotes_restante`)** | `1` · `7` uds. | `1` · `7` uds. | `0` · `0` |
| **Inventario · Invariante `Producto.stock === SUM(lotes)`** | `true` | `true` | `0` |
| **Inventario · Bajas (`bajas_count` / `suma_bajas_cantidad`), consumos (`consumos_lote_count`) y ajustes (`ajustes_count`)** | `1` baja (`1` ud.) · `2` consumos · `0` ajustes | `1` baja (`1` ud.) · `2` consumos · `0` ajustes | `0` |

---

## 4. Procedimiento para migraciones de esquema y recuperación de datos

Antes de promover cualquier cambio de datos o esquema en entornos persistentes (Preview/Production):
1. Escribir migración versionada `up` y `down` en `scripts/db/migrations/` siguiendo compatibilidad hacia atrás (sin `sequelize.sync({ alter: true })`).
2. Probar `up` → verificación de integridad → `down` → `up` sobre una copia desechable de PostgreSQL (`db-test` / `db-restore`).
3. En entorno persistente: tomar respaldo previo verificado, aplicar migración `up`, ejecutar smoke de lectura y, si hubiera anomalía estructural o de datos, aplicar el procedimiento de restauración y conciliación de la sección 3 (recordando que `vercel rollback` o `git revert` no revierten cambios ya aplicados en PostgreSQL).

---

## 5. Brecha entre simulacro académico (Fase 03) y operación comercial real

- **Cubierto en Fase 03 (`observado en ejecución`, `reports/ops/alert-drill.json` y `reports/ops/backup-restore-drill.json`):** detección local de caída de BD (`503` en `4514 ms`, recuperación `200` en `1005 ms`), alerta estructurada reproducible, respaldo multiplataforma sin exponer secretos en CLI (`45320 B`, SHA-256 verificado) y restauración probada en BD aislada (`RTO = 381 ms`) con conciliación exacta (`0` diferencias) de caja e inventario.
- **Pendiente para Apertura comercial (`ACTA-05` en [`acta-de-apertura.md`](acta-de-apertura.md)):**
  - Configurar un monitor externo persistente (uptime check periódico con notificación por correo/canal operativo) apuntando al `/api/health` del destino productivo autorizado.
  - Designar formalmente un responsable humano de soporte y protocolo de escalamiento.
  - Configurar respaldos automáticos programados y cifrados fuera del servidor primario (*offsite*) con política de retención y pruebas periódicas de restauración.
