# Registro de Decisiones de Negocio, Producto y Arquitectura (`DEC-*`) — Fase 02

> **Repositorio:** `BeennSn/minimarket` · **Rama de revisión:** `codex/fase-02-revision`  
> **SHA de código estudiado (`main`):** `d9a0153786dec603f433ae0b0ced213d9f472ecb`  
> **SHA de línea base Fase 01 (`fase-01`):** `120bc270b77333d8702fcfd493f48e769217429f`  
> **Fuentes consolidadas:** línea base Fase 01 (`docs/ingenieria-inversa/actual/`) y los 4 informes de auditoría independiente de Fase 02 (`docs/revision/areas/stock-abastecimiento.md`, `acceso-seguridad-infra.md`, `ventas-caja.md`, `reportes-dashboard-mensajes.md`).

---

## 1. Reglas de gobierno y lectura de este documento

1. **Separación estricta entre lectura técnica y decisión humana:** conforme a `AGENTS.md` y `docs/Prompts/02-revision-negocio-y-plan.md`, las perspectivas de negocio y equipo técnico aplicadas durante la Fase 02 son **revisiones simuladas por IA**; ninguna simulación firma acuerdos comerciales, tributarios ni operativos.
2. **Regla de estados de decisión:**
   - **`aceptada`** *(solo **2** decisiones)*: reservado exclusivamente a **`DEC-MAP-01`** (erratas puramente documentales de la línea base Fase 01 demostradas por lectura directa del código real, sin modificar código ni `docs/ingenieria-inversa/actual/`) y **`DEC-QA-03`** (corrección ortográfica de los participios «desactivardo/reactivardo» → «desactivado/reactivado» en 3 pantallas, instruida explícitamente en `docs/Prompts/revision-qa-mensajes-y-excepciones.md` sin política comercial abierta y seleccionada como primer cambio demostrable **`CHG-01`**).
   - **`propuesta`** *(**7** decisiones)*: decisiones predominantemente técnicas, de integridad de datos, auditoría o estándar de excepciones cuya solución técnica recomendada es unívoca, pero cuya incorporación requiere priorización/visto bueno del equipo docente o técnico (y en subpuntos normativos puntuales, confirmación del propietario).
   - **`pendiente`** *(**23** decisiones)*: toda decisión con impacto comercial, tributario, contable, de permisos por puesto o de política operativa con alternativas válidas de negocio. Ninguna prueba UAT que dependa de una opción comercial pendiente es exigible hasta que el responsable humano apruebe la decisión.
3. **Conciliación exacta del catálogo (`32` decisiones canónicas):** este documento integra **las 6 decisiones heredadas de Fase 01** (`DEC-AUT-01`, `DEC-CAJ-01`, `DEC-DOC-01`, `DEC-INV-01`, `DEC-REP-01`, `DEC-VEN-01`) más **las 26 decisiones nuevas de Fase 02** enumeradas en la convención del proyecto, cubriendo íntegramente los **66 hallazgos canónicos `H-*`** (`31` Fase 01 + `35` Fase 02) y las **34 erratas únicas `MAP-*`** sin omitir ningún identificador.
4. **Nivel de evidencia:** salvo donde se indica expresamente `observado en ejecución` (experimentos aislados `CP-EVI-01..07` de Fase 01 y expresiones puras reproducidas en Node.js en Fase 02), toda evidencia de comportamiento de la aplicación proviene de `leído en código` en `d9a0153786dec603f433ae0b0ced213d9f472ecb`, respetando la prohibición de arrancar el servidor o conectar a bases de datos en Fases 01–02.

---

## 2. Índice maestro de las 32 decisiones canónicas (`DEC-*`)

