# Entrega de Fase 02 — Revisión de Negocio, Técnica, QA y Plan de Pruebas (`minimarket`)

> **Propósito:** Acta de cierre de la Fase 02 (`docs/Prompts/02-revision-negocio-y-plan.md`), consolidando la auditoría independiente contra el código fuente, la fe de erratas documental de Fase 01, las decisiones propuestas/pendientes, la planificación revisada, el plan de corrección por riesgo y dependencias, los criterios Definition of Done y el diseño implementable de pruebas para las Fases 03 y 04.  
> **Naturaleza de los dictámenes:** Toda valoración de usuarios y de equipo técnico corresponde a una **revisión simulada** con dos perspectivas explícitas (*Mesa de usuarios de minimarket peruano* y *Empresa de desarrollo simulada*). No existen entrevistas humanas, testimonios ni aprobaciones comerciales firmadas por IA.

---

## 1. Identidad Git, alcance y límites cumplidos

| Atributo | Evidencia verificada |
| --- | --- |
| **Repositorio** | `BeennSn/minimarket` (copia local `c:\Users\walte\Videos\minimarket-main`) |
| **Rama de trabajo** | `codex/fase-02-revision` |
| **SHA de código estudiado (`main`)** | `d9a0153786dec603f433ae0b0ced213d9f472ecb` |
| **SHA de línea base Fase 01 (`fase-01`, `HEAD`)** | `120bc270b77333d8702fcfd493f48e769217429f` |
| **Distinción commit estudiado vs entrega Fase 02** | El código analizado pertenece a `d9a0153786dec603f433ae0b0ced213d9f472ecb` (comprobado idéntico al árbol de código de `120bc270...` mediante `git diff --stat ... -- client server api package.json vercel.json` vacío). Toda la producción de Fase 02 vive como documentación nueva en `docs/revision/` (14 archivos), **sin modificar ningún archivo rastreado** (`docs/ingenieria-inversa/actual/`, `docs/origen/`, `docs/Prompts/`, `AGENTS.md`, `client/`, `server/`, `api/`, `package.json`, `vercel.json`). |
| **Límites operativos respetados** | Solo lectura y diseño documental. No se inició el servidor, no se importó `server/app.js`, no se conectó a ninguna base de datos, no se abrieron secretos ni `.env` y no se usó el dominio publicado original. Sin planificación de sprints, backlog Scrum, story points, estimaciones de horas ni costos (`AGENTS.md`). |
| **Cobertura contrastada contra código** | **44 / 44 flujos** (15 módulos), **76 / 76 rutas HTTP** (75 `API-*` + `GET /`), **17 / 17 pantallas**, 18 fichas `pantallas/*.md`, modelos, servicios, presentadores, scripts y manifiestos. |

---

## 2. Índice navegable de entregables de Fase 02 (`14` archivos)

### 2.1 Entregables consolidados (`docs/revision/` — `10` archivos)

| # | Archivo | Propósito principal | Métrica clave verificada |
| :---: | --- | --- | --- |
| 1 | [`entrega.md`](entrega.md) | Resumen ejecutivo de cierre, comandos ejecutados, bloqueos y entrada de Fases 03 y 04 *(este documento)*. | Consolidación integral de los 14 archivos |
| 2 | [`fe-de-erratas-mapa.md`](fe-de-erratas-mapa.md) | Corrección documental v2 de la línea base Fase 01 separada de los defectos del software. | **34** erratas `MAP-*` únicas (`DEC-MAP-01` `aceptada`); ≥192 falsos positivos `MSG-*` depurados |
| 3 | [`dictamen.md`](dictamen.md) | Revisión simulada (2 perspectivas), contraste retail peruano y normativa SUNAT/Leyes 30381 y 29733, dictamen por capacidad, catálogo de hallazgos y desacuerdos. | **44** flujos + **4** exclusiones `fuera de alcance`; **66** `H-*` canónicos; **12** capacidades `conservar`; **24** ejes de desacuerdo |
| 4 | [`decisiones.md`](decisiones.md) | Registro estructurado de decisiones técnicas, operativas, tributarias y de negocio con responsable humano. | **32** `DEC-*` (`2` `aceptada`, `7` `propuesta`, `23` `pendiente`); caso modelo `DEC-CAJ-02` destacado |
| 5 | [`objetivo.md`](objetivo.md) | Planificación revisada (`actual v1` vs `objetivo v2`), catálogo QA de promesas dudosas y contrato por puesto/campos/recuperación. | **47** `CA-*-OBJ` / **47** `RN-*-OBJ`; **32** `QA-OBJ-*`; matriz Ver vs Operar `17/17` pantallas × `5` roles |
| 6 | [`plan-de-correccion.md`](plan-de-correccion.md) | Tareas pequeñas y reversibles ordenadas por riesgo y dependencia en 5 oleadas, con grafo Mermaid. | **28** tareas `CHG-00..CHG-27` (`1` documental, `22` cambio funcional, `5` verificación); `CHG-01` destacado |
| 7 | [`definition-of-done.md`](definition-of-done.md) | Lista común DoD, criterios por tipo de cambio, cierre de hallazgos y dos compuertas independientes. | **10** `DOD-COM-*`; **5** perfiles `DOD-TIPO-A..E`; Compuerta 1 (`AC-01..07`) y Compuerta 2 (7 filas Acta) |
| 8 | [`pruebas-unitarias.md`](pruebas-unitarias.md) | Especificación implementable de pruebas unitarias y de integración en PostgreSQL real desechable. | **28** `PU-*` (`16` inmediatas, `12` mixtas/condicionadas) + **19** `PI-*` (`6` inmediatas, `13` mixtas) |
| 9 | [`pruebas-de-usuario.md`](pruebas-de-usuario.md) | Guiones E2E por rol, recorrido comercial `S/ 3,50`, escenarios POS/Caja y ronda de QA minucioso. | **6** `E2E-*` (`E2E-ROL-01..05` + `E2E-COM-01`) + **26** `UAT-*` (`UAT-QA-01..13` incluidos) |
| 10 | [`trazabilidad-objetivo.md`](trazabilidad-objetivo.md) | Cadena navegable completa `H-* → DEC-* → FL/RN/HU/CU → CA actual/objetivo → CP → PU/PI/UAT/E2E`. | `100 %` cobertura (`66 H-*`, `34 MAP-*`, `32 DEC-*`, `32 QA-OBJ-*`, `12 conservar`, `0` huérfanos) |

