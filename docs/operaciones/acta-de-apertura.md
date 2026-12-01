# Acta de apertura de la tienda · Minimarket (vinculada al SHA)

> **Propósito:** Registro vivo y verificable de las **7 condiciones de apertura** y de los **dos dictámenes independientes** exigidos en [`guion-aceptacion-minimarket.md`](../Prompts/guion-aceptacion-minimarket.md) (§4), [`03-cicd-docker-despliegue.md`](../Prompts/03-cicd-docker-despliegue.md) y [`definition-of-done.md`](../revision/definition-of-done.md) (§5 y §6).  
> **Vinculación automatizada:** El bloque estructurado de la sección 2 (`release-gate-acta`) es consumido directamente por el control final de publicación (`scripts/ci/release-gate.mjs`) para comprobar si un SHA específico está habilitado para demostración académica o para apertura comercial.

---

## 1. Identidad Git, alcance y separación de planos

| Atributo | Registro verificado | Nivel de evidencia |
| --- | --- | --- |
| **Repositorio original estudiado (solo referencia)** | `BeennSn/minimarket` (intocable; no es entorno de ensayo ni destino de despliegue) | `leído en código` |
| **Repositorio autorizado del curso** | `WalterColonia03/Minimarke` (remoto `curso`) | `observado en ejecución` |
| **SHA de código estudiado (`main` original)** | `d9a0153786dec603f433ae0b0ced213d9f472ecb` | `leído en código` |
| **SHA de línea base Fase 01 (`fase-01`)** | `120bc270b77333d8702fcfd493f48e769217429f` | `leído en código` |
| **SHA de cierre Fase 02 (`codex/fase-02-revision`)** | `ec097201eee6f8d9ad7c8c8cf97cb11b596ccaf5` | `observado en ejecución` |
| **Rama y SHA de implementación evaluado (Fase 03)** | Rama `fase-03-cicd` · SHA implementación (Commit 1): `e613f2207bae566876b250001f4ae785db7a5449` *(54 archivos de CI/CD, Docker, guardia BD y pruebas base; el Commit 2 sella `docs/operaciones/` sobre este SHA; actualizar en cada incremento de Fase 04)* | `observado en ejecución` |
| **Entorno evaluado en este corte** | Infraestructura local aislada (Docker/Compose + PostgreSQL desechable) · Sin destino remoto productivo autorizado | `observado en ejecución` |
| **Política de secretos y datos personales** | Cero credenciales reales y cero PII en código, pruebas, reportes o este documento; uso exclusivo de cuentas y datos sintéticos | `leído en código` |

### Separación obligatoria de planos en Fase 03

- **Estado actual (`leído en código`):** El código base de negocio corresponde a `d9a0153786dec603f433ae0b0ced213d9f472ecb` (Fase 03 solo incorpora infraestructura reproducible, aislamiento de arranque, guardia de BD de pruebas, CI/CD, controles de publicación y documentación operativa, sin ejecutar aún las correcciones funcionales de negocio ni la suite completa de Fase 04).
- **Resultado observado al ejecutar:** Sobre la infraestructura aislada de Fase 03 (`db-test` PostgreSQL `16.16`, Docker `29.8.2`, Playwright `1.65.1`), las 5 capas críticas del primer incremento pasaron en verde (`docs-qa` `4/4`, `client-build` `1/1`, `unit` `13/13`, `integration` `9/9`, `e2e` `2/2`), se completaron los simulacros de alerta (`503` en `4514 ms` → `200` en `1005 ms`) y de respaldo/restauración (`RTO = 381 ms`, conciliación exacta de caja e inventario `diffs: []`), y `release-gate.mjs --mode=release` bloqueó correctamente tanto `academic` (`7` bloqueadores) como `commercial` (`18` bloqueadores). Las suites completas `PU-*` (`28`), `PI-*` (`19`), `E2E-ROL-01..05`, `E2E-COM-01`, `UAT-QA-01..13` y `19/22` CP negativos obligatorios siguen pendientes de completarse en Fase 04.
- **Decisión de negocio:** Las 23 decisiones comerciales, operativas y tributarias registradas en [`decisiones.md`](../revision/decisiones.md) permanecen en estado **`pendiente`** (sin aprobación humana firmada). Ningún agente de IA sustituye el dictamen del docente ni del propietario del comercio.

