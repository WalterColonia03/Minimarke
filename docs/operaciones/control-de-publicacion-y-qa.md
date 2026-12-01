# Control final de publicación (`release-gate`), QA de mensajes y demostraciones rojas

> **Propósito:** Documentar el control final de publicación (`scripts/ci/release-gate.mjs`), la validación automática de referencias y QA (`scripts/ci/validate-docs-and-qa.mjs`), la distinción explícita entre CI verde del incremento y estado **`NO HABILITADA PARA DESPLIEGUE`** mientras falte Fase 04, la cobertura del catálogo de interfaz y de los 5 roles, y el registro de demostraciones rojas.  
> **Referencias normativas:** [`03-cicd-docker-despliegue.md`](../Prompts/03-cicd-docker-despliegue.md) · [`revision-qa-mensajes-y-excepciones.md`](../Prompts/revision-qa-mensajes-y-excepciones.md) · [`guion-aceptacion-minimarket.md`](../Prompts/guion-aceptacion-minimarket.md) · [`definition-of-done.md`](../revision/definition-of-done.md).

---

## 1. Diferencia entre «CI del incremento en verde» y «Habilitada para despliegue»

Un principio esencial de Fase 03 es evitar falsos positivos de liberación:

| Modo de `scripts/ci/release-gate.mjs` | Dónde corre | Qué exige para devolver `exit 0` | Estado en Fase 03 (mientras Fase 04 está pendiente) |
| --- | --- | --- | --- |
| **Nivel A · `--mode=ci-increment --expected-sha="$EXPECTED_SHA"`** | Job `ci-gate` en `.github/workflows/ci.yml` (required status check en `main`) | Las **5 capas críticas** (`docs-qa`, `client-build`, `unit`, `integration`, `e2e`) presentes, no vacías (`total > 0`), con `jobConclusion === 'success'`, mismo `EXPECTED_SHA`, y **`0` fallidos, `0` omitidos (`skipped`) y `0` inestables (`flaky`)**. | Puede devolver **`exit 0`** para permitir integrar incrementos sanos, **pero imprime y archiva explícitamente el veredicto `NO HABILITADA PARA DESPLIEGUE (Fase 04 pendiente)`** junto con los bloqueadores faltantes. |
| **Nivel B · `--mode=release --target=academic`** | Job `release-gate` en `.github/workflows/cd.yml` (antes de `deploy-preview`) | Todo Nivel A **más**: `22/22` CP negativos obligatorios aprobados en el mismo SHA, `E2E-ROL-01..05` + `E2E-COM-01` + `UAT-QA-01..13` aprobados, cobertura del catálogo de interfaz (`17/17` pantallas), y [`acta-de-apertura.md`](acta-de-apertura.md) vinculada al mismo SHA con `academicDeployment.status === "apto"` y firma humana (admite dobles declarados para terceros). | **Bloqueado (`exit 1`)** hasta completar Fase 04. |
| **Nivel B · `--mode=release --target=commercial`** | Validación previa a apertura comercial / producción real | Todo `--target=academic` **más**: `acta-de-apertura.md` con `commercialOpening.status === "apto"`, firma humana, las **7 condiciones** (`ACTA-01..ACTA-07`) aprobadas, `0` decisiones comerciales críticas (`DEC-*`) pendientes y `0` prestaciones externas sin acreditación real (no se admiten dobles). | **Bloqueado (`exit 1`)** en las 7 condiciones del Acta. |

---

## 2. Aplicación de `revision-qa-mensajes-y-excepciones.md` al control de CI

### 2.1 Validación de integridad de mapa, IDs y referencias (`scripts/ci/validate-docs-and-qa.mjs`)

El validador ejecutado en el job `docs-and-qa` (`npm run test:docs`) falla con `exit 1` ante cualquiera de las siguientes desviaciones:
1. **Enlaces o anclas rotos** en `docs/ingenieria-inversa/actual/**`, `docs/revision/**` y `docs/operaciones/**`.
2. **Integridad de IDs del mapa Fase 01 y Fase 02 (0 duplicados, 0 huérfanos):**
   - Fase 01: `44` `FL`/`RN`/`CA`, `18` `CA-MSG`/`CP-MSG`, `18` fichas `pantallas/*.md`, `356` `UI-*`, `118` `CAM-*`, `2265` `MSG-*` (cada fila `MSG-*` vinculada a `FL-*` y `CP-*`), `5` roles y `17` pantallas en `catalogo-interfaz.md`.
   - Fase 02: `66` `H-*`, `34` `MAP-*`, `32` `DEC-*`, `47` `CA-*-OBJ`, `28` `CHG-*`, `28` `PU-*`, `19` `PI-*`, `6` `E2E-*`, `26` `UAT-*`, `32` `QA-OBJ-*` trazados al 100 % en [`trazabilidad-objetivo.md`](../revision/trazabilidad-objetivo.md).
