# Acuerdos de trabajo — Minimarket

Este acuerdo reemplaza la rutina burocrática anterior y rige todo trabajo sobre el repositorio del minimarket.

## 1. Qué queda cancelado y qué se conserva como archivo histórico

- **Cancelado (no ejecutar ni mantener):** flujo por 4 fases (`docs/Prompts/01..04`), mantenimiento de workflows CI/CD (`.github/workflows/`), `release-gate`, despliegue continuo Docker/Vercel y el validador `validate-docs-and-qa.mjs`.
- **Archivo histórico congelado (solo lectura, no actualizar):** `docs/ingenieria-inversa/`, `docs/revision/`, `docs/operaciones/`, `PROYECTO_CONTEXTO.md`, `binary-exploring-narwhal.md`, los autores y el historial Git. Se consultan únicamente como referencia histórica y nunca se reescribe el historial compartido.
- **Fuente viva única de verdad:** `docs/PLANIFICACION_VIVA.md`, mantenida en sincronía con `docs/Planificacion_Minimarket_Por_Modulos.xlsx` (`16` módulos, `84` HUs, `5` puestos) y con las pruebas automatizadas del repositorio (`tests/`).

## 2. Foco único de trabajo

1. **Correcciones reales en toda la pila (UI + API + BD):**
   - Defectos funcionales, validaciones estrictas de formato y rango en cliente, servidor y base de datos, seguridad de sesiones y RBAC, concurrencia transaccional (`FOR UPDATE`, idempotencia, locks ordenados) y mensajes honestos en pantalla (sin promesas sin respaldo, diferenciando carga, error con reintento, vacío real y filtro sin coincidencias).
   - **Cumplimiento normativo peruano aplicable al minimarket:**
     - Símbolo monetario oficial **`S/`** sin punto (Ley N.° 30381 / BCRP).
     - Distinción estricta entre **comprobante interno sin validez tributaria** y **regla fiscal SUNAT**: un CPE exige XML UBL 2.1, firma digital, envío a OSE/SUNAT y CDR; el **Art. 8, numeral 3.10 del Reglamento de Comprobantes de Pago (R.S. N.° 007-99/SUNAT)** exige consignar apellidos y nombres, tipo y número de documento de identidad del adquirente en boletas cuando el comprador lo solicita o cuando el importe total supera **`S/ 700.00`**.
     - Reglas de **RUC `10` / `20`** y regímenes tributarios (NRUS sin emisión de facturas).
     - Protección de datos personales (**Ley N.° 29733**): sin fuga de PII en respuestas API por rol ni en logs del servidor.
     - Zona horaria oficial **`America/Lima` (`UTC-5`)** para cortes de día (`[>= inicio, < finExclusivo)`), fechas de vencimiento y código QR.
2. **Verificación real antes de declarar resuelto un cambio:**
   - Todo arreglo se verifica contra **backend real + PostgreSQL desechable + frontend** cubriendo casos felices y casos hostiles (concurrencia, entradas inválidas, permisos cruzados, errores temporales).
   - Cada corrección verificada se sella en `docs/PLANIFICACION_VIVA.md` registrando: **rol, pasos frente al profesor, resultado esperado, resultado observado en ejecución y prueba vinculada al SHA**.
   - Separar siempre: **leído en código**, **observado en ejecución** y **pendiente de aprobación comercial**. Nunca declarar éxito por cantidad de documentos, cobertura de líneas o por suites omitidas; documentar siempre fallos, bloqueos o pruebas parciales.
3. **Respeto a decisiones comerciales pendientes (`DEC-*`):**
   - Los arreglos técnicos puros (integridad, locks, centavos, SQL, seguridad base) se implementan de inmediato.
   - Toda política comercial, tributaria o de permisos con alternativas válidas de negocio permanece sin modificar hasta aprobación explícita del propietario en la tabla de decisiones de `docs/PLANIFICACION_VIVA.md`.
4. **Mantenimiento de `docs/PLANIFICACION_VIVA.md`:**
   - Mantenerlo en español, conciso y defendible en vivo frente al docente.
   - Conservar los códigos oficiales de `docs/Planificacion_Minimarket_Por_Modulos.xlsx` (por ejemplo, `HU-VEN-03` = cobro en efectivo en Excel y en `tests/historias/HU-VEN-03.test.mjs`) y explicitar cualquier equivalencia con IDs de la documentación histórica.
   - Excluir sprints, backlog Scrum, puntos de historia, estimaciones de horas y costos.

## 3. Higiene, seguridad y disciplina de cambios

- **Cero secretos ni datos personales reales:** nunca abrir ni imprimir valores de `.env`, archivos locales de contraseñas o credenciales, ni copiar PII real a código, ejemplos, logs, reportes o pruebas. Enumerar únicamente nombres de variables leídas en código.
- **Entorno aislado y sintético:** usar exclusivamente datos sintéticos, servicios externos simulados y PostgreSQL desechable bajo control local (`scripts/db/guard.js`). Nunca probar contra bases compartidas ni contra el dominio publicado del proyecto original.
- **Diffs pequeños y verificables:** cada cambio técnico debe ser acotado, reversible (`git revert` + migración `.down.sql` cuando toque esquema) y verificado antes de integrarse. Cualquier cambio remoto o publicación requiere autorización explícita del propietario.