---

## 2. Registro estructurado para el Control Final de Publicación (`release-gate`)

> **Regla de integridad:** `scripts/ci/release-gate.mjs` valida este bloque contra el `EXPECTED_SHA` en ejecución. Mientras `candidateSha` no coincida con el SHA evaluado o alguno de los dictámenes no esté en estado `apto` con firma humana y evidencias vigentes, el control de publicación **bloquea** la habilitación correspondiente.

<!-- release-gate-acta:start -->
```json
{
  "schemaVersion": "1.0.0",
  "phase": "fase-03-cicd",
  "repository": "WalterColonia03/Minimarke",
  "upstreamReferenceRepository": "BeennSn/minimarket",
  "studiedCodeSha": "d9a0153786dec603f433ae0b0ced213d9f472ecb",
  "phase01BaselineSha": "120bc270b77333d8702fcfd493f48e769217429f",
  "phase02RevisionSha": "ec097201eee6f8d9ad7c8c8cf97cb11b596ccaf5",
  "candidateSha": "e613f2207bae566876b250001f4ae785db7a5449",
  "targetEnvironment": "local-docker-aislado",
  "evaluatedAt": "2026-12-01T18:44:31Z",
  "verdicts": {
    "academicDeployment": {
      "status": "no_apto",
      "usesDeclaredDoubles": true,
      "signedBy": null,
      "signedAt": null,
      "blockingReasons": [
        "Fase 04 pendiente: faltan suites completas PU/PI, E2E-ROL-01..05, E2E-COM-01, UAT-QA-01..13, 22/22 CP negativos obligatorios y ejecución de CHG-01 más bloqueadores técnicos de Compuerta 1."
      ]
    },
    "commercialOpening": {
      "status": "no_apto",
      "usesDeclaredDoubles": false,
      "signedBy": null,
      "signedAt": null,
      "pendingCriticalDecisionsCount": 23,
      "unverifiedExternalServicesCount": 4,
      "blockingReasons": [
        "Las 7 condiciones del Acta de apertura presentan controles pendientes o bloqueados.",
        "23 decisiones comerciales, operativas y tributarias (DEC-*) permanecen pendientes de aprobación humana.",
        "Servicios externos (SMTP, RENIEC/SUNAT, Yape/IziPay, comprobantes SUNAT/OSE) sin acreditación comercial ni contrato productivo.",
        "Sin destino productivo autorizado ni UAT firmado por usuarios reales del minimarket."
      ]
    }
  },
  "conditions": [
    {
      "id": "ACTA-01",
      "name": "Función y claridad",
      "status": "pendiente",
      "evidenceLevel": "observado en ejecución",
      "owner": "Propietario del comercio / Docente",
      "blocker": "Primer incremento ejecutado en Fase 03 (2/17 pantallas, 3/22 CP negativos); faltan E2E-ROL-01..05, E2E-COM-01, UAT-QA-01..13, ronda QA libre y firma humana de 23 DEC-*."
    },
    {
      "id": "ACTA-02",
      "name": "Seguridad y acceso",
      "status": "no_apto",
      "evidenceLevel": "observado en ejecución",
      "owner": "Equipo técnico / Propietario del comercio",
      "blocker": "Arranque sin Admin123*, SEC-HYGIENE-01 y PI-AUT-01 verificados en Fase 03; persisten H-AUT-01, H-AUT-20/21/22, H-USU-21, H-CLI-01 (Ley N.° 29733) y endurecimiento completo CHG-25."
    },
    {
      "id": "ACTA-03",
      "name": "Integridad y continuidad",
      "status": "pendiente",
      "evidenceLevel": "observado en ejecución",
      "owner": "Equipo técnico",
      "blocker": "Guardia destructiva, PI-VEN-02 y PI-VEN-01 (variante S/ 500) aprobados en PG real; pendiente en Fase 04 la verificación completa de concurrencia e idempotencia (H-VEN-01, H-CAJ-04/20, H-INV-04/22, H-REP-01/04)."
    },
    {
      "id": "ACTA-04",
      "name": "Operación real",
      "status": "no_apto",
      "evidenceLevel": "desconocido",
      "owner": "Propietario del comercio",
      "blocker": "Sin alta comercial de tienda real, catálogo/precios/inventario y fondo de caja conciliados ni dominio productivo autorizado."
    },
    {
      "id": "ACTA-05",
      "name": "Recuperación y soporte",
      "status": "parcial",
      "evidenceLevel": "observado en ejecución",
      "owner": "Equipo técnico / Responsable de soporte",
      "blocker": "Simulacro aislado de alerta (503 en 4514 ms -> 200 en 1005 ms) y backup/restore (RTO 381 ms, conciliación caja/inventario 0 diffs) aprobados en Fase 03; faltan monitoreo externo productivo y responsable de soporte asignado."
    },
    {
      "id": "ACTA-06",
      "name": "Entrega del software",
      "status": "parcial",
      "evidenceLevel": "observado en ejecución",
      "owner": "Equipo técnico / Propietario del repositorio",
      "blocker": "CI local 5/5 capas verdes, workflows validados y smoke/rollback documentados en Fase 03; faltan CI verde completo de Fase 04, smoke remoto en destino autorizado y prueba de carga acordada."
    },
    {
      "id": "ACTA-07",
      "name": "Prestaciones externas",
      "status": "no_apto",
      "evidenceLevel": "leído en código",
      "owner": "Propietario del comercio / Contador",
      "blocker": "SMTP, RENIEC/SUNAT, Yape/IziPay y comprobantes SUNAT/OSE solo admisibles con dobles declarados en demostración académica; sin contrato ni evidencia real."
    }
  ]
}
```
<!-- release-gate-acta:end -->