3. **Referencias QA y CP negativos obligatorios:** verifica la trazabilidad de `H-QA-01..03`, `QA-OBJ-01..32`, `UAT-QA-01..13` y extrae desde [`criterios-y-casos.md`](../ingenieria-inversa/actual/criterios-y-casos.md) la lista canónica de **22 `CP` negativos obligatorios** (`CP-VEN-21, 22, 23, 26..32`, `CP-CAJ-22`, `CP-INV-21, 22`, `CP-SOL-21`, `CP-AUT-21, 22`, `CP-CLI-21`, `CP-CFG-21`, `CP-REP-21`, `CP-EVI-04, 05, 06`), exportándola en `reports/docs-qa/summary.json` para su cruce por ID y SHA en `release-gate.mjs`.
4. **Higiene de secretos (`SEC-HYGIENE-01`):** detecta archivos `.env` rastreados y escanea tanto documentación Markdown (`docs/`) como código fuente de pruebas (`.md`, `.mjs`, `.js`, `.ts`, `.json` en `tests/`) buscando patrones de claves privadas, tokens o credenciales expuestas.

### 2.2 Conteo separado de pruebas omitidas, inestables y vacías

El contrato común `reports/<capa>/summary.json` (generado por `scripts/ci/build-layer-summary.mjs`) **nunca agrupa** resultados dudosos dentro de `passed`:
- Registra por separado `total`, `passed`, `failed`, `skipped`, `flaky` (aprobado solo tras reintento) y `pending`.
- Cualquier capa con `total === 0` (vacía), `skipped > 0`, `flaky > 0` o `failed > 0` provoca fallo inmediato en `release-gate.mjs`.
- **Regla de cierre sobre redacción (`revision-qa-mensajes-y-excepciones.md` §5):** un hallazgo sobre mensajes visibles (p. ej. `H-QA-01`, `H-QA-02`, `H-QA-03`, `H-VEN-03`) **no se cierra** solo porque exista una nueva cadena en el código; las pruebas deben demostrar simultáneamente **(1)** la condición que activa el aviso, **(2)** el texto exacto observado, **(3)** ausencia de aviso de éxito cuando corresponde a un rechazo y **(4)** el estado persistido antes/después (incluyendo recarga en positivos).

### 2.3 Métricas QA exigidas y estado honesto en Fase 03 (`observado en ejecución`, `reports/docs-qa/summary.json` y `reports/release-gate/summary.md`)