| ID | Origen | Área | Hallazgos (`H-*` / `MAP-*`) | Tipo | Estado | Responsable | ¿Bloquea apertura comercial? |
|---|---|---|---|---|---|---|---|
| [`DEC-MAP-01`](#dec-map-01) | Fase 02 | Documentación | `MAP-*` (34 erratas únicas) | Documental | **`aceptada`** | Equipo de revisión / QA | No (saneamiento documental) |
| [`DEC-QA-03`](#dec-qa-03) | Fase 02 | QA / Mensajes | `H-QA-03` (`CHG-01`) | QA ortográfico | **`aceptada`** | Equipo técnico / QA | No (calidad base demostrable) |
| [`DEC-CAJ-01`](#dec-caj-01) | Fase 01 | Caja | `H-CAJ-01` | Comercial-Operativa | **`pendiente`** | Propietario / Administración | Sí (contradice apertura con S/ 100) |
| [`DEC-CAJ-02`](#dec-caj-02) | Fase 02 | Caja / POS | `H-CAJ-02`, `H-CAJ-21` | UX / Recuperación | **`pendiente`** | Propietario / Administración + Equipo técnico | Sí (falso bloqueo en hora punta) |
| [`DEC-CAJ-03`](#dec-caj-03) | Fase 02 | Caja | `H-CAJ-03`, `H-CAJ-04`, `H-CAJ-05`, `H-CAJ-20`, `H-CAJ-22` | Comercial-Control interno | **`pendiente`** | Propietario / Administración | Sí (`H-CAJ-20` y `H-CAJ-04` críticos) |
| [`DEC-VEN-01`](#dec-ven-01) | Fase 01 | Ventas / Pagos | `H-VEN-02`, `H-VEN-05`, `H-VEN-22` | Comercial-Financiera | **`pendiente`** | Propietario / Contador | Sí (riesgo de fraude y conciliación) |
| [`DEC-VEN-02`](#dec-ven-02) | Fase 02 | Ventas / POS | `H-VEN-01`, `H-VEN-06`, `H-VEN-20`, `H-VEN-23`, `H-VEN-24` | Técnica + Tributaria | **`propuesta`** | Administración + Equipo técnico *(Propietario/Contador en umbral S/ 700)* | Sí (`H-VEN-01`, `H-VEN-20` críticos) |
| [`DEC-VEN-03`](#dec-ven-03) | Fase 02 | Ventas / Anulación | `H-VEN-22` | Comercial-Contable | **`pendiente`** | Propietario / Contador + Administración | Sí (descuadre de gaveta y re-emisión) |
| [`DEC-DOC-01`](#dec-doc-01) | Fase 01 | Comprobantes | `H-VEN-03`, `H-VEN-04`, `H-CFG-01` | Tributaria-Legal | **`pendiente`** | Propietario / Contador | **Sí (riesgo legal SUNAT crítico)** |
| [`DEC-MSG-01`](#dec-msg-01) | Fase 02 | Transversal QA | `H-MSG-20`, `H-VEN-03`, `H-VEN-24`, `PROM-01..18` | Legal-Operativa-UX | **`pendiente`** | Propietario / Gerente + Legal/Contable | Sí (promesas falsas y Ley N.° 30381) |
| [`DEC-INV-01`](#dec-inv-01) | Fase 01 | Inventario / Lotes | `H-INV-01` | Comercial-Sanitaria | **`pendiente`** | Propietario + Responsable de almacén | Sí (mercadería vencida el mismo día) |
| [`DEC-INV-20`](#dec-inv-20) | Fase 02 | Inventario | `H-INV-04`, `H-INV-21` | Comercial-Operativa | **`pendiente`** | Propietario / Gerente | Sí (control de entradas y concurrencia) |
| [`DEC-INV-21`](#dec-inv-21) | Fase 02 | Inventario / Costos | `H-REP-02` | Comercial-Contable | **`pendiente`** | Propietario / Gerencia | Sí (si se ofrece reporte de margen) |
| [`DEC-INV-22`](#dec-inv-22) | Fase 02 | Inventario / Lotes | `H-INV-23` | Técnica-Operativa | **`propuesta`** | Responsable de almacén + Arquitectura | No (mejora trazabilidad de fabricante) |
| [`DEC-SOL-20`](#dec-sol-20) | Fase 02 | Solicitudes | `H-SOL-01`, `H-SOL-20`, `H-INV-04` | Comercial-Operativa | **`pendiente`** | Propietario / Gerencia | Sí (desalineación UI/API y concurrencia) |
| [`DEC-PRO-20`](#dec-pro-20) | Fase 02 | Productos | `H-PRO-20`, `H-INV-02`, `H-VEN-06`, `H-DAS-01`, `H-DAS-22` | Comercial-Operativa | **`pendiente`** | Propietario / Gerencia / Almacén | Sí (baja por daño rota y stock vencido) |
| [`DEC-PRV-20`](#dec-prv-20) | Fase 02 | Proveedores | `H-PRV-20` | Comercial-Tributaria | **`pendiente`** | Propietario / Contador | Sí (proveedores RUC 10 y carrera RUC) |
| [`DEC-CAT-20`](#dec-cat-20) | Fase 02 | Catálogo / Almacén | `H-CAT-20`, `H-PRO-01`, `H-INV-02`, `H-INV-03`, `H-INV-04`, `H-INV-20`, `H-INV-21`, `H-INV-22`, `H-PRO-20`, `H-REP-04` | Técnica (integridad) | **`propuesta`** | Equipo técnico / QA + Docente | Sí (`H-INV-20`, `H-INV-03`, `H-PRO-01`) |
| [`DEC-AUT-01`](#dec-aut-01) | Fase 01 | Acceso / Sesiones | `H-AUT-01`, `H-AUT-20`, `H-AUT-21`, `H-AUT-23`, `H-USU-01` | Seguridad-Operativa | **`pendiente`** | Propietario / Docente + Seguridad | **Sí (`H-AUT-01`, `H-AUT-20` críticos)** |
| [`DEC-AUT-02`](#dec-aut-02) | Fase 02 | Recuperación / Auth | `H-AUT-02`, `H-AUT-22` | Seguridad-Operativa | **`pendiente`** | Propietario / Docente + Seguridad | Sí (DoS de bloqueo, NAT y SMTP) |
| [`DEC-USU-01`](#dec-usu-01) | Fase 02 | Usuarios / Roles | `H-USU-20`, `H-USU-21`, `H-USU-22` | Seguridad-Gobierno | **`pendiente`** | Propietario / Docente | **Sí (`H-USU-20` claves hardcodeadas)** |
| [`DEC-CLI-01`](#dec-cli-01) | Fase 02 | Clientes / Datos | `H-CLI-01`, `H-QA-02` | Comercial-Legal (Ley 29733) | **`pendiente`** | Propietario / Gerencia | Sí (fuga PII en API y ruta huérfana) |
| [`DEC-CFG-01`](#dec-cfg-01) | Fase 02 | Configuración | `H-CFG-01`, `H-VEN-04` | Tributaria-Operativa | **`pendiente`** | Propietario / Contador | Sí (fallback `EMPRESA DE PRUEBA` y RUC 10) |
| [`DEC-LOG-01`](#dec-log-01) | Fase 02 | Auditoría / Logs | `H-LOG-20`, `H-REP-04` | Técnica-Auditoría | **`propuesta`** | Propietario / Administrador + Equipo técnico | Sí para auditoría comercial |
| [`DEC-TEC-01`](#dec-tec-01) | Fase 02 | Infraestructura / DevOps | `H-TEC-01`, `H-TEC-20`, `H-TEC-21`, `H-AUT-21`, `H-USU-20` | Técnica-Arquitectura | **`propuesta`** | Equipo técnico / Docente *(Propietario aprueba destino prod)* | **Sí (`sync({alter:true})`, SPA 404, backups)** |
| [`DEC-REP-01`](#dec-rep-01) | Fase 01 | Reportes / Margen | `H-REP-01`, `H-REP-02`, `H-REP-21` | Comercial-Contable | **`pendiente`** | Propietario / Gerente / Contador | Sí (`H-REP-01` multiplica montos) |
| [`DEC-REP-02`](#dec-rep-02) | Fase 02 | Reportes / Conciliación | `H-REP-04`, `H-REP-22`, `H-VEN-21` | Comercial-Contable | **`pendiente`** | Propietario / Gerente / Contador | Sí (descuadre ventas vs caja) |
| [`DEC-REP-03`](#dec-rep-03) | Fase 02 | Reportes / Exportación | `H-REP-03`, `H-REP-20`, `H-REP-23` | Comercial-Operativa | **`pendiente`** | Propietario / Contador + Arquitectura | Sí (PDF desincronizado y fallo silenciado) |
| [`DEC-DAS-01`](#dec-das-01) | Fase 02 | Dashboard / Navegación | `H-DAS-01`, `H-DAS-20`, `H-DAS-21`, `H-DAS-23` | Operativa-Permisos | **`pendiente`** | Propietario / Gerente + Seguridad | Sí (enlaces rotos para Gerente/Almacenero) |
| [`DEC-DAS-02`](#dec-das-02) | Fase 02 | Dashboard / Reportes | `H-DAS-22`, `H-REP-20` | Comercial-Operativa | **`pendiente`** | Propietario / Gerente | Sí (ceguera ante stock vencido) |
| [`DEC-QA-01`](#dec-qa-01) | Fase 02 | QA / Código de barras | `H-QA-01` | Técnica-UX | **`propuesta`** | Equipo técnico / QA | No (mejora confiabilidad de alta) |
| [`DEC-QA-02`](#dec-qa-02) | Fase 02 | QA / Estados de pantalla | `H-QA-02`, `H-CAJ-21`, `H-REP-03`, `H-INV-23`, `H-SOL-20`, `H-PRV-20`, `H-PRO-20`, `H-CAT-20`, `H-USU-21`, `H-LOG-20`, `H-CAJ-05` | Técnica-UX transversal | **`propuesta`** | Equipo técnico / QA + Docente | Sí (falsos «0 registros» y «Todo en orden») |

> **Conteo verificado:** `32` decisiones totales = **`2` `aceptada`** (`DEC-MAP-01`, `DEC-QA-03`) + **`7` `propuesta`** (`DEC-VEN-02`, `DEC-INV-22`, `DEC-CAT-20`, `DEC-LOG-01`, `DEC-TEC-01`, `DEC-QA-01`, `DEC-QA-02`) + **`23` `pendiente`**.

---

## 3. Caso modelo obligatorio de decisión pendiente: `DEC-CAJ-02`

> [!IMPORTANT]
> **Ejemplo explícito requerido por `docs/Prompts/02-revision-negocio-y-plan.md`:** qué debe ver el vendedor ante un **error temporal al consultar `/api/caja/activo` cuando sí tiene turno abierto**, cómo continúa y reintenta sin duplicar la venta, y cómo se separa la exigibilidad de las pruebas.

- **Problema real leído en código (`d9a01537...`):**
  - En `/ventas` (`client/src/modules/ventas/VentasPage.jsx:231-240, 429, 898-908`), `cargarTurno` ejecuta `setTurnoActivo(null)` en el bloque `catch`, confundiendo un error temporal de red/HTTP 500/503 con un HTTP 200 sin turno (`H-CAJ-02`). El POS miente al cajero diciendo *"No puedes realizar ventas porque no tienes un turno de caja abierto"* con botón `"Ir a Mi Caja"` y sin botón de reintento; además, mientras `turnoActivo === undefined` (carga inicial lenta), `sinTurno` evalúa `false` (`L429`) abriendo una ventana donde el botón de cobro no refleja el estado real.
  - En `/caja` (`client/src/modules/caja/CajaPage.jsx:66-75, 139-160`), si `GET /api/caja/activo` falla, `turno` permanece `undefined` y la vista muestra simultáneamente el banner rojo `"No se pudo cargar el turno activo."` **y** el panel vacío *"No tienes un turno abierto"* con el botón *"Abrir turno"* (`H-CAJ-21`).
- **Conducta objetivo propuesta (`DEC-CAJ-02`):**
  1. **Conservar intacta la regla de servidor (`conservar`):** `POST /api/ventas` (`server/controllers/venta.controller.js:74-79, 179-186`) sigue exigiendo turno abierto del usuario en BD con bloqueo `FOR UPDATE` y rechazando con `400 MSG_SIN_TURNO` si no existe turno abierto. El backend **nunca** se relaja.
  2. **Máquina explícita de 4 estados en `/ventas` y `/caja`:** `{ estado: 'cargando' | 'error_consulta' | 'sin_turno' | 'abierto', turno, mensajeError }`:
     - `cargando`: muestra indicador *"Verificando turno de caja..."* y deshabilita cobro hasta recibir respuesta.
     - `error_consulta` (fallo de red / 5xx / timeout): **jamás** afirma *"no tienes turno abierto"* ni muestra *"Abrir turno"*. En `/ventas`, permite seguir escaneando/armando el carrito para no detener la fila de clientes, muestra aviso ámbar honesto (*"No pudimos verificar tu turno de caja por un problema temporal de conexión. Tu carrito se conserva; pulsa Reintentar verificación antes de cobrar."*) y botón **"Reintentar verificación"** (`GET /api/caja/activo`), manteniendo deshabilitado el cobro hasta confirmar `abierto`.
     - `sin_turno` (solo ante HTTP 200 con `turno === null`): muestra el aviso real *"No tienes un turno de caja abierto"* y enlace `"Ir a Mi Caja"`.
     - `abierto`: habilita cobro normalmente y, ante un envío de cobro con respuesta perdida, se protege contra duplicación mediante `Idempotency-Key` (`DEC-VEN-02`) y guardia `enviandoVentaRef`.
- **Separación obligatoria de exigibilidad en pruebas (criterio QA):**
  - **`PI-VEN-02` y `UAT-VEN-01` (venta sin turno real en API + PostgreSQL y POS):** son **independientes de `DEC-CAJ-02`** y exigibles desde ya, porque protegen la regla de negocio existente del backend (`400 MSG_SIN_TURNO`, cero mutaciones de stock, caja ni correlativo).
  - **`PU-VEN-05` y `UAT-CAJ-01` (máquina de 4 estados, nuevo mensaje de error temporal y reintento en `/ventas` y `/caja`):** solo son exigibles como criterio de aceptación **una vez resuelta y aprobada `DEC-CAJ-02`** por Administración/Propietario (mientras permanezca `pendiente`, solo caracterizan el defecto actual `H-CAJ-02`/`H-CAJ-21`).

---

## 4. Fichas detalladas de las 32 decisiones (`DEC-*`)

### Grupo A — Decisiones aceptadas sin política comercial abierta (`2`)

<a id="dec-map-01"></a>
#### `DEC-MAP-01` · Corrección documental de las 34 erratas del mapa Fase 01 (`MAP-*`)
- **Estado:** **`aceptada`** · **Responsable:** Equipo de revisión / QA · **Origen:** Fase 02 (auditoría de fidelidad contra código fuente)
- **Hallazgos y artefactos afectados:** `MAP-INV-20..21`, `MAP-SOL-20..21`, `MAP-PRV-20`, `MAP-PRO-20..21` *(absorbe alias `MAP-VEN-01`)*, `MAP-CAT-20`, `MAP-CAJ-01..03`, `MAP-VEN-02..04`, `MAP-AUT-01..04`, `MAP-USU-01..02`, `MAP-CFG-01`, `MAP-SIS-01`, `MAP-DAS-01..03`, `MAP-REP-01..03`, `MAP-MSG-01..03`, `MAP-GLO-01..03` (34 erratas únicas). Afecta documentación Fase 01 (`flujos.md`, `reglas.md`, `criterios-y-casos.md`, `matriz.md`, `diccionario-de-campos.md`, `catalogo-interfaz.md`, `mensajes.md`, `pantallas/*.md`).
- **Estado actual:** La línea base congelada (`120bc270...`) contiene 34 inexactitudes comprobables frente al código (`d9a01537...`), incluyendo atribuciones erróneas de causa raíz (`buscarPorCodigo` sí enriquece `stock_vigente` en `producto.controller.js:114`), rutas inventadas en Dashboard (`FL-DAS-01`), 164 falsos positivos no visibles en `mensajes-compartidos.md`, y omisiones de garantía `<u>` en textos tributarios. *(Evidencia: `leído en código`.)*
- **Versión propuesta:** Registrar formalmente las 34 correcciones en `docs/revision/fe-de-erratas-mapa.md` y utilizar el mapa corregido como fuente oficial en todos los entregables de Fase 02 (`objetivo.md`, `dictamen.md`, `pruebas-unitarias.md`, `pruebas-de-usuario.md`, `trazabilidad-objetivo.md`), preservando intacta la carpeta congelada `docs/ingenieria-inversa/actual/`.
- **Motivo:** Evitar diseñar pruebas contra rutas inexistentes o diagnosticar defectos en el archivo equivocado (`H-VEN-06`, `FL-DAS-01`, `FL-REP-03`, `FL-CAJ-03`).
- **Consecuencia en otros módulos:** Ninguna modificación de código ni impacto comercial; depura los catálogos `CP-MSG-*` y corrige los oráculos de prueba de Fases 02–04.
- **Opciones concretas y efectos:** Única opción aceptada: publicar fe de erratas en `docs/revision/fe-de-erratas-mapa.md` manteniendo inmutable la línea base de Fase 01.
- **Pregunta al comercio/docente:** No requiere decisión comercial abierta; es una rectificación factual respaldada línea por línea en el SHA `d9a0153786dec603f433ae0b0ced213d9f472ecb`.
- **Fuente y evidencia:** `d9a01537...` vs `120bc270...`, verificado en los 4 informes de área (`docs/revision/areas/*.md`) y consolidado en `docs/revision/fe-de-erratas-mapa.md`.

<a id="dec-qa-03"></a>
#### `DEC-QA-03` · Corrección ortográfica «desactivardo/reactivardo» en 3 pantallas (`CHG-01`)
- **Estado:** **`aceptada`** · **Responsable:** Equipo técnico / QA · **Origen:** Fase 01 (`H-QA-03`, `CP-EVI-05`) y `docs/Prompts/revision-qa-mensajes-y-excepciones.md`
- **Hallazgos y artefactos afectados:** `H-QA-03` · `FL-PRO-02`, `FL-PRV-02`, `FL-USU-03` · `CA-PRO-02`, `CA-PRV-02`, `CA-USU-03`, `CA-MSG-04`, `CA-MSG-06`, `CA-MSG-08`.
- **Estado actual:** Al desactivar o reactivar un registro, las plantillas `` `${accion}do` `` sobre infinitivos en `-ar` emiten `"Producto desactivardo/reactivardo correctamente"`, `"Proveedor desactivardo/reactivardo correctamente"` y `"Usuario desactivardo/reactivardo correctamente"`. *(Evidencia: `observado en ejecución` en plantilla en Fase 01 `CP-EVI-05` + `leído en código` en `d9a01537...`: `client/src/modules/productos/ProductosPage.jsx:831`, `client/src/modules/proveedores/ProveedoresPage.jsx:403`, `client/src/modules/usuarios/UsuariosPage.jsx:228`.)*
- **Versión propuesta:** Reemplazar por los participios gramaticalmente correctos (`"desactivado"` / `"reactivado"`) en las 3 pantallas (preferentemente mediante helper compartido de mensaje de estado) y asegurar que el aviso de éxito solo aparezca tras respuesta HTTP 200 (nunca tras cancelar ni tras error 403/500). Designado como **primer cambio elegible demostrable (`CHG-01`)** para validar el ciclo completo de CI/CD + `PU` + `UAT` en Fase 04.
- **Motivo:** Error ortográfico objetivo sin disyuntiva de negocio; su corrección es acotada, verificable con datos sintéticos y expresamente contemplada en `revision-qa-mensajes-y-excepciones.md`.
- **Consecuencia en otros módulos:** Solo afecta mensajes de confirmación en Productos, Proveedores y Usuarios; cero impacto en BD, contratos API o reglas comerciales.
- **Opciones concretas y efectos:** Única opción aceptada: corregir los 3 literales a «desactivado/reactivado» con pruebas `PU-MSG-01` y `UAT-QA-03` (los 3 módulos: positivo, cancelación, rechazo 403/500 y recarga).
- **Pregunta al comercio/docente:** No requiere decisión comercial abierta; criterio ortográfico y de calidad instruido en los documentos rectores del proyecto.
- **Fuente y evidencia:** `d9a01537...` (`ProductosPage.jsx:827-834`, `ProveedoresPage.jsx:399-406`, `UsuariosPage.jsx:224-228`), `docs/ingenieria-inversa/actual/ejecuciones.md` (`CP-EVI-05`) y `docs/Prompts/revision-qa-mensajes-y-excepciones.md`.

---

### Grupo B — Caja, Ventas, Pagos Digitales y Comprobantes (`8`)

<a id="dec-caj-01"></a>
#### `DEC-CAJ-01` · Monto mínimo de apertura de turno de caja (`S/ 500` actual vs `S/ 100` del guion)
- **Estado:** **`pendiente`** · **Responsable:** Propietario / Administración · **Origen:** Fase 01 (`hallazgos.md:294`) ampliada en Fase 02
- **Hallazgos y artefactos afectados:** `H-CAJ-01` · `FL-CAJ-01` · `RN-CAJ-01` · `CA-CAJ-01`.
- **Estado actual:** Tanto el servidor (`server/controllers/caja.controller.js:33-34`) como el cliente (`client/src/modules/caja/CajaPage.jsx:84-86`) bloquean la apertura con menos de `S/ 500.00`, rechazando con `400` el escenario del empresario (`S/ 100.00` en `docs/Prompts/guion-aceptacion-minimarket.md`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Leer el mínimo de apertura desde una única fuente de verdad en `Configuracion` (valor por defecto `S/ 100.00`, rango configurable `>= 0.00`), validado en API y comunicado dinámicamente en `/caja`.
- **Motivo:** En minimarkets peruanos el fondo de sencillo varía por turno/caja (`S/ 50`–`S/ 300`); un mínimo rígido de `S/ 500` induce a inflar el monto inicial con dinero inexistente, falseando el arqueo de caja.
- **Consecuencia en otros módulos:** Impacta `Configuracion` (`FL-CFG-01`, nueva columna mediante migración), `Mi Caja` (`FL-CAJ-01`), `Ventas` (efectivo inicial disponible para vuelto en `FL-VEN-02`) y el recorrido enlazado `E2E-COM-01` (`S/ 100` apertura + venta `S/ 7` = `S/ 107`).
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Mínimo configurable en `Configuracion` (defecto `S/ 100.00`, mínimo permitido `0.00`), aplicado en servidor y mostrado en UI. Efecto: soporta el guion del empresario y distintas realidades de tienda.
  - **Opción B:** Fijar mínimo en `S/ 0.00` con advertencia informativa no bloqueante si el fondo es `< S/ 100.00`. Efecto: máxima flexibilidad, pero permite abrir sin sencillo y chocar rápido con falta de vuelto.
  - **Opción C:** Conservar `S/ 500.00` fijo. Efecto: obliga a modificar el guion de aceptación del empresario y rechaza cajas con fondo menor.
- **Pregunta al comercio/docente:** ¿El monto mínimo para abrir un turno de caja debe ser configurable en Datos del Negocio (por defecto `S/ 100.00`), fijo en `S/ 0.00`, o mantenerse en `S/ 500.00`?
- **Fuente y evidencia:** `d9a01537...` (`caja.controller.js:32-34`, `CajaPage.jsx:84-86, 270`); `docs/Prompts/guion-aceptacion-minimarket.md` (§1).

<a id="dec-caj-02"></a>
#### `DEC-CAJ-02` · Manejo UX ante fallo temporal de `GET /api/caja/activo` con turno abierto
- **Estado:** **`pendiente`** · **Responsable:** Propietario / Administración + Equipo técnico · **Origen:** Fase 02 (`docs/Prompts/02-revision-negocio-y-plan.md` caso explícito)
- **Hallazgos y artefactos afectados:** `H-CAJ-02`, `H-CAJ-21`, `MAP-CAJ-03` · `FL-CAJ-02`, `FL-VEN-01`, `FL-VEN-02` · `RN-CAJ-02` · `CA-CAJ-02`, `CA-MSG-09`, `CA-MSG-11`.
- **Estado actual:** Ante error temporal en `GET /api/caja/activo`, `/ventas` fija `turnoActivo = null` (`VentasPage.jsx:231-240`) mostrando *"No puedes realizar ventas porque no tienes un turno de caja abierto"* sin botón de reintento, y `/caja` muestra a la vez el error de carga y el panel *"No tienes un turno abierto"* + *"Abrir turno"* (`CajaPage.jsx:66-75, 139-160`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Máquina explícita de 4 estados (`cargando`, `error_consulta`, `sin_turno`, `abierto`) en `/ventas` y `/caja`: en `error_consulta` nunca afirmar ausencia de turno ni mostrar *"Abrir turno"*; en `/ventas` permitir armar el carrito conservando el borrador, ofrecer botón **"Reintentar verificación"** y mantener deshabilitado el cobro hasta confirmar `abierto`, preservando intacta la validación obligatoria de turno abierto en `POST /api/ventas`. *(Ver desarrollo completo en §3.)*
- **Motivo:** Evitar bloqueos falsos y redirecciones inútiles al cajero en hora punta cuando el servidor o la red sufren un microcorte, sin debilitar el control contable de caja.
- **Consecuencia en otros módulos:** Afecta `/ventas` (`VentasPage.jsx`), `/caja` (`CajaPage.jsx`) y la separación de pruebas (`PI-VEN-02` y `UAT-VEN-01` independientes vs `PU-VEN-05` y `UAT-CAJ-01` condicionadas a esta decisión).
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** 4 estados explícitos + permitir armar carrito + botón *"Reintentar verificación"* + bloquear cobro hasta confirmar `abierto` (protegido contra duplicación por `Idempotency-Key` en `DEC-VEN-02`). Efecto: cero mensajes falsos, cero pérdida de carrito, máxima seguridad en cobro.
  - **Opción B:** Permitir enviar `POST /api/ventas` en modo optimista durante `error_consulta` dejando que el backend valide el turno. Efecto: menor fricción si la red volvió justo al cobrar, pero confuso si realmente no había turno o si el timeout duplica intentos.
- **Pregunta al comercio/docente:** Ante un fallo temporal al consultar el turno de caja, ¿se aprueba permitir armar el carrito con aviso de conexión y botón *"Reintentar verificación"* bloqueando el cobro hasta confirmar el turno (Opción A), o permitir intento optimista contra la API (Opción B)?
- **Fuente y evidencia:** `d9a01537...` (`VentasPage.jsx:231-240, 429, 898-908`, `CajaPage.jsx:66-75, 139-160`, `venta.controller.js:74-79, 179-186`); `docs/Prompts/02-revision-negocio-y-plan.md`.

<a id="dec-caj-03"></a>
#### `DEC-CAJ-03` · Movimientos manuales de caja en UI, tope de egresos y segregación de cierre/aprobación
- **Estado:** **`pendiente`** · **Responsable:** Propietario / Administración · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-CAJ-03`, `H-CAJ-04`, `H-CAJ-05`, `H-CAJ-20`, `H-CAJ-22` · `FL-CAJ-03`, `FL-CAJ-04`, `FL-CAJ-05` · `RN-CAJ-03..05` · `CA-CAJ-03..05`.
- **Estado actual:** POS y API indican *"Registra un ingreso en Caja antes de continuar"* (`venta.controller.js:226`, `VentasPage.jsx:583`), pero `/caja` carece de formulario para `POST /api/caja/movimientos` (`H-CAJ-03`); el endpoint solo graba `Efectivo` (`MAP-CAJ-01`), no valida que un `Egreso` no exceda el efectivo disponible y no bloquea `Turno` (`H-CAJ-22`). En control interno, un Administrador puede aprobar o forzar cierre de su propio turno (`caja.controller.js:146-194, 313-334`). Técnicamente, `cerrarForzado` usa `FOR UPDATE` sobre `LEFT OUTER JOIN` (`caja.controller.js:163-167`, error 500 en PostgreSQL `H-CAJ-20`), `cerrar` carece de transacción/lock (`H-CAJ-04`) y `HistorialCajaPage` silencia errores de detalle y aprobación (`H-CAJ-05`). *(Evidencia: `leído en código` en `d9a01537...`, más `observado en ejecución` aislada para `parseFloat("500abc")`.)*
- **Versión propuesta:** (1) Correcciones técnicas obligatorias sin conflicto comercial: reparar `H-CAJ-20` (desacoplar `lock: UPDATE` del `include`), `H-CAJ-04` (transacción + `FOR UPDATE` en `cerrar` y `anular`), `H-CAJ-05` (errores visibles y refresco de filtro) y validación numérica estricta + `order` efectivo (`H-CAJ-22`). (2) Decisión comercial sobre UI de movimientos manuales, tope de `Egreso <= efectivoDisponible` y prohibición de auto-aprobación/auto-cierre forzado.
- **Motivo:** Resolver una instrucción operativa imposible en mostrador (dar vuelto con billete grande) y cerrar vacíos críticos de control interno y concurrencia.
- **Consecuencia en otros módulos:** Afecta `/caja`, `/historial-caja`, `/ventas` (vuelto disponible) y reportes de arqueo.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Exponer en `/caja` el registro de **`Ingreso`** (sencillo en efectivo) para todo rol con turno abierto; restringir **`Egreso`** (retiro/gasto menor) exigiendo `monto <= efectivoDisponible` (o solo Administrador/SuperAdmin); prohibir que un usuario apruebe su propio turno (`usuario_id !== req.usuario.id`). Efecto: cumple la promesa del POS y refuerza control antifraude.
  - **Opción B:** Exponer `Ingreso` y `Egreso` (ambos en efectivo) para cualquier cajero con tope `egreso <= efectivoDisponible` y motivo obligatorio, manteniendo auto-aprobación solo si el negocio tiene un único administrador. Efecto: útil en tiendas con 1 solo responsable, menor segregación.
  - **Opción C:** Mantener `POST /api/caja/movimientos` sin UI y cambiar el mensaje del POS a un procedimiento fuera de sistema. Efecto: deja sin soporte en UI la recarga de sencillo durante el turno.
- **Pregunta al comercio/docente:** (1) ¿Debe habilitarse en `/caja` el registro de ingresos de sencillo y egresos menores (y para qué roles)? (2) ¿Se exige prohibir que un Administrador/Gerente apruebe su propio arqueo de turno?
- **Fuente y evidencia:** `d9a01537...` (`caja.controller.js:24, 110-194, 216-261, 313-334`, `CajaPage.jsx`, `HistorialCajaPage.jsx:168-192, 384-386`, `venta.controller.js:168, 226`).

<a id="dec-ven-01"></a>
#### `DEC-VEN-01` · Alcance de pagos Yape/Plin/IziPay y pantalla de verificación/conciliación
- **Estado:** **`pendiente`** · **Responsable:** Propietario / Contador · **Origen:** Fase 01 (`hallazgos.md:295`) ampliada en Fase 02
- **Hallazgos y artefactos afectados:** `H-VEN-02`, `H-VEN-05`, `H-VEN-22`, `MAP-GLO-02` · `FL-VEN-03`, `FL-VEN-06` · `RN-VEN-03`, `RN-VEN-06` · `CA-VEN-03`, `CA-VEN-06`.
- **Estado actual:** En `/ventas`, `"Pago Yape/Plin confirmado"` y `yape_verificado = true` son una autodeclaración manual de 6 dígitos sin integración con IziPay/Yape/bancos (`H-VEN-02`); además, editar el carrito tras confirmar no invalida `yapeVerificado` (`H-VEN-22`). En servidor, `PATCH /api/ventas/:id/verificar-yape` carece de UI, permite que un `Vendedor` verifique ventas ajenas y admite ventas `'Anulada'` (`H-VEN-05`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Invalidar inmediatamente la confirmación Yape al cambiar ítems/cantidades del carrito (`H-VEN-22`), corregir las guardas de `verificar-yape` (`H-VEN-05`), rotular honestamente la captura del cajero como *"Referencia Yape/IziPay declarada — pendiente de conciliación"* y definir si la verificación posterior se expone en `/ventas/historial` para supervisores o se retira el endpoint. Integración bancaria/IziPay automática declarada fuera de alcance de esta versión.
- **Motivo:** Eliminar la falsa garantía de dinero acreditado y evitar que un código de 6 dígitos quede atado a un monto alterado del carrito.
- **Consecuencia en otros módulos:** Afecta `/ventas`, `/ventas/historial`, `Reportes` (inclusión o separación de Yape no conciliado en `DEC-REP-02`) y `Historial Caja`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Mantener autodeclaración en POS con rótulo honesto (invalidada al cambiar carrito), habilitar botón de conciliación/verificación en `/ventas/historial` restringido a `Administrador`/`Gerente`/`SuperAdmin` (solo ventas `Completada`), y declarar integración real IziPay/Yape **fuera de alcance** de esta entrega.
  - **Opción B:** Retirar `PATCH /api/ventas/:id/verificar-yape` si el negocio concilia únicamente con el reporte externo de IziPay al cierre del día, manteniendo solo la referencia de 6 dígitos en POS con aviso claro de declaración manual.
- **Pregunta al comercio/docente:** En esta versión, ¿se mantendrá el registro manual de los 6 dígitos con rótulo honesto y botón de conciliación para Gerente/Administrador en Historial de Ventas (Opción A), o se retirará el endpoint de verificación posterior (Opción B)?
- **Fuente y evidencia:** `d9a01537...` (`VentasPage.jsx:374-402, 1092-1180`, `venta.controller.js:57-69, 231, 279-282, 417-447`, `venta.routes.js:27-31`).

<a id="dec-ven-02"></a>
#### `DEC-VEN-02` · Idempotencia en cobro, centavos exactos, validaciones POS y umbral SUNAT `> S/ 700`
- **Estado:** **`propuesta`** *(subpunto umbral `S/ 700` requiere confirmación del Propietario/Contador)* · **Responsable:** Administración + Equipo técnico (Propietario/Contador para umbral tributario) · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-VEN-01`, `H-VEN-06`, `H-VEN-20`, `H-VEN-23`, `H-VEN-24`, `MAP-PRO-20`, `MAP-VEN-02`, `MAP-VEN-03` · `FL-VEN-01`, `FL-VEN-02`, `FL-VEN-04`, `FL-VEN-06`, `FL-VEN-07` · `RN-VEN-01`, `RN-VEN-02`, `RN-VEN-04`.
- **Estado actual:** (1) `Venta.findByPk` se ejecuta después del `commit` (`venta.controller.js:318-322, 541-545`) y sin `Idempotency-Key`, causando riesgo de ventas duplicadas en efectivo ante HTTP 500 o red caída (`H-VEN-01`). (2) Aritmética IEEE-754 rechaza pagos exactos (`3 × 1.10 = 3.30`) mostrando `"Faltan S/. 0.00"` (`H-VEN-20`, `observado en ejecución` aislada). (3) Escáner en POS agrega stock `0` y convierte `0 || 99` en `99` (`H-VEN-06`, `observado en ejecución` aislada). (4) Pegar `"6,99"` se convierte en `"699"` (`H-VEN-24`, `observado en ejecución` aislada), `efectivoDisponible` no se refresca tras vender, `tipo_comprobante` fuera del enum dispara 500, no hay cancelación de carreras DNI/RUC, `MovimientoCaja.descripcion` puede exceder `VARCHAR(255)` en anulación, y no se exige DNI en Boleta `> S/ 700.00` (`H-VEN-23`). *(Evidencia: `observado en ejecución` aislada + `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** (a) Mover lectura dentro de la transacción y añadir `Idempotency-Key` (UUID por carrito) con índice único en `Venta`; (b) operar todos los importes en centavos enteros en cliente y servidor; (c) bloquear escáner con `stockVendible <= 0` y eliminar `0 || 99`; (d) normalizar coma decimal al pegar, refrescar `cargarTurno()` tras vender, validar enum estricto (400), cancelar carreras DNI/RUC, acotar descripción a 255 caracteres y añadir `useRef` en envíos críticos; (e) exigir DNI obligatorio en Boleta cuando `monto_total > S/ 700.00` conforme a R.S. N.° 007-99/SUNAT.
- **Motivo:** Eliminar pérdida/duplicación de cobros reales, rechazos absurdos en efectivo exacto y errores 500 prevenibles en mostrador.
- **Consecuencia en otros módulos:** Requiere columna `idempotency_key` en tabla `ventas` (migración), pruebas `PU-VEN-01`, `PU-VEN-02`, `PU-VEN-03`, `PI-VEN-03`, `PI-VEN-04`, `PI-VEN-06`, `UAT-VEN-02`, `UAT-VEN-05`, `UAT-QA-04`, `UAT-QA-05` y `UAT-QA-11`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Aplicar todo el paquete técnico de integridad + activar exigencia de DNI en Boleta `> S/ 700.00` en UI y API.
  - **Opción B:** Aplicar todo el paquete técnico de integridad y dejar el umbral `> S/ 700.00` solo como advertencia no bloqueante si el propietario resuelve en `DEC-DOC-01` operar únicamente con notas internas sin valor tributario.
- **Pregunta al comercio/docente:** ¿Se aprueba exigir DNI obligatorio para Boletas superiores a `S/ 700.00` en POS y API (Opción A), o dejarlo como aviso si los documentos son estrictamente internos (Opción B)?
- **Fuente y evidencia:** `d9a01537...` (`venta.controller.js:100-130, 151-211, 239-278, 318-322, 533-545`, `VentasPage.jsx:20-38, 272-279, 374-405, 434, 468-656, 1049-1052`).

<a id="dec-ven-03"></a>
#### `DEC-VEN-03` · Devolución de dinero al anular venta Yape y unicidad de `referencia_pago`
- **Estado:** **`pendiente`** · **Responsable:** Propietario / Contador + Administración · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-VEN-22` · `FL-VEN-03`, `FL-VEN-07` · `RN-VEN-03`, `RN-VEN-07` · `CA-VEN-03`, `CA-VEN-07`.
- **Estado actual:** (1) `Venta.referencia_pago` tiene restricción `UNIQUE` global (`server/models/Venta.js:113-117`), impidiendo re-facturar con la misma referencia tras anular una venta por error de ítem y exponiendo a colisión histórica entre años distintos sobre un código de 6 dígitos. (2) Al anular una venta pagada por Yape, `venta.controller.js:530-538` siempre inserta `MovimientoCaja('Anulacion', metodo: 'Yape')`, sin contemplar que en tienda física muchas devoluciones se entregan en efectivo de gaveta. *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Reemplazar el `UNIQUE` global por índice único parcial `WHERE estado = 'Completada'` (o compuesto por fecha Perú + `referencia_pago` en ventas `Completada`) y añadir en el modal de anulación de ventas Yape la selección explícita del método de devolución (`Extorno Yape/IziPay` vs `Devolución en Efectivo`, validando saldo disponible en caja si es efectivo).
- **Motivo:** Evitar descuadres reales de efectivo en el cierre de turno cuando el administrador devuelve monedas/billetes por una venta originalmente cobrada por Yape, y permitir corregir ventas mal digitadas sin trabar la referencia.
- **Consecuencia en otros módulos:** Impacta `Venta` (índice en migración), `MovimientoCaja`, `HistorialVentasPage`, `CajaPage` y `Reportes`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Índice único parcial `WHERE estado = 'Completada'` + selector explícito de método de devolución (`Efectivo` con control de saldo vs `Yape/IziPay`) al anular venta Yape.
  - **Opción B:** Mantener devolución únicamente por el mismo medio original (`Yape`) documentando la prohibición comercial de devolver efectivo por pagos Yape, y ajustar solo el índice único parcial para permitir re-emisión tras anulación.
- **Pregunta al comercio/docente:** Al anular una venta cobrada por Yape/Plin, ¿debe poder elegirse si el reembolso al cliente fue en efectivo de gaveta o por extorno digital, y debe permitirse reutilizar la referencia de 6 dígitos de una venta anulada?
- **Fuente y evidencia:** `d9a01537...` (`server/models/Venta.js:113-117`, `server/controllers/venta.controller.js:64-69, 530-538`).

<a id="dec-doc-01"></a>
#### `DEC-DOC-01` · Validez tributaria de comprobantes PDF (interno no tributario vs CPE SUNAT/OSE) e inmutabilidad
- **Estado:** **`pendiente`** · **Responsable:** Propietario / Empresario + Contador · **Origen:** Fase 01 (`hallazgos.md:299`) ampliada en Fase 02
- **Hallazgos y artefactos afectados:** `H-VEN-03`, `H-VEN-04`, `H-CFG-01`, `MAP-VEN-04` · `FL-VEN-05`, `FL-CFG-01` · `RN-VEN-05`, `RN-CFG-01` · `CA-VEN-05`, `CA-CFG-01`, `CA-MSG-00`.
- **Estado actual:** `client/src/utils/comprobante.js:111-179, 214, 300` genera un PDF local en el navegador con títulos `"FACTURA ELECTRÓNICA"` / `"BOLETA DE VENTA ELECTRÓNICA"`, un hash sintético no criptográfico y la leyenda *"Representación impresa del comprobante de pago electrónico. Consérvela para efectos tributarios"*, pese a tener **cero** XML UBL 2.1, firma digital, envío OSE/SUNAT ni CDR (`H-VEN-03`). Además, el código QR usa fecha UTC desfasada desde las 19:00 hora Perú (`comprobante.js:136`, **reproducido** en `CP-EVI-07` Fase 01) y reimprimir lee datos vivos de `Configuracion` y `Producto`, alterando comprobantes históricos (`H-VEN-04`, `H-CFG-01`). *(Evidencia: `observado en ejecución` para fecha QR en `CP-EVI-07` + `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** (1) Corregir de inmediato la fecha del QR a `America/Lima` (nivel de corrección `'Q'`) y guardar en `Venta`/`DetalleVenta` un snapshot inmutable de razón social, RUC, dirección, IGV aplicado y descripción del producto al momento de vender. (2) Declarar el documento generado por esta versión como **"COMPROBANTE INTERNO DE VENTA / NOTA DE VENTA — Sin validez tributaria SUNAT"** y dejar explícitamente **fuera de alcance** la integración con OSE/SEE-SUNAT (XML UBL 2.1, firma digital, CDR, Notas de Crédito y Comunicación de Baja) salvo proyecto posterior dedicado.
- **Motivo:** Entregar a clientes peruanos PDFs locales que se presentan como Facturas/Boletas Electrónicas válidas ante SUNAT constituye una contingencia tributaria y legal crítica.
- **Consecuencia en otros módulos:** Afecta `comprobante.js`, `Venta.js`, `DetalleVenta.js`, `ConfiguracionPage.jsx`, `VentasPage.jsx`, `HistorialVentasPage.jsx` y el dictamen de apertura comercial en `definition-of-done.md`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada para esta entrega)*:** Rotular honestamente como comprobante interno sin validez tributaria, corregir fecha Perú en QR y congelar snapshot inmutable en BD; emitir comprobantes fiscales aparte en Portal SOL / facturador autorizado. Efecto: elimina riesgo legal inmediato y hace viable la apertura con reglas transparentes.
  - **Opción B:** Contratar e integrar un PSE/OSE autorizado por SUNAT (XML UBL 2.1, certificado digital, envío real, CDR, Nota de Crédito en `FL-VEN-07` y Comunicación de Baja) en una fase posterior dedicada antes de ofrecer facturación electrónica. Efecto: bloquea la apertura comercial como facturador fiscal hasta completar la integración real.
- **Pregunta al comercio/docente:** ¿Esta versión del sistema emitirá únicamente comprobantes internos/notas de venta sin validez tributaria (Opción A), o la apertura comercial exige integrar previamente un proveedor OSE/SEE SUNAT real con CDR (Opción B)?
- **Fuente y evidencia:** `d9a01537...` (`client/src/utils/comprobante.js:53-60, 111-179, 195-300`, `server/models/Venta.js`, `server/models/DetalleVenta.js`); `docs/ingenieria-inversa/actual/ejecuciones.md` (`CP-EVI-07`).

<a id="dec-msg-01"></a>
#### `DEC-MSG-01` · Saneamiento transversal de promesas de garantía (`PROM-01..18`) y símbolo monetario oficial `S/`
- **Estado:** **`pendiente`** · **Responsable:** Propietario / Gerente + Legal/Contable · **Origen:** Fase 02 (`docs/Prompts/revision-qa-mensajes-y-excepciones.md`)
- **Hallazgos y artefactos afectados:** `H-MSG-20`, `H-VEN-03`, `H-VEN-24`, `PROM-01..18`, `MAP-MSG-03` · `CA-MSG-00..17`.
- **Estado actual:** La aplicación mezcla 3 símbolos monetarios incompatibles (`S./` inválido en `format.js:2` y `DashboardPage.jsx:613,621`; `S/.` derogado desde 2018 en 4 pantallas; `S/` oficial en otras 4), contiene typos visibles (`"Error al carrar..."` en `HistorialVentasPage.jsx:83,99`), frases confusas (`"Yape físico"` en `CajaPage.jsx:301` y `HistorialCajaPage.jsx:88`) y 18 familias de promesas de garantía sin respaldo (`PROM-01..18`: comprobante electrónico SUNAT, Yape confirmado, `"Todo el stock está en orden"`, `"Se incluirá en el PDF"`, `"Nombre oficial según SUNAT — no editable"`, `"tiempo real"`, etc.). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Unificar toda la interfaz y PDFs al símbolo oficial peruano **`S/`** (Ley N.° 30381 / BCRP), corregir typos (`"cargar"`) y expresiones ambiguas (`"Yape físico"` → `"Total Yape/IziPay según comprobantes del turno"`), y ejecutar el plan de saneamiento de textos y lógica para los 18 casos `PROM-*` detallado en `docs/revision/objetivo.md` (§2).
- **Motivo:** Cumplir `revision-qa-mensajes-y-excepciones.md` (*«todo texto visible debe tener un significado comprobable en su contexto»*) y la normativa monetaria oficial peruana.
- **Consecuencia en otros módulos:** Transversal a las 17 pantallas, `format.js`, `comprobante.js` y reportes PDF.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Aplicar el saneamiento completo: unificar `S/`, corregir typos/frases y sustituir todos los textos de garantía sin respaldo por redacción honesta alineada al estado real del sistema (y corregir la lógica donde corresponda).
  - **Opción B:** Mantener en entorno académico/demo únicamente una marca visible permanente `"ENTORNO DEMO — SIN VALIDEZ TRIBUTARIA"` en comprobantes, aplicando de igual modo `S/` oficial y corrección de typos y mensajes operativos engañosos.
- **Pregunta al comercio/docente:** ¿Se aprueba el saneamiento completo de las 18 promesas de garantía y la unificación al símbolo oficial `S/` (Opción A), o se mantendrá un rótulo de entorno demostrativo en comprobantes durante la evaluación académica (Opción B)?
- **Fuente y evidencia:** `d9a01537...` (`client/src/utils/format.js:2`, `DashboardPage.jsx:282, 613, 621`, `HistorialVentasPage.jsx:83, 99, 260`, `CajaPage.jsx:301`, `HistorialCajaPage.jsx:88`, `comprobante.js:214, 300`); Ley N.° 30381 (BCRP).

---

### Grupo C — Catálogo, Almacén, Lotes, Inventario y Solicitudes (`8`)

<a id="dec-inv-01"></a>
#### `DEC-INV-01` · Regla unificada para mercadería que vence **hoy** (hora Perú)
- **Estado:** **`pendiente`** · **Responsable:** Propietario + Responsable de almacén · **Origen:** Fase 01 (`hallazgos.md:296`) desglosada en Fase 02
- **Hallazgos y artefactos afectados:** `H-INV-01` · `FL-PRO-01`, `FL-INV-01`, `FL-INV-02`, `FL-SOL-03`, `FL-VEN-01`, `FL-VEN-02` · `RN-PRO-01`, `RN-INV-01`, `RN-INV-02`, `RN-SOL-03` · `CA-INV-01`, `CA-INV-02`, `CA-PRO-01`.
- **Estado actual:** Existe una contradicción de 3 vías para `fecha_vencimiento === hoyPeru()`: (1) `validarFechaVencimiento` (`inventario.controller.js:39-40`) **permite ingresar** lotes con fecha de hoy; (2) `obtenerStockVigente`, `consumirStockFIFO`, `registrarBaja` y `ModalLotes` los consideran **ya vencidos** (`<= hoy`, `producto.controller.js:56`, `inventario.service.js:71,79`, `ProductosPage.jsx:428`); (3) alertas de Productos (`producto.controller.js:417-420`, `ProductosPage.jsx:859-861`) los clasifican como **"Por vencer"**. *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Unificar una sola función de dominio en backend y frontend con zona `America/Lima` (`hoyPeru()`) que gobierne ingreso, venta FEFO, alertas y bajas sin contradicciones.
- **Motivo:** Hoy el almacén puede recibir un lote con fecha de hoy que nace inmediatamente bloqueado para la venta en POS mientras la pantalla de Productos lo etiqueta como por vencer.
- **Consecuencia en otros módulos:** Afecta `inventario.controller.js`, `inventario.service.js`, `producto.controller.js`, `ProductosPage.jsx`, `InventarioPage.jsx`, `SolicitudesPage.jsx` y `VentasPage.jsx`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada por inocuidad retail)*:** Considerar `fecha_vencimiento <= hoyPeru()` como **Vencido** en las 4 capas y exigir `fecha_vencimiento > hoyPeru()` (desde mañana) al registrar entradas/recepciones/sobrantes. Efecto: elimina ingresos invendibles; productos del día (panadería) usan `maneja_vencimiento = false` o fecha de mañana.
  - **Opción B:** Considerar `fecha_vencimiento < hoyPeru()` como Vencido (permitiendo vender hasta las 23:59:59 hora Perú del día de vencimiento) y mantener entrada desde hoy en las 4 capas. Efecto: cambia `obtenerStockVigente`, `consumirStockFIFO` y `Bajas`.
- **Pregunta al comercio/docente:** Un producto perecedero cuya fecha de vencimiento es **hoy** (hora Perú), ¿debe bloquearse tanto para ingreso como para venta (Opción A), o puede venderse hasta el final del día de hoy (Opción B)?
- **Fuente y evidencia:** `d9a01537...` (`inventario.controller.js:39-40, 224`, `producto.controller.js:56, 417-420`, `inventario.service.js:71, 79`, `ProductosPage.jsx:428, 859-861`, `InventarioPage.jsx:326`).

<a id="dec-inv-20"></a>
#### `DEC-INV-20` · Política de «primera carga única histórica» del Almacenero y desacople del selector
- **Estado:** **`pendiente`** · **Responsable:** Propietario / Gerente · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-INV-04`, `H-INV-21` · `FL-INV-01`, `FL-INV-04` · `RN-INV-01` · `CA-INV-01`.
- **Estado actual:** En `POST /api/inventario/entradas`, el `Almacenero` solo puede registrar entrada si `EntradaMercaderia.count({ where: { producto_id } }) === 0` (lectura sin lock previo `H-INV-04`, `inventario.controller.js:91-96`); si el producto tuvo 1 entrada hace meses y hoy tiene stock 0, queda bloqueado con `403`. Además, el selector UI `productosElegiblesEntrada` (`InventarioPage.jsx:312-318`) se calcula desde el historial `entradas` filtrado en pantalla, ofreciendo productos no elegibles cuando el usuario filtra fechas (`H-INV-21`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Independientemente de la opción comercial, desacoplar el selector UI del historial filtrado (`H-INV-21`) y proteger el chequeo dentro de la transacción bloqueando `Producto` con `FOR UPDATE` (`H-INV-04`). Definir con el propietario el alcance exacto del permiso del Almacenero.
- **Motivo:** Evitar que la regla de primera carga histórica paralice reposiciones cotidianas sin querer, o por el contrario, reforzarla de forma hermética si el negocio exige aprobación gerencial para toda reposición.
- **Consecuencia en otros módulos:** Afecta `InventarioPage.jsx`, `inventario.controller.js`, `SolicitudesPage.jsx` y `PI-INV-01` (`CP-INV-21`).
- **Opciones concretas y efectos:**
  - **Opción A *(conservar control estricto)*:** El Almacenero solo hace la primera carga histórica (con lock `FOR UPDATE` y selector independiente); toda reposición posterior pasa obligatoriamente por Solicitudes aprobadas o por el Administrador.
  - **Opción B *(flexibilizar operación)*:** Permitir entrada directa al Almacenero siempre que `stock === 0` (o sin límite, auditado por historial y usuario), dejando Solicitudes para pedidos planificados al proveedor.
- **Pregunta al comercio/docente:** ¿El Almacenero debe quedar restringido a una sola primera carga histórica por producto (toda reposición requiere Solicitud aprobada), o debe poder registrar entradas directas cuando el stock llega a cero?
- **Fuente y evidencia:** `d9a01537...` (`inventario.controller.js:76, 91-96`, `InventarioPage.jsx:76-103, 312-318`).

<a id="dec-inv-21"></a>
#### `DEC-INV-21` · Captura de `costo_unitario` en ingresos de mercadería (ligada a `DEC-REP-01`)
- **Estado:** **`pendiente`** · **Responsable:** Propietario / Gerencia · **Origen:** Fase 02 (desglose operativo de `DEC-REP-01`)
- **Hallazgos y artefactos afectados:** `H-REP-02` · `FL-INV-01`, `FL-INV-03`, `FL-SOL-03`, `FL-REP-02` · `RN-INV-01`, `RN-SOL-03`, `RN-REP-02`.
- **Estado actual:** `InventarioPage.jsx:234` envía `costo_unitario: null` fijo, `SolicitudesPage.jsx:369-372` y `registrarAjuste` (`inventario.controller.js:350-357`) omiten `costo_unitario`; mientras tanto `ReportesPage.jsx:557` promete *"Registra el costo unitario al ingresar mercadería para ver el margen"*. *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Definir en qué formularios y para qué roles se habilita la captura del costo unitario (y el comportamiento por defecto en sobrantes de ajuste) para que el reporte de margen y la valorización de mermas funcionen en uso real.
- **Motivo:** En una tienda real, no siempre conviene que el almacenero vea o digite precios de compra confidenciales; debe decidirse si captura costo, si es opcional o si lo completa Administración.
- **Consecuencia en otros módulos:** Afecta `InventarioPage.jsx`, `SolicitudesPage.jsx`, `inventario.controller.js`, `ReportesPage.jsx` y `reporte.controller.js` (`DEC-REP-01`).
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Campo `costo_unitario` **opcional** (`>= 0`) en Entradas y Recepción de Solicitudes (y costo promedio actual sugerido en Ajustes sobrantes), editable por Administrador/Gerente si el Almacenero lo dejó vacío, e informando explícitamente en Reportes cuántas unidades carecen de costo.
  - **Opción B:** Campo `costo_unitario` **obligatorio** (`> 0`) en toda Entrada y Recepción de Solicitud (exige entregar factura/boleta de compra con precios al Almacenero).
  - **Opción C:** No capturar costos en esta versión y retirar la tabla y promesa de «Margen por Producto» en Reportes.
- **Pregunta al comercio/docente:** ¿Quién debe ingresar el costo unitario de compra (opcional en Almacén y completable por Administración, obligatorio en toda recepción, o fuera de alcance retirando el reporte de margen)?
- **Fuente y evidencia:** `d9a01537...` (`InventarioPage.jsx:234`, `SolicitudesPage.jsx:369-372`, `inventario.controller.js:64, 350-357`, `ReportesPage.jsx:557`).

<a id="dec-inv-22"></a>
#### `DEC-INV-22` · Edición de código de lote del fabricante en Entradas y refresco de fecha del día
- **Estado:** **`propuesta`** · **Responsable:** Responsable de almacén + Arquitectura · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-INV-23` · `FL-INV-01`, `FL-SOL-03` · `RN-INV-01` · `CA-INV-01`.
- **Estado actual:** En Entradas (`InventarioPage.jsx:17-23, 555-562`), `codigoLote` es `readOnly` generado con el reloj del navegador (`L-YYYYMMDD-HHMMSS`), impidiendo anotar el código de lote impreso en el empaque del proveedor (a diferencia de `SolicitudesPage`, donde sí es editable aunque sin límite de 100 caracteres). Además, `fechaHoy` se memoriza una sola vez con `useMemo(..., [])` (`InventarioPage.jsx:54`, `SolicitudesPage.jsx:334`), quedando obsoleto si la pestaña cruza medianoche. *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Prellenar `codigo_lote` con sugerencia automática editable (trim + máximo 100 caracteres validados en cliente y API) tanto en Entradas como en Recepción de Solicitudes, y recalcular `fechaHoy` en zona `America/Lima` al abrir el formulario/modal.
- **Motivo:** Facilitar trazabilidad real ante alertas sanitarias o retiros de lotes de fabricantes (DIGESA/proveedores) y evitar desfases tras medianoche.
- **Consecuencia en otros módulos:** Solo afecta formularios de `InventarioPage.jsx`, `SolicitudesPage.jsx` y validación de longitud en `inventario.controller.js`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Mantener generación automática como valor inicial, retirar `readOnly` en Entradas y validar `<= 100` caracteres en UI y API.
  - **Opción B:** Conservar `codigo_lote` interno `readOnly` y agregar un campo opcional adicional `lote_fabricante` (requiere migración de esquema).
- **Pregunta al comercio/docente:** ¿Conviene permitir editar el código de lote prellenado en Entradas para registrar el lote del empaque (Opción A), o mantener un código interno fijo y añadir un campo aparte (Opción B)?
- **Fuente y evidencia:** `d9a01537...` (`InventarioPage.jsx:17-23, 54, 555-562`, `SolicitudesPage.jsx:334, 416-423`).

<a id="dec-sol-20"></a>
#### `DEC-SOL-20` · Recepción parcial/exceso de solicitudes aprobadas y coherencia de proveedor al aprobar
- **Estado:** **`pendiente`** · **Responsable:** Propietario / Gerencia · **Origen:** Fase 02 (desglose de `DEC-INV-01` Fase 01)
- **Hallazgos y artefactos afectados:** `H-SOL-01`, `H-SOL-20`, `H-INV-04`, `MAP-SOL-20`, `MAP-SOL-21` · `FL-SOL-01`, `FL-SOL-02`, `FL-SOL-03` · `RN-SOL-01..03` · `CA-SOL-01..03`.
- **Estado actual:** (1) `ModalCompletar` fija `cantidad_recibida` como solo lectura (*"Siempre igual a la cantidad solicitada"*, `SolicitudesPage.jsx:405-414`) con código muerto en `L701-705`, mientras `POST/PATCH .../completar` (`inventario.controller.js:572-623`) acepta parcial (creando solicitud hija), acepta **sobreentrega sin tope**, convierte `0` numérico en total, trunca `6.5`→`6`, falla 500 con `"abc"`, y lee `estado === 'Aprobada'` antes de abrir transacción (`H-INV-04`). (2) `ModalAprobar` (`SolicitudesPage.jsx:156-167`) ignora `solicitud.proveedor` al abrir y la API (`L506`) conserva el proveedor previo si recibe vacío; además `crearSolicitud` no valida `producto.activo` ni `proveedor_id` activo, `rechazarSolicitud` admite motivo vacío, y la columna `"Aprobado por"` lista al rechazador (`H-SOL-20`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Corregir la concurrencia (`FOR UPDATE` en `aprobar`/`rechazar`/`completar`), validar entero estricto en `cantidad_recibida`, validar `producto.activo`/`proveedor.activo`, precargar `solicitud.proveedor` en `ModalAprobar`, renombrar la columna a `"Resuelto por"` y alinear UI y API sobre la política de recepción parcial y sobreentrega.
- **Motivo:** En el abastecimiento minorista real los distribuidores frecuentemente entregan menos cajas de las pedidas; hoy la UI oculta la capacidad parcial ya programada en el servidor mientras el servidor deja abierta sobreentrega sin control ni validación estricta.
- **Consecuencia en otros módulos:** Afecta `SolicitudesPage.jsx`, `ProductosPage.jsx` (`ModalSolicitud`), `inventario.controller.js` y pruebas `PU-SOL-01`, `PI-SOL-01` y `UAT-SOL-01` (`CP-SOL-21`, `CP-SOL-22`).
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Habilitar `cantidad_recibida` editable en UI entre `1` y `solicitud.cantidad` (mostrando relación con la solicitud hija `solicitud_origen_id` creada por el faltante) y **rechazar sobreentregas (`> solicitud.cantidad`)** en API (si llega más mercadería, requiere nueva solicitud o entrada autorizada).
  - **Opción B:** Imponer recepción 100 % exacta también en API (retirando creación de solicitud hija y rechazando parciales/excesos).
  - **Opción C:** Permitir recepción parcial y sobreentrega registrando `cantidad_aprobada` vs `cantidad_recibida` por separado con alerta a Gerencia.
- **Pregunta al comercio/docente:** Cuando un proveedor entrega menos (o más) unidades que las aprobadas en una solicitud, ¿debe permitirse recepción parcial generando automáticamente una solicitud pendiente por el resto y bloqueando sobreentregas (Opción A), exigir entrega 100 % completa (Opción B), o permitir excesos auditados (Opción C)?
- **Fuente y evidencia:** `d9a01537...` (`SolicitudesPage.jsx:156-167, 405-414, 570, 701-705`, `inventario.controller.js:437-448, 490-557, 561-623`).

<a id="dec-pro-20"></a>
#### `DEC-PRO-20` · Stock vendible vs físico en Productos, baja por daño desde Productos y umbral `stock_minimo`
- **Estado:** **`pendiente`** · **Responsable:** Propietario / Gerencia / Almacén · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-PRO-20`, `H-INV-02`, `H-VEN-06`, `H-DAS-01`, `H-DAS-22`, `MAP-INV-20`, `MAP-INV-21`, `MAP-PRO-20`, `MAP-PRO-21` · `FL-PRO-01`, `FL-PRO-02`, `FL-INV-02` · `RN-PRO-01`, `RN-PRO-02`, `RN-INV-02`.
- **Estado actual:** (1) En `/productos`, tarjetas `Agotados`/`Stock bajo` miran `stock` físico y no `stock_vigente`, mientras color de fila, leyenda y botón `"Solicitar reposición"` siguen fijos en `<= 5` ignorando `stock_minimo` (`ProductosPage.jsx:842-844, 906-910, 1120, 1145`, `H-PRO-20`). (2) `ModalBaja` de Productos ofrece `"Dañado"` sin enviar `entrada_id` (400 garantizado en API), omite `"Error de registro"`, botón `"Todo"` copia stock físico y se habilita en productos inactivos o stock 0 (`H-INV-02`). (3) Fallos de `/productos/vencer` y `/proveedores?soloActivos=true` se silencian con `.catch(() => ({ data: [] }))`; `sanitizarPrecio` convierte `"3,50"` en `350` y `actualizar` omite validar precio `<= 0`/`NaN` (`H-PRO-20`). (4) `Gerente` tiene `GET /api/productos` pero la ruta `/productos` lo rechaza (`H-DAS-01`, coordinado con `DEC-DAS-01`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Unificar el criterio de alerta en Productos sobre `stock_vigente` y `stock_minimo ?? 5` mostrando explícitamente `"Vendible / Físico (Vencido)"`, reparar `ModalBaja` agregando selector de lote (igual que Inventario) + los 6 motivos + `"Todo"` acotado al saldo elegible (o redirigir explícitamente a Inventario), corregir `sanitizarPrecio` y validaciones de `actualizar`, y alinear acceso de `Gerente` con `DEC-DAS-01`.
- **Motivo:** Evitar que un producto 100 % vencido luzca «con stock suficiente» en Productos mientras está agotado en el POS, y eliminar un modal que falla siempre al dar de baja un envase dañado.
- **Consecuencia en otros módulos:** Afecta `ProductosPage.jsx`, `producto.controller.js`, `VentasPage.jsx` (`H-VEN-06`), `DashboardPage.jsx` (`DEC-DAS-01`, `DEC-DAS-02`) y `ReportesPage.jsx`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Usar `stock_vigente` y `stock_minimo ?? 5` para alertas, color y botón `"Solicitar reposición"` mostrando indicador dual vendible/físico; dotar a `ModalBaja` de selector de lote y motivos completos (ocultándolo en inactivos/stock 0).
  - **Opción B:** Mantener las tarjetas sobre `stock` físico con badge separado `"0 vendible"` y retirar `"Dar de Baja"` de `/productos` reemplazándolo por un enlace directo a `/inventario?tab=bajas&producto=<id>`.
- **Pregunta al comercio/docente:** (1) ¿Las alertas de «Agotado» y «Stock bajo» en Productos deben basarse en `stock_vigente` (disponible para vender) y respetar el `stock_minimo` configurado? (2) ¿Conviene equiparar el modal «Dar de Baja» de Productos con selector de lote o centralizar las bajas en Inventario?
- **Fuente y evidencia:** `d9a01537...` (`ProductosPage.jsx:29-47, 611-742, 792-793, 842-846, 906-910, 1111-1145`, `producto.controller.js:261-335`, `inventario.controller.js:196-198`).

<a id="dec-prv-20"></a>
#### `DEC-PRV-20` · Admisión de proveedores con RUC `10` (Persona Natural con Negocio) y contingencia SUNAT
- **Estado:** **`pendiente`** · **Responsable:** Propietario / Contador · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-PRV-20`, `MAP-PRV-20` · `FL-PRV-01` · `RN-PRV-01` · `CA-PRV-01`.
- **Estado actual:** `ProveedoresPage.jsx:102-137` rechaza RUC `10` en UI pero `proveedor.controller.js:58-60` solo bloquea prefijo `10` dejando pasar `15`/`99`; `verificarRuc` carece de `AbortController` permitiendo cruzar RUC B con razón social A; al editar bloquea `nombre` sin opción de re-verificar o editar; un error de red cae en `"No se encontró información para ese RUC en SUNAT"`; si el proveedor externo omite `estado`/`condicion` aprueba igual. *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Corregir la carrera asíncrona con `AbortController`, distinguir error de red vs RUC inexistente (404), validar prefijo uniforme entre UI y API, y definir con el propietario/contador si se admiten proveedores con RUC `10` y escape manual ante caída del servicio externo.
- **Motivo:** En Perú muchos distribuidores locales, panaderos y mayoristas de mercado operan con RUC `10` (Persona Natural con Negocio); bloquearlos impide registrar proveedores reales del minimarket.
- **Consecuencia en otros módulos:** Afecta `ProveedoresPage.jsx`, `proveedor.controller.js`, `consulta.service.js` y el selector de proveedores en Inventario y Solicitudes.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada para retail peruano)*:** Admitir RUC `10` y `20` (11 dígitos con dígito verificador válido), exigir `ACTIVO` + `HABIDO` cuando la consulta responda, y habilitar escape manual auditado (con advertencia visible) solo cuando la API externa esté caída (`502`/`503`/timeout).
  - **Opción B *(estricto persona jurídica)*:** Exigir `^20\d{9}$` tanto en UI como en API (cerrando la fuga de `15`/`99`) y exigir consulta SUNAT exitosa obligatoria.
- **Pregunta al comercio/docente:** ¿Debe permitirse registrar proveedores con RUC `10` (Persona Natural con Negocio) además de RUC `20`, y debe habilitarse un ingreso manual auditado si el servicio de consulta RUC está temporalmente caído?
- **Fuente y evidencia:** `d9a01537...` (`ProveedoresPage.jsx:90-91, 102-137, 218-222`, `proveedor.controller.js:58-60`, `consulta.service.js:66-116`).

<a id="dec-cat-20"></a>
#### `DEC-CAT-20` · Paquete técnico de integridad de datos, validaciones y concurrencia en Catálogo y Almacén
- **Estado:** **`propuesta`** · **Responsable:** Equipo técnico / QA + Docente · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-CAT-20`, `H-PRO-01`, `H-INV-02`, `H-INV-03`, `H-INV-04`, `H-INV-20`, `H-INV-21`, `H-INV-22`, `H-PRO-20`, `H-REP-04` · `FL-CAT-01`, `FL-PRO-01..02`, `FL-INV-01..04`, `FL-SOL-02..03`.
- **Estado actual:** Conjunto de defectos puramente técnicos sin disyuntiva comercial: (1) editar un producto sin `codigo_barras` falla con 400 si existe otro producto con `null` (`H-PRO-01`, `producto.controller.js:285-290`); (2) `POST /api/inventario/ajustes` interpreta `""`, `"  "`, `null` y `false` como `0`, vaciando el stock entero (`H-INV-20`, `inventario.controller.js:311-323`), y `Number(true) === 1` pasa en 4 endpoints; (3) `POST` y `GET` comparten `try/catch` en Inventario sin `enviandoRef`, induciendo duplicados tras fallo de recarga (`H-INV-03`); (4) sondeo cada 15 s en `InventarioPage` borra filtros activos y `limpiarFiltros*` carece de `.catch()` (`H-INV-21`); (5) falta de `AbortController` en `InventarioPage`/`ModalLotes`/`ModalProducto`/`ProveedoresPage` y orden inverso de locks `FOR UPDATE` entre `registrarAjuste` y `registrarBaja` (`H-INV-22`); (6) `Op.between` inclusivo con `finDiaPeruExclusivo` (`H-REP-04`); (7) `Op.iLike` sin escapar `%`/`_` y carreras `UNIQUE` devolviendo 500 (`H-CAT-20`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Ejecutar como paquete técnico de integridad: (1) solo validar unicidad de `codigo_barras` cuando no sea `null`; (2) validador estricto de enteros (`typeof` + regex `^\d+$`, rechazando `null`/`""`/booleanos); (3) separar `try/catch` de escritura y recarga + `enviandoRef` + aviso *"Guardado, pero no se pudo actualizar la lista"*; (4) conservar filtros activos al sondear; (5) `AbortController` en consultas dependientes y orden canónico de locks `Producto` → `EntradaMercaderia`; (6) cambiar `Op.between` por `[Op.gte, Op.lt]`; (7) escapar `%`/`_` en `Op.iLike` y mapear `SequelizeUniqueConstraintError` a `400`/`409`.
- **Motivo:** Proteger la integridad de saldos, lotes y catálogo contra corrupción silenciosa y duplicaciones sin alterar reglas comerciales.
- **Consecuencia en otros módulos:** Mejora la estabilidad compartida de `StockSyncContext`, `inventario.service.js`, `Reportes` y `POS`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Incorporar los 7 arreglos técnicos en bloque antes de las pruebas de integración PostgreSQL (`PI-INV-01`, `PI-INV-02`, `PI-CAT-01`, `PI-REP-02`).
  - **Opción B:** Escalonar priorizando primero corrupción/duplicación (`H-INV-20`, `H-INV-03`, `H-PRO-01`, `H-INV-04`) y luego UX/ergonomía (`H-INV-21`, `H-INV-22`, `H-CAT-20`).
- **Pregunta al comercio/docente:** ¿Se aprueba programar este paquete técnico de integridad en Fase 03/04 sin esperar decisiones comerciales abiertas?
- **Fuente y evidencia:** `d9a01537...` (`producto.controller.js:285-290`, `inventario.controller.js:63, 140-141, 185, 280-281, 311-323, 392-393`, `InventarioPage.jsx:76-252, 278-301, 397-418`, `categoria.controller.js:28, 56`).

---

### Grupo D — Acceso, Sesiones, Usuarios, Clientes, Configuración, Logs e Infraestructura (`7`)

<a id="dec-aut-01"></a>
#### `DEC-AUT-01` · Revocación real de sesiones, cambio de rol en vivo, errores 401/503 y TTL de JWT
- **Estado:** **`pendiente`** *(fixes técnicos `H-AUT-20`, `H-AUT-21` y revocación base `H-AUT-01` sin conflicto comercial; política de cambio de rol y TTL/cookies requiere aprobación)* · **Responsable:** Propietario / Docente + Seguridad · **Origen:** Fase 01 (`hallazgos.md:298`) ampliada en Fase 02
- **Hallazgos y artefactos afectados:** `H-AUT-01`, `H-AUT-20`, `H-AUT-21`, `H-AUT-23` *(absorbe cruce `H-CAJ-22` y alias `H-MSG-21`)*, `H-USU-01` · `FL-AUT-01`, `FL-AUT-02`, `FL-USU-02`, `FL-USU-03` · `RN-AUT-01`, `RN-AUT-02`, `RN-USU-02`, `RN-USU-03`.
- **Estado actual:** (1) `logout()` y `desactivar()` no incrementan `session_version`, dejando JWTs válidos hasta 7 días tras salir o tras reactivar una cuenta (`H-AUT-01`). (2) El interceptor Axios (`axios.js:18-26`) recarga `/login` ante cualquier 401, destruyendo el mensaje `"Credenciales incorrectas"` y expulsando de `/reset-password` (`H-AUT-20`). (3) `verificarToken` (`auth.middleware.js:39-63`) atrapa fallos de PostgreSQL y devuelve 401 sin `motivo`, expulsando a todos los usuarios sin explicación (`H-AUT-21`). (4) Al cambiar el rol de un usuario, la API aplica el nuevo rol al instante pero `AuthContext` mantiene el menú viejo y el toast miente diciendo *"en el próximo inicio de sesión"* (`H-USU-01`). (5) `MainLayout.jsx:99` omite a `SuperAdmin` del aviso de turno abierto al salir; `localStorage.usuario` corrupto puede crear bucle y no hay sincronización entre pestañas ni validación al arranque de `JWT_SECRET` (`H-AUT-23`, `H-AUT-21`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Incrementar `session_version` en `logout()`, `desactivar()` y cambio de rol (o refrescar menú desde `/auth/me` según opción), separar `503` en fallos de BD dentro de `verificarToken`, excluir `/auth/login`, `/auth/reset-password` y `/usuarios/me/password` de la redirección 401 en `axios.js`, usar `rolSatisface` en `MainLayout.jsx:99`, validar `JWT_SECRET` al arranque, sincronizar logout entre pestañas y definir TTL acotado / cookies `HttpOnly` para apertura comercial.
- **Motivo:** Cerrar secuestro de sesiones en equipos compartidos de mostrador, evitar expulsiones silenciosas ante microcortes de BD y corregir un bug crítico que borra el error de login.
- **Consecuencia en otros módulos:** Afecta todas las pantallas autenticadas, `Ventas` y `Mi Caja` (si una sesión se revoca con turno abierto, el turno queda abierto para cerrarse al reingresar o por cierre forzado).
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Incrementar `session_version` en `logout()`, `desactivar()` y **todo cambio de rol** (forzando re-login limpio con mensaje exacto), reducir `JWT_EXPIRES_IN` a `12h` (y evaluar cookies `HttpOnly` + refresh para apertura comercial), más los fixes obligatorios de `H-AUT-20`/`H-AUT-21`/`H-AUT-23`.
  - **Opción B:** Incrementar `session_version` en `logout()`, `desactivar()` y **degradación de rol**, pero refrescar el menú en caliente desde `GET /api/auth/me` cuando el rol cambie sin bajar privilegios (actualizando el toast).
- **Pregunta al comercio/docente:** (1) Cuando el `SuperAdmin` cambia el rol de un empleado con sesión abierta, ¿debe cerrarse su sesión inmediatamente para que reingrese con el nuevo rol (Opción A), o actualizarse su menú en vivo (Opción B)? (2) ¿Qué vigencia máxima de sesión (`8 h`, `12 h` o `7 d`) y almacenamiento (`HttpOnly` para producción) autoriza el propietario?
- **Fuente y evidencia:** `d9a01537...` (`auth.controller.js:9-10, 60-62, 102-126`, `auth.middleware.js:39-63`, `usuario.controller.js:209-212, 240-245`, `axios.js:18-26`, `AuthContext.jsx:16-62`, `MainLayout.jsx:84-115`, `UsuariosPage.jsx:211-212`).

<a id="dec-aut-02"></a>
#### `DEC-AUT-02` · Seguridad y honestidad en recuperación de contraseña y rate limit compatible con NAT de tienda
- **Estado:** **`pendiente`** · **Responsable:** Propietario / Docente + Seguridad · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-AUT-02`, `H-AUT-22`, `MAP-AUT-04` · `FL-AUT-01`, `FL-AUT-03`, `FL-AUT-04` · `RN-AUT-01`, `RN-AUT-03`, `RN-AUT-04`.
- **Estado actual:** (1) `forgotPassword` genera código de 4 dígitos con `Math.random()` en texto plano, envía SMTP **antes** de persistir en BD y expone oracle de existencia vía error 500/latencia; el paso 2 de `ResetPasswordPage.jsx:168` afirma categóricamente *"Revisa tu correo..."* incluso para correos inexistentes y el botón *"Reenviar código"* solo vuelve al paso 1 (`H-AUT-02`). (2) `Op.iLike` en email admite comodines SQL `%`/`_`; 5 envíos a `/reset-password` bloquean cuentas sin reset activo (DoS); `password` ausente causa 500; `authLimiter` (`max: 10` por IP en memoria) bloquea a toda una tienda tras el mismo router NAT y no comparte estado en serverless (`H-AUT-22`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Reemplazar `Op.iLike` por igualdad normalizada `LOWER(email) = $1`, generar código CSPRNG de ≥6 dígitos almacenado con hash **antes** de enviar SMTP, no incrementar `intentos_fallidos` cuando `reset_code IS NULL`, validar tipos de entrada (400), corregir UI con texto condicional honesto + botón *"Reenviar código"* real con enfriamiento, y aplicar rate limit por clave compuesta `(IP + email)` con store compartido en producción.
- **Motivo:** Prevenir secuestro o bloqueo masivo de cuentas de personal y eliminar falsas promesas de envío de correo.
- **Consecuencia en otros módulos:** Requiere migración/ajuste del formato de `reset_code`, configuración de doble SMTP (p. ej. Mailpit) en Fases 03–04 y proveedor SMTP transaccional autorizado (TLS/SPF/DKIM) para apertura comercial.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Endurecimiento completo (igualdad exacta, CSPRNG ≥6 dígitos hasheado, BD→SMTP, sin DoS, UI condicional, rate limit `(IP + email)` + doble SMTP en pruebas y proveedor real en producción).
  - **Opción B:** En la entrega académica usar doble SMTP local explícitamente rotulado y deshabilitar/posponer envío real hasta contratar dominio/SMTP para producción.
- **Pregunta al comercio/docente:** ¿Qué proveedor SMTP transaccional y umbrales de bloqueo/rate limit (por cuenta vs por IP NAT de tienda) autoriza el propietario para apertura comercial, y se aprueba elevar el código de recuperación a 6 dígitos criptográficos?
- **Fuente y evidencia:** `d9a01537...` (`auth.controller.js:23, 36, 163-217, 228-277`, `auth.routes.js:8-22`, `mail.service.js:3-21`, `ResetPasswordPage.jsx:28-41, 166-169, 259-266`).

<a id="dec-usu-01"></a>
#### `DEC-USU-01` · Bootstrap de `SuperAdmin`, retiro de credenciales fijas, permisos de `Administrador` y `PATCH /me/password`
- **Estado:** **`pendiente`** *(retiro de `'Admin123*'` y protección contra degradar al último `SuperAdmin` son obligatorios técnicamente; permisos de Administrador, UI de contraseña y vista Gerente requieren definición)* · **Responsable:** Propietario / Docente · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-USU-20`, `H-USU-21`, `H-USU-22` · `FL-USU-01..04`, `FL-VEN-01` · `RN-USU-01..04`.
- **Estado actual:** (1) `adminSeed.js:10-35` incrusta `'Admin123*'` y recrea `admin@minimarket.com` en cada cold start si no hay Administrador; `datosPrueba.js` incrusta claves fijas; no existe mecanismo alguno para crear un `SuperAdmin` en BD vacía (`H-USU-20`). (2) `SuperAdmin` puede editarse y degradarse irreversiblemente (`<select>` omite `SuperAdmin`), `PATCH /me/password` carece de `validatePassword` y de pantalla UI, `actualizar` admite `nombre` en blanco y el filtro de rol omite `SuperAdmin` (`H-USU-21`). (3) En `/ventas`, el `Gerente` ve tabla de carrito vacía pidiendo escanear productos y la lista de catálogo oculta (`H-USU-22`). (4) El `Administrador` es solo lectura total en `/usuarios` (no puede desbloquear ni forzar cierre de cajeros). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Eliminar toda contraseña hardcodeada en producción y crear comando CLI/bootstrap seguro por variables de entorno para el primer `SuperAdmin`; impedir degradar o desactivar al último `SuperAdmin` activo; validar `nombre` no vacío; y resolver los 3 puntos de alcance funcional con el propietario.
- **Motivo:** Impedir acceso no autorizado por credenciales públicas conocidas y garantizar que la tienda nunca quede sin `SuperAdmin` ni con vistas contradictorias.
- **Consecuencia en otros módulos:** Afecta `server/app.js`, `seeders/`, `usuario.controller.js`, `UsuariosPage.jsx`, `MainLayout.jsx` y `VentasPage.jsx`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Bootstrap CLI seguro de `SuperAdmin`; mantener CRUD de cuentas exclusivo de `SuperAdmin` evaluando permitir a `Administrador` solo «Forzar cierre / Desbloquear cajero»; exponer pantalla/modal «Cambiar mi contraseña» aplicando `validatePassword` en `PATCH /me/password`; en `/ventas` para `Gerente` ocultar carrito y mostrar catálogo directamente (o redirigir a `/productos` solo lectura si se aprueba `DEC-DAS-01`).
  - **Opción B:** Mantener `Administrador` en modo 100 % solo lectura en `/usuarios` y retirar `PATCH /api/usuarios/me/password` (dejando solo recuperación por código).
- **Pregunta al comercio/docente:** (1) ¿Debe el `Administrador` seguir en solo lectura en `/usuarios` o poder desbloquear/forzar cierre de cajeros? (2) ¿Se expone «Cambiar mi contraseña» en la interfaz (con política fuerte) o se retira `PATCH /me/password`? (3) ¿Debe el `Gerente` conservar `/ventas` en modo consulta rediseñado o consultar precios/stock desde `/productos` en solo lectura?
- **Fuente y evidencia:** `d9a01537...` (`server/seeders/adminSeed.js:10-35`, `datosPrueba.js:23-42`, `usuario.controller.js:85-165`, `UsuariosPage.jsx:31-35, 129-138, 182-191, 283-361`, `VentasPage.jsx:163, 191, 677-818`).

<a id="dec-cli-01"></a>
#### `DEC-CLI-01` · Alcance del módulo Clientes, enlace en menú, conteo de compras y privacidad de `email` (Ley N.° 29733)
- **Estado:** **`pendiente`** *(ocultar `email` en API a `Gerente` y corregir `H-QA-02` son obligatorios si `/clientes` permanece montado)* · **Responsable:** Propietario / Gerencia · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-CLI-01`, `H-QA-02` · `FL-CLI-01`, `FL-CLI-02` · `RN-CLI-01`, `RN-CLI-02` · `CA-CLI-01`, `CA-CLI-02`, `CA-MSG-17`.
- **Estado actual:** `/clientes` está montada en `App.jsx:158-164` sin ítem en `MainLayout.jsx:28-43`; `GET /api/clientes` (`cliente.controller.js:29-48`) carga todas las ventas en memoria, cuenta ventas **`Anulada`** dentro de `total_compras`, y entrega el campo `email` también al `Gerente` (solo ocultado en JSX); además solo registra clientes de Boleta con DNI, nunca Facturas con RUC, y sufre `H-QA-02` (`0 clientes registrados` simultáneo con error + `"1 cliente registrados"`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Si el módulo se ofrece, añadir enlace `Clientes` en menú para `SuperAdmin`/`Administrador`/`Gerente`, omitir `email` en el servidor cuando `req.usuario.rol === 'Gerente'` (cumplimiento Ley N.° 29733), reemplazar la carga en memoria por agregación SQL contando solo `estado = 'Completada'`, y aplicar `DEC-QA-02`.
- **Motivo:** Cumplir la regla del guion (*«todo lo montado en la aplicación debe ser navegable desde la interfaz»*) y evitar exposición indebida de datos personales y métricas infladas por ventas anuladas.
- **Consecuencia en otros módulos:** Afecta `MainLayout.jsx`, `ClientesPage.jsx`, `cliente.controller.js` y `guion-aceptacion-minimarket.md` §3.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada si se ofrece el módulo)*:** Agregar `Clientes` al menú, filtrar `email` en API para `Gerente`, contar solo `Completada` en SQL, corregir `H-QA-02`, y decidir si añadir pestaña/registro para clientes con RUC (Factura).
  - **Opción B:** Retirar la ruta `/clientes` y sus endpoints del alcance de esta versión candidata y documentar su exclusión explícita.
- **Pregunta al comercio/docente:** ¿Se incluye el módulo `Clientes` en el menú navegable (contando solo ventas completadas y protegiendo el correo en API frente a `Gerente`, con o sin clientes de Factura/RUC), o se retira de esta versión?
- **Fuente y evidencia:** `d9a01537...` (`App.jsx:158-164`, `MainLayout.jsx:28-43`, `ClientesPage.jsx:12-30, 48-51, 79-94, 119, 135-160, 229`, `cliente.controller.js:29-48`); Ley N.° 29733.

<a id="dec-cfg-01"></a>
#### `DEC-CFG-01` · Personería/régimen tributario (RUC `10` vs `20`), series, validación de IGV y bloqueo de datos por defecto
- **Estado:** **`pendiente`** *(bloquear impresión con `EMPRESA DE PRUEBA`, corregir cancelación de RUC y validar `igv` entero son obligatorios técnicamente; política RUC `10`/régimen y cambio de series requiere decisión)* · **Responsable:** Propietario / Contador · **Origen:** Fase 02 (enlazada a `DEC-DOC-01`)
- **Hallazgos y artefactos afectados:** `H-CFG-01`, `H-VEN-04`, `MAP-CFG-01` · `FL-CFG-01`, `FL-VEN-05` · `RN-CFG-01` · `CA-CFG-01`, `CA-MSG-16`.
- **Estado actual:** `Configuracion` bloquea RUC `10` (`configuracion.controller.js:36`, `ConfiguracionPage.jsx:85`), admite `igv` vacío (`0`) o decimal en API mientras la columna BD es `INTEGER` (HTTP 500), permite cualquier letra en `serie_boleta`/`serie_factura` y conserva correlativo al cambiar serie, falla en silencio cayendo a `EMPRESA DE PRUEBA` / `99999999999` en `useConfiguracion.js:4-11, 42-44`, deja pegados nombre/dirección ajenos al cancelar cambio de RUC (`ConfiguracionPage.jsx:131-134`), no marca `*` en `Teléfono` y solo notifica cambios dentro de la misma pestaña. *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Bloquear guardado/emisión cuando `GET /api/configuracion` falle (nunca emitir `EMPRESA DE PRUEBA`), restaurar todos los campos al cancelar cambio de RUC, validar `igv` entero `[0..100]`, sincronizar cambios entre pestañas (`BroadcastChannel`), auditar cambios en `LogAcceso` (`DEC-LOG-01`), y definir con el propietario el régimen/RUC y manejo de series.
- **Motivo:** Evitar que una bodega peruana con RUC `10` quede impedida de configurarse o, inversamente, que un contribuyente NRUS emita facturas sin estar autorizado; impedir emisión con datos ficticios o mezclados.
- **Consecuencia en otros módulos:** Afecta `ConfiguracionPage.jsx`, `useConfiguracion.js`, `configuracion.controller.js`, `VentasPage.jsx`, `comprobante.js` y `ReportesPage.jsx` (encabezado PDF).
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Admitir RUC `10` y `20` añadiendo configuración de régimen/habilitación de Facturas (bloqueando Factura en POS si el negocio es NRUS), validar prefijos `B`/`F` en series y gestionar correlativos por tabla de series o bloquear edición de serie con ventas emitidas.
  - **Opción B:** Restringir la aplicación a empresas con RUC `20` (documentándolo en requisitos de apertura) y bloquear edición de `serie_boleta`/`serie_factura` una vez emitida la primera venta de esa serie.
- **Pregunta al comercio/docente:** (1) ¿El comercio opera con RUC `20` o debe admitirse también Persona Natural con Negocio (RUC `10`) con control de habilitación de Facturas según régimen tributario? (2) ¿Cómo deben comportarse los correlativos si se cambia la serie de Boleta o Factura?
- **Fuente y evidencia:** `d9a01537...` (`useConfiguracion.js:4-52`, `ConfiguracionPage.jsx:34-134, 241`, `configuracion.controller.js:3-71`, `venta.controller.js:239-275`).

<a id="dec-log-01"></a>
#### `DEC-LOG-01` · Precisión temporal Perú, paginación y catálogo ampliado de eventos en Logs de Acceso
- **Estado:** **`propuesta`** *(alcance de eventos y retención requiere visto bueno del Propietario/Administrador)* · **Responsable:** Propietario / Administrador + Equipo técnico · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-LOG-20`, `H-REP-04` · `FL-LOG-01` · `RN-LOG-01` · `CA-LOG-01`, `CA-MSG-05`.
- **Estado actual:** `GET /api/logs-acceso` (`logAcceso.controller.js:17-23`) usa `Op.between` con `finDiaPeruExclusivo` (duplicando registros a las `00:00:00.000` Perú), devuelve HTTP 500 ante fechas o `usuario_id` malformados; en UI (`LogsAccesoPage.jsx:85, 95, 103, 148, 161`), cambiar filtros no reinicia `paginaActual = 1` y el rango invertido muestra doble mensaje. Además, no se auditan intentos fallidos de login, bloqueos, CRUD/cambio de rol/reactivación de usuarios ni cambios en `Configuracion`. *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Reemplazar `Op.between` por `[Op.gte, Op.lt]`, validar query params con respuesta `400`, reiniciar `paginaActual = 1` al cambiar cualquier filtro, eliminar doble alerta de rango invertido, y ampliar el catálogo auditable (mediante migración versionada del enum/tabla) para registrar intentos fallidos, bloqueos, gestión de usuarios y cambios de configuración.
- **Motivo:** Permitir investigación real de incidentes de acceso, caja y configuración sin falsos vacíos por paginación ni huecos de auditoría.
- **Consecuencia en otros módulos:** Afecta `logAcceso.controller.js`, `LogsAccesoPage.jsx`, `auth.controller.js`, `usuario.controller.js`, `configuracion.controller.js` y modelo `LogAcceso`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Corregir borde horario, paginación y validación 400 de inmediato, y ampliar auditoría a fallos de login, bloqueos, CRUD/roles de usuario y cambios de configuración con retención mínima acordada.
  - **Opción B:** Corregir solo los defectos actuales (borde temporal, paginación, validación 400) y dejar la auditoría ampliada para la fase de endurecimiento comercial.
- **Pregunta al comercio/docente:** ¿Se aprueba ampliar los eventos registrados en Logs de Acceso (fallos de login, bloqueos, cambios de rol y configuración) y qué período mínimo de retención exige el propietario?
- **Fuente y evidencia:** `d9a01537...` (`logAcceso.controller.js:8-42`, `LogsAccesoPage.jsx:30-59, 85-161`, `fechas.js:15-24`).

<a id="dec-tec-01"></a>
#### `DEC-TEC-01` · Arranque limpio sin `sync({ alter: true })`, migraciones, salud real, seguridad de transporte, SPA Vercel y backups
- **Estado:** **`propuesta`** *(Equipo técnico/Docente aprueba arquitectura Fase 03; Propietario aprueba destino remoto y política de respaldo)* · **Responsable:** Equipo técnico / Docente + Propietario (para producción) · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-TEC-01`, `H-TEC-20`, `H-TEC-21`, `H-AUT-21`, `H-USU-20`, `MAP-SIS-01` · `FL-TEC-01`, `FL-TEC-02` · `RN-TEC-01`, `RN-TEC-02` · `CA-TEC-01`, `CA-TEC-02`.
- **Estado actual:** (1) Importar `server/app.js` ejecuta `sequelize.sync({ alter: true })` y `seedAdmin()` en cada arranque/cold start (`app.js:45-53`), y `GET /` devuelve `200 ok` incluso con BD caída (`H-TEC-01`). (2) `db.js:9-10` usa `rejectUnauthorized: false`; CORS por defecto es `*`; falta `helmet` y manejador global de errores; `consulta.service.js:33,40,71,78` loguea PII completa de RENIEC/SUNAT y llama `fetch` sin timeout; `vite.config.js` fija `allowedHosts: true` (`H-TEC-20`). (3) `vercel.json` carece de rewrite SPA fallback (404 al recargar `/clientes`, `/usuarios`, etc.) y omite instalar `server/`; `App.jsx` carece de ruta `*`; dependencia circular `"minimarket": "file:.."` en `server/` y `client/`; dependencias sin uso (`node-cron`, `axios` server) y `axios ^1.7.4` en `client`; `backup.ps1` es manual sin cifrado, expone `DATABASE_URL` en CLI y carece de prueba de restauración (`H-TEC-21`, `H-TEC-01`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** (1) Desacoplar `server/app.js` de cualquier DDL/seeder al importar; adoptar migraciones SQL/Sequelize CLI versionadas + seeder explícito solo para entornos de ensayo. (2) Exponer `GET /api/health` verificando conectividad real de BD (`503` si falla). (3) Corregir `vercel.json` (SPA fallback + instalación coherente), agregar ruta 404 en `App.jsx` y limpiar manifiestos/dependencias. (4) Endurecer seguridad (`helmet`, CORS explícito con lista de orígenes, `rejectUnauthorized: true` + CA en prod, timeouts en `fetch`/`nodemailer`, eliminar `console.log` de PII). (5) Para Fase 03: Docker Compose desechable con PostgreSQL + CI/CD verde; para apertura comercial: respaldo cifrado offsite automatizado y acta de restauración probada.
- **Motivo:** Sin arranque limpio ni migraciones reproducibles no es seguro ejecutar pruebas automatizadas en CI ni operar una tienda real sin riesgo de corrupción DDL o caída silenciosa.
- **Consecuencia en otros módulos:** Habilita toda la infraestructura de Fases 03 y 04 (`PI-*`, `UAT-*`, CI/CD) y define el criterio técnico de `definition-of-done.md`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Aplicar separación de `app.js`, migraciones versionadas, `/api/health`, limpieza de manifiestos, rewrite SPA y seguridad base en Fase 03; completar TLS estricto, monitoreo externo y backup offsite restaurado antes de apertura comercial.
  - **Opción B:** Mantener despliegue actual en Vercel solo para demostración académica (corrigiendo únicamente SPA fallback y `sync` en pruebas aisladas), dejando explícitamente **no apto para apertura comercial**.
- **Pregunta al comercio/docente:** ¿Se aprueba la arquitectura de migraciones versionadas + PostgreSQL desechable en Fase 03, y qué destino de despliegue y política de respaldo/RTO autoriza el propietario para una eventual salida comercial?
- **Fuente y evidencia:** `d9a01537...` (`server/app.js:33-103`, `server/config/db.js:6-25`, `server/services/consulta.service.js:33,40,71,78`, `server/scripts/backup.ps1:1-68`, `vercel.json:1-13`, `package.json`, `server/package.json`, `client/package.json`, `client/src/App.jsx:38-167`).

---

### Grupo E — Dashboard, Reportes y Estándar QA de Excepciones (`7`)

<a id="dec-rep-01"></a>
#### `DEC-REP-01` · Corrección SQL multilote, tratamiento de lotes sin costo y fórmula oficial de `Margen %`
- **Estado:** **`pendiente`** *(corrección del fan-out SQL `H-REP-01` es obligatoria técnicamente; tratamiento de `costo_unitario = NULL` y fórmula `Margen %` requieren decisión)* · **Responsable:** Propietario / Gerente + Contador · **Origen:** Fase 01 (`hallazgos.md:297`) ampliada en Fase 02
- **Hallazgos y artefactos afectados:** `H-REP-01`, `H-REP-02`, `H-REP-21` · `FL-REP-02` · `RN-REP-02` · `CA-REP-02`, `CA-MSG-15`.
- **Estado actual:** (1) `margenProductos` y `mermasPorMotivo` (`reporte.controller.js:218-320`) unen `detalle_venta`/`baja_inventario` directamente con `consumo_lote`, multiplicando unidades, ingresos y conteo de bajas por `k` lotes consumidos (**reproducido** en SQLite `CP-EVI-06`, `H-REP-01`), agravado cuando coexisten lotes con costo `NULL` y no `NULL`, y ocultando bajas huérfanas vía `INNER JOIN`. (2) `reporte.presenter.js:47-49` calcula `Margen %` como `(margen / costo) * 100` (*markup sobre costo*) y devuelve `100 %` si `costo === 0`, contradiciendo el margen bruto comercial sobre ventas (`H-REP-21`). (3) Todos los ingresos nacidos desde UI carecen de costo (`H-REP-02`, enlazado a `DEC-INV-21`). *(Evidencia: `observado en ejecución` para `H-REP-01` en `CP-EVI-06` + `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Reescribir ambas consultas con CTE/pre-agregación exacta por `detalle_venta_id` y `baja_id` (`H-REP-01`), resolver captura de costo en `DEC-INV-21`, y definir con Gerencia/Contador la fórmula oficial de rentabilidad y cómo informar ventas/bajas con lotes históricos sin costo.
- **Motivo:** Hoy el reporte puede duplicar o triplicar los ingresos y mermas en cuanto una venta o baja consume más de un lote, y presenta un porcentaje de rentabilidad distinto al estándar contable retail.
- **Consecuencia en otros módulos:** Afecta `reporte.controller.js`, `reporte.presenter.js`, `ReportesPage.jsx`, `InventarioPage.jsx` (`DEC-INV-21`) y `PI-REP-01`/`PU-REP-01`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Pre-agregación CTE exacta; cambiar `Margen %` a **margen bruto sobre ventas `(margen / ingreso) * 100`** (mostrando `—` si `ingreso === 0` y opcionalmente columna aparte `Markup %`); excluir del cálculo los ítems con algún lote sin costo **informando en banner cuántas unidades/ventas quedaron excluidas**.
  - **Opción B:** Pre-agregación CTE exacta; mantener fórmula sobre costo pero renombrar explícitamente la columna a **`Markup s/ costo %`** (y `N/A` cuando `costo === 0`), exigiendo costo obligatorio en toda entrada (`DEC-INV-21` Opción B).
  - **Opción C:** Ocultar la sección «Margen por Producto» hasta que el negocio incorpore un módulo formal de compras/costos, conservando únicamente «Mermas por Motivo» corregida por CTE.
- **Pregunta al comercio/docente:** (1) ¿El porcentaje de rentabilidad mostrado al gerente debe ser **margen bruto sobre precio de venta** `(margen/ingreso)` o **markup sobre costo** `(margen/costo)` debidamente rotulado? (2) ¿Cómo deben reflejarse los lotes históricos que no tienen `costo_unitario`?
- **Fuente y evidencia:** `d9a01537...` (`reporte.controller.js:218-320`, `reporte.presenter.js:30-60`, `ReportesPage.jsx:500-560, 709-745`); `docs/ingenieria-inversa/actual/ejecuciones.md` (`CP-EVI-06`).

<a id="dec-rep-02"></a>
#### `DEC-REP-02` · Regla de conciliación diaria (Reportes vs Historial Caja vs Historial Ventas) y Yape no verificado
- **Estado:** **`pendiente`** *(corrección de `H-REP-04` `[Op.gte, Op.lt]` y `H-VEN-21` `distinct: true` son obligatorias técnicamente; criterio de conciliación nocturna y Yape no verificado requiere decisión)* · **Responsable:** Propietario / Gerente + Contador · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-REP-04`, `H-REP-22`, `H-VEN-21` · `FL-REP-01`, `FL-VEN-06`, `FL-CAJ-05`, `FL-DAS-01` · `RN-REP-01`, `RN-VEN-06`, `RN-CAJ-05`.
- **Estado actual:** (1) 10 consultas en 5 controladores usan `Op.between` con `finDiaPeruExclusivo`, metiendo registros de `00:00:00.000` del día siguiente (incluso creando un bucket `D+1` en `ventasPorDia`, `H-REP-04`); el cliente usa reloj local del navegador sin `timeZone: 'America/Lima'`. (2) `GET /api/ventas` omite `distinct: true` en `findAndCountAll`, inflando el conteo de ventas al número de líneas de detalle (`H-VEN-21`). (3) Reportes agrupa por `Venta.createdAt` (incluyendo Yape con `yape_verificado = false`), mientras Historial Caja filtra por `Turno.fecha_apertura`: un turno nocturno que cruza medianoche produce totales distintos entre Reportes e Historial de Caja sin explicación visible (`H-REP-22`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Unificar `[Op.gte, Op.lt]` en los 5 controladores, fijar `timeZone: 'America/Lima'` en fechas por defecto/formateo, añadir `distinct: true` en `GET /api/ventas`, y acordar con el negocio la regla oficial de conciliación para turnos nocturnos y ventas Yape sin conciliar.
- **Motivo:** Responder con exactitud a la pregunta central del guion del empresario: *«Muéstrame cuánto vendimos y cómo sé que el dinero y el inventario cuadran»*.
- **Consecuencia en otros módulos:** Afecta `reporte.controller.js`, `venta.controller.js`, `caja.controller.js`, `inventario.controller.js`, `logAcceso.controller.js`, `format.js`, `ReportesPage.jsx` y `HistorialCajaPage.jsx`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Mantener Reportes por fecha calendario `America/Lima` (corrigiendo `H-REP-04`), añadir filtro o vista de conciliación por turno en Caja/Reportes con nota explícita cuando un turno cruza medianoche, y desglosar en Reportes cuánto del total Yape está conciliado vs pendiente de conciliación.
  - **Opción B:** Mantener Reportes por fecha de venta e Historial de Caja por fecha de apertura documentando en un aviso visible la regla de corte de ambos reportes, y seguir sumando todo Yape completado (avisando que depende de la conciliación externa IziPay).
- **Pregunta al comercio/docente:** En turnos nocturnos que cruzan medianoche, ¿cómo desea conciliar el negocio el cierre de caja contra los reportes diarios, y las ventas Yape aún no verificadas deben sumarse igual o mostrarse desglosadas?
- **Fuente y evidencia:** `d9a01537...` (`reporte.controller.js:16-149`, `venta.controller.js:349-388`, `caja.controller.js:273-274`, `fechas.js:15-33`, `format.js:25-34`).

<a id="dec-rep-03"></a>
#### `DEC-REP-03` · Alcance y fidelidad de la exportación de Reportes (PDF actual y Excel/CSV contable)
- **Estado:** **`pendiente`** *(reparación de `Limpiar`, snapshot PDF, manejo de error y razón social son obligatorios técnicamente; inclusión de Stock Crítico y exportación CSV/Excel requieren definición)* · **Responsable:** Propietario / Contador + Arquitectura · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-REP-03`, `H-REP-20`, `H-REP-23`, `MAP-REP-02` · `FL-REP-01`, `FL-REP-03` · `RN-REP-01`, `RN-REP-03` · `CA-REP-01`, `CA-REP-03`.
- **Estado actual:** (1) `Limpiar` sufre stale closure recargando el rango anterior mientras el encabezado del PDF dice `"Todo el historial"` (`ReportesPage.jsx:377`, `H-REP-03`). (2) `generarPDF` lee inputs vivos en lugar del último rango consultado, funciona con error activo, imprime `'MiniMarket'` fijo ignorando `Configuracion`, omite saltos de página en 2 tablas, silencia excepciones en `console.error`, muestra badges `"Se incluirá en el PDF"` aun en tablas vacías y excluye Stock Crítico sin aviso (`H-REP-03`, `H-REP-23`). (3) No existe exportación a CSV/Excel para contabilidad (`H-REP-23`). (4) `productosTop` causa HTTP 500 con `limite` negativo (`H-REP-20`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Reparar `Limpiar` y el snapshot inmutable de consulta en `ReportesPage.jsx`, bloquear `Exportar PDF` durante carga/error, usar razón social de `useConfiguracion`, añadir control de saltos de página y error visible, validar `limite` `[1..100]` (400 en vez de 500), y decidir el contenido oficial y formatos de exportación.
- **Motivo:** Garantizar que el archivo entregado al dueño o contador coincide 100 % con los datos consultados en pantalla y determinar si se requiere hoja de cálculo.
- **Consecuencia en otros módulos:** Afecta `ReportesPage.jsx`, `reporte.controller.js`, `useConfiguracion.js` y pruebas `PU-REP-02`, `UAT-QA-13` y `UAT-CFG-01`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Reparar PDF cliente (snapshot inmutable, razón social real, paginación segura, incluir Stock Crítico o marcar claramente qué secciones incluye) **y** agregar exportación CSV UTF-8 (con BOM para Excel) de las tablas principales.
  - **Opción B:** Reparar únicamente el PDF cliente actual y registrar explícitamente Excel/CSV como fuera de alcance de esta versión.
  - **Opción C:** Migrar la generación de reportes PDF/Excel a endpoints backend dedicados.
- **Pregunta al comercio/docente:** ¿Requiere el contador/gerente exportación a Excel/CSV además del PDF reparado, y debe incluirse la tabla de Stock Crítico dentro del PDF exportado?
- **Fuente y evidencia:** `d9a01537...` (`ReportesPage.jsx:46-48, 111-121, 140-310, 332-377, 438, 509, 661-715`, `reporte.controller.js:62, 154`).

<a id="dec-das-01"></a>
#### `DEC-DAS-01` · Navegación del Dashboard para `Gerente`, Breadcrumb `Inicio` por rol y frescura de modales/KPIs
- **Estado:** **`pendiente`** *(corregir enteros `.00`, `Breadcrumb` de `Almacenero` e invalidación de cachés son fixes claros; abrir `/productos` en solo lectura al `Gerente` vs ocultar enlaces requiere decisión)* · **Responsable:** Propietario / Gerente + Seguridad · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-DAS-01`, `H-DAS-20`, `H-DAS-21`, `H-DAS-23`, `MAP-DAS-01..03` · `FL-DAS-01`, `FL-PRO-01` · `RN-DAS-01` · `CA-DAS-01`, `CA-MSG-03`.
- **Estado actual:** (1) En Dashboard, 3 enlaces a `/productos` expulsan silenciosamente al `Gerente` de vuelta a `/dashboard` (`H-DAS-01`, `App.jsx:80`, `DashboardPage.jsx:729, 741, 816`). (2) `<Breadcrumb>` apunta `Inicio` fijo a `/dashboard` en 5 pantallas del `Almacenero`, provocando rebote silencioso a `/productos` (`H-DAS-23`). (3) 4 KPIs enteros se renderizan con `.00` (`H-DAS-20`, `DashboardPage.jsx:41`). (4) El botón `"Actualizar"` no limpia los 4 cachés de modales (`L349-352, 521`), los modales dicen `"este mes"` fijo en rangos personalizados, y `Ticket Promedio` ordena solo 100 ventas sin avisar (`H-DAS-21`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Formatear KPIs enteros sin `.00`, usar `etiquetaPeriodo` dinámico y aclarar límite de 100 en `Ticket Promedio`, limpiar los 4 cachés en `Actualizar`/`focus`/`stockVersion`, resolver `Breadcrumb` con ruta inicial por rol (`RUTA_INICIO_POR_ROL`), y definir el destino del `Gerente` hacia `/productos`.
- **Motivo:** Eliminar enlaces rotos y datos obsoletos en el tablero gerencial, cumpliendo coherencia rol × navegación.
- **Consecuencia en otros módulos:** Afecta `DashboardPage.jsx`, `Breadcrumb.jsx`, `App.jsx`, `ProductosPage.jsx`, `MainLayout.jsx` y pruebas `PU-DAS-01`, `E2E-ROL-03` y `E2E-ROL-05`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Habilitar `/productos` en modo **solo lectura** para `Gerente` (aprovechando `GET /api/productos` ya permitido en API y alineado con `DEC-PRO-20`), ocultando botones de alta/edición/baja/solicitud, y conservar los enlaces funcionales del Dashboard.
  - **Opción B:** Mantener `/productos` inaccesible al `Gerente` y ocultar los 3 enlaces a `/productos` en el Dashboard cuando `rol === 'Gerente'`.
- **Pregunta al comercio/docente:** Cuando el `Gerente` consulta indicadores de stock crítico o productos agotados en el Dashboard, ¿debe poder abrir `/productos` en modo solo lectura (Opción A) o deben ocultarse esos accesos directos (Opción B)?
- **Fuente y evidencia:** `d9a01537...` (`DashboardPage.jsx:41, 110, 155, 349-390, 427-438, 521, 588, 729-816`, `App.jsx:47, 80`, `ProductosPage.jsx:915`, `CategoriasPage.jsx:167`, `ProveedoresPage.jsx:424`, `InventarioPage.jsx:430`, `SolicitudesPage.jsx:520`).

<a id="dec-das-02"></a>
#### `DEC-DAS-02` · Criterio de desabastecimiento en Dashboard y Reportes (`stock_vigente` vs `stock` físico) y `umbral = 0`
- **Estado:** **`pendiente`** *(fix de `umbral = 0 -> 5` y `ORDER BY` determinista son técnicos puros; criterio principal `stock_vigente` vs físico requiere decisión)* · **Responsable:** Propietario / Gerente · **Origen:** Fase 02
- **Hallazgos y artefactos afectados:** `H-DAS-22`, `H-REP-20` · `FL-DAS-01`, `FL-REP-01` · `RN-DAS-01`, `RN-REP-01` · `CA-DAS-01`, `CA-REP-01`.
- **Estado actual:** `stockCritico` y `resumenInventario` (`reporte.controller.js:151-216`) y el modal `Sin Stock` del Dashboard (`DashboardPage.jsx:190`) evalúan `Producto.stock` físico ignorando lotes vencidos (`H-DAS-22`): un producto con 10 unidades vencidas y 0 vendibles aparece como *"stock suficiente ✓"*. Además `parseInt(umbral) || 5` convierte `umbral = 0` en `5`, la consulta usa `<=` mientras el texto dice `"por debajo de"`, y carece de `ORDER BY` dejando arbitrario el `.slice(0, 5)` del Dashboard (`H-REP-20`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Reparar parseo de `umbral = 0` (con `Number.isFinite` y rechazo `400` a negativos/NaN), añadir `ORDER BY` determinista (`stock_vigente ASC, nombre ASC`), alinear copy a `"igual o inferior a"`, y acordar el criterio principal de disponibilidad.
- **Motivo:** Impedir ceguera gerencial ante productos agotados en el punto de venta por estar completamente vencidos.
- **Consecuencia en otros módulos:** Afecta `reporte.controller.js`, `DashboardPage.jsx`, `ReportesPage.jsx` y se coordina directamente con `DEC-PRO-20` y `DEC-INV-01`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Calcular `Sin Stock` y `Stock Crítico` sobre **`stock_vigente`** (alineado 1:1 con el POS) e incluir columna/badge secundario de **unidades vencidas pendientes de baja**.
  - **Opción B:** Mantener `stock` físico como indicador principal de almacén y agregar una alerta separada específica de «Productos con stock vencido».
- **Pregunta al comercio/docente:** En el Dashboard y el reporte de Stock Crítico, ¿debe considerarse «sin stock / crítico» según el stock **vigente vendible** (Opción A) o según el stock **físico total** con alerta aparte de vencidos (Opción B)?
- **Fuente y evidencia:** `d9a01537...` (`reporte.controller.js:154, 161-167, 201`, `DashboardPage.jsx:190, 295, 650, 735-738`, `ReportesPage.jsx:662, 703`).

<a id="dec-qa-01"></a>
#### `DEC-QA-01` · Diferenciación entre ausencia real, caída de fuentes externas y formato inválido en consulta de código de barras
- **Estado:** **`propuesta`** · **Responsable:** Equipo técnico / QA · **Origen:** Fase 01 (`H-QA-01`, `CP-EVI-04`) y `docs/Prompts/revision-qa-mensajes-y-excepciones.md`
- **Hallazgos y artefactos afectados:** `H-QA-01`, `MAP-PRO-21` · `FL-PRO-03` · `RN-PRO-03` · `CA-PRO-03`, `CA-MSG-06`.
- **Estado actual:** `server/services/barcodeService.js:22-51` captura excepciones de las 3 fuentes externas y devuelve `{ encontrado: false }` tanto cuando las 3 confirman ausencia como cuando las 3 fallan por red/timeout/HTTP 5xx (**reproducido** en `CP-EVI-04`). Además, `ProductosPage.jsx:120-123` ignora el mensaje 400 de formato (`6–14 dígitos`) y no cancela respuestas tardías (`H-INV-22`), ni ofrece botón visible de búsqueda (`MAP-PRO-21`). *(Evidencia: `observado en ejecución` en `CP-EVI-04` + `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Hacer que `barcodeService` distinga explícitamente 3 resultados: `encontrado`, `no_encontrado` (al menos una fuente respondió sin error confirmando ausencia) y `servicio_no_disponible` (todas las fuentes fallaron por red/timeout/5xx, respondiendo estado/bandera clara en API). En `ModalProducto`, mostrar el error 400 específico de formato (`6–14 dígitos`), conservar siempre los campos ya tipeados, ofrecer botón explícito de búsqueda/reintento y cancelar solicitudes obsoletas con `AbortController`.
- **Motivo:** Evitar que el almacenero renuncie a reintentar ante un fallo temporal de internet pensando que el producto no existe en ninguna base externa, o reintente un código con longitud inválida sin saber por qué falla.
- **Consecuencia en otros módulos:** Acotado a `barcodeService.js`, `producto.controller.js` (`buscarInfoExterna`) y `ModalProducto` en `ProductosPage.jsx`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Respuesta estructurada `{ estado: 'encontrado' | 'no_encontrado' | 'servicio_no_disponible', datos, fuentesFallidas }` + botón «Buscar / Reintentar» + conservación de borrador + `AbortController`.
  - **Opción B:** Mantener esquema `{ encontrado: false }` añadiendo bandera booleana `errorFuentesExternas: true` para compatibilidad retroactiva mínima.
- **Pregunta al comercio/docente:** ¿Se aprueba el contrato diferenciado de 3 estados para la consulta externa de código de barras (Opción A) conservando siempre el ingreso manual del almacenero?
- **Fuente y evidencia:** `d9a01537...` (`server/services/barcodeService.js:22-51`, `producto.controller.js:123-169`, `ProductosPage.jsx:102-127, 185-247`); `docs/ingenieria-inversa/actual/ejecuciones.md` (`CP-EVI-04`).

<a id="dec-qa-02"></a>
#### `DEC-QA-02` · Estándar transversal de 4 estados excluyentes de carga, reintento visible y concordancia gramatical
- **Estado:** **`propuesta`** · **Responsable:** Equipo técnico / QA + Docente · **Origen:** Fase 01 (`H-QA-02`) generalizada en Fase 02 (`docs/Prompts/revision-qa-mensajes-y-excepciones.md`)
- **Hallazgos y artefactos afectados:** `H-QA-02`, `H-CAJ-21`, `H-CAJ-05`, `H-REP-03`, `H-INV-23`, `H-SOL-20`, `H-PRV-20`, `H-PRO-20`, `H-CAT-20`, `H-USU-21`, `H-LOG-20` · `CA-MSG-00..17`.
- **Estado actual:** En al menos **10 pantallas** (`Clientes`, `Mi Caja`, `Historial Caja`, `Historial Ventas`, `Reportes`, `Inventario`, `Solicitudes`, `Productos`, `Categorías`, `Proveedores`, `Usuarios`, `Logs`), los fallos de consulta coexisten con estados vacíos o afirmaciones positivas falsas (`0 clientes registrados`, `"No hay ... registradas"`, `"✓ Todo el stock está en orden"`, `"No tienes un turno abierto"`), errores de carga previos no se limpian al reintentar o cancelar, los filtros sin resultados dicen «No hay registros» en vez de «Sin coincidencias para el filtro», y existe discordancia singular/plural (`"1 cliente registrados"` en `ClientesPage.jsx:80`). *(Evidencia: `leído en código` en `d9a01537...`.)*
- **Versión propuesta:** Adoptar una regla transversal verificable para toda pantalla de consulta: exactamente **4 estados mutuamente excluyentes**:
  1. `cargando` (indicador sin conteos falsos ni acciones destructivas);
  2. `error` (banner claro + botón **"Reintentar"** que limpia el error, **ocultando** conteos `0`, tablas vacías, formularios alternativos como «Abrir turno» y mensajes positivos como «Todo en orden»);
  3. `vacio_real` (solo tras HTTP 200 sin filtros activos y 0 filas);
  4. `filtro_sin_coincidencias` (solo tras HTTP 200 con filtros/búsqueda activos y 0 filas, ofreciendo botón «Limpiar filtros»).
  Además: helper uniforme de concordancia singular/plural (`1 cliente registrado` / `N clientes registrados`) y errores de detalle/acción en modal/toast sin destruir la tabla ya cargada (`HistorialVentasPage`, `HistorialCajaPage`).
- **Motivo:** Erradicar de raíz las contradicciones visuales que hacen creer al empleado que perdió todos sus datos o que el stock está sano cuando la red falló.
- **Consecuencia en otros módulos:** Transversal a las vistas React de listado y detalle; sirve como criterio objetivo de `objetivo.md` (§2.2) y `pruebas-de-usuario.md`.
- **Opciones concretas y efectos:**
  - **Opción A *(recomendada)*:** Implementar un componente/patrón compartido de estado de vista (`EstadoConsulta`) aplicado de manera uniforme a las pantallas afectadas, empezando por dinero/stock (`Mi Caja`, `Ventas`, `Reportes`, `Inventario`, `Clientes`).
  - **Opción B:** Corregir cada pantalla de manera individual respetando el contrato de los 4 estados excluyentes sin introducir abstracción compartida.
- **Pregunta al comercio/docente:** ¿Se aprueba el estándar obligatorio de 4 estados mutuamente excluyentes y concordancia gramatical como criterio transversal de aceptación para todas las pantallas de listado y detalle?
- **Fuente y evidencia:** `d9a01537...` (`ClientesPage.jsx:13-94, 135-146`, `CajaPage.jsx:66-75, 139-160`, `ReportesPage.jsx:111-121, 661-665`, `InventarioPage.jsx:656, 972, 1219`, `SolicitudesPage.jsx:535-560`, `CategoriasPage.jsx:125-134, 197`, `ProveedoresPage.jsx:371-380, 466`, `UsuariosPage.jsx:310-313`, `HistorialCajaPage.jsx:168-192`, `HistorialVentasPage.jsx:99`).

---

## 5. Notas de verificación normativa peruana y límites de certeza

Para respaldar las decisiones tributarias, monetarias y de privacidad en contexto de un minimarket en Perú, se contrastaron los siguientes marcos oficiales, señalando explícitamente qué queda **sujeto a verificación final del propietario y su contador**:

| Marco normativo | Regla general contrastada | Impacto directo en decisiones `DEC-*` | Qué queda pendiente de confirmar para la tienda concreta |
|---|---|---|---|
| **SUNAT — Comprobantes de Pago Electrónicos (SEE / PSE / OSE)** | Un Comprobante de Pago Electrónico (Boleta/Factura Electrónica) requiere archivo XML UBL 2.1, firma digital y validación/constancia **CDR** (y Nota de Crédito/Comunicación de Baja para anulaciones). Un PDF generado localmente en el navegador carece de validez tributaria. | `DEC-DOC-01`, `DEC-MSG-01` (`H-VEN-03`, `H-VEN-04`) | Confirmar si el minimarket operará esta app solo con comprobantes internos (emitiendo CPE aparte en Portal SOL/OSE) o si exige integración OSE antes de abrir. |
| **SUNAT — Umbral de identificación en Boleta de Venta (R.S. N.° 007-99/SUNAT)** | Cuando el importe total de una Boleta de Venta supera **`S/ 700.00`**, corresponde consignar datos de identificación (DNI/documento) del adquirente. | `DEC-VEN-02` (`H-VEN-23`) | Confirmar con el contador si aplica bloqueo estricto en POS (> S/ 700) o solo advertencia en caso de notas internas no tributarias. |
| **SUNAT — Personería RUC `10` vs `20` y Regímenes Tributarios** | Una Persona Natural con Negocio (RUC `10`) en **Nuevo RUS** no puede emitir Facturas (solo Boletas/tickets); en **RER, RMT o Régimen General** sí puede emitir Boletas (`B...`) y Facturas (`F...`). Las series propias SEE-Del Contribuyente/OSE usan 4 caracteres iniciando en `B`/`F` (SEE-SOL usa `EB`/`E001`). | `DEC-CFG-01`, `DEC-PRV-20` (`H-CFG-01`, `H-PRV-20`) | Verificar el tipo de RUC y régimen tributario real del propietario del minimarket y de sus proveedores habituales. |
| **BCRP — Ley N.° 30381 (Símbolo del Sol)** | Desde el 1 de enero de 2018, el único símbolo oficial vigente de la moneda peruana es **`S/`** (sin punto). `S/.` fue derogado y `S./` es inválido. | `DEC-MSG-01` (`H-MSG-20`) | Sin ambigüedad normativa; pendiente solo aprobación del paquete `DEC-MSG-01`. |
| **Ley N.° 29733 — Protección de Datos Personales (Perú)** | Exige medidas técnicas de seguridad y principio de necesidad/confidencialidad sobre datos personales (DNI, nombres, correos electrónicos de clientes) e inscripción de bancos de datos cuando corresponda. | `DEC-CLI-01`, `DEC-TEC-01` (`H-CLI-01`, `H-TEC-20`) | Confirmar política de acceso de `Gerente` a datos de clientes y formalidades de banco de datos con el propietario antes de apertura comercial. |