---

## 3. Ronda libre de QA previa al dictamen (mensajes, excepciones y reintentos)

Antes de emitir cualquier dictamen (`apto` o `no_apto`) en Fase 04 o en la evaluación presencial, un compañero o evaluador escoge libremente **un mensaje visible, una excepción y un reintento**, aplicando [`revision-qa-mensajes-y-excepciones.md`](../Prompts/revision-qa-mensajes-y-excepciones.md).

| Elemento elegido libremente | Rol y pantalla | SHA y entorno | Condición que lo activa y texto observado | Efecto persistido antes/después (dinero / stock / registros) | Vínculo a planificación (`MSG-*`, `H-*`, `CA-*`, `CP-*`) | Resultado |
| --- | --- | --- | --- | --- | --- | --- |
| Mensaje elegido | *Pendiente Fase 04 / examen* | — | — | — | — | `pendiente` |
| Excepción elegida | *Pendiente Fase 04 / examen* | — | — | — | — | `pendiente` |
| Reintento elegido | *Pendiente Fase 04 / examen* | — | — | — | — | `pendiente` |

---

## 4. Evaluación de las 7 condiciones de apertura (`guion-aceptacion-minimarket.md` §4)

> **Regla de conciliación:** Una captura de pantalla sirve para identificar la vista; para dinero e inventario es obligatorio adjuntar siempre la conciliación antes/después verificada por API o consulta de solo lectura a la BD.