| Métrica QA (`revision-qa-mensajes-y-excepciones.md` y `guion-aceptacion-minimarket.md`) | Inventariado (Fase 01 / 02) | Verificado en ejecución (Fase 03) | Brecha / explicación |
| --- | --- | --- | --- |
| Elementos visibles con ficha / inventariados (`UI-*`) y pantallas E2E | `356 / 356` controles `UI-*`, `118` campos `CAM-*`, `17 / 17` pantallas en `objetivo.md` | **`2 / 17`** pantallas verificadas en E2E (`/login`, `/ventas`) + deep-links `/ventas`, `/clientes`, `/caja/historial` en Docker | Cobertura E2E de las `15` pantallas restantes y prueba de campos queda para Fase 04. |
| Recorridos E2E de los 5 roles (`E2E-ROL-01..05` + `E2E-COM-01`) | `6` guiones diseñados en [`pruebas-de-usuario.md`](../revision/pruebas-de-usuario.md) | **`0 / 6`** completos *(en Fase 03 corre `UAT-VEN-01` + smoke SPA)* | Bloquea `release-gate --mode=release` hasta Fase 04. |
| Ronda QA minucioso (`UAT-QA-01..13`) | `13` escenarios diseñados | **`0 / 13`** | Bloquea `release-gate --mode=release` hasta Fase 04. |
| `CP` negativos obligatorios ejecutados / diseñados | **`22`** `CP` negativos canónicos catalogados en `reports/docs-qa/summary.json` | **`3 / 22`** aprobados en este corte (`CP-VEN-21`, `CP-VEN-23`, `CP-VEN-28`; más `CP-TEC-01`, `CP-USU-01`, `CP-CAT-02`, `CP-VEN-02` y `CP-EVI-01..03` ejecutados) | Faltan `19` CP negativos obligatorios (`CP-AUT-21/22`, `CP-CAJ-22`, `CP-CFG-21`, `CP-CLI-21`, `CP-EVI-04..06`, `CP-INV-21/22`, `CP-REP-21`, `CP-SOL-21`, `CP-VEN-22/26/27/29..32`), planificados para Fase 04. |
| Mensajes inventariados / depurados / verificados | `2265` filas `MSG-*` Fase 01 (`≥192` falsos positivos depurados en `fe-de-erratas-mapa.md`; `32 QA-OBJ-*`; `18 CA-MSG/CP-MSG`) | Integridad referencial verificada al `100 %` (`DOC-F01-IDS` y `DOC-F02-TRACE` en verde); verificación de texto+efecto en navegador activa para `UAT-VEN-01` (`MSG_SIN_TURNO` y botón Atrás) | Ramas dependientes de `CHG-01..27` y `23 DEC-*` pendientes no se pueden activar aún en Fase 03. |
| Defectos abiertos por severidad (`dictamen.md`) | `66` `H-*` (`7` Crítica, `33` Alta, `23` Media, `3` Baja) | Fase 03 atiende infraestructura base (`CHG-02`/`H-TEC-01` arranque, `H-TEC-21` SPA/manifiestos); los hallazgos funcionales permanecen abiertos para Fase 04 | Ningún hallazgo se marca cerrado sin evidencia completa en todas las pantallas/rutas afectadas. |

---

## 3. Primer incremento ejecutable activado en Fase 03 (`observado en ejecución`, `reports/*/summary.json`)

Para que la CI opere desde el primer cambio sobre casos reales del plan sin introducir cambios funcionales de negocio no autorizados, Fase 03 activa y ejecuta con resultado **`5/5` capas en verde** (`0` fallos, `0` omitidos, `0` inestables):

| Capa | Pruebas activadas y resultado real | CA / CP / IDs vinculados | Propósito en el primer incremento |
| --- | --- | --- | --- |
| **Documental y QA (`npm run test:docs`)** | **`4 / 4`** (`1506 ms`): `DOC-LINKS-01`, `DOC-F01-IDS`, `DOC-F02-TRACE`, `SEC-HYGIENE-01` | `44 FL/RN/CA`, `66 H-*`, `34 MAP-*`, `32 DEC-*`, `22` CP negativos, `356 UI-*`, `2265 MSG-*` | Garantizar trazabilidad sin enlaces/IDs rotos y cero secretos/PII en docs y pruebas. |
| **Build cliente (`client-build`)** | **`1 / 1`** (`11.84 s` Vite, `45` archivos en `client/dist`, `hasIndexHtml: true`) | `H-TEC-21` | Verificar compilación limpia del cliente sin `file:..` y suministrar `dist-client` a Playwright sin duplicar build. |
| **Unitaria (`npm run test:unit`)** | **`13 / 13`** en `4` archivos (`863 ms`; cobertura V8 sobre los 6 módulos evaluados: `72.5 %` Stmts / `68.3 %` Branch / `73.33 %` Funcs / `71.14 %` Lines) | `PU-CAJ-01`, `PU-AUT-01`, `PU-USU-01`, `PU-TEC-GUARD-01`, `CA-CAJ-02/04`, `CA-AUT-02`, `CA-USU-01`, `CA-TEC-01-OBJ`, `CP-EVI-01..03` | Proteger cálculos de caja, paridad RBAC, ausencia de fuga de `password_hash`/`reset_code` y rechazo de guardia destructiva. |
| **Integración PostgreSQL (`npm run test:integration`)** | **`9 / 9`** en `4` archivos (`8.05 s`, contra `db-test` PostgreSQL `16.16` en `127.0.0.1:5434`) | `PI-TEC-01`, `PI-VEN-02` *(independiente de `DEC-CAJ-02`)*, `PI-AUT-01`, `PI-VEN-01`, `CP-TEC-01`, `CP-VEN-02`, `CP-VEN-21`, `CP-VEN-23`, `CP-VEN-28`, `CP-USU-01`, `CP-CAT-02` | Comprobar arranque limpio, `/api/health` (`200`/`503`), bloqueo de venta sin turno sin mutación BD, permisos 5 roles y ciclo venta/rechazo/arqueo en PostgreSQL real. |
| **E2E Playwright (`npm run test:e2e`)** | **`2 / 2`** (`6.7 s`, Chromium `159.0.8154.6` / Playwright `1.65.1`, `client/dist` + `db-test`) | `UAT-VEN-01`, `CA-TEC-01-OBJ`, `CA-VEN-02`, `CP-VEN-21`, `H-TEC-21` | Comprobar `/`, deep-links SPA (`/ventas`, `/clientes`), `/api/health`, login `CTA-VEN1` (`Vendedor` sin turno), bloqueo visible en `/ventas`, `Cerrar Sesión` y protección del botón Atrás hacia `/login`. |

