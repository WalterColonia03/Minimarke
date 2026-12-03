# Acuerdos de trabajo — Minimarket

Este acuerdo reemplaza la rutina burocrática anterior y rige todo trabajo sobre el repositorio del minimarket.

## 1. Qué queda cancelado y qué se conserva como archivo histórico

- **Cancelado (no ejecutar ni mantener):** flujo por 4 fases (`docs/Prompts/01..04`), mantenimiento de workflows CI/CD (`.github/workflows/`), `release-gate`, despliegue continuo Docker/Vercel y el validador `validate-docs-and-qa.mjs`.
- **Archivo histórico congelado y obsoleto (solo lectura, no usar como especificación viva):** `docs/Planificacion_Minimarket_Por_Modulos.xlsx` *(contiene errores e inconsistencias heredadas del proyecto original)*, `docs/ingenieria-inversa/`, `docs/revision/`, `docs/operaciones/`, `PROYECTO_CONTEXTO.md`, `binary-exploring-narwhal.md`, los autores y el historial Git. Se conservan intactos únicamente como archivo histórico y nunca se reescribe el historial compartido.
- **Fuente viva única y autosuficiente de verdad:** [`docs/PLANIFICACION_VIVA.md`](docs/PLANIFICACION_VIVA.md), con **trazabilidad 100% bidireccional sin huérfanos** (rutas/controles UI ↔ endpoints API ↔ reglas/invariantes y normativa peruana ↔ esquema BD ↔ pruebas automatizadas en `tests/`), verificada con `node scripts/verify-plan-traceability.mjs`.

## 2. Foco único de trabajo

1. **Correcciones reales e invariantes en toda la pila (UI + API + BD):**
   - Defectos funcionales, validaciones estrictas de formato/rango/tipo en cliente, servidor y base de datos, protección contra mass-assignment, seguridad de sesiones y RBAC, concurrencia transaccional (`FOR UPDATE`, savepoints, idempotencia, locks ordenados `Turno -> Producto -> EntradaMercaderia -> Configuracion`) y mensajes honestos en pantalla.
   - Integración de **Pasarela Digital Flow Perú** (`https://web.flow.cl/es-pe/`) verificada exclusivamente server-to-server (`HMAC-SHA256`, `getStatus`, webhooks idempotentes, manejo de `Conflicto` y `refund/create`), manteniendo **Efectivo** y **Yape/IziPay POS manual** de contingencia.
   - **Cumplimiento normativo peruano aplicable al minimarket:**
     - Símbolo monetario oficial **`S/`** sin punto (Ley N.° 30381 / BCRP).
     - Distinción estricta entre **comprobante interno sin validez tributaria** (con sello `COMPROBANTE ANULADO — SIN VALOR` al anularse e IGV exacto en centavos) y **regla fiscal SUNAT**: un CPE exige XML UBL 2.1, firma digital, envío a OSE/SUNAT y CDR; el **Art. 8, numeral 3.10 del Reglamento de Comprobantes de Pago (R.S. N.° 007-99/SUNAT)** exige consignar apellidos y nombres, tipo y número de documento de identidad del adquirente en boletas cuando el comprador lo solicita o cuando el importe total supera **`S/ 700.00`**.
     - Reglas de **RUC `10` / `20`** con dígito verificador Módulo 11, estado `ACTIVO` y condición `HABIDO` en Proveedores, Facturas y Configuración (NRUS sin emisión de facturas).
     - Protección de datos personales (**Ley N.° 29733** y **Art. 46.3 D.S. N.° 016-2024-JUS**): retención ≥ 2 años con consulta inmediata para `SuperAdmin` en eventos de seguridad/datos personales, 180 días para operativos sin IP, auditoría fail-closed en exportaciones con PII, cero fuga de correo para `Gerente` en Clientes y cero secretos/PII en logs.
     - Zona horaria oficial **`America/Lima` (`UTC-5`)** para cortes de día (`[>= inicio, < finExclusivo)`), fechas de vencimiento FEFO (`fecha_vencimiento <= hoyPeru()` no vendible ni reponible) y código QR.
2. **Verificación real antes de declarar resuelto un cambio:**
   - Todo arreglo se verifica contra **backend real + PostgreSQL desechable + frontend compilado (`client/dist`)** cubriendo casos felices y casos hostiles (concurrencia, entradas inválidas, invariantes contables/sanitarios, permisos cruzados, errores temporales).
   - Cada cambio verificado se sella en `docs/PLANIFICACION_VIVA.md` registrando: **rol, pasos frente al profesor, resultado esperado, resultado observado en ejecución y prueba vinculada al SHA**.
   - Separar siempre: **leído en código**, **observado en ejecución** y **límite honesto**. Nunca declarar éxito por cantidad de documentos, cobertura de líneas o por suites omitidas.
3. **Mantenimiento de `docs/PLANIFICACION_VIVA.md`:**
   - Mantenerlo en español, autosuficiente, conciso y defendible en vivo frente a QA hostil.
   - Conservar únicamente la nota histórica de desambiguación de `HU-VEN-03` para explicar [`tests/historias/HU-VEN-03.test.mjs`](tests/historias/HU-VEN-03.test.mjs) (cobro en efectivo).
   - Excluir sprints, backlog Scrum, puntos de historia, estimaciones de horas y costos.

## 3. Higiene, seguridad y disciplina de cambios

- **Cero secretos ni datos personales reales:** nunca abrir ni imprimir valores de `.env`, archivos locales de contraseñas o credenciales, ni copiar PII real o tokens/llaves Flow a código, ejemplos, logs, reportes o pruebas. Enumerar únicamente nombres de variables leídas en código (`process.env.FLOW_*`).
- **Entorno aislado y sintético:** usar exclusivamente datos sintéticos, servicios externos simulados y PostgreSQL desechable bajo control local (`scripts/db/guard.js`). Nunca probar contra bases compartidas ni contra servicios de producción reales sin autorización.
- **Diffs pequeños y verificables:** cada cambio técnico debe ser acotado, reversible (`git revert` + migración `.down.sql` cuando toque esquema) y verificado post-commit antes de sellar documentación.