| ID | Condición de apertura | Evidencia exigida para decidir | Estado actual (Fase 03) | Nivel de evidencia | Resultado observado / evidencia vigente | Bloqueo vigente y responsable | Fecha |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **ACTA-01** | **Función y claridad** | Recorridos `E2E-ROL-01..05`, acciones visibles documentadas (`356 UI-*`), campos y excepciones aceptados, permisos UI y API, venta conciliada `E2E-COM-01` (`S/ 3,50`) y ronda QA ejecutada en la versión candidata. | `pendiente` | `observado en ejecución` *(parcial)* | En Fase 03 se ejecutó el primer incremento en verde (`13/13` unitarias, `9/9` integración PG, `2/2` E2E `UAT-VEN-01`, `3/22` CP negativos, `2/17` pantallas UI); falta completar Fase 04 y `CHG-01`. | Faltan `E2E-ROL-01..05`, `E2E-COM-01`, `UAT-QA-01..13`, `19/22` CP negativos y decisión humana sobre 23 `DEC-*`. **Responsable:** Docente / Propietario. | `2026-12-01` *(corte Fase 03)* |
| **ACTA-02** | **Seguridad y acceso** | Alta/baja y cierre de sesión comprobados, 5 cuentas por rol, configuración de producción revisada, secretos fuera de código y reportes, datos de prueba separados y auditoría de dependencias resuelta. | `no_apto` | `observado en ejecución` *(parcial)* | En Fase 03 se eliminó `'Admin123*'` del arranque automático (`CHG-02`), `SEC-HYGIENE-01` pasó en verde, `PI-AUT-01` validó ver vs operar 5 roles y se aislaron secretos en GitHub Environments; persisten `H-AUT-01`, `H-AUT-20/21/22`, `H-USU-21`, `H-CLI-01` (Ley N.° 29733) y `CHG-25`. | Bloqueado por remediación de seguridad y cumplimiento de Ley N.° 29733 en Fase 04. **Responsable:** Equipo técnico / Propietario. | `2026-12-01` *(corte Fase 03)* |
| **ACTA-03** | **Integridad y continuidad** | Doble clic, reintento y concurrencia probados en entorno aislado (una sola venta por operación, sin stock negativo ni cobros duplicados), fallos de red/BD/externos con resultado verificable y mensaje comprensible. | `pendiente` | `observado en ejecución` *(parcial)* | Guardia destructiva de BD efímera (`PU-TEC-GUARD-01`), `PI-VEN-02` (sin turno, 0 mutaciones) y `PI-VEN-01` (variante actual `S/ 500`) aprobados en PG real; pendientes en Fase 04 las correcciones y pruebas de concurrencia/idempotencia (`H-VEN-01`, `H-CAJ-04/20`, `H-INV-04/22`, `H-REP-01/04`). | Bloqueado hasta ejecutar y aprobar la batería completa `PI-*` y `UAT-QA-*` en PostgreSQL real. **Responsable:** Equipo técnico. | `2026-12-01` *(corte Fase 03)* |
| **ACTA-04** | **Operación real** | Alta inicial de tienda real, catálogo, precios, inventario y fondo de caja conciliados; dominio/HTTPS, hora `America/Lima`, servicios contratados, usuarios, dispositivos y medios de pago probados en el destino aplicable. | `no_apto` | `desconocido` | No existe tienda real ni destino productivo configurado ni autorizado en Fase 03. | Bloqueado por ausencia de puesta en marcha comercial y configuración productiva real (`H-CFG-01`, `H-VEN-04`). **Responsable:** Propietario del comercio. | *Sin fecha* |
| **ACTA-05** | **Recuperación y soporte** | Monitoreo que detecte indisponibilidad de API/BD, prueba de alerta, responsable de soporte designado y restauración probada de una copia en BD aislada (fecha de copia, RTO medido y conciliación contra saldos de referencia). | `parcial` | `observado en ejecución` | `GET /api/health` (`200`/`503`) probado en Docker y `PI-TEC-01`; simulacro de alerta (`reports/ops/alert-drill.json`: `503` en `4514 ms` → `200` en `1005 ms`); respaldo/restauración (`reports/ops/backup-restore-drill.json`: `RTO = 381 ms`, SHA-256 verificado, `diffs: []` en caja e inventario). Ver [`respaldo-recuperacion-y-alertas.md`](respaldo-recuperacion-y-alertas.md). | Falta monitoreo externo continuo en producción y designación formal del responsable de soporte comercial. **Responsable:** Equipo técnico / Soporte. | `2026-12-01` |
| **ACTA-06** | **Entrega del software** | CI verde del SHA, smoke del despliegue, recuperación de una versión y procedimiento de vuelta al servicio; medición de venta y consulta de stock bajo la carga acordada por el negocio. | `parcial` | `observado en ejecución` | `5/5` capas CI verdes en local, workflows `ci.yml`/`cd.yml` validados con PyYAML (40 acciones fijadas por SHA), `smoke-test.mjs` `5/5` local + guardias negativos, `vercel.json` con `git.deploymentEnabled: false` y runbook de rollback documentado. | Faltan CI completo de Fase 04, smoke remoto en destino autorizado por el propietario y prueba de carga acordada. **Responsable:** Equipo técnico / Propietario del repositorio. | `2026-12-01` |
| **ACTA-07** | **Prestaciones externas** | Configuración y evidencia del proveedor para cada servicio comercial, de pago o tributario ofrecido (indicando qué se probó con dobles, en integración o en destino habilitado y quién validó su aplicabilidad). | `no_apto` | `leído en código` | En Fase 03/04 las integraciones externas (SMTP, RENIEC/SUNAT, código de barras, Yape/IziPay) operan únicamente con dobles declarados en ensayo; no existe integración PSE/OSE SUNAT (`H-VEN-03`, `DEC-DOC-01`). | Bloqueado para apertura comercial hasta acreditar cada proveedor o excluir formalmente la prestación con rótulo honesto en UI/PDF. **Responsable:** Propietario / Contador. | *Sin fecha* |