---

## 4. Registro de demostraciones rojas (`resultado observado al ejecutar`)

Todas las demostraciones rojas fueron ejecutadas de forma controlada en la copia local y restauradas inmediatamente a verde dejando el árbol limpio:

| # | Demostración roja obligatoria | Condición inyectada / comprobada | Control evaluado | Resultado real observado |
| --- | --- | --- | --- | --- |
| **DR-01** | **Referencia / ancla documental rota** | Inyección temporal vía `validate-docs-and-qa.mjs --extra-doc=...` con archivo destino inexistente y ancla `#seccion-inexistente-red-demo` en `docs/revision/objetivo.md` | `validate-docs-and-qa.mjs` (`[DOC-LINKS-01]`) | **`exit 1`** detectando ambos fallos. Tras retirar la inyección: **`exit 0`** (`4/4`). |
| **DR-02** | **Regresión funcional en prueba ejecutable** | Inyección temporal `[PU-CAJ-01][RED-DEMO]` esperando `207` en lugar de `107` | `npm run test:unit` | **`exit 1`** (`AssertionError: expected 107 to be 207`). Eliminado y restaurado: **`exit 0`** (`13/13`). |
| **DR-03** | **Capa crítica ausente, vacía, omitida o con SHA distinto** | 4 inyecciones sobre `release-gate.mjs --mode=ci-increment`: (a) `integration/summary.json` ausente; (b) `unit` con `counts.total = 0`; (c) `LAYER_STATUS_E2E=skipped`; (d) `e2e` con SHA `0000...` | `release-gate.mjs --mode=ci-increment` | **`exit 1`** en los 4 casos con diagnóstico explícito (`ausente`, `vacía`, `skipped`, `SHA distinto`). Restaurado: **`exit 0`** (`5/5` capas verdes con aviso `NO HABILITADA PARA DESPLIEGUE`). |
| **DR-04** | **Bloqueo estricto de publicación mientras Fase 04 está pendiente** | Ejecución sobre los reportes verdes del corte Fase 03 con `--target=academic` y `--target=commercial` | `release-gate.mjs --mode=release` | **`exit 1`** en ambos perfiles: `academic` (`PUBLICACIÓN BLOQUEADA`, `7` bloqueadores: `3/22` CP negativos, `0/6` E2E roles, `0/13` UAT-QA, `2/17` pantallas UI, `candidateSha` desalineado, Dictamen 1 `no_apto` y falta `signedBy` en Dictamen 1); `commercial` (`18` bloqueadores, sumando `ACTA-01..07`, Dictamen 2 `no_apto`, falta `signedBy` en Dictamen 2, `23 DEC-*` y `4` servicios externos). |
| **DR-05** | **Vía única de publicación en Vercel y guardias de origen smoke** | Comprobación de `git.deploymentEnabled: false` en `vercel.json` + guardia explícito en el paso `Verify Preview environment secrets and single-path vercel.json` de `.github/workflows/cd.yml`; prueba negativa de `smoke-test.mjs` con `http://example.com` y `https://evil.example.net` | `.github/workflows/cd.yml` + `scripts/ci/smoke-test.mjs` | `vercel.json` fija `git.deploymentEnabled: false` (el paso de verificación en `cd.yml` falla con `exit 1` si cambia); `smoke-test.mjs` devolvió **`exit 1`** ante HTTP no-localhost y ante host fuera de la lista autorizada. |