### 2.2 Informes independientes de auditoría por área (`docs/revision/areas/` — `4` archivos)

| # | Informe de área | Cobertura auditada directamente contra `d9a01537` |
| :---: | --- | --- |
| 11 | [`areas/ventas-caja.md`](areas/ventas-caja.md) | `FL-CAJ-01..05`, `FL-VEN-01..07`, 17 rutas POS/Caja/Consulta, 4 pantallas + `MainLayout`/`comprobante.js`, normativa SUNAT y pruebas puras en Node. |
| 12 | [`areas/stock-abastecimiento.md`](areas/stock-abastecimiento.md) | `FL-CAT-01..02`, `FL-PRV-01..02`, `FL-PRO-01..03`, `FL-INV-01..04`, `FL-SOL-01..03`, 32 rutas, 5 pantallas + procesos retail (`devolución a proveedor`, cajas/unidades). |
| 13 | [`areas/acceso-seguridad-infra.md`](areas/acceso-seguridad-infra.md) | `FL-AUT-01..04`, `FL-USU-01..04`, `FL-LOG-01`, `FL-CLI-01..02`, `FL-CFG-01`, `FL-TEC-01..02`, 24 rutas + 5 cruce, 6 pantallas + 9 piezas transversales, variables de entorno y DevOps. |
| 14 | [`areas/reportes-dashboard-mensajes.md`](areas/reportes-dashboard-mensajes.md) | `FL-DAS-01`, `FL-REP-01..03`, 8/8 rutas Reportes + 12 cruce, 2 pantallas + 14 compartidos + auditoría transversal de mensajes/promesas (`PROM-01..18`) y mapa global. |

---

## 3. Capacidades preservadas (`12` capacidades `conservar`)

Todas las remediaciones de Fases 03 y 04 deben proteger sin regresiones las **12 capacidades sólidas** documentadas en [`dictamen.md`](dictamen.md) §6 y trazadas en [`trazabilidad-objetivo.md`](trazabilidad-objetivo.md) §2:

| # | Capacidad preservada (`d9a01537`) | Pruebas protectoras obligatorias |
| :---: | --- | --- |
| 1 | Turno de caja obligatorio en `POST /api/ventas` con bloqueo `FOR UPDATE` (`venta.controller.js:74-79,179-186`) | [`PI-VEN-02`](pruebas-unitarias.md#pi-ven-02), [`UAT-VEN-01`](pruebas-de-usuario.md#uat-ven-01) *(independientes de `DEC-CAJ-02`)* |
| 2 | Descuento FEFO/FIFO excluyendo vencidos y bloqueos ordenados por `producto_id` (`venta.controller.js:191-193,294-300`; `inventario.service.js:63-134`) | [`PI-VEN-04`](pruebas-unitarias.md#pi-ven-04), [`PI-INV-01`](pruebas-unitarias.md#pi-inv-01) |
| 3 | Correlativo atómico por serie bajo lock en `Configuracion(id=1)` (`venta.controller.js:240-246`) | [`PI-VEN-01`](pruebas-unitarias.md#pi-ven-01), [`PI-VEN-04`](pruebas-unitarias.md#pi-ven-04) |
| 4 | Anulación con lock `FOR UPDATE` en `Venta` y decisión por ítem reposición vs merma `BajaInventario` (`venta.controller.js:502-528`) | [`PI-VEN-05`](pruebas-unitarias.md#pi-ven-05), [`UAT-VEN-04`](pruebas-de-usuario.md#uat-ven-04) |
| 5 | Cálculo puro compartido de arqueo y diferencias de caja (`caja.service.js:6-30`; `utils/caja.js:11-28`) | [`PU-CAJ-01`](pruebas-unitarias.md#pu-caj-01) |
| 6 | Verificación de efectivo disponible para vuelto en dos capas (`venta.controller.js:163-171,221-229`; `VentasPage.jsx:411-413`) | [`PI-VEN-01`](pruebas-unitarias.md#pi-ven-01), [`UAT-VEN-02`](pruebas-de-usuario.md#uat-ven-02) |
| 7 | Revalidación servidor de RUC SUNAT y creación atómica de `Cliente` solo al confirmar venta (`venta.controller.js:100-118,253-261`) | [`PI-VEN-06`](pruebas-unitarias.md#pi-ven-06), [`UAT-VEN-05`](pruebas-de-usuario.md#uat-ven-05) |
| 8 | Segregación RBAC en `Usuarios` (Admin solo lectura 403), `Categorías` (`DELETE` referencial), `Proveedores` (E.164 `libphonenumber-js`) y `Solicitudes` | [`PI-AUT-01`](pruebas-unitarias.md#pi-aut-01), [`PI-CAT-01`](pruebas-unitarias.md#pi-cat-01), [`PI-SOL-01`](pruebas-unitarias.md#pi-sol-01), [`PU-PRV-01`](pruebas-unitarias.md#pu-prv-01) |
| 9 | Bloqueo `FOR UPDATE` al 5.º intento fallido de login, `bcryptjs`, `logout` idempotente y HTTP 200 anti-enumeración (`auth.controller.js:15-131,163`) | [`PI-AUT-01`](pruebas-unitarias.md#pi-aut-01), [`PU-AUT-03`](pruebas-unitarias.md#pu-aut-03) |
| 10 | Cancelación limpia sin mutación en modales y `ConfirmDialog` | [`UAT-QA-08`](pruebas-de-usuario.md#uat-qa-08) |
| 11 | Carga tolerante a fallos parciales (`Promise.allSettled`) y aviso de turnos olvidados en Dashboard (`DashboardPage.jsx:372,532-547`) | [`PU-DAS-01`](pruebas-unitarias.md#pu-das-01), [`E2E-ROL-05`](pruebas-de-usuario.md#e2e-rol-05) |
| 12 | Contrato `GET /api/productos/codigo/:codigo` enriquecido con `stock_vigente` (`producto.controller.js:114`; `producto.presenter.js:22`) | [`PU-VEN-03`](pruebas-unitarias.md#pu-ven-03), [`PI-INV-01`](pruebas-unitarias.md#pi-inv-01) *(ver [`MAP-PRO-20`](fe-de-erratas-mapa.md#map-pro-20))* |

---

## 4. Defectos priorizados (`66` hallazgos canónicos `H-*`)

### 4.1 Resumen cuantitativo consolidado ([`dictamen.md`](dictamen.md) §5)

- **Total canónico sin duplicaciones:** **66 `H-*`** = **31** conservados de Fase 01 + **35** nuevos descubiertos en Fase 02 (aplicando consolidación única: [`H-AUT-23`](dictamen.md#h-aut-23) absorbe exclusión de `SuperAdmin` en `MainLayout.jsx:99`, [`H-VEN-21`](dictamen.md#h-ven-21) unifica `Venta.findAndCountAll` sin `distinct: true` enlazado desde `H-REP-22`, y [`H-MSG-20`](dictamen.md#h-msg-20) unifica los 3 símbolos monetarios y typos `"carrar"` enlazado desde `H-VEN-24`).
- **Severidades razonadas:** **`7` Crítica**, **`33` Alta**, **`23` Media**, **`3` Baja**.
- **Nivel de verificación alcanzado en Fase 02:** **`8` `reproducido`** *(capa aislada Fase 01 `CP-EVI-04..07` o expresiones puras Node.js Fase 02)*, **`56` `sustentado solo por lectura`**, **`2` `hipótesis`** (`H-INV-04`, `H-INV-22` en concurrencia/deadlock SQL pendientes de PostgreSQL real).

### 4.2 Bloqueantes prioritarios y asignación a tareas `CHG-*`

| Prioridad / Severidad | Hallazgos clave (`dictamen.md`) | Impacto concreto en el minimarket | Tarea(s) en [`plan-de-correccion.md`](plan-de-correccion.md) | Estado de habilitación |
| --- | --- | --- | --- | --- |
| **Crítica (7)** | [`H-VEN-03`](dictamen.md#h-ven-03), [`H-REP-01`](dictamen.md#h-rep-01), [`H-AUT-01`](dictamen.md#h-aut-01), [`H-TEC-01`](dictamen.md#h-tec-01), [`H-CAJ-20`](dictamen.md#h-caj-20), [`H-AUT-20`](dictamen.md#h-aut-20), [`H-USU-20`](dictamen.md#h-usu-20) | Comprobante PDF promete validez tributaria SUNAT inexistente; fan-out multilote `k×` en margen/mermas; JWT sobrevive `logout`/`desactivar→reactivar`; `sync({alter:true})` + `'Admin123*'` en boot sin tests/CI/backup restaurable; `cerrarForzado` provoca HTTP 500 `0A000` en PostgreSQL; Axios 401 borra mensajes en `/login` y expulsa `/reset-password`. | [`CHG-02`](plan-de-correccion.md#chg-02), [`CHG-04`](plan-de-correccion.md#chg-04), [`CHG-05`](plan-de-correccion.md#chg-05), [`CHG-08`](plan-de-correccion.md#chg-08), [`CHG-17`](plan-de-correccion.md#chg-17), [`CHG-21`](plan-de-correccion.md#chg-21), [`CHG-26`](plan-de-correccion.md#chg-26), [`CHG-27`](plan-de-correccion.md#chg-27) | Base técnica lista (`CHG-02/04/05/08`); políticas comerciales/tributarias condicionadas a `DEC-DOC-01`/`DEC-AUT-01`/`DEC-TEC-01`. |
| **Alta — Integridad dinero/stock sin bloqueo comercial** | [`H-VEN-20`](dictamen.md#h-ven-20), [`H-VEN-01`](dictamen.md#h-ven-01), [`H-VEN-21`](dictamen.md#h-ven-21), [`H-CAJ-04`](dictamen.md#h-caj-04), [`H-INV-20`](dictamen.md#h-inv-20), [`H-INV-02`](dictamen.md#h-inv-02), [`H-INV-03`](dictamen.md#h-inv-03), [`H-INV-04`](dictamen.md#h-inv-04), [`H-INV-21`](dictamen.md#h-inv-21), [`H-PRO-01`](dictamen.md#h-pro-01), [`H-REP-03`](dictamen.md#h-rep-03), [`H-REP-04`](dictamen.md#h-rep-04), [`H-AUT-21`](dictamen.md#h-aut-21), [`H-AUT-22`](dictamen.md#h-aut-22), [`H-USU-21`](dictamen.md#h-usu-21), [`H-TEC-20`](dictamen.md#h-tec-20), [`H-TEC-21`](dictamen.md#h-tec-21) | Pago exacto `3 × 1.10` bloqueado (`"Faltan S/. 0.00"`); duplicación tras respuesta perdida; paginación ventas inflada; carrera cierre vs venta/anulación; ajuste vacío pone stock en `0`; baja `Dañado` falla 400 en Productos; sondeo 15 s borra filtros; medianoche Perú duplicada en 10 rutas; caída BD devuelve 401; único `SuperAdmin` autodegradable; SPA 404 en Vercel y PII en logs. | [`CHG-04`](plan-de-correccion.md#chg-04) a [`CHG-12`](plan-de-correccion.md#chg-12), [`CHG-25`](plan-de-correccion.md#chg-25) | **Listo técnicamente** (avanzan en paralelo a decisiones humanas pendientes). |
| **Alta — Reglas de negocio y alcance condicionados a `DEC-*`** | [`H-CAJ-01`](dictamen.md#h-caj-01), [`H-CAJ-02`](dictamen.md#h-caj-02), [`H-CAJ-21`](dictamen.md#h-caj-21), [`H-VEN-02`](dictamen.md#h-ven-02), [`H-VEN-05`](dictamen.md#h-ven-05), [`H-VEN-22`](dictamen.md#h-ven-22), [`H-INV-01`](dictamen.md#h-inv-01), [`H-SOL-01`](dictamen.md#h-sol-01), [`H-PRO-20`](dictamen.md#h-pro-20), [`H-REP-02`](dictamen.md#h-rep-02), [`H-REP-21`](dictamen.md#h-rep-21), [`H-REP-22`](dictamen.md#h-rep-22), [`H-DAS-22`](dictamen.md#h-das-22), [`H-CLI-01`](dictamen.md#h-cli-01), [`H-CFG-01`](dictamen.md#h-cfg-01), [`H-AUT-02`](dictamen.md#h-aut-02) | Apertura `S/ 100` bloqueada por `S/ 500`; error `/caja/activo` disfrazado de «sin turno»; Yape manual sin conciliación y sobreviviente a edición de carrito; corte «vence hoy» contradictorio; parciales bloqueadas en UI; falta `costo_unitario` en UI; `Margen %` = markup; ceguera ante stock vencido en Dashboard/Reportes; `/clientes` sin menú y fuga de `email` a `Gerente`; `EMPRESA DE PRUEBA` en fallo de configuración. | [`CHG-14`](plan-de-correccion.md#chg-14) a [`CHG-23`](plan-de-correccion.md#chg-23) | **Bloqueado por `DEC-*` pendiente** *(con rama de caracterización actual ya planificada)*. |
| **Media / Baja — QA, UX y primer cambio demostrable** | [`H-QA-03`](dictamen.md#h-qa-03) (`CHG-01`), [`H-QA-01`](dictamen.md#h-qa-01), [`H-QA-02`](dictamen.md#h-qa-02), [`H-VEN-04`](dictamen.md#h-ven-04), [`H-VEN-06`](dictamen.md#h-ven-06), [`H-VEN-23`](dictamen.md#h-ven-23), [`H-VEN-24`](dictamen.md#h-ven-24), [`H-MSG-20`](dictamen.md#h-msg-20) y resto (`Media`/`Baja`) | «desactivardo/reactivardo»; `barcodeService` caído = ausencia; `"0 clientes registrados"` en error; fecha QR UTC; pegado `"6,99"` → `"699"`; 3 símbolos monetarios (`S./`/`S/.`/`S/`); Breadcrumb `Almacenero`; KPIs `.00`. | [`CHG-01`](plan-de-correccion.md#chg-01), [`CHG-06`](plan-de-correccion.md#chg-06), [`CHG-11`](plan-de-correccion.md#chg-11), [`CHG-12`](plan-de-correccion.md#chg-12), [`CHG-17`](plan-de-correccion.md#chg-17) | `CHG-01` **`Listo / DEC aceptada`**; resto según `plan-de-correccion.md`. |

---

## 5. Errores del mapa Fase 01 (`34` erratas `MAP-*` — Fe de erratas v2)

Separadas estrictamente de los 66 `H-*` del sistema en [`fe-de-erratas-mapa.md`](fe-de-erratas-mapa.md) bajo [`DEC-MAP-01`](decisiones.md#dec-map-01) (**`aceptada`** por lectura directa de `d9a01537` y ejecutada documentalmente en [`CHG-00`](plan-de-correccion.md#chg-00)):

- **34 erratas únicas** distribuidas en **8** de Stock/Abastecimiento (`MAP-INV-20..21`, `MAP-SOL-20..21`, `MAP-PRV-20`, `MAP-PRO-20..21`, `MAP-CAT-20`), **6** de Ventas/Caja (`MAP-CAJ-01..03`, `MAP-VEN-02..04`, consolidando el alias `MAP-VEN-01` dentro de [`MAP-PRO-20`](fe-de-erratas-mapa.md#map-pro-20)), **8** de Acceso/Seguridad/Infra (`MAP-AUT-01..04`, `MAP-USU-01..02`, `MAP-CFG-01`, `MAP-SIS-01`) y **12** de Dashboard/Reportes/Mensajes/Global (`MAP-DAS-01..03`, `MAP-REP-01..03`, `MAP-MSG-01..03`, `MAP-GLO-01..03`).
- **Correcciones documentales de mayor impacto en pruebas:** (1) `GET /api/productos/codigo/:codigo` sí enriquece `stock_vigente` y el bug de `H-VEN-06` está en `VentasPage.jsx` (`MAP-PRO-20`); (2) `POST /api/caja/movimientos` siempre fija `metodo: 'Efectivo'` (`MAP-CAJ-01`); (3) `FL-CAJ-05` también sufre `Op.between` (`MAP-CAJ-02`); (4) `login()` solo incrementa `session_version` si `sesion_activa === true` (`MAP-AUT-01`); (5) `DashboardPage` nunca llama `GET /api/configuracion` ni escrituras de caja/solicitudes (`MAP-DAS-01`/`02`); (6) `≥ 192` filas `MSG-*` (incl. `164/536` en `mensajes-compartidos.md`) son falsos positivos no visibles (`console.*`, `numeroALetras`, HTML, `theme: 'striped'`, claves internas — `MAP-MSG-01`, `MAP-DAS-03`, `MAP-REP-01`, `MAP-CAT-20`).
- La carpeta original `docs/ingenieria-inversa/actual/` permanece **intacta**.

---

## 6. Decisiones aceptadas, propuestas y pendientes (`32` `DEC-*`)

Detalle completo en [`decisiones.md`](decisiones.md). **Regla de gobierno respetada:** la IA nunca firma decisiones comerciales, tributarias ni de permisos; los cambios bloqueados quedan documentados mientras avanzan en paralelo las tareas técnicas sin bloqueo (`CHG-00..13`, `CHG-25`).

| Estado | Cantidad | IDs canónicos | Responsable y alcance |
| --- | :---: | --- | --- |
| **`aceptada`** | **2** | [`DEC-MAP-01`](decisiones.md#dec-map-01) (erratas documentales), [`DEC-QA-03`](decisiones.md#dec-qa-03) (`CHG-01` participios ortográficos) | Respaldadas por evidencia directa en código y `revision-qa-mensajes-y-excepciones.md` sin política comercial abierta. |
| **`propuesta`** | **7** | [`DEC-VEN-02`](decisiones.md#dec-ven-02), [`DEC-INV-22`](decisiones.md#dec-inv-22), [`DEC-CAT-20`](decisiones.md#dec-cat-20), [`DEC-LOG-01`](decisiones.md#dec-log-01), [`DEC-TEC-01`](decisiones.md#dec-tec-01), [`DEC-QA-01`](decisiones.md#dec-qa-01), [`DEC-QA-02`](decisiones.md#dec-qa-02) | Equipo técnico / Docente — soluciones de higiene técnica, robustez y QA listas para validación rápida antes o durante Fases 03–04. |
| **`pendiente`** | **23** | [`DEC-CAJ-01`](decisiones.md#dec-caj-01), [`DEC-CAJ-02`](decisiones.md#dec-caj-02), [`DEC-CAJ-03`](decisiones.md#dec-caj-03), [`DEC-VEN-01`](decisiones.md#dec-ven-01), [`DEC-VEN-03`](decisiones.md#dec-ven-03), [`DEC-DOC-01`](decisiones.md#dec-doc-01), [`DEC-INV-01`](decisiones.md#dec-inv-01), [`DEC-INV-20`](decisiones.md#dec-inv-20), [`DEC-INV-21`](decisiones.md#dec-inv-21), [`DEC-SOL-20`](decisiones.md#dec-sol-20), [`DEC-PRO-20`](decisiones.md#dec-pro-20), [`DEC-PRV-20`](decisiones.md#dec-prv-20), [`DEC-AUT-01`](decisiones.md#dec-aut-01), [`DEC-AUT-02`](decisiones.md#dec-aut-02), [`DEC-USU-01`](decisiones.md#dec-usu-01), [`DEC-CLI-01`](decisiones.md#dec-cli-01), [`DEC-CFG-01`](decisiones.md#dec-cfg-01), [`DEC-REP-01`](decisiones.md#dec-rep-01), [`DEC-REP-02`](decisiones.md#dec-rep-02), [`DEC-REP-03`](decisiones.md#dec-rep-03), [`DEC-DAS-01`](decisiones.md#dec-das-01), [`DEC-DAS-02`](decisiones.md#dec-das-02), [`DEC-MSG-01`](decisiones.md#dec-msg-01) | Propietario del minimarket / Contador / Docente — requieren definición humana explícita. |

### Decisiones clave destacadas

1. **[`DEC-CAJ-01`](decisiones.md#dec-caj-01) (`pendiente`):** Fondo mínimo de apertura `S/ 500` actual vs `S/ 100` del guion del empresario (opción recomendada: mínimo configurable en `Configuracion` con defecto `S/ 100` y fuente única de verdad).
2. **[`DEC-CAJ-02`](decisiones.md#dec-caj-02) (`pendiente` — caso modelo del prompt):** Error temporal al consultar `GET /api/caja/activo` cuando el cajero sí tiene turno abierto (`H-CAJ-02`/`H-CAJ-21`). Propuesta: máquina de 4 estados en UI (`cargando`, `error_consulta`, `sin_turno`, `abierto`) + conservación de carrito + botón «Reintentar verificación» sin duplicar venta, **manteniendo intacta** la regla API de turno obligatorio. Queda separado formalmente: **[`PI-VEN-02`](pruebas-unitarias.md#pi-ven-02) y [`UAT-VEN-01`](pruebas-de-usuario.md#uat-ven-01) son exigibles hoy e independientes de `DEC-CAJ-02`**, mientras **[`PU-VEN-05`](pruebas-unitarias.md#pu-ven-05) y [`UAT-CAJ-01`](pruebas-de-usuario.md#uat-caj-01) solo exigen el nuevo texto/flujo cuando `DEC-CAJ-02` sea resuelta**.
3. **[`DEC-VEN-01`](decisiones.md#dec-ven-01) (`pendiente`):** Alcance de Yape/IziPay como registro manual honestamente rotulado con verificación administrativa posterior (`PATCH /verificar-yape`), dejando la conciliación bancaria automática fuera de alcance.
4. **[`DEC-DOC-01`](decisiones.md#dec-doc-01) (`pendiente`):** Rotular inmediatamente el PDF como comprobante interno sin validez tributaria SUNAT mientras no exista XML UBL 2.1 + firma digital + OSE + CDR aceptado (dejando emisión CPE real fuera de alcance salvo fase posterior dedicada).
5. **[`DEC-AUT-01`](decisiones.md#dec-aut-01) (`pendiente`):** Política de sesión al cambiar rol, revocación inmediata de JWT al cerrar sesión/desactivar (`H-AUT-01`) y TTL/estrategia `HttpOnly` para apertura comercial.

---

## 7. Primer cambio elegible demostrable (`CHG-01`)

- **Tarea seleccionada:** **[`CHG-01`](plan-de-correccion.md#chg-01)** (`H-QA-03` + [`DEC-QA-03`](decisiones.md#dec-qa-03) `aceptada`), complementando la tarea documental ya consolidada [`CHG-00`](plan-de-correccion.md#chg-00) (`DEC-MAP-01`).
- **Motivo de selección:** defecto objetivo ya reproducido en Fase 01 (`CP-EVI-05`), sin incertidumbre comercial ni cambio de esquema, diff mínimo y verificable en 3 archivos (`ProductosPage.jsx`, `UsuariosPage.jsx`, `ProveedoresPage.jsx`), ideal para demostrar en Fase 04 el flujo completo de CI/CD + `PU` + `UAT` con datos sintéticos.
- **Verificación y reversión:** [`PU-MSG-01`](pruebas-unitarias.md#pu-msg-01) + [`UAT-QA-03`](pruebas-de-usuario.md#uat-qa-03) cubriendo las 6 combinaciones (desactivar/reactivar × 3 módulos), recarga (`F5`) y rechazo `403`/`500` sin aviso de éxito; reversión limpia vía `git revert <sha-chg-01>`.

---

## 8. Criterios de aceptación (`CA`) y compuertas que bloquearán una entrega

Conforme a [`definition-of-done.md`](definition-of-done.md) y [`objetivo.md`](objetivo.md) (`47 CA-*-OBJ` y `32 QA-OBJ-*`), una entrega se evalúa con **dos dictámenes estrictamente independientes**:

### 8.1 Compuerta 1 · Demostración académica (`AC-01` a `AC-07`)

Bloquean el dictamen «apto» en demostración y examen presencial:
- **Infraestructura y CI ([`CA-TEC-01-OBJ`](objetivo.md#ca-tec-01-obj), `AC-01`, `AC-07`):** ausencia de CI verde con PostgreSQL desechable, suites omitidas/silenciadas o `server/app.js` ejecutando `sync({ alter: true })` / sembrando `'Admin123*'` (`CHG-02`, `CHG-03`).
- **Acceso, 5 roles y botón Atrás ([`CA-AUT-01-OBJ`](objetivo.md#ca-aut-01-obj), [`CA-AUT-02-OBJ`](objetivo.md#ca-aut-02-obj), `AC-02`):** `E2E-ROL-01..05` incompletos, HTTP 401 borrando errores de login (`H-AUT-20`), caída BD devolviendo 401 (`H-AUT-21`) o fallo al proteger botón Atrás tras logout (`CHG-04`).
- **Venta conciliada a mano `S/ 3,50` ([`CA-CAJ-01-OBJ`](objetivo.md#ca-caj-01-obj), [`CA-VEN-02-OBJ`](objetivo.md#ca-ven-02-obj), `AC-03`):** `E2E-COM-01`, `PI-VEN-01`, `PI-VEN-02` (sin turno, independiente de `DEC-CAJ-02`), `PI-VEN-04` (concurrencia), `PI-VEN-05` (anulación) y pago exacto en centavos (`H-VEN-20`, `CHG-06`, `CHG-07`, `CHG-14`).
- **Bloqueadores técnicos de integridad y primer cambio ([`CA-CAJ-05-OBJ`](objetivo.md#ca-caj-05-obj), [`CA-INV-03-OBJ`](objetivo.md#ca-inv-03-obj), [`CA-REP-02-OBJ`](objetivo.md#ca-rep-02-obj), `AC-04`):** `CHG-01` (`H-QA-03`), `H-CAJ-20` (cierre forzado 500 PostgreSQL), `H-INV-20` (ajuste vacío), `H-REP-01` (fan-out multilote), `H-REP-04` (medianoche Perú), `H-PRO-01` (editar sin código) (`CHG-01`, `CHG-05`, `CHG-08`, `CHG-09`, `CHG-10`).
- **Sinceridad de promesas, QA minucioso y trazabilidad botón↔planificación ([`CA-VEN-05-OBJ`](objetivo.md#ca-ven-05-obj), [`CA-MSG-OBJ-01..03`](objetivo.md#ca-msg-obj-01), `AC-05`, `AC-06`):** `UAT-QA-01..13` sin ejecutar, persistencia de promesas falsas (`H-VEN-03` validez SUNAT en PDF, `H-QA-02` error como `"0 clientes"`, `H-REP-03` error como `"Todo en orden"`), o controles visibles sin ficha en [`trazabilidad-objetivo.md`](trazabilidad-objetivo.md) (`CHG-00`, `CHG-11`, `CHG-12`, `CHG-17`, `CHG-24`).

### 8.2 Compuerta 2 · Apertura comercial / publicación en producción (7 filas del Acta)

Bloquean automáticamente la apertura comercial (regla de veto: **un solo control crítico fallido o sin verificar impide publicar**, [`definition-of-done.md`](definition-of-done.md) §5.2):
1. **Función y claridad:** cualquiera de las 23 `DEC-*` comerciales aplicables sin firma humana o sin UAT por usuario real (`CHG-14..24`).
2. **Seguridad y acceso:** revocación JWT incompleta (`H-AUT-01`), claves fijas (`H-USU-20`), falta de TLS verificado/CORS/`helmet`/auditoría de dependencias (`H-TEC-20`), PII en logs o `email` expuesto en API a `Gerente` incumpliendo Ley N.° 29733 (`H-CLI-01`) (`CHG-02`, `CHG-04`, `CHG-21`, `CHG-22`, `CHG-25`).
3. **Integridad y continuidad:** falta de verificación en PostgreSQL real de idempotencia (`H-VEN-01`), locks (`H-CAJ-04/20`, `H-INV-04/22`), aritmética/paginación/reportes (`H-VEN-20/21`, `H-REP-01/04`) y corte BD `503` (`H-AUT-21`) (`CHG-05..09`, `CHG-15`).
4. **Operación real:** datos reales de empresa en `Configuracion` sin fallback `EMPRESA DE PRUEBA` (`H-CFG-01`), snapshot inmutable en `Venta` (`H-VEN-04`), inventario y fondo inicial conciliados en tienda y zona `America/Lima` probada (`CHG-14`, `CHG-17`, `CHG-19`, `CHG-22`, `CHG-26`).
5. **Recuperación y soporte:** falta de `/api/health` con monitoreo/alerta probada, soporte asignado o **acta de restauración probada de respaldo cifrado en BD aislada** con RTO medido (`CHG-02`, `CHG-11`, `CHG-26`).
6. **Entrega del software:** falta de migraciones versionadas, rewrite SPA sin 404 (`H-TEC-21`), smoke test en destino autorizado, ensayo de rollback o medición de tiempos de venta/stock bajo carga (`CHG-02`, `CHG-03`, `CHG-25`, `CHG-26`).
7. **Prestaciones externas:** cualquier servicio externo ofrecido en producción (SMTP, RENIEC/SUNAT, Yape/IziPay, PSE/OSE SUNAT con CDR) sin contrato, credenciales separadas y prueba real/sandbox verificada — o sin exclusión explícita reflejada en UI (`CHG-17`, `CHG-18`, `CHG-21`, `CHG-27`).

---

## 9. Comandos reales ejecutados, riesgos, bloqueos y entrada de Fases 03 y 04

### 9.1 Comandos y comprobaciones reales ejecutados en Fase 02

| Entorno / Herramienta | Comando / verificación ejecutada | Resultado real observado |
| --- | --- | --- |
| Git sobre copia local (`codex/fase-02-revision`) | `git status -su`, `git diff --stat`, `git diff --stat d9a0153786dec603f433ae0b0ced213d9f472ecb 120bc270b77333d8702fcfd493f48e769217429f -- client server api package.json vercel.json` | Exit code `0`. Cero cambios en archivos rastreados; código idéntico entre `main` y `fase-01`; únicamente existen los 14 archivos nuevos en `docs/revision/`. |
| Node.js `v24.13.0` (expresiones puras aisladas, sin `server/app.js`, sin `node_modules` ni BD) | Evaluación directa de expresiones extraídas de `venta.controller.js:151,159,210`, `VentasPage.jsx:20-38,394,404-405,434`, `caja.controller.js:32,88-89` (registrado en [`areas/ventas-caja.md`](areas/ventas-caja.md) §1.5) | Exit code `0`. **Reproducido:** `3 * 1.10 === 3.3000000000000003 > 3.30` (`falta: '0.00'`, `H-VEN-20`); `sanitizarMontoRecibido('6,99') === '699'` y `'1.200,50' → '1.20'` (`H-VEN-24`); `parseFloat('500abc') === 500` (`H-CAJ-22`); `(0) \|\| 99 === 99` (`H-VEN-06`). |
| Evidencia aislada retomada de Fase 01 (`120bc270`) | Lectura de [`../ingenieria-inversa/actual/ejecuciones.md`](../ingenieria-inversa/actual/ejecuciones.md) (`CP-EVI-01..07`) | Confirma reproducción previa de `H-QA-01` (`CP-EVI-04`), `H-QA-03` (`CP-EVI-05`), `H-REP-01` en SQLite (`CP-EVI-06`) y desfase UTC QR `H-VEN-04` (`CP-EVI-07`). |
| Verificación documental en Node.js `v24.13.0` | Validación automatizada de anclas, enlaces relativos y conteos en `docs/revision/*.md` | Exit code `0`. `34/34` `MAP-*`, `44/44` `FL-*`, `66/66` `H-*`, `32/32` `DEC-*`, `47/47` `CA-*-OBJ`, `28/28` `CHG-*`, `28/28` `PU-*`, `19/19` `PI-*`, `6/6` `E2E-*`, `26/26` `UAT-*` y **0 enlaces/anclas rotos**. |
| Servidor, PostgreSQL, Playwright, `.env` | **No ejecutados en Fase 02** (prohibición expresa de lectura/diseño sin entorno aislado) | Quedan como bloqueados/pendientes para Fases 03 y 04 (`PI-*` PostgreSQL real y `E2E`/`UAT` navegador). |

### 9.2 Estado actual de los dos dictámenes independientes (`SHA d9a01537...`)

- **Dictamen 1 · Demostración académica:** **`No apto / pendiente`** *(requiere instalar CI/CD y PostgreSQL desechable en Fase 03 y ejecutar pruebas + `CHG-01` + bloqueadores técnicos en Fase 04)*.
- **Dictamen 2 · Apertura comercial / publicación en producción:** **`No apto / bloqueado`** *(bloqueado en las 7 condiciones del Acta de apertura; requiere resolución humana de las 23 `DEC-*` pendientes, remediación de seguridad/concurrencia/infraestructura, respaldo restaurado y acreditación o exclusión de integraciones externas)*.

### 9.3 Riesgos abiertos y partes bloqueadas

1. **Bloqueado por falta de entorno aislado (hasta Fase 03):** confirmación en ejecución real de las hipótesis de PostgreSQL y concurrencia (`H-CAJ-20` error `0A000`, `H-CAJ-04`, `H-VEN-21`, `H-INV-04`, `H-INV-22`, `H-REP-01` en PostgreSQL real) y recorridos Playwright (`E2E-ROL-01..05`, `E2E-COM-01`, `UAT-QA-01..13`).
2. **Bloqueado por decisiones humanas pendientes (`23 DEC-*`):** fondo mínimo `S/ 100` vs `S/ 500` (`DEC-CAJ-01`), UX de error `/caja/activo` (`DEC-CAJ-02`), movimientos manuales en `/caja` (`DEC-CAJ-03`), rotulación interna vs OSE SUNAT (`DEC-DOC-01`), política Yape y reembolso (`DEC-VEN-01`/`03`), corte «vence hoy» y costos (`DEC-INV-01`/`20`/`21`, `DEC-REP-01`), parciales/RUC 10 (`DEC-SOL-20`, `DEC-PRV-20`, `DEC-CFG-01`), alcance de `/clientes` y `Gerente` (`DEC-CLI-01`, `DEC-DAS-01`/`02`, `DEC-USU-01`), y políticas de sesión/SMTP (`DEC-AUT-01`/`02`).
3. **Riesgo de no-bloqueo:** las tareas técnicas de Oleadas 0–2 (`CHG-01` a `CHG-13`, más `CHG-25`) **no quedan detenidas** por las 23 `DEC-*` comerciales pendientes y pueden planificarse/ejecutarse de inmediato en Fases 03 y 04.

### 9.4 Entrada directa para el Chat 03 (CI/CD e Infraestructura) y el Chat 04 (Pruebas y Correcciones)

**Checklist de entrada para Fase 03 (`docs/Prompts/03-ci-cd.md`):**
1. Leer [`plan-de-correccion.md`](plan-de-correccion.md) (`CHG-02`, `CHG-03`, `CHG-25`), [`definition-of-done.md`](definition-of-done.md) (`DOD-TIPO-D`, `DOD-TIPO-E`) y [`areas/acceso-seguridad-infra.md`](areas/acceso-seguridad-infra.md) §7.
2. Separar `server/app.js` de `sequelize.sync({ alter: true })` y `seedAdmin()` (`H-TEC-01`, `H-USU-20`), introducir migraciones versionadas, exponer `GET /api/health` validando PostgreSQL (`200`/`503`) y sanear `vercel.json` (SPA fallback) y manifiestos (`H-TEC-21`).
3. Levantar PostgreSQL desechable (Docker/Compose) + workflow CI que ejecute build, validación documental, `PU-*`, `PI-*` (PostgreSQL real) y `E2E`/`UAT` Playwright sin `continue-on-error` ni suites omitidas, archivando reportes saneados por SHA.

**Checklist de entrada para Fase 04 (`docs/Prompts/04-pruebas-y-cierre.md`):**
1. Leer [`pruebas-unitarias.md`](pruebas-unitarias.md) (`28 PU-*`, `19 PI-*`), [`pruebas-de-usuario.md`](pruebas-de-usuario.md) (`6 E2E-*`, `26 UAT-*`), [`trazabilidad-objetivo.md`](trazabilidad-objetivo.md) y [`decisiones.md`](decisiones.md).
2. Implementar primero las pruebas protectoras e inmediatas (`16 PU-*`, `6 PI-*` 100 % inmediatas incl. `PI-VEN-02` independiente de `DEC-CAJ-02` y `PI-CAJ-01` sobre PostgreSQL real) y ejecutar **`CHG-01`** (`H-QA-03`/`DEC-QA-03` `aceptada`) con `PU-MSG-01` + `UAT-QA-03` para probar el ciclo completo de extremo a extremo.
3. Avanzar Oleada 2 (`CHG-04..CHG-13`) sin esperar decisiones comerciales; incorporar Oleada 3 (`CHG-14..CHG-24`) únicamente para las `DEC-*` resueltas por el docente/propietario, dejando explícitamente marcadas como `pendiente` las ramas sin decisión humana y completando los dos dictámenes independientes de [`definition-of-done.md`](definition-of-done.md) §6.