---

## 5. Dos dictámenes independientes (estado actual del corte)

> **Política de veto:** Un solo control crítico fallido, omitido o sin verificar impide declarar `apto` el dictamen correspondiente. Una integración simulada con dobles declarados puede ilustrar la **Demostración académica**, pero **nunca** habilita la **Apertura comercial**.

| Dictamen independiente | Resultado (`apto` / `no_apto` / `pendiente`) | Versión (SHA) y entorno | Alcance ofrecido | Evidencias faltantes e incidencias abiertas | Responsable de decisión (humano) |
| --- | --- | --- | --- | --- | --- |
| **Dictamen 1 · Demostración académica** | **`no_apto`** *(pendiente de Fase 04)* | `e613f2207bae566876b250001f4ae785db7a5449` · Entorno local Docker/PostgreSQL efímero | Infraestructura CI/CD, Docker reproducible y primer incremento de pruebas; sin suites completas ni correcciones funcionales de negocio todavía. | Completar Fase 04: `28 PU-*`, `19 PI-*`, `E2E-ROL-01..05`, `E2E-COM-01`, `UAT-QA-01..13`, `22/22 CP` negativos obligatorios, `CHG-01` (`H-QA-03`) y bloqueadores técnicos de Compuerta 1 (`definition-of-done.md` §5.1). | Docente / Evaluador en el papel de empresario *(firma pendiente)* |
| **Dictamen 2 · Apertura comercial (producción)** | **`no_apto`** *(bloqueado)* | `e613f2207bae566876b250001f4ae785db7a5449` · Sin destino productivo autorizado | No habilitado para operar un comercio real. | Bloqueado en `ACTA-01` a `ACTA-07`: 23 `DEC-*` comerciales/tributarias pendientes, defectos críticos de seguridad/concurrencia/datos, cumplimiento Ley N.° 29733, monitoreo y respaldo productivo, prueba de carga y acreditación o exclusión de servicios externos (OSE SUNAT, Yape/IziPay, RENIEC/SUNAT, SMTP). | Propietario del minimarket y asesor contable/tributario *(firma pendiente)* |

---

## 6. Procedimiento para actualizar esta Acta en Fase 04 y antes de cada liberación

1. Actualizar `candidateSha`, `targetEnvironment` y `evaluatedAt` en el bloque `release-gate-acta` con el SHA completo de 40 caracteres del commit candidato.
2. Adjuntar evidencia comprobable (reportes CI del mismo SHA, conciliación antes/después de dinero e inventario, actas de restauración y resultados de la ronda QA libre) en las secciones 3 y 4.
3. Registrar la firma humana (`signedBy`, `signedAt`) y el estado (`apto` / `no_apto` / `pendiente`) de forma **independiente** para `academicDeployment` y `commercialOpening`.
4. Verificar localmente con `npm run test:docs` y `npm run test:gate` que no existan discrepancias de SHA, bloqueadores ocultos ni enlaces rotos antes de abrir PR hacia la rama protegida.
