# Planificación Viva, Arquitectura de Invariantes y Trazabilidad Total — Minimarket

> **Fuente viva única y autosuficiente de verdad:** este documento gobierna íntegramente las reglas de negocio, cumplimiento normativo peruano, invariantes transaccionales, integración con **Pasarela Digital Flow Perú**, trazabilidad estática descrita en la sección 5 y evidencia ejecutable del sistema Minimarket (`16` módulos de gestión + módulo pasarela Flow Perú · `19` rutas UI · `93` endpoints API · `17` tablas PostgreSQL · `5` roles).
> **Cadena de commits sellados (`fase-03-cicd`):** Base `b43dfc92abf482602233d80c0895ec31c27390c4` → Bloque 1 `6020ead266d761a6180c041483b6ac4f78f06da1` → Bloque 2 `50286d7387b7aba859b7bae3f9c8010c04c9f2bd` → Bloque 3 `66a8347a6862629d42c693a373ffad8d2da2a873` → Bloque 4 `228e59f9f065ee5ae424e5ed936e4c73753fc33b` (base `785fb75`) → Pasarela Flow Perú `39b4d88` → **Conciliación de reembolsos y trazabilidad `e008dcb`**.
> **Verificación estática** · `node scripts/verify-plan-traceability.mjs` contrasta las tablas 5.2–5.6 con React, Express, las migraciones y el inventario de suites. La prueba del propio verificador se ejecuta con `npm run test:unit -- tests/unit/trazabilidad-plan.test.mjs`.
> **Política de archivo histórico congelado:** `docs/Planificacion_Minimarket_Por_Modulos.xlsx` *(contiene errores e inconsistencias heredadas del proyecto original)*, `docs/ingenieria-inversa/`, `docs/revision/`, `docs/operaciones/`, `PROYECTO_CONTEXTO.md` y `binary-exploring-narwhal.md` se conservan intactos únicamente en modo lectura como archivo histórico y **no rigen el sistema actual**.

---

## 1. Arquitectura, Roles y Alcance Real del Sistema

### 1.1 Pila tecnológica y convenciones de estado
- **Backend:** Express 5 (`server/app.js`, `X-Powered-By` deshabilitado, límite JSON `1 MB`, middleware global anti-500 en `server/middlewares/validacionHttp.middleware.js`), Sequelize ORM sobre **PostgreSQL** (`17` tablas, migraciones reversibles `0001`..`0010` en `scripts/db/migrations/`), autenticación JWT (`12h`, `session_version`), `bcryptjs`, consulta RENIEC/SUNAT (`server/services/consulta.service.js`), auditoría Ley N.° 29733 (`server/services/auditoria.service.js`) y pasarela digital Flow Perú (`server/services/flow.service.js`).
- **Frontend:** React + Vite SPA (`client/dist`), enrutamiento en `client/src/App.jsx` (`19` rutas), generación de comprobantes internos con QR en `America/Lima` (`client/src/utils/comprobante.js`) y exportación PDF real (`jsPDF` + `jspdf-autotable`) y CSV UTF-8 con BOM `\uFEFF` (`client/src/modules/reportes/ReportesPage.jsx`).
- **Marcadores de evolución:** **`[Base]`** (`b43dfc9`) · **`[Bloque 1 · 6020ead]`** · **`[Bloque 2 · 50286d7]`** · **`[Bloque 3 · 66a8347]`** · **`[Bloque 4 · 228e59f]`** · **`[Cierre Final · 39b4d88]`** · **`[Fuera de alcance]`**.

### 1.2 Los 5 roles y herencia RBAC
En backend (`verificarRol` en `server/middlewares/auth.middleware.js`) y frontend (`rolSatisface` en `client/src/utils/roles.js`), **`SuperAdmin` satisface automáticamente todo permiso otorgado a `Administrador`**, sumando control exclusivo sobre mutaciones en `Usuarios` y acceso exclusivo a `Logs de Acceso`. Los 5 roles comparten el modal «Cambiar mi contraseña» (`PATCH /api/usuarios/me/password`).

| Rol | Pantalla inicial (`LoginPage.jsx`, `PrivateRoute.jsx`) | Alcance real verificado |
|---|---|---|
| **`SuperAdmin`** | `/dashboard` | Gobierno total: única cuenta con CRUD/activación/cambio de rol/cierre forzado de sesión en `/usuarios` y acceso exclusivo a `/logs-acceso` (`GET /api/logs-acceso`, `POST /api/logs-acceso/depurar-retencion`). Opera caja propia y egresos manuales; no puede auto-aprobar ni forzar cierre de su propio turno (`403`). |
| **`Administrador`** | `/dashboard` | Operación completa de negocio (catálogo, inventario, proveedores, clientes con correo, configuración tributaria/caja, reportes, conciliación Yape, reembolsos/anulaciones y caja). Estricto **solo lectura** en `/usuarios` (`403` en mutaciones) y **sin acceso** a `/logs-acceso` (`403` API y redirección a `/dashboard`). |
| **`Almacenero`** | `/inventario` | Gestión operativa de catálogo (sin eliminar categorías ni desactivar proveedores), **primera carga histórica única** de producto nuevo en Inventario (`403` si ya tuvo entradas aun con `stock = 0`), bajas, ajustes y creación/recepción de solicitudes. |
| **`Vendedor`** | `/ventas` | Abre/cierra su propio turno en `/caja` (fondo mínimo configurable `S/ 100.00`), registra `Ingreso` de sencillo (`Egreso` oculto y `403`), cobra en `/ventas` (Efectivo, Flow Perú digital y Yape manual), emite comprobante interno y consulta solo sus propias ventas en `/ventas/historial` (sin anular ni conciliar). |
| **`Gerente`** | `/dashboard` | Supervisión financiera/comercial: Dashboard, Reportes (conciliación nocturna + CSV/PDF auditado), aprobación/rechazo de Solicitudes, aprobación y cierre forzado de turnos ajenos en Historial Caja, conciliación Yape, anulación y reembolsos Flow en Historial Ventas, y consulta **solo lectura** en `/productos` (`+ Ver lotes`), `/ventas` (vista limpia sin carrito) y `/clientes` (**sin columna ni atributo JSON `email`** por Ley N.° 29733). |

<a id="limites-honestos"></a>
### 1.3 Límites honestos `[Fuera de alcance]`
1. **Sin facturación electrónica SUNAT / OSE / PSE:** el sistema no emite XML UBL 2.1, no firma con certificado digital tributario, no envía a OSE/SUNAT ni recibe CDR; tampoco genera Notas de Crédito Electrónicas ni Comunicación de Baja. Toda vista/PDF porta **«Comprobante interno de venta — Sin validez tributaria SUNAT»** (`COMPROBANTE ANULADO — SIN VALOR` al anular).
2. **Pasarela digital Flow Perú vs. contingencia manual Yape/IziPay:** los pagos digitales en línea integrados operan server-to-server con **Flow Perú** (`POST /api/pagos/flow/*`, firma `HMAC-SHA256`, `getStatus`, webhooks idempotentes y `refund/create` sin almacenamiento local de tarjetas). En paralelo, se conserva **Yape / IziPay POS manual** como contingencia donde el cajero digita manualmente una referencia de 6 dígitos que nace `Pendiente de verificar` hasta conciliación supervisada (`PATCH /api/ventas/:id/verificar-yape`), sin API bancaria directa con Yape/Plin.
3. **Sin devolución ni canje de mercadería a proveedor:** no existen rutas de notas de retorno a distribuidores; los reingresos por anulación comercial solo ocurren por anulación de venta vigente cuando el lote no está vencido (`INV-06`).
4. **Sin venta a granel decimal ni conversión de empaques:** stock y consumo FEFO operan exclusivamente en **unidades enteras**.
5. **Sin rol de Compras independiente ni exportación `.xlsx` nativa:** el flujo se divide entre `Almacenero` y `Gerente`/`Administrador`; la exportación tabular se entrega en **CSV UTF-8 con BOM (`\uFEFF`)** y **PDF binario real**.

---

## 2. Cumplimiento Normativo Peruano y Aclaración `HU-VEN-03`

### 2.1 Marco normativo implementado en UI, API y PostgreSQL
- **[NOR-MONEDA] Moneda oficial `S/` (Ley N.° 30381 / BCRP):** cero apariciones de `S/.` o `S./` en pantalla, PDF ni CSV. Cálculos monetarios ejecutados en **centavos enteros** (`server/utils/dinero.js`, `client/src/utils/format.js` y `client/src/utils/comprobante.js`), garantizando `gravadaCentavos + igvCentavos === totalCentavos`.
- **[NOR-BOLETA] Comprobante interno vs. Art. 8, numeral 3.10 R.S. N.° 007-99/SUNAT:** boletas `> S/ 700.00` (ej. `S/ 700.01`) **o** de cualquier monto menor cuando el comprador solicita identificación (`identificacion_solicitada = true`, ej. `S/ 50.00`) exigen obligatoriamente **`apellidos`**, **`nombres`**, **`tipo_documento`** (`DNI` | `CE` | `Pasaporte`) y **`numero_documento`** (`400` si falta alguno); boletas `<= S/ 700.00` sin solicitud emiten sin datos de adquirente. Toda copia de venta `Anulada` lleva sello rojo **`COMPROBANTE ANULADO — SIN VALOR`**, motivo/fecha y prefijo de archivo `ANULADO_`.
- **[NOR-RUC] Validación SUNAT RUC `10` / `20`:** dígito verificador **Módulo 11** (`server/utils/ruc.js`), bloqueo total sin bypass ante estados desfavorables (`BAJA DE OFICIO`, `NO HABIDO`, suspensión) en Proveedores y exigencia estricta de **`estado === 'ACTIVO'` y `condicion === 'HABIDO'`** en Facturas (`INV-04`), respetando bloqueo NRUS (`emite_factura = false`).
- **[NOR-PRIV] Protección de Datos Personales (Ley N.° 29733 y Art. 46.3 D.S. N.° 016-2024-JUS):** retención diferenciada (`datos_personales_art46_3` **>= 2 años** UTC con consulta inmediata exclusiva `SuperAdmin` vs. `operativo_comercial` **180 días** con `ip = NULL`); clasificación dinámica y bloqueo **fail-closed (`503`)** en `POST /api/logs-acceso/exportacion`; eliminación de `email` en JSON/búsqueda de Clientes para `Gerente`; cero contraseñas, códigos, JWT, DNI/RUC ni llaves `FLOW_*` en logs o respuestas.
- **[NOR-FECHA] Zona horaria oficial `America/Lima` (`UTC-5`):** cortes diarios `[>= inicio, < finExclusivo)` en reportes, historial y auditoría (`server/utils/fechas.js`), regla sanitaria FEFO **`fecha_vencimiento <= hoyPeru()` = Vencido** (no vendible, no ingresable y no reponible al anular), y estampado de fecha QR en hora peruana.

### 2.2 Nota histórica única de desambiguación (`HU-VEN-03`)
- En la prueba local histórica [`tests/historias/HU-VEN-03.test.mjs`](../tests/historias/HU-VEN-03.test.mjs) (`6/6 PASSED`), **`HU-VEN-03` corresponde a Cobro en Efectivo** (validación de monto recibido, vuelto exacto en centavos, control de efectivo disponible en caja, descuento FEFO y emisión de Boleta). En archivos históricos congelados de Fase 01/02 el código `HU-VEN-03` designaba Yape; en el sistema vivo **Cobro en Efectivo = `HU-VEN-03`**, **Cobro con Yape manual = `HU-VEN-04`** y **Cobro digital = Pasarela Flow Perú (`FLOW`)**.

---

## 3. Catálogo Formal de Invariantes y Cierre de Huecos (`INV-01`..`INV-12`)

| ID | Regla e invariante verificado | Capa(s) que lo garantizan | Prueba automatizada |
|---|---|---|---|
| **`INV-01`** *(Hueco #1)* | **Reutilización exacta de abono Yape (`Reutilizar_Abono`):** solo se reutiliza en una nueva venta si la venta origen está `Anulada`, su `estado_abono_yape === 'vigente'`, **el monto coincide al centavo (`montoPrevioCentavos === montoTotalCentavos`)** y pertenece al **mismo `turno_id`** (`400` en otro turno o distinto importe). Al emitir la nueva venta vincula `venta_reemplazada_id` y marca la previa `'reutilizado'`. | `venta.controller.js` (`registrar`) + `bloque3`/`invariantes-negocio` | `tests/integration/invariantes-negocio.test.mjs` (`Huecos #1..#4`) |
| **`INV-02`** *(Hueco #2)* | **Gaveta física jamás negativa:** toda anulación que genere egreso en efectivo (`metodo_pago = 'Efectivo'`, Yape devuelto en `'Efectivo'`, o Flow devuelto en `'Efectivo'`) valida `efectivoDisponibleCentavos >= montoCentavos` dentro de `FOR UPDATE` sobre `Turno` (`400` si no alcanza). | `venta.controller.js` (`anular`) + `caja.service.js` | `tests/integration/invariantes-negocio.test.mjs` (`Huecos #1..#4`) |
| **`INV-03`** *(Hueco #3)* | **Sin `producto_id` duplicado en carrito/orden:** rechaza con `400` cualquier payload con el mismo `producto_id` repetido en `items[]`, impidiendo saltarse topes de stock por línea. | `venta.controller.js` (`registrar`) + `flow.controller.js` (`crearOrden`) | `tests/integration/invariantes-negocio.test.mjs` (`Huecos #1..#4`) |
| **`INV-04`** *(Hueco #4)* | **Factura requiere RUC `ACTIVO` y `HABIDO` verificado:** valida Módulo 11 SUNAT (`10`/`20`) y consulta SUNAT exigiendo `resultado === 'encontrado'` + **`estado === 'ACTIVO'`** + **`condicion === 'HABIDO'`** (nulo/vacío/baja/no habido → `400`). | `venta.controller.js`, `flow.controller.js`, `consulta.controller.js`, `VentasPage.jsx` | `tests/integration/invariantes-negocio.test.mjs` (`Huecos #1..#4`) |
| **`INV-05`** *(Hueco #5)* | **IGV exacto en centavos + Copia Anulada rotulada:** `calcularDesglose` garantiza `gravadaCentavos + igvCentavos === totalCentavos` sin pérdida de redondeo; `construirNombreArchivoComprobante` antepone `ANULADO_` y `construirHtmlComprobante` imprime banner rojo `COMPROBANTE ANULADO — SIN VALOR` con motivo/fecha; botón **«Descargar copia ANULADA PDF»** habilitado en detalle. | `client/src/utils/comprobante.js`, `HistorialVentasPage.jsx` | `tests/unit/flow-y-cierre.test.mjs` + `tests/e2e/cierre-flow-invariantes.spec.mjs` (`E2E-C1`) |
| **`INV-06`** *(Hueco #6)* | **Sanidad FEFO en devoluciones (`reponer_stock` explícito):** `anular` exige `typeof decision.reponer_stock === 'boolean'` (`400` si falta); `revertirConsumo(..., { rechazarSiLoteVencido: true })` **prohíbe reponer al stock vendible** cualquier lote con `fecha_vencimiento <= hoyPeru()` (`400`), obligando a marcar merma (`reponer_stock: false` + `motivo_perdida`). Preserva `Producto.stock === SUM(EntradaMercaderia.cantidad_restante)`. | `venta.controller.js` (`anular`), `inventario.service.js` (`revertirConsumo`) | `tests/integration/invariantes-negocio.test.mjs` (`Huecos #6 y #7`) |
| **`INV-07`** *(Hueco #7)* | **Bloqueo de mutación de `maneja_vencimiento` con saldo/lotes y anti mass-assignment:** `PUT /api/productos/:id` toma `FOR UPDATE` sobre `Producto`, exige booleano estricto en `maneja_vencimiento` y bloquea cambiarlo mientras `stock > 0` o existan lotes con `cantidad_restante > 0` (`400`); ignora campos no permitidos (`stock`, `activo`). | `producto.controller.js` (`actualizar`) | `tests/integration/invariantes-negocio.test.mjs` (`Huecos #6 y #7`) |
| **`INV-08`** *(Flow Firma)* | **Autenticación HMAC-SHA256 y cero secretos expuestos:** parámetros ordenados alfabéticamente firmados con `FLOW_SECRET_KEY` (`crypto.createHmac('sha256')`), jamás expone `FLOW_API_KEY` ni `FLOW_SECRET_KEY` en respuestas (`GET /api/pagos/flow/config`), HTML o logs. Variables leídas: `process.env.FLOW_API_URL`, `FLOW_API_KEY`, `FLOW_SECRET_KEY`, `FLOW_CURRENCY`, `FLOW_PAYMENT_METHOD`, `FLOW_URL_CONFIRMATION`, `FLOW_URL_RETURN`, `FLOW_URL_REFUND_CALLBACK` y `FLOW_TIMEOUT_MS`. El simulador de pruebas admite `FLOW_MOCK_MODE`. | `server/services/flow.service.js`, `flow.controller.js` | `tests/unit/flow-y-cierre.test.mjs` + `tests/integration/invariantes-negocio.test.mjs` (`Flow Perú`) |
| **`INV-09`** *(Flow Anti-Spoof)* | **Bloqueo directo en `/api/ventas`:** `POST /api/ventas` rechaza con `400` cualquier intento de crear venta con `metodo_pago = 'Flow'`. Toda venta Flow nace exclusivamente desde `/api/pagos/flow/*` tras confirmación server-to-server `getStatus` (`status === 2`). | `venta.controller.js` (`registrar`), `flow.controller.js` (`confirmarPagoFlowPorToken`) | `tests/integration/invariantes-negocio.test.mjs` (`Flow Perú`) |
| **`INV-10`** *(Flow Concurrencia)* | **Confirmación idempotente con `FOR UPDATE` + `SAVEPOINT sp_flow_venta`:** webhooks paralelos (`Promise.all`) y retorno del usuario se serializan con `FOR UPDATE` sobre `PagoFlow` + índice único parcial `ventas_flow_order_completada_unique`, creando exactamente 1 venta (`[200, 200]`). Si durante el checkout se agota/vence el stock o se cierra el turno, hace `ROLLBACK TO SAVEPOINT sp_flow_venta`, conserva la transacción y persiste `PagoFlow.estado = 'Conflicto'` con motivo técnico, habilitando **`POST /api/pagos/flow/:token/reembolsar`** (`refund/create`). | `flow.controller.js`, `pagos_flow` (`0007`) | `tests/integration/invariantes-negocio.test.mjs` (`Flow Perú`) |
| **`INV-11`** *(Flow Contable)* | **Canal Flow separado de gaveta y en `Cobro confirmado`:** pagos Flow incrementan `Cobro confirmado` (junto a Efectivo y Yape conciliado) en Reportes (pantalla, CSV y filas visuales PDF) sin alterar `monto_esperado_efectivo` ni `monto_esperado_yape` ni `esperado_caja` cuando Flow=0. | `reporte.controller.js`, `caja.service.js`, `utils/caja.js`, `ReportesPage.jsx`, `CajaPage.jsx` | `tests/unit/flow-y-cierre.test.mjs` + `tests/e2e/cierre-flow-invariantes.spec.mjs` (`E2E-C1`) |
| **`INV-12`** (Flow) | Se valida turno, venta y FEFO antes del envío. Cada orden tiene una reserva durable. La anulación comercial y la devolución digital son estados distintos. Solo refunded confirmado por refund/getStatus genera un movimiento Flow y cuenta en Dinero devuelto. Una respuesta incierta queda por conciliar. El efectivo exige saldo y ausencia de reembolso digital iniciado. | venta.controller.js, reembolsoFlow.service.js, HistorialVentasPage.jsx, pagos_flow, ventas, movimientos_caja (0008) | tests/integration/invariantes-negocio.test.mjs y E2E-C3 |

---

## 4. Guía Funcional y Reglas Vigentes de los 16 Módulos + Pasarela Flow Perú

> **Resumen operativo consolidado:** conserva integralmente todas las reglas aprobadas e implementadas en Bloques 1–4 (`DEC-INV-01..22`, `DEC-PRO-20`, `DEC-DAS-01..02`, `DEC-SOL-20`, `DEC-REP-01..03`, `DEC-PRV-20`, `DEC-CAT-20`, `DEC-CAJ-01..03`, `DEC-VEN-01..03`, `DEC-DOC-01`, `DEC-MSG-01`, `DEC-AUT-01..02`, `DEC-USU-01`, `DEC-CLI-01`, `DEC-CFG-01`, `DEC-LOG-01`) más los invariantes de cierre (`INV-01..12`).

- **4.1 Acceso y Sesiones (`/login`, `/reset-password` · `/api/auth/*`):** JWT `12h` (`session_version` único), bloqueo 5.º intento fallido `15 min` con `FOR UPDATE`, `LOWER(email)` exacto, `503` si cae PostgreSQL en `verificarToken`, protección `bfcache`/botón Atrás (`MainLayout` sin `replace: true` en logout + aviso turno abierto para `Vendedor`/`Administrador`/`SuperAdmin`), revocación inmediata al cambiar rol (`401` + banner sin carrera vía `win.__minimarketRedirecting401`), recuperación 6 dígitos CSPRNG guardada con bcrypt antes de SMTP + limitador NAT (`IP + email`), y modal «Cambiar mi contraseña» (`PATCH /api/usuarios/me/password`).
- **4.2 Dashboard (`/dashboard` · `/api/reportes/*`, `/ventas`, `/productos`, `/caja/historial`, `/inventario/solicitudes`):** 6 KPIs paralelos (`Promise.allSettled`), `Sin Stock` y `Stock Crítico` sobre `stock_vigente` con aviso de unidades vencidas, corte `America/Lima`, navegación directa para `Gerente` a `/productos` (solo lectura) y `/caja/historial`, moneda `S/` y enteros sin `.00`.
- **4.3 Usuarios (`/usuarios` · `/api/usuarios/*`):** CRUD, cambio de rol con revocación, desactivar/reactivar (mensajes corregidos `desactivado`/`reactivado`) y `forzar-cierre-sesion` reservados a **`SuperAdmin`**; **`Administrador` estricto solo lectura** (`403` en mutaciones); protección de último `SuperAdmin` activo.
- **4.4 Logs de Acceso (`/logs-acceso` · `/api/logs-acceso*` · `SuperAdmin` exclusivo):** consulta paginada (`403` a `Administrador` y demás roles, oculto en menú); retención **`datos_personales_art46_3`** (`>= 2 años` UTC, IP sanitizada) vs **`operativo_comercial`** (`180 días`, **`ip = NULL`** / `—`), ahora con **`PagoFlow`** en `ENTIDADES_VALIDAS` y 4 eventos Flow operativos (`flow_pago_iniciado`, `flow_pago_confirmado`, `flow_pago_conflicto`, `flow_reembolso_solicitado`) completando **27 eventos** en `server/services/auditoria.service.js`; **`POST /api/logs-acceso/exportacion`** fail-closed (`503` bloquea descarga ante caída) distinguiendo `datos_personales_exportacion` (`>= 2 años` + IP + periodo sin PII) de `reporte_exportado` anónimo (`180d`, `ip = null`); **`POST /api/logs-acceso/depurar-retencion`** con `dry_run` y reloj simulado en `NODE_ENV=test`.
- **4.5 Categorías (`/categorias` · `/api/categorias*`):** búsqueda con `escaparLike`, creación/edición (`SuperAdmin`/`Admin`/`Almacenero`), eliminación protegida si hay productos incluso inactivos (`400`, `Almacenero` recibe `403`), colisión `UNIQUE` → `409`.
- **4.6 Proveedores (`/proveedores` · `/api/proveedores*`, `/api/consulta/ruc/:ruc`):** validación Módulo 11 RUC `10`/`20` (`server/utils/ruc.js`), bloqueo duro sin bypass ante `BAJA DE OFICIO`/`NO HABIDO`/`no_encontrado`, alta manual excepcional auditada (`migración 0003`) **únicamente ante caída `503 SUNAT_NO_DISPONIBLE`** con motivo obligatorio; `desactivar`/`reactivar` veda `Almacenero` (`403`), `Gerente` solo lectura (`200`).
- **4.7 Productos (`/productos` · `/api/productos*`):** nacen con `stock = 0`; `stock_vigente` vs `stock_vencido` (`fecha_vencimiento <= hoyPeru()`); `ModalBaja` 6 motivos; validación estricta de precio y `codigo_barras = null` sin choque; **lock `FOR UPDATE` bloqueando cambiar `maneja_vencimiento` con saldo o lotes activos (`INV-07`)**; vista `Gerente` solo lectura + **`Ver lotes`** (`GET /api/inventario/entradas` `200`).
- **4.8 Inventario (`/inventario` · `/api/inventario/{entradas,bajas,ajustes}*`):** trazabilidad FEFO (`consumos_lote`), primera carga única histórica para `Almacenero` (`FOR UPDATE`, `403` luego), `fecha_vencimiento > hoyPeru()` al ingresar, `costo_unitario` opcional (`NULL`) editable luego por `Gerente`/`Admin`/`SuperAdmin` vía `PATCH /api/inventario/entradas/:id/costo`, `codigo_lote` editable, `parsearEnteroEstricto` en ajustes (`0` válido, `""`/`null`/`abc` → `400`).
- **4.9 Solicitudes (`/solicitudes` · `/api/inventario/solicitudes*`):** segregación cruzada (`Almacenero` crea/recibe, `Gerente` aprueba/rechaza, `Admin`/`SuperAdmin` ambos); recepción parcial `1..solicitada` serializada con `FOR UPDATE` generando exactamente 1 hija `Pendiente` (`Saldo de #ID`) con `solicitud_origen_id`.
- **4.10 Punto de Venta (`/ventas` · `POST /api/ventas`, `/api/pagos/flow/*`, `/api/consulta/*`, `/api/clientes/dni/:dni`):** máquina de **4 estados** en turno (`cargando`, `error_consulta`, `sin_turno`, `abierto`); bloqueo ante fallo de `/api/configuracion` (sin `EMPRESA DE PRUEBA`); vista limpia `VistaConsultaGerente` para `Gerente`; medios **Efectivo** (`centavos`, vuelto y gaveta, `Idempotency-Key`), **Yape manual** (`6` dígitos con ceros, invalidación al editar carrito, reutilización exacta de abono `INV-01`) y **Flow Perú** (`QR` + link checkout + auto-poll / verificación manual + retorno de navegador); validación Art. 8.3.10 R.S. 007-99/SUNAT (`> S/ 700.00` o solicitud expresa) y Factura RUC `ACTIVO`+`HABIDO` (`INV-04`, bloqueada en `NRUS`); anti-duplicado de `producto_id` (`INV-03`).
- **4.11 Historial de Ventas (`/ventas/historial` · `/api/ventas*`):** `Vendedor` aislado a sus ventas (`GET /api/ventas/:id` `403` si ajena); paginación con `distinct: true`; filtro y badges `Flow` + `Pendiente de verificar` / `Conciliado` (`PATCH /api/ventas/:id/verificar-yape`); anulación con `FOR UPDATE` en `Turno + Venta`, **`reponer_stock` booleano obligatorio bloqueando lotes vencidos (`INV-06`)**, validación de saldo efectivo (`INV-02`), devoluciones Yape (`Efectivo` / `Extorno_Yape` / `Reutilizar_Abono`) y Flow (`Reembolso_Flow` / `Efectivo`, `INV-12`), **snapshot inmutable** en detalle/PDF y botón **«Descargar copia ANULADA PDF»** (`ANULADO_`, sello rojo `COMPROBANTE ANULADO — SIN VALOR`, `INV-05`).
- **4.12 Mi Caja (`/caja` · `/api/caja/{abrir,cerrar,activo,movimientos}`):** apertura mínima configurable (`Configuracion.monto_minimo_apertura`, defecto `S/ 100.00` en centavos), 1 turno abierto por usuario (`turnos_usuario_abierto_unico`), `Ingreso` para todo cajero vs `Egreso` exclusivo `Administrador`/`SuperAdmin` con motivo y saldo suficiente, máquina de 4 estados, e indicador separado **`Total Flow Perú (pasarela)`** sin alterar gaveta ni Yape esperado (`INV-11`).
- **4.13 Historial de Caja (`/caja/historial` · `/api/caja/{historial,:id,:id/aprobar,:id/cerrar-forzado}`):** `aprobar` y `cerrar-forzado` con **segregación estricta** (cajero ≠ supervisor, `403` en propio turno), bloqueo `FOR UPDATE` sin `LEFT JOIN` (cero PG `0A000`), `ModalEgresoTurno` para `Administrador`/`SuperAdmin` y lista ordenada `createdAt ASC, id ASC`.
- **4.14 Reportes (`/reportes` · `/api/reportes/*`):** métricas separadas **`Ventas registradas`**, **`Cobro confirmado`** (`Efectivo + Yape conciliado + Flow confirmado`), **`Pendiente de verificar (Yape declarado)`** y **`Dinero devuelto`** (`Efectivo`, `Extorno digital Yape`, `Reembolso Flow`); margen bruto parcial por unidades con costo (`DEC-REP-01`) con CTE multilote; `stockCritico` sobre `stock_vigente` con `umbral=0` real; **conciliación por turno nocturno (`Cruza medianoche`)**; exportación PDF binario y CSV UTF-8 BOM atada estrictamente a `filtroAplicado` (con aviso si los inputs cambian sin pulsar «Aplicar filtros») y **auditoría dinámica fail-closed** vía `POST /api/logs-acceso/exportacion`.
- **4.15 Clientes (`/clientes` · `/api/clientes*`):** alta automática al emitir comprobante (DNI, RUC `10`/`20`, CE, Pasaporte + `apellidos`/`nombres`); conteo SQL exclusivo de ventas `Completada`; enlace en menú lateral para `SuperAdmin`/`Admin`/`Gerente`; **Ley N.° 29733**: para `Gerente`, la API omite totalmente la llave `email` y su búsqueda, y `PUT /api/clientes/:id` responde `403`.
- **4.16 Datos del Negocio (`/configuracion` · `/api/configuracion`):** ficha única `id=1` para `SuperAdmin`/`Administrador` (todos leen `GET`), RUC `10`/`20` Módulo 11, `igv` entero `[0..100]`, régimen `NRUS` fuerza `emite_factura = false`, bloqueo de cambio de series si existen ventas emitidas, `monto_minimo_apertura >= 0`, y propagación entre pestañas sin sobreescribir snapshots históricos.
- **4.17 Pasarela Digital Flow Perú (`pagos_flow` · `/api/pagos/flow/*`):** checkout Flow con correo explícito del comprador (`Pendiente` → `Pagado` | `Rechazado` | `Anulado` | `Conflicto` | `ReembolsoPendiente` | `ReembolsoRechazado` | `Reembolsado`), `GET /api/pagos/flow/config`, creación de orden/QR con `Idempotency-Key`, webhooks públicos (`confirmacion`, `reembolso-callback`) verificados consultando `getStatus` firmado HMAC-SHA256, retorno navegador (`GET`/`POST /retorno` → `/ventas?flow_token=...`), confirmación idempotente `/:token/confirmar`, consulta `/:token/estado`, y reembolso de conflictos `/:token/reembolsar`.

---

## 5. Trazabilidad entre controles, rutas, reglas, tablas y pruebas

### 5.1 Trazabilidad Adelante (Invariantes / Módulos → UI → API → BD → Pruebas)

| Bloque / Regla | UI (`client/src/`) | API (`server/routes/`) | Tablas / Migraciones BD | Cobertura verificada (`39b4d88`) |
|---|---|---|---|---|
| **Auth / RBAC / Usuarios / Logs (`DEC-AUT-*`, `DEC-USU-*`, `DEC-LOG-01`)** | `/login`, `/reset-password`, `/usuarios`, `/logs-acceso`, `/`, `*` | `/api/health`, `/api/auth/*`, `/api/usuarios/*`, `/api/logs-acceso*` | `usuarios`, `logs_acceso` (`0001`, `0005`, `0006`) | `auth-sessions.block1`, `auth-rbac.pu-aut-01`, `bloque3-auth-cli-cfg`, `bloque4-auditoria`, `bloque4-hardening`, `bloque1-criticos`, `bloque3-criticos`, `bloque4-auditoria-hostil`, `E2E-4`, `E2E-B3-4`, `E2E-B4-3`, `E2E-B4-4` |
| **Catálogo / Proveedores / Inventario / Solicitudes (`DEC-INV-*`, `DEC-SOL-*`, `DEC-PRV-20`, `DEC-CAT-20`, `INV-07`)** | `/categorias`, `/proveedores`, `/productos`, `/inventario`, `/solicitudes` | `/api/categorias*`, `/api/proveedores*`, `/api/productos*`, `/api/inventario/*`, `/api/consulta/ruc/:ruc` | `categorias`, `proveedores`, `productos`, `entradas_mercaderia`, `bajas_inventario`, `ajustes_inventario`, `solicitudes_reposicion`, `consumos_lote` (`0001`, `0003`) | `bloque2-catalogo-prov`, `bloque2-inventario-sol`, `bloque2-criticos` (`T1..T5`), `invariantes-negocio`, `E2E-B2-1..4` |
| **Ventas / Caja / Clientes / Config / Comprobantes (`INV-01..06`, `DEC-CAJ-*`, `DEC-VEN-*`, `DEC-DOC-01`, `DEC-CFG-01`, `DEC-CLI-01`)** | `/ventas`, `/ventas/historial`, `/caja`, `/caja/historial`, `/clientes`, `/configuracion` | `/api/ventas*`, `/api/caja/*`, `/api/clientes*`, `/api/configuracion`, `/api/consulta/dni/:dni` | `turnos`, `movimientos_caja`, `ventas`, `detalle_ventas`, `consumos_lote`, `clientes`, `configuracion` (`0001`, `0002`, `0004`, `0005`) | `HU-VEN-03` (`6/6`), `ventas-caja.block1`, `caja.pu-caj-01`, `bloque3-caja-ventas`, `flow-y-cierre`, `bloque1/3-criticos`, `ventas-sin-turno`, `venta-conciliada`, `invariantes-negocio`, `E2E-1`, `E2E-3`, `E2E-B3-1..3`, `smoke-y-sin-turno` |
| **Reportes / Dashboard (`DEC-REP-*`, `DEC-DAS-*`, Dinero confirmado)** | `/dashboard`, `/reportes` | `/api/reportes/*`, `/api/logs-acceso/exportacion` | `ventas`, `detalle_ventas`, `consumos_lote`, `bajas_inventario`, `entradas_mercaderia`, `turnos`, `movimientos_caja`, `logs_acceso` | `reportes-fechas.block1`, `bloque2-margen-dash`, `bloque3-reportes-qa`, `bloque4-reportes-dinero`, `bloque1/2/3/4-criticos`, `E2E-2`, `E2E-B2-3`, `E2E-B3-3`, `E2E-B4-1`, `E2E-B4-2`, `E2E-B4-4` |
| **Pasarela Flow Perú (`INV-08..12`)** | `/ventas`, `/ventas/historial`, `/caja`, `/reportes`, `/logs-acceso` | `/api/pagos/flow/*`, `PATCH /api/ventas/:id/anular` | `pagos_flow`, `ventas`, `movimientos_caja`, `logs_acceso` (`0007`) | `flow-y-cierre`, `invariantes-negocio` (`Flow Perú`), `cierre-flow-invariantes.spec.mjs` (`E2E-C1`, `E2E-C2`) |

### 5.2 Trazabilidad Inversa 100% de Rutas UI (`19/19` en `client/src/App.jsx`)

| # | Ruta UI | Componente / Acceso | Roles permitidos | Endpoints principales | Cobertura E2E / Unit |
|---:|---|---|---|---|---|
| 1 | `/` | `HomeRedirect` (redirección por rol) | Autenticado (todos) | `GET /api/auth/me` | `smoke-y-sin-turno` |
| 2 | `/login` | `LoginPage` | Público | `POST /api/auth/login` | `E2E-4`, `E2E-B3-4`, `smoke-y-sin-turno` |
| 3 | `/reset-password` | `ResetPasswordPage` | Público | `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` | `bloque3-auth-cli-cfg` |
| 4 | `/dashboard` | `DashboardPage` | `SuperAdmin`, `Administrador`, `Gerente` | `GET /api/reportes/*`, `GET /api/productos`, `GET /api/caja/historial`, `GET /api/inventario/solicitudes` | `E2E-B2-1`, `E2E-B3-3` |
| 5 | `/usuarios` | `UsuariosPage` | `SuperAdmin` (CRUD), `Administrador` (solo lectura) | `GET/POST/PUT/PATCH /api/usuarios/*` | `E2E-B3-4` |
| 6 | `/logs-acceso` | `LogsAccesoPage` | `SuperAdmin` (exclusivo) | `GET /api/logs-acceso`, `POST /api/logs-acceso/depurar-retencion` | `E2E-B4-3`, `E2E-B4-4` |
| 7 | `/categorias` | `CategoriasPage` | `SuperAdmin`, `Administrador`, `Almacenero` | `GET/POST/PUT/DELETE /api/categorias*` | `bloque2-catalogo-prov` |
| 8 | `/productos` | `ProductosPage` | `SuperAdmin`, `Administrador`, `Almacenero`, `Gerente` (solo lectura + lotes) | `GET/POST/PUT/PATCH /api/productos*`, `GET /api/inventario/entradas` | `E2E-B2-1`, `E2E-B3-3` |
| 9 | `/proveedores` | `ProveedoresPage` | `SuperAdmin`, `Administrador`, `Almacenero` | `GET/POST/PUT/PATCH /api/proveedores*`, `GET /api/consulta/ruc/:ruc` | `E2E-B2-4` |
| 10 | `/ventas` | `VentasPage` | `SuperAdmin`, `Administrador`, `Vendedor`, `Gerente` (solo lectura) | `POST /api/ventas`, `/api/pagos/flow/*`, `/api/productos/activos`, `/api/caja/activo`, `/api/configuracion`, `/api/consulta/*` | `E2E-1`, `E2E-B3-1`, `E2E-B3-2`, `E2E-C1`, `E2E-C2` |
| 11 | `/ventas/historial` | `HistorialVentasPage` | `SuperAdmin`, `Administrador`, `Gerente`, `Vendedor` (propias) | `GET /api/ventas`, `GET /api/ventas/:id`, `PATCH /api/ventas/:id/{anular,verificar-yape}`, `POST /api/pagos/flow/:token/reembolsar` | `E2E-2`, `E2E-B3-2`, `E2E-B4-1`, `E2E-C1` |
| 12 | `/inventario` | `InventarioPage` | `SuperAdmin`, `Administrador`, `Almacenero` | `/api/inventario/{entradas,bajas,ajustes}*` | `E2E-B2-1`, `E2E-B2-2` |
| 13 | `/solicitudes` | `SolicitudesPage` | `SuperAdmin`, `Administrador`, `Almacenero`, `Gerente` | `/api/inventario/solicitudes*`, `GET /api/proveedores` | `E2E-B2-2` |
| 14 | `/reportes` | `ReportesPage` | `SuperAdmin`, `Administrador`, `Gerente` | `GET /api/reportes/*`, `POST /api/logs-acceso/exportacion` | `E2E-2`, `E2E-B2-3`, `E2E-B3-3`, `E2E-B4-1..4`, `E2E-C1` |
| 15 | `/configuracion` | `ConfiguracionPage` | `SuperAdmin`, `Administrador` | `GET /api/configuracion`, `PUT /api/configuracion` | `E2E-B3-1`, `E2E-B3-2` |
| 16 | `/caja` | `CajaPage` | `SuperAdmin`, `Administrador`, `Vendedor` | `GET /api/caja/activo`, `POST /api/caja/{abrir,cerrar,movimientos}` | `E2E-B3-1`, `E2E-C1` |
| 17 | `/caja/historial` | `HistorialCajaPage` | `SuperAdmin`, `Administrador`, `Gerente` | `GET /api/caja/{historial,:id}`, `PATCH /api/caja/:id/{aprobar,cerrar-forzado}`, `POST /api/caja/movimientos` | `E2E-2`, `E2E-3` |
| 18 | `/clientes` | `ClientesPage` | `SuperAdmin`, `Administrador`, `Gerente` (sin email) | `GET /api/clientes`, `PUT /api/clientes/:id` | `E2E-B3-3`, `smoke-y-sin-turno` |
| 19 | `*` | `HomeRedirect` (ruta comodín) | Público / Autenticado | Redirige rutas inexistentes a `/` (o `/login` si no autenticado) | `smoke-y-sin-turno` |

### 5.3 Trazabilidad Inversa 100% de Endpoints API (`93/93` en `server/app.js` + `server/routes/*.js`)

| # | Endpoint exacto | Archivo de ruta | Roles permitidos | Regla / DB / Test principal |
|---:|---|---|---|---|
| 1 | `GET /api/health` | `server/app.js` | Público | Verifica PostgreSQL vivo (`200`/`503`) · `health-boot.pi-tec-01` |
| 2 | `POST /api/auth/login` | `auth.routes.js` | Público | Login bcrypt, lock 5.º fallo, `LOWER(email)` · `bloque1-criticos` |
| 3 | `POST /api/auth/logout` | `auth.routes.js` | Autenticado | Incrementa `session_version`, `sesion_activa=false` · `bloque1-criticos` |
| 4 | `GET /api/auth/me` | `auth.routes.js` | Autenticado | Perfil actual sin hashes; `503` si cae PG · `auth-sessions.block1` |
| 5 | `POST /api/auth/forgot-password` | `auth.routes.js` | Público | Hash bcrypt 6d en BD antes de SMTP + NAT · `bloque3-auth-cli-cfg` |
| 6 | `POST /api/auth/reset-password` | `auth.routes.js` | Público | Verifica 6d, sin DoS si `reset_code IS NULL` · `bloque3-auth-cli-cfg` |
| 7 | `POST /api/auth/reset/solicitar` | `auth.routes.js` | Público | Alias explícito de `forgot-password` · `bloque3-auth-cli-cfg` |
| 8 | `POST /api/auth/reset/confirmar` | `auth.routes.js` | Público | Alias explícito de `reset-password` · `bloque3-auth-cli-cfg` |
| 9 | `GET /api/usuarios` | `usuario.routes.js` | `SuperAdmin`, `Administrador` | Lista usuarios paginada/filtrable sin hashes · `bloque3-criticos`, `E2E-B3-4` |
| 10 | `GET /api/usuarios/:id` | `usuario.routes.js` | `SuperAdmin`, `Administrador` | Detalle usuario (`:id` INT4) · `bloque4-hardening` |
| 11 | `POST /api/usuarios` | `usuario.routes.js` | `SuperAdmin` | Alta usuario + `LogAcceso` Art. 46.3 · `bloque3-criticos`, `E2E-B3-4` |
| 12 | `PUT /api/usuarios/:id` | `usuario.routes.js` | `SuperAdmin` | Edita; cambio rol sube `session_version` · `bloque3-criticos`, `E2E-B3-4` |
| 13 | `PATCH /api/usuarios/me/password` | `usuario.routes.js` | Autenticado | Cambio propio clave + revoca sesión · `bloque3-criticos`, `E2E-B3-4` |
| 14 | `PATCH /api/usuarios/:id/forzar-cierre-sesion` | `usuario.routes.js` | `SuperAdmin` | Sube `session_version` + `cierre_forzado` · `bloque1-criticos` |
| 15 | `PATCH /api/usuarios/:id/desactivar` | `usuario.routes.js` | `SuperAdmin` | Protege último SuperAdmin + revoca JWT · `bloque1-criticos`, `E2E-B3-4` |
| 16 | `PATCH /api/usuarios/:id/reactivar` | `usuario.routes.js` | `SuperAdmin` | Reactiva + limpia bloqueo · `E2E-B3-4` |
| 17 | `GET /api/categorias` | `categoria.routes.js` | Autenticado | Lista con `escaparLike` · `bloque2-catalogo-prov` |
| 18 | `POST /api/categorias` | `categoria.routes.js` | `Admin`, `Almacenero` *(+SA)* | Alta única (`409` en duplicado) · `bloque2-criticos` |
| 19 | `PUT /api/categorias/:id` | `categoria.routes.js` | `Admin`, `Almacenero` *(+SA)* | Edición única (`409` en duplicado) · `bloque2-catalogo-prov` |
| 20 | `DELETE /api/categorias/:id` | `categoria.routes.js` | `Admin` *(+SA)* | Bloquea si hay productos (`400`); `403` Almacenero · `bloque2-catalogo-prov` |
| 21 | `GET /api/productos` | `producto.routes.js` | `Admin`, `Almacenero`, `Gerente` *(+SA)* | Catálogo enriquecido (`stock_vigente`, `stock_vencido`, `tiene_entradas`) · `bloque2-criticos`, `E2E-B3-3` |
| 22 | `GET /api/productos/activos` | `producto.routes.js` | Autenticado | Catálogo POS vendible (`stock_vigente`) · `bloque2-criticos`, `E2E-B2-1` |
| 23 | `GET /api/productos/vencer` | `producto.routes.js` | Autenticado | Próximos a vencer (`> hoyPeru()`) y vencidos separados · `bloque2-catalogo-prov` |
| 24 | `GET /api/productos/codigo/:codigo` | `producto.routes.js` | Autenticado | Búsqueda exacta escáner POS con `stock_vigente` · `bloque1-criticos` |
| 25 | `GET /api/productos/buscar-codigo/:codigo` | `producto.routes.js` | `Admin`, `Almacenero` *(+SA)* | Autocompletado externo 3 estados · `bloque3-reportes-qa` |
| 26 | `GET /api/productos/:id` | `producto.routes.js` | Autenticado | Detalle producto + stock vigente · `bloque4-hardening` |
| 27 | `POST /api/productos` | `producto.routes.js` | `Admin`, `Almacenero` *(+SA)* | Nace con `stock = 0`, `codigo_barras` null seguro · `bloque2-criticos` |
| 28 | `PUT /api/productos/:id` | `producto.routes.js` | `Admin`, `Almacenero` *(+SA)* | Lock `FOR UPDATE`, `INV-07` (`maneja_vencimiento`) · `invariantes-negocio` |
| 29 | `PATCH /api/productos/:id/desactivar` | `producto.routes.js` | `Admin`, `Almacenero` *(+SA)* | Desactivación lógica (`activo=false`) · `bloque2-catalogo-prov` |
| 30 | `PATCH /api/productos/:id/reactivar` | `producto.routes.js` | `Admin`, `Almacenero` *(+SA)* | Reactivación lógica (`activo=true`) · `bloque2-catalogo-prov` |
| 31 | `GET /api/proveedores` | `proveedor.routes.js` | `Admin`, `Almacenero`, `Gerente` *(+SA)* | Listado con `escaparLike` y auditoría manual · `bloque2-criticos`, `E2E-B2-4` |
| 32 | `GET /api/proveedores/:id` | `proveedor.routes.js` | `Admin`, `Almacenero`, `Gerente` *(+SA)* | Detalle proveedor (`:id` INT4) · `bloque4-hardening` |
| 33 | `POST /api/proveedores` | `proveedor.routes.js` | `Admin`, `Almacenero` *(+SA)* | RUC 10/20 Módulo 11 + SUNAT + alta manual auditada · `bloque2-criticos` (`T4`), `E2E-B2-4` |
| 34 | `PUT /api/proveedores/:id` | `proveedor.routes.js` | `Admin`, `Almacenero` *(+SA)* | Edición con validación RUC y E.164 · `bloque2-catalogo-prov` |
| 35 | `PATCH /api/proveedores/:id/desactivar` | `proveedor.routes.js` | `Admin` *(+SA)* | Baja lógica (`403` Almacenero) · `bloque2-catalogo-prov` |
| 36 | `PATCH /api/proveedores/:id/reactivar` | `proveedor.routes.js` | `Admin` *(+SA)* | Reactivación lógica (`403` Almacenero) · `bloque2-catalogo-prov` |
| 37 | `POST /api/ventas` | `venta.routes.js` | `Vendedor`, `Admin` *(+SA)* | Efectivo / Yape manual (`Idempotency-Key`, Art. 8.3.10, `INV-01..04`, `INV-09` bloquea Flow directo) · `HU-VEN-03`, `invariantes-negocio` |
| 38 | `GET /api/ventas` | `venta.routes.js` | `Vendedor` (propias), `Admin`, `Gerente` *(+SA)* | Paginación `distinct: true`, filtro método/fechas Lima · `bloque1-criticos`, `E2E-C1` |
| 39 | `GET /api/ventas/:id` | `venta.routes.js` | `Vendedor` (solo propia), `Admin`, `Gerente` *(+SA)* | Snapshot inmutable completo (`flow_*` incluido) · `bloque3-criticos`, `E2E-B3-2` |
| 40 | `PATCH /api/ventas/:id/verificar-yape` | `venta.routes.js` | `Admin`, `Gerente` *(+SA)* | Concilia Yape `Completada` (`403` Vendedor) · `bloque3-criticos`, `E2E-B4-1` |
| 41 | `PATCH /api/ventas/:id/anular` | `venta.routes.js` | `Admin`, `Gerente` *(+SA)* | `FOR UPDATE`, `INV-02/06/12` (`Efectivo`, `Extorno_Yape`, `Reutilizar_Abono`, `Reembolso_Flow`) · `invariantes-negocio`, `E2E-C1` |
| 42 | `GET /api/clientes` | `cliente.routes.js` | `Admin`, `Gerente` *(+SA)* | Conteo `Completada`; sin llave `email` para `Gerente` · `bloque3-criticos`, `E2E-B3-3` |
| 43 | `GET /api/clientes/dni/:dni` | `cliente.routes.js` | `Vendedor`, `Admin` *(+SA)* | Consulta local por DNI/CE/Pasaporte (`:dni` excluido de INT4) · `bloque4-hardening` |
| 44 | `PUT /api/clientes/:id` | `cliente.routes.js` | `Admin` *(+SA)* | Edita email + `datos_personales_modificacion` (`403` Gerente) · `bloque4-auditoria-hostil` |
| 45 | `POST /api/inventario/entradas` | `inventario.routes.js` | `Admin`, `Almacenero` *(1.ª vez, +SA)* | Crea lote (`> hoyPeru()`), lock `Producto FOR UPDATE` · `bloque2-criticos` (`T2`) |
| 46 | `PATCH /api/inventario/entradas/:id/costo` | `inventario.routes.js` | `Admin`, `Gerente` *(+SA)* | Completa `costo_unitario` posterior (`403` Vendedor/Almacenero) · `bloque2-criticos` (`T3`) |
| 47 | `GET /api/inventario/entradas` | `inventario.routes.js` | `Admin`, `Almacenero`, `Gerente` *(+SA)* | Historial lotes (soporta `Ver lotes` de Gerente) · `E2E-B3-3` |
| 48 | `POST /api/inventario/bajas` | `inventario.routes.js` | `Admin`, `Almacenero` *(+SA)* | 6 motivos (`Vencido`, `Dañado` exige lote, `Error de registro`) · `bloque2-criticos` (`T1`) |
| 49 | `GET /api/inventario/bajas` | `inventario.routes.js` | `Admin`, `Almacenero` *(+SA)* | Historial bajas `America/Lima` · `bloque1-criticos` |
| 50 | `POST /api/inventario/ajustes` | `inventario.routes.js` | `Admin`, `Almacenero` *(+SA)* | Conteo `parsearEnteroEstricto` (`0` válido) · `bloque2-criticos` (`T5`) |
| 51 | `GET /api/inventario/ajustes` | `inventario.routes.js` | `Admin`, `Almacenero` *(+SA)* | Historial ajustes `America/Lima` · `bloque1-criticos` |
| 52 | `POST /api/inventario/solicitudes` | `inventario.routes.js` | `Admin`, `Almacenero` *(+SA)* | Crea solicitud `Pendiente` (`403` Gerente) · `bloque2-criticos` (`T2`) |
| 53 | `GET /api/inventario/solicitudes` | `inventario.routes.js` | `Admin`, `Almacenero`, `Gerente` *(+SA)* | Lista con vínculo `solicitud_origen_id` · `E2E-B2-2` |
| 54 | `PATCH /api/inventario/solicitudes/:id/aprobar` | `inventario.routes.js` | `Admin`, `Gerente` *(+SA)* | Aprueba solicitud (`403` Almacenero) · `E2E-B2-2` |
| 55 | `PATCH /api/inventario/solicitudes/:id/rechazar` | `inventario.routes.js` | `Admin`, `Gerente` *(+SA)* | Rechaza con motivo (`403` Almacenero) · `bloque2-inventario-sol` |
| 56 | `PATCH /api/inventario/solicitudes/:id/completar` | `inventario.routes.js` | `Admin`, `Almacenero` *(+SA)* | Recepción total/parcial `FOR UPDATE` + hija saldo (`403` Gerente) · `bloque2-criticos` (`T2`), `E2E-B2-2` |
| 57 | `GET /api/reportes/ventas/resumen` | `reporte.routes.js` | `Admin`, `Gerente` *(+SA)* | Ventas, Cobro confirmado (Efectivo+Yape conc.+Flow), Pendiente Yape, Devoluciones · `bloque4-reportes-dinero`, `E2E-C1` |
| 58 | `GET /api/reportes/ventas/productos-top` | `reporte.routes.js` | `Admin`, `Gerente` *(+SA)* | Ranking con `limite` entero `1..100` · `bloque1-criticos` |
| 59 | `GET /api/reportes/ventas/por-dia` | `reporte.routes.js` | `Admin`, `Gerente` *(+SA)* | Agrupado por día `America/Lima` · `bloque3-criticos` (`80`/`50`) |
| 60 | `GET /api/reportes/ventas/por-metodo-pago` | `reporte.routes.js` | `Admin`, `Gerente` *(+SA)* | Efectivo / Yape / Flow desglosado · `flow-y-cierre` |
| 61 | `GET /api/reportes/ventas/metodos-pago` | `reporte.routes.js` | `Admin`, `Gerente` *(+SA)* | Alias normalizado por método de pago · `reportes-fechas.block1` |
| 62 | `GET /api/reportes/conciliacion-turnos` | `reporte.routes.js` | `Admin`, `Gerente` *(+SA)* | Turnos cruce medianoche `80+50=130`, Yape/Flow/Efectivo · `E2E-B3-3`, `E2E-B4-2` |
| 63 | `GET /api/reportes/inventario/stock-critico` | `reporte.routes.js` | `Admin`, `Gerente` *(+SA)* | Basado en `stock_vigente`, `umbral=0` real · `bloque2-criticos` (`T1`) |
| 64 | `GET /api/reportes/inventario/resumen` | `reporte.routes.js` | `Admin`, `Gerente` *(+SA)* | Valorización vigente vs unidades vencidas · `bloque2-margen-dash` |
| 65 | `GET /api/reportes/margen/productos` | `reporte.routes.js` | `Admin`, `Gerente` *(+SA)* | CTE sin fan-out + regla parcial unidades con costo (`40.0%`) · `bloque2-criticos` (`T3`) |
| 66 | `GET /api/reportes/inventario/mermas-por-motivo` | `reporte.routes.js` | `Admin`, `Gerente` *(+SA)* | CTE sin fan-out + bajas huérfanas vía `LEFT JOIN` · `bloque1-criticos` |
| 67 | `GET /api/configuracion` | `configuracion.routes.js` | Autenticado | Ficha negocio `id=1` (POS/PDF/Caja) · `E2E-B3-1`, `E2E-B3-2` |
| 68 | `PUT /api/configuracion` | `configuracion.routes.js` | `Admin` *(+SA)* | RUC 10/20, `igv` entero, `NRUS`, series protegidas, `monto_minimo_apertura` + log · `bloque3-criticos` (`T4`) |
| 69 | `POST /api/caja/abrir` | `caja.routes.js` | `Vendedor`, `Admin` *(+SA)* | Valida fondo mínimo configurable en centavos + índice parcial 1 turno abierto · `bloque3-criticos` (`T1`) |
| 70 | `POST /api/caja/cerrar` | `caja.routes.js` | `Vendedor`, `Admin` *(+SA)* | Cierre ordinario propio con `FOR UPDATE` · `venta-conciliada` |
| 71 | `GET /api/caja/activo` | `caja.routes.js` | `Vendedor`, `Admin` *(+SA)* | Turno activo + `resumen` (incluye Flow separado) · `E2E-B3-1`, `E2E-C1` |
| 72 | `POST /api/caja/movimientos` | `caja.routes.js` | `Vendedor` (`Ingreso`), `Admin` (`Ingreso`/`Egreso`, +SA) | `Egreso` exige motivo, saldo y veda a Vendedor/Gerente (`403`) · `bloque3-criticos` (`T1`) |
| 73 | `GET /api/caja/historial` | `caja.routes.js` | `Admin`, `Gerente` *(+SA)* | Historial turnos Lima + fechas validadas · `bloque1-criticos` |
| 74 | `GET /api/caja/:id` | `caja.routes.js` | `Admin`, `Gerente` *(+SA)* | Detalle ordenado `createdAt ASC, id ASC` · `bloque1-criticos` |
| 75 | `PATCH /api/caja/:id/aprobar` | `caja.routes.js` | `Admin`, `Gerente` *(+SA)* | Segregación obligatoria (`403` si propio turno) · `bloque3-criticos` (`T1`) |
| 76 | `PATCH /api/caja/:id/cerrar-forzado` | `caja.routes.js` | `Admin`, `Gerente` *(+SA)* | Lock `Turno FOR UPDATE` sin JOIN (cero `0A000`) + segregación · `bloque1-criticos`, `E2E-3` |
| 77 | `GET /api/consulta/dni/:dni` | `consulta.routes.js` | Autenticado | RENIEC DNI 8 dígitos con timeout + 3 estados · `bloque2-catalogo-prov` |
| 78 | `GET /api/consulta/ruc/:ruc` | `consulta.routes.js` | Autenticado | SUNAT RUC `10`/`20` Módulo 11 (`encontrado`\|`no_encontrado`\|`no_disponible`) · `bloque2-criticos` (`T4`), `invariantes-negocio` |
| 79 | `GET /api/logs-acceso` | `logAcceso.routes.js` | `SuperAdmin` (exclusivo) | Auditoría paginada filtrable sin email (`403` otros roles) · `bloque4-auditoria-hostil`, `E2E-B4-3` |
| 80 | `POST /api/logs-acceso/depurar-retencion` | `logAcceso.routes.js` | `SuperAdmin` (exclusivo) | Depuración `2a` vs `180d` + `dry_run` (`403` otros) · `bloque4-auditoria-hostil` (`T2`) |
| 81 | `POST /api/logs-acceso/exportacion` | `logAcceso.routes.js` | `Vendedor`, `Admin`, `Gerente` *(+SA)* | Fail-closed `503` antes de descarga PDF/CSV · `bloque4-auditoria-hostil` (`T5`), `E2E-B4-4` |
| 82 | `POST /api/pagos/flow/confirmacion` | `flow.routes.js` | Público *(callback Flow)* | Consulta `getStatus` HMAC-SHA256 + `SAVEPOINT sp_flow_venta` + idempotencia · `invariantes-negocio` |
| 83 | `POST /api/pagos/flow/reembolso-callback` | `flow.routes.js` | Público *(callback Flow)* | Sincroniza estado de reembolso en `pagos_flow` / `ventas` · `invariantes-negocio` |
| 84 | `POST /api/pagos/flow/retorno` | `flow.routes.js` | Público *(redirect browser Flow)* | Redirige `302` seguro a `/ventas?flow_token=...` · `flow-y-cierre` |
| 85 | `GET /api/pagos/flow/retorno` | `flow.routes.js` | Público *(redirect browser Flow)* | Redirige `302` a `/ventas?flow_token=...` y autoverifica · `E2E-C2` |
| 86 | `GET /api/pagos/flow/config` | `flow.routes.js` | `Vendedor`, `Admin`, `Gerente` *(+SA)* | Estado habilitado/moneda sin exponer llaves Flow · `flow-y-cierre` |
| 87 | `POST /api/pagos/flow/crear` | `flow.routes.js` | `Vendedor`, `Admin` *(+SA)* | Crea orden `payment/create` + QR base64 + `Idempotency-Key` + audit `flow_pago_iniciado` · `invariantes-negocio`, `E2E-C1` |
| 88 | `POST /api/pagos/flow/:token/confirmar` | `flow.routes.js` | `Vendedor`, `Admin`, `Gerente` *(+SA)* | Verifica estado real en Flow (`Pendiente` \| `Pagado` \| `Conflicto` \| `Rechazado`) · `E2E-C1`, `E2E-C2` |
| 89 | `GET /api/pagos/flow/:token/estado` | `flow.routes.js` | `Vendedor`, `Admin`, `Gerente` *(+SA)* | Lectura de orden `pagos_flow` asociada · `invariantes-negocio` |
| 90 | `POST /api/pagos/flow/:token/reembolsar` | `flow.routes.js` | `Admin`, `Gerente` *(+SA)* | Ejecuta `refund/create` sobre orden en `'Conflicto'` · `invariantes-negocio` |

| 91 | `POST /api/pagos/flow/mercadopago/notificacion` | `flow.routes.js` | Mercado Pago · firma del webhook | Consulta la orden con el Access Token del servidor · `mercado-pago-checkout.test.mjs` |
| 92 | `POST /api/pagos/flow/mercadopago/:token/cancelar` | `flow.routes.js` | Vendedor o Administrador propietario | Cancela en Mercado Pago y vuelve a consultar el resultado |

| 93 | `POST /api/pagos/flow/mercadopago/:token/espera` | `flow.routes.js` | Vendedor o administrador propietario | Confirma código pendiente en el proveedor y separa la compra del carrito activo. |

### 5.4 Controles HTTP del cliente

Cada número identifica el endpoint exacto de 5.3. El nombre anterior a `#` identifica el archivo relativo a `client/src/`. El resto identifica el componente, función o efecto donde se origina la operación. Las llamadas comunes de sesión y configuración figuran una vez. Los callbacks de Flow, los alias y las consultas exclusivas de API se conservan en 5.3 y 5.5 aunque carezcan de botón propio.

| Control o efecto | Endpoints de 5.3 |
|---|---|
| `components/MainLayout.jsx#ModalCambiarPassword.handleSubmit` | 13 |
| `components/MainLayout.jsx#MainLayout.handleLogout` | 71 |
| `context/AuthContext.jsx#AuthProvider.intervalo` | 4 |
| `context/AuthContext.jsx#AuthProvider.logout` | 3 |
| `hooks/useConfiguracion.js#useConfiguracion.recargar` | 67 |
| `hooks/useConfiguracion.js#useConfiguracion.actualizarConfiguracion` | 68 |
| `modules/auth/LoginPage.jsx#LoginPage.handleSubmit` | 2 |
| `modules/auth/ResetPasswordPage.jsx#ResetPasswordPage.handleSolicitar` | 5 |
| `modules/auth/ResetPasswordPage.jsx#ResetPasswordPage.handleReenviar` | 5 |
| `modules/auth/ResetPasswordPage.jsx#ResetPasswordPage.handleConfirmar` | 6 |
| `modules/caja/CajaPage.jsx#CajaPage.cargarTurno` | 71 |
| `modules/caja/CajaPage.jsx#CajaPage.handleAbrir` | 69 |
| `modules/caja/CajaPage.jsx#CajaPage.handleRegistrarMovimiento` | 72 |
| `modules/caja/CajaPage.jsx#CajaPage.handleCerrar` | 70 |
| `modules/caja/HistorialCajaPage.jsx#ModalCerrarForzado.handleSubmit` | 76 |
| `modules/caja/HistorialCajaPage.jsx#ModalEgresoTurno.handleSubmit` | 72 |
| `modules/caja/HistorialCajaPage.jsx#FilaTurno.cargarDetalle` | 74 |
| `modules/caja/HistorialCajaPage.jsx#FilaTurno.handleAprobar` | 75 |
| `modules/caja/HistorialCajaPage.jsx#HistorialCajaPage.cargar` | 73 |
| `modules/caja/HistorialCajaPage.jsx#HistorialCajaPage.limpiarFiltros` | 73 |
| `modules/categorias/CategoriasPage.jsx#ModalCategoria.handleSubmit` | 18, 19 |
| `modules/categorias/CategoriasPage.jsx#CategoriasPage.cargarCategorias` | 17 |
| `modules/categorias/CategoriasPage.jsx#CategoriasPage.handleEliminar` | 20 |
| `modules/clientes/ClientesPage.jsx#ClientesPage.cargar` | 42 |
| `modules/clientes/ClientesPage.jsx#ClientesPage.guardarEmail` | 44 |
| `modules/configuracion/ConfiguracionPage.jsx#ConfiguracionPage.buscarRuc` | 78 |
| `modules/dashboard/DashboardPage.jsx#DashboardPage.fetchData` | 57, 58, 59, 63, 64, 73 |
| `modules/dashboard/DashboardPage.jsx#DashboardPage.cargarDetalleActivo` | 22, 38, 53, 60 |
| `modules/inventario/InventarioPage.jsx#InventarioPage.cargarDatos` | 22, 31, 47, 49, 51 |
| `modules/inventario/InventarioPage.jsx#InventarioPage` | 47 |
| `modules/inventario/InventarioPage.jsx#InventarioPage.filtrarEntradas` | 47 |
| `modules/inventario/InventarioPage.jsx#InventarioPage.limpiarFiltrosEntradas` | 47 |
| `modules/inventario/InventarioPage.jsx#InventarioPage.filtrarBajas` | 49 |
| `modules/inventario/InventarioPage.jsx#InventarioPage.limpiarFiltrosBajas` | 49 |
| `modules/inventario/InventarioPage.jsx#InventarioPage.filtrarAjustes` | 51 |
| `modules/inventario/InventarioPage.jsx#InventarioPage.limpiarFiltrosAjustes` | 51 |
| `modules/inventario/InventarioPage.jsx#InventarioPage.registrarEntrada` | 22, 45, 47 |
| `modules/inventario/InventarioPage.jsx#InventarioPage.guardarCostoEntrada` | 46, 47 |
| `modules/inventario/InventarioPage.jsx#InventarioPage.registrarBaja` | 22, 48, 49 |
| `modules/inventario/InventarioPage.jsx#InventarioPage.registrarAjuste` | 22, 50, 51 |
| `modules/logs/LogsAccesoPage.jsx#LogsAccesoPage.cargarLogs` | 79 |
| `modules/productos/ProductosPage.jsx#ModalProducto.handleBuscarCodigo` | 25 |
| `modules/productos/ProductosPage.jsx#ModalProducto.handleSubmit` | 27, 28 |
| `modules/productos/ProductosPage.jsx#ModalLotes` | 47 |
| `modules/productos/ProductosPage.jsx#ModalSolicitud.handleSubmit` | 52 |
| `modules/productos/ProductosPage.jsx#ModalBaja` | 47 |
| `modules/productos/ProductosPage.jsx#ModalBaja.handleSubmit` | 48 |
| `modules/productos/ProductosPage.jsx#ProductosPage.cargarDatos` | 17, 21, 23, 31 |
| `modules/productos/ProductosPage.jsx#ProductosPage.toggleEstado` | 29, 30 |
| `modules/proveedores/ProveedoresPage.jsx#ModalProveedor.verificarRuc` | 78 |
| `modules/proveedores/ProveedoresPage.jsx#ModalProveedor.handleSubmit` | 33, 34 |
| `modules/proveedores/ProveedoresPage.jsx#ProveedoresPage.cargarProveedores` | 31 |
| `modules/proveedores/ProveedoresPage.jsx#ProveedoresPage.toggleEstado` | 35, 36 |
| `modules/reportes/ReportesPage.jsx#registrarAuditoriaExportacion` | 81 |
| `modules/reportes/ReportesPage.jsx#ReportesPage.cargarDatos` | 57, 58, 59, 60, 62, 65, 66 |
| `modules/reportes/ReportesPage.jsx#ReportesPage.cargarStockCritico` | 63 |
| `modules/solicitudes/SolicitudesPage.jsx#ModalCrearSolicitud.handleSubmit` | 52 |
| `modules/solicitudes/SolicitudesPage.jsx#ModalAprobar.handleSubmit` | 54 |
| `modules/solicitudes/SolicitudesPage.jsx#ModalRechazar.handleSubmit` | 55 |
| `modules/solicitudes/SolicitudesPage.jsx#ModalCompletar.handleSubmit` | 56 |
| `modules/solicitudes/SolicitudesPage.jsx#SolicitudesPage.cargarDatos` | 22, 31, 53 |
| `modules/usuarios/UsuariosPage.jsx#ModalUsuario.handleSubmit` | 11, 12 |
| `modules/usuarios/UsuariosPage.jsx#UsuariosPage.cargarUsuarios` | 9 |
| `modules/usuarios/UsuariosPage.jsx#UsuariosPage.toggleEstado` | 15, 16 |
| `modules/usuarios/UsuariosPage.jsx#UsuariosPage.forzarCierreSesion` | 14 |
| `modules/ventas/HistorialVentasPage.jsx#HistorialVentasPage.revisar` | 86 |
| `modules/ventas/HistorialVentasPage.jsx#HistorialVentasPage.devolverCobro` | 90 |
| `modules/ventas/HistorialVentasPage.jsx#HistorialVentasPage.cargarVentas` | 38 |
| `modules/ventas/HistorialVentasPage.jsx#HistorialVentasPage.verDetalle` | 39 |
| `modules/ventas/HistorialVentasPage.jsx#HistorialVentasPage.conciliarYape` | 40 |
| `modules/ventas/HistorialVentasPage.jsx#HistorialVentasPage.confirmarAnular` | 41 |
| `modules/ventas/HistorialVentasPage.jsx#HistorialVentasPage.resolverReembolsoMercadoPago` | 41 |
| `modules/ventas/VentasPage.jsx#VentasPage.cargarProductos` | 22 |
| `modules/ventas/VentasPage.jsx#VentasPage.cargarTurno` | 71 |
| `modules/ventas/VentasPage.jsx#VentasPage` | 86 |
| `modules/ventas/VentasPage.jsx#VentasPage.buscarPorCodigo` | 24 |
| `modules/ventas/VentasPage.jsx#VentasPage.buscarDni` | 43, 77 |
| `modules/ventas/VentasPage.jsx#VentasPage.buscarRuc` | 78 |
| `modules/ventas/VentasPage.jsx#VentasPage.realizarVenta` | 37 |
| `modules/ventas/VentasPage.jsx#VentasPage.cancelarMercadoPago` | 92 |
| `modules/ventas/HistorialVentasPage.jsx#HistorialVentasPage.cambiarMedioEnEspera` | 92 |
| `modules/ventas/VentasPage.jsx#VentasPage.dejarEnEspera` | 93 |
| `modules/ventas/VentasPage.jsx#VentasPage.recuperarCobro` | 38 |
| `modules/ventas/HistorialVentasPage.jsx#HistorialVentasPage.verificarEspera` | 88 |
| `modules/ventas/VentasPage.jsx#VentasPage.confirmarOrdenFlow` | 88 |
| `modules/ventas/VentasPage.jsx#VentasPage.crearOrdenFlow` | 87 |

### 5.5 Reglas, persistencia y evidencia por operación

Los identificadores de las reglas remiten a los módulos de 4, a los invariantes de 3 y al catálogo normativo de 2.1. Las rutas de las suites se expresan desde `tests/`. Son conjuntos de evidencia por operación funcional. La verificación estática comprueba referencias y cobertura de inventario. El resultado de negocio, el alcance de cada aserción, la interpretación jurídica y el estado efectivo de PostgreSQL requieren revisar o ejecutar la prueba correspondiente.

| Operación | Endpoints de 5.3 | Reglas | Tablas de aplicación | Suites relacionadas |
|---|---|---|---|---|
| ARRANQUE · Guardia de arranque y estado del servicio | 1 | 4.1 | usuarios | integration/health-boot.pi-tec-01.test.mjs, unit/db-guard.pu-tec-01.test.mjs, unit/trazabilidad-plan.test.mjs |
| SESION · Sesión, perfil y recuperación | 2, 3, 4, 5, 6, 7, 8, 13 | 4.1, NOR-PRIV | usuarios, logs_acceso | unit/auth-sessions.block1.test.mjs, unit/auth-rbac.pu-aut-01.test.mjs, unit/bloque3-auth-cli-cfg.test.mjs, integration/rbac-roles.pi-aut-01.test.mjs, e2e/smoke-y-sin-turno.uat-ven-01.spec.mjs |
| CUENTAS · Gobierno de cuentas | 9, 10, 11, 12, 14, 15, 16 | 4.3, NOR-PRIV | usuarios, logs_acceso | unit/usuario-presenter.pu-usu-01.test.mjs, integration/bloque1-criticos.test.mjs, integration/bloque3-criticos.test.mjs, e2e/bloque3-demo.spec.mjs |
| CATEGORIAS · Categorías y protección de catálogo | 17, 18, 19, 20 | 4.5 | categorias, productos | unit/bloque2-catalogo-prov.test.mjs, integration/bloque2-criticos.test.mjs |
| PRODUCTOS · Catálogo y stock vendible | 21, 22, 23, 24, 25, 26, 27, 28, 29, 30 | 4.7, INV-07, NOR-FECHA | productos, entradas_mercaderia, categorias | unit/bloque2-catalogo-prov.test.mjs, unit/bloque4-hardening.test.mjs, integration/invariantes-negocio.test.mjs, e2e/bloque2-demo.spec.mjs |
| PROVEEDORES · Proveedor, consulta y auditoría | 31, 32, 33, 34, 35, 36, 78 | 4.6, NOR-RUC | proveedores, logs_acceso | unit/bloque2-catalogo-prov.test.mjs, integration/bloque2-criticos.test.mjs |
| VENTA · Cobro, comprobante y consulta del adquirente | 37, 38, 39, 43, 77, 78 | 4.10, INV-01, INV-03, INV-04, INV-05, INV-09, NOR-MONEDA, NOR-BOLETA, NOR-RUC | ventas, detalle_ventas, consumos_lote, movimientos_caja, clientes, configuracion | unit/ventas-caja.block1.test.mjs, integration/venta-conciliada.pi-ven-01.test.mjs, integration/ventas-sin-turno.pi-ven-02.test.mjs, integration/invariantes-negocio.test.mjs, e2e/bloque1-demo.spec.mjs, e2e/cola-agente.spec.mjs |
| ANULACION · Anulación, abono y lote devuelto | 40, 41, 83, 90 | 4.11, INV-01, INV-02, INV-05, INV-06, INV-12 | ventas, pagos_flow, productos, entradas_mercaderia, consumos_lote, bajas_inventario, movimientos_caja | unit/bloque3-caja-ventas.test.mjs, integration/invariantes-negocio.test.mjs, e2e/cierre-flow-invariantes.spec.mjs, integration/devolucion-productos.test.mjs, e2e/devolucion-productos.spec.mjs |
| CLIENTES · Consulta y edición de clientes | 42, 43, 44 | 4.15, NOR-PRIV | clientes, ventas, logs_acceso | integration/bloque3-criticos.test.mjs, unit/bloque3-auth-cli-cfg.test.mjs |
| INVENTARIO · Entradas, bajas y conteos | 45, 46, 47, 48, 49, 50, 51 | 4.8, NOR-FECHA | productos, entradas_mercaderia, bajas_inventario, ajustes_inventario | unit/bloque2-inventario-sol.test.mjs, integration/bloque2-criticos.test.mjs |
| SOLICITUDES · Solicitudes y recepción parcial | 52, 53, 54, 55, 56 | 4.9 | solicitudes_reposicion, entradas_mercaderia, productos | unit/bloque2-inventario-sol.test.mjs, integration/bloque2-criticos.test.mjs, e2e/bloque2-demo.spec.mjs |
| REPORTES · Indicadores, márgenes, conciliación y exportación | 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 81 | 4.2, 4.14, INV-11, NOR-FECHA, NOR-MONEDA, NOR-PRIV | ventas, detalle_ventas, consumos_lote, entradas_mercaderia, productos, bajas_inventario, turnos, movimientos_caja, logs_acceso | unit/reportes-fechas.block1.test.mjs, unit/bloque2-margen-dash.test.mjs, unit/bloque3-reportes-qa.test.mjs, unit/bloque4-reportes-dinero.test.mjs, e2e/bloque4-demo.spec.mjs, e2e/cierre-flow-invariantes.spec.mjs |
| CONFIG · Datos del negocio y series | 67, 68 | 4.16, NOR-RUC | configuracion, ventas | unit/bloque3-auth-cli-cfg.test.mjs, integration/bloque3-criticos.test.mjs |
| CAJA · Apertura, movimientos, cierre y supervisión de turnos | 69, 70, 71, 72, 73, 74, 75, 76 | 4.12, 4.13, INV-02, INV-11 | turnos, movimientos_caja, configuracion | unit/caja.pu-caj-01.test.mjs, unit/bloque3-caja-ventas.test.mjs, integration/venta-conciliada.pi-ven-01.test.mjs, e2e/bloque3-demo.spec.mjs, e2e/cola-agente.spec.mjs |
| DATOS · Protección de datos y retención | 79, 80, 81 | 4.4, NOR-PRIV | logs_acceso, usuarios | unit/bloque4-auditoria.test.mjs, integration/bloque4-auditoria-hostil.test.mjs, e2e/bloque4-demo.spec.mjs |
| FLOW · Checkout, verificación y reembolso | 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93 | 4.17, INV-03, INV-08, INV-09, INV-10, INV-11, INV-12 | pagos_flow, ventas, turnos, movimientos_caja, entradas_mercaderia | unit/flow-y-cierre.test.mjs, integration/invariantes-negocio.test.mjs, integration/mercado-pago-checkout.test.mjs, integration/mercado-pago-diferido.test.mjs, e2e/cierre-flow-invariantes.spec.mjs, e2e/cola-agente.spec.mjs |

### 5.6 Índice inverso por operación

Los identificadores de operación corresponden a 5.5. Cada referencia de una fila se vincula a todas las operaciones de esa fila. Las dos direcciones deben coincidir incluso cuando varias operaciones comparten una tabla, regla o suite.

| Tipo | Referencias | Operaciones |
|---|---|---|
| API | 1 | ARRANQUE |
| API | 2, 3, 4, 5, 6, 7, 8, 13 | SESION |
| API | 9, 10, 11, 12, 14, 15, 16 | CUENTAS |
| API | 17, 18, 19, 20 | CATEGORIAS |
| API | 21, 22, 23, 24, 25, 26, 27, 28, 29, 30 | PRODUCTOS |
| API | 31, 32, 33, 34, 35, 36 | PROVEEDORES |
| API | 78 | PROVEEDORES, VENTA |
| API | 37, 38, 39, 77 | VENTA |
| API | 43 | VENTA, CLIENTES |
| API | 40, 41 | ANULACION |
| API | 83, 90 | ANULACION, FLOW |
| API | 42, 44 | CLIENTES |
| API | 45, 46, 47, 48, 49, 50, 51 | INVENTARIO |
| API | 52, 53, 54, 55, 56 | SOLICITUDES |
| API | 57, 58, 59, 60, 61, 62, 63, 64, 65, 66 | REPORTES |
| API | 81 | REPORTES, DATOS |
| API | 67, 68 | CONFIG |
| API | 69, 70, 71, 72, 73, 74, 75, 76 | CAJA |
| API | 79, 80 | DATOS |
| API | 82, 84, 85, 86, 87, 88, 89 | FLOW |
| Regla | 4.1 | ARRANQUE, SESION |
| Regla | NOR-PRIV | SESION, CUENTAS, CLIENTES, REPORTES, DATOS |
| Regla | 4.3 | CUENTAS |
| Regla | 4.5 | CATEGORIAS |
| Regla | 4.7, INV-07 | PRODUCTOS |
| Regla | NOR-FECHA | PRODUCTOS, INVENTARIO, REPORTES |
| Regla | 4.6 | PROVEEDORES |
| Regla | NOR-RUC | PROVEEDORES, VENTA, CONFIG |
| Regla | 4.10, INV-04, NOR-BOLETA | VENTA |
| Regla | INV-01, INV-05 | VENTA, ANULACION |
| Regla | INV-03, INV-09 | VENTA, FLOW |
| Regla | NOR-MONEDA | VENTA, REPORTES |
| Regla | 4.11, INV-06 | ANULACION |
| Regla | INV-02 | ANULACION, CAJA |
| Regla | INV-12 | ANULACION, FLOW |
| Regla | 4.15 | CLIENTES |
| Regla | 4.8 | INVENTARIO |
| Regla | 4.9 | SOLICITUDES |
| Regla | 4.2, 4.14 | REPORTES |
| Regla | INV-11 | REPORTES, CAJA, FLOW |
| Regla | 4.16 | CONFIG |
| Regla | 4.12, 4.13 | CAJA |
| Regla | 4.4 | DATOS |
| Regla | 4.17, INV-08, INV-10 | FLOW |
| Tabla | usuarios | ARRANQUE, SESION, CUENTAS, DATOS |
| Tabla | logs_acceso | SESION, CUENTAS, PROVEEDORES, CLIENTES, REPORTES, DATOS |
| Tabla | categorias | CATEGORIAS, PRODUCTOS |
| Tabla | productos | CATEGORIAS, PRODUCTOS, ANULACION, INVENTARIO, SOLICITUDES, REPORTES |
| Tabla | entradas_mercaderia | PRODUCTOS, ANULACION, INVENTARIO, SOLICITUDES, REPORTES, FLOW |
| Tabla | proveedores | PROVEEDORES |
| Tabla | ventas | VENTA, ANULACION, CLIENTES, REPORTES, CONFIG, FLOW |
| Tabla | detalle_ventas | VENTA, REPORTES |
| Tabla | consumos_lote | VENTA, ANULACION, REPORTES |
| Tabla | movimientos_caja | VENTA, ANULACION, REPORTES, CAJA, FLOW |
| Tabla | clientes | VENTA, CLIENTES |
| Tabla | configuracion | VENTA, CONFIG, CAJA |
| Tabla | pagos_flow | ANULACION, FLOW |
| Tabla | bajas_inventario | ANULACION, INVENTARIO, REPORTES |
| Tabla | ajustes_inventario | INVENTARIO |
| Tabla | solicitudes_reposicion | SOLICITUDES |
| Tabla | turnos | REPORTES, CAJA, FLOW |
| Suite | integration/health-boot.pi-tec-01.test.mjs, unit/db-guard.pu-tec-01.test.mjs, unit/trazabilidad-plan.test.mjs | ARRANQUE |
| Suite | unit/auth-sessions.block1.test.mjs, unit/auth-rbac.pu-aut-01.test.mjs, integration/rbac-roles.pi-aut-01.test.mjs, e2e/smoke-y-sin-turno.uat-ven-01.spec.mjs | SESION |
| Suite | unit/bloque3-auth-cli-cfg.test.mjs | SESION, CLIENTES, CONFIG |
| Suite | unit/usuario-presenter.pu-usu-01.test.mjs, integration/bloque1-criticos.test.mjs | CUENTAS |
| Suite | integration/bloque3-criticos.test.mjs | CUENTAS, CLIENTES, CONFIG |
| Suite | e2e/bloque3-demo.spec.mjs | CUENTAS, CAJA |
| Suite | unit/bloque2-catalogo-prov.test.mjs | CATEGORIAS, PRODUCTOS, PROVEEDORES |
| Suite | integration/bloque2-criticos.test.mjs | CATEGORIAS, PROVEEDORES, INVENTARIO, SOLICITUDES |
| Suite | unit/bloque4-hardening.test.mjs | PRODUCTOS |
| Suite | integration/invariantes-negocio.test.mjs | PRODUCTOS, VENTA, ANULACION, FLOW |
| Suite | e2e/bloque2-demo.spec.mjs | PRODUCTOS, SOLICITUDES |
| Suite | unit/ventas-caja.block1.test.mjs, integration/ventas-sin-turno.pi-ven-02.test.mjs, e2e/bloque1-demo.spec.mjs | VENTA |
| Suite | integration/venta-conciliada.pi-ven-01.test.mjs | VENTA, CAJA |
| Suite | unit/bloque3-caja-ventas.test.mjs | ANULACION, CAJA |
| Suite | integration/devolucion-productos.test.mjs, e2e/devolucion-productos.spec.mjs | ANULACION |
| Suite | e2e/cierre-flow-invariantes.spec.mjs | ANULACION, REPORTES, FLOW |
| Suite | unit/bloque2-inventario-sol.test.mjs | INVENTARIO, SOLICITUDES |
| Suite | unit/reportes-fechas.block1.test.mjs, unit/bloque2-margen-dash.test.mjs, unit/bloque3-reportes-qa.test.mjs, unit/bloque4-reportes-dinero.test.mjs | REPORTES |
| Suite | e2e/bloque4-demo.spec.mjs | REPORTES, DATOS |
| Suite | unit/caja.pu-caj-01.test.mjs | CAJA |
| Suite | unit/bloque4-auditoria.test.mjs, integration/bloque4-auditoria-hostil.test.mjs | DATOS |
| Suite | unit/flow-y-cierre.test.mjs | FLOW |

| API | 91, 92, 93 | FLOW |
| Suite | e2e/cola-agente.spec.mjs | VENTA, FLOW, CAJA |
| Suite | integration/mercado-pago-checkout.test.mjs, integration/mercado-pago-diferido.test.mjs | FLOW |

---

## 6. Banco de Defensa ante QA Hostil (Exposición en Vivo)

| Pregunta hostil probable | Defensa técnica y normativa en el sistema | Demostración / evidencia ejecutable |
|---|---|---|
| **«Si capturan Yape por 6 dígitos sin banco, ¿cómo evitan robo o pagos falsos?»** | El POS rotula *«Referencia Yape/IziPay declarada — pendiente de conciliación»*, nace `yape_verificado=false`, **no entra en `Cobro confirmado`** hasta validación de supervisor (`PATCH /verificar-yape`), y el canal digital automático real opera vía **Flow Perú (`FLOW`)** con verificación server-to-server `HMAC-SHA256` (`getStatus`). | `E2E-B4-1`, `E2E-C1`, `invariantes-negocio.test.mjs` |
| **«¿Y qué pasa si dos clientes pagan el último producto al mismo tiempo en Flow, o un webhook llega dos veces?»** | `confirmarPagoFlowPorToken` bloquea `PagoFlow` con `FOR UPDATE` + índice único parcial `ventas_flow_order_completada_unique` (webhooks duplicados producen **1 venta**, cero doble descuento); si otro comprador agotó el stock primero, la transacción hace `ROLLBACK TO SAVEPOINT sp_flow_venta` y marca la orden como **`Conflicto`**, habilitando `POST /api/pagos/flow/:token/reembolsar`. | `invariantes-negocio.test.mjs` (`Flow Perú`) |
| **«¿Puede alguien forjar una venta marcada como `Flow` directo desde Postman para saltarse el pago?»** | No (`INV-09`). `POST /api/ventas` rechaza explícitamente `metodo_pago = 'Flow'` con `HTTP 400`. Solo `confirmarPagoFlowPorToken` tras `getStatus` válido (`status === 2`) puede registrar `Venta` con `metodo_pago = 'Flow'`. | `invariantes-negocio.test.mjs` (`Flow Perú`) |
| **«¿Por qué un vendedor no puede editar el `body` e inyectar un abono Yape anulado de otro turno o de menor monto?»** | `INV-01` valida en servidor dentro de la transacción (`FOR UPDATE`) que el abono origen esté `Anulada`, `'vigente'`, **exacto al centavo (`montoPrevioCentavos === montoTotalCentavos`)** y en el **mismo `turno_id`**. Tampoco puede repetir el mismo `producto_id` dos veces en `items[]` (`INV-03`). | `invariantes-negocio.test.mjs` (`Huecos #1..#4`) |
| **«¿Qué impide que una devolución deje la caja física en negativo o devuelva productos vencidos al mostrador?»** | `INV-02` bloquea cualquier anulación que saque efectivo (`Efectivo` o devolución en `Efectivo`) si `efectivoDisponible < monto`; `INV-06` exige `reponer_stock` booleano explícito y rechaza con `400` reponer cualquier lote con `fecha_vencimiento <= hoyPeru()`. Además, las copias PDF de ventas anuladas imprimen sello rojo `COMPROBANTE ANULADO — SIN VALOR` y nombre `ANULADO_*.pdf` (`INV-05`). | `invariantes-negocio.test.mjs`, `flow-y-cierre.test.mjs`, `E2E-C1` |
| **«¿Esto reemplaza boletas y facturas ante SUNAT?»** | No y está declarado explícitamente en pantalla, PDF y planificación (`[Fuera de alcance]`): es un **comprobante interno sin XML UBL 2.1 ni CDR**, pero cumple R.S. N.° 007-99/SUNAT Art. 8.3.10 (identidad completa desde `S/ 700.01` o solicitud expresa), RUC `10`/`20` Módulo 11 `ACTIVO`+`HABIDO` para Facturas (`INV-04`), `NRUS` sin facturas y `S/` Ley N.° 30381. | `E2E-B3-1`, `invariantes-negocio.test.mjs` (`Huecos #1..#4`) |
| **«¿Cumplen Ley N.° 29733 y Art. 46.3 si hay descarga de datos personales o cae auditoría?»** | Sí: `Gerente` no recibe llave `email` en `GET /api/clientes`; solo `SuperAdmin` ve `/logs-acceso` y purga retención; eventos de seguridad/datos personales retienen `>= 2 años` con IP; exportaciones PDF/CSV detectan dinámicamente PII y ejecutan `POST /api/logs-acceso/exportacion` **fail-closed (`503` = 0 descargas)**; cero secretos `FLOW_*`/JWT/PII en logs. | `bloque4-auditoria-hostil.test.mjs` (`T1..T5`), `E2E-B4-3`, `E2E-B4-4` |

---

## 7. Registro de verificaciones por versión

### 7.1 Resumen histórico sellado (Bloques 1–4)
- **Bloque 1 (`6020ead` sobre `b43dfc9`, migración `0002`):** `test:unit` `7/7` (`50/50`), `test:integration` `5/5` (`15/15`), `test:e2e` `2/2` (`6/6`), `HU-VEN-03` `6/6` — cierre forzado sin PG `0A000`, `Idempotency-Key`, centavos exactos `3×1.10=3.30`, CTE multilote sin fan-out y corte `America/Lima`.
- **Bloque 2 (`50286d7`, migración `0003`):** `test:unit` `10/10` (`90/90`), `test:integration` `6/6` (`20/20`), `test:e2e` `3/3` (`10/10`), `HU-VEN-03` `6/6` — FEFO `fecha_vencimiento <= hoyPeru()`, 1.ª carga histórica única, recepción parcial concurrente `Saldo de #ID`, margen parcial `40.0%` y RUC `10`/`20` Módulo 11.
- **Bloque 3 (`66a8347`, migraciones `0004` + `0005`):** `test:unit` `13/13` (`137/137`), `test:integration` `7/7` (`25/25`), `test:e2e` `4/4` (`14/14`), `HU-VEN-03` `6/6` — 16 decisiones aprobadas (caja `S/ 100`, 4 estados, Art. 8.3.10 `S/ 700.00`, 3 devoluciones Yape `S/ 25`, snapshot inmutable, JWT `12h` + revocación cambio rol, Clientes sin `email` a Gerente, turno medianoche `80+50=130`).
- **Bloque 4 (`228e59f`, base `785fb75`, migración `0006`):** `test:unit` `16/16` (`176/176`), `test:integration` `8/8` (`30/30`), `test:e2e` `5/5` (`18/18`), `HU-VEN-03` `6/6` — `DEC-LOG-01` Art. 46.3 (`>= 2a` vs `180d`), descarga PDF/CSV fail-closed, filas exactas PDF swap-proof y middleware global anti-500.

<a id="registro-vivo-cierre"></a>
### 7.2 Primera integración de Flow Perú · `39b4d88`

> **Commit verificado (código + migración `0007` + pruebas + verificador + acuerdos):** `39b4d882423101392793d4684a89f5669528b80c` (`39b4d88`, rama `fase-03-cicd`, `32` archivos sobre `ecd46b7`).
> **Entorno de ejecución real:** PostgreSQL 18.4 desechable local (`127.0.0.1:5434/minimarket_test` bajo `scripts/db/guard.js`), Express 5 real (`server/app.js`), cliente compilado (`client/dist`) y Playwright Chromium real.
> **Totales observados en ejecución post-commit sobre `HEAD = 39b4d88`:**
> - **Migración `0007_cierre_flow_pasarela`:** round-trip `up` (`total=7`) → `rollbackLastMigration()` (`down`) → `runMigrations()` (`up`, `totalApplied: 7`, `pending: []`) + `node scripts/db/reset-test-db.js` (`17 tablas truncadas, 6 actores sintéticos preparados`) — **PASS**.
> - **`npm run build`:** **PASS** (`3013` módulos transformados, `0` errores, `25.31s`).
> - **`npm run test:unit`** (`reports/unit/summary.json`, `runId: local-2026-12-03T02-11-51-918Z`, `sha: 39b4d882423101392793d4684a89f5669528b80c`): **17/17 archivos, `181/181` PASSED, `0` failed, `0` skipped** *(archivo nuevo `flow-y-cierre.test.mjs`: `5/5` PASSED; `bloque2-catalogo-prov.test.mjs` alineado con stub de `sequelize.transaction` sin relajar aserciones)*.
> - **`npm run test:integration`** (`reports/integration/summary.json`, `runId: local-2026-12-03T02-12-53-928Z`, `sha: 39b4d882423101392793d4684a89f5669528b80c`): **9/9 archivos, `33/33` PASSED, `0` failed, `0` skipped** *(archivo nuevo `invariantes-negocio.test.mjs`: `3/3` PASSED en PG 18.4)*.
> - **`npm run test:e2e`** (`reports/e2e/summary.json`, `runId: local-2026-12-03T02-14-39-184Z`, `sha: 39b4d882423101392793d4684a89f5669528b80c`): **6/6 specs, `20/20` PASSED, `0` failed, `0` skipped** *(spec nuevo `cierre-flow-invariantes.spec.mjs`: `2/2` PASSED en Chromium vs `client/dist`)*.
> - **`npx vitest run tests/historias/HU-VEN-03.test.mjs --reporter=verbose`** *(prueba local del usuario preservada intacta)*: **1/1 archivo, `6/6` PASSED**.
> - **Archivo local de reportes:** `reports/archive/39b4d88/{unit,integration,e2e}/summary.json`.

| ID / Escenario | Rol | Pasos frente al tribunal / jurado | Resultado esperado | Resultado observado en ejecución (`39b4d88`) | Prueba vinculada al SHA |
|---|---|---|---|---|---|
| **`CF-HUE-01`** · Invariantes críticos 1..4 (`INV-01..04`) | `Vendedor` / `Administrador` | 1) Reutilizar abono Yape `S/ 25` con distinto monto o distinto turno. 2) Anular venta dejando gaveta negativa. 3) Enviar `items[]` con `producto_id` duplicado. 4) Emitir Factura con RUC `BAJA DE OFICIO` o `NO HABIDO`. | Todos rechazados con `400` sin mutar stock, caja ni correlativos; solo `ACTIVO`+`HABIDO` y abono mismo monto/turno emiten `201`. | **Observado en PG 18.4 (`invariantes-negocio`):** todos los casos hostiles devolvieron **`400`** con invariancia total de BD; RUC `ACTIVO`+`HABIDO` y abono coincidente devolvieron **`201`**. | `39b4d88` · `tests/integration/invariantes-negocio.test.mjs` (`Huecos #1..#4`) |
| **`CF-HUE-02`** · Invariantes 5..7 + Stock↔Lotes (`INV-05..07`) | `Administrador` / `Almacenero` | 1) Comprobar `gravada + igv === total` en 50 importes y sello `COMPROBANTE ANULADO — SIN VALOR` + `ANULADO_*.pdf`. 2) Anular venta de lote vencido con `reponer_stock: true` vs `false` + merma. 3) Intentar cambiar `maneja_vencimiento` con saldo vivo y verificar `stock === SUM(cantidad_restante)`. | Centavos cuadran 50/50; lote vencido no se repone (`400`, solo merma `200`); `maneja_vencimiento` con stock/lotes responde **`400`**; mass-assignment bloqueado. | **Observado en unit + PG 18.4:** `50/50` importes exactos en centavos, PDF `ANULADO_` generado; `reponer_stock: true` sobre vencido → **`400`**, `false` + merma → **`200`**; toggle `maneja_vencimiento` con lote vivo → **`400`**; `stock === SUM(cantidad_restante)` exacto. | `39b4d88` · `tests/unit/flow-y-cierre.test.mjs` + `tests/integration/invariantes-negocio.test.mjs` |
| **`CF-FLW-01`** · Pasarela Flow Perú extremo a extremo (`INV-08..12`) | `Vendedor` / `Gerente` / `Administrador` | 1) `Vendedor` abre turno `S/ 100`, cobra `Canasta Flow E2E` (`S/ 40.00`) seleccionando `Flow`: 1.ª verificación `Pendiente`, 2.ª `Pagado` + comprobante y `/caja` mantiene gaveta `S/ 100.00`. 2) Probar `/api/pagos/flow/retorno?token=...` directo en navegador. 3) `Gerente` concilia `/reportes` + PDF real (`Cobro confirmado = S/ 40.00`, `Pendiente = S/ 0.00`). 4) `Administrador` filtra `Flow` en `/ventas/historial`, anula con `Reembolso_Flow` y descarga copia `ANULADA`. | Pasos 1–4 completos sin alterar gaveta (`S/ 100.00`), webhooks concurrentes generan 1 venta, conflicto hace savepoint + reembolso, cero secretos en logs ni `/config`. | **Observado en PG 18.4 + Chromium (`E2E-C1`, `E2E-C2`) + `invariantes-negocio`:** `QR` y retorno `/api/pagos/flow/retorno` emiten comprobante único; Reportes PDF real valida fila `Cobro confirmado = S/ 40.00` y `Pendiente = S/ 0.00`; `/caja` conserva gaveta `S/ 100.00` + tarjeta Flow `S/ 40.00`; anulación `Reembolso_Flow` marca `Anulada` + descarga `ANULADO_boleta_interna_*.pdf`; concurrencia `[200, 200]`, anti-spoof `400`, `Conflicto` + reembolso `200`, cero llaves `FLOW_*` en logs. | `39b4d88` · `tests/e2e/cierre-flow-invariantes.spec.mjs` (`E2E-C1`, `E2E-C2`) + `tests/integration/invariantes-negocio.test.mjs` + `tests/unit/flow-y-cierre.test.mjs` |

### 7.3 Reembolsos Flow y trazabilidad · `e008dcb`

**Versión probada** · `e008dcbe7f8a488e2668011df3e8df6ae28ccc8c`, rama `fase-03-cicd`. Las suites se ejecutaron desde un checkout limpio con dependencias locales. La migración `0008_flow_reembolso_confirmado` se revirtió y aplicó de nuevo en PostgreSQL 18.4 desechable. Quedaron ocho migraciones aplicadas y cero pendientes.

**Resultados post-commit** · Compilación de 3013 módulos, 190/190 unitarias, 37/37 de integración con Express y PostgreSQL y 25/25 E2E con Chromium y `client/dist`. Cero fallos y cero omisiones en las tres suites. Evidencia local en `reports/archive/e008dcb/{unit,integration,e2e}/summary.json`. La historia local de cobro en efectivo pasó 6/6 por separado con el blob `872db58f8e0b4f87744a5782520e3495f85d7a63` del índice del usuario.

| Rol y prueba | Pasos para reproducir | Resultado esperado | Resultado observado |
|---|---|---|---|
| Vendedor · `FLOW-DESTINO`, `E2E-C1` | En Ventas elegir Flow, omitir el correo e intentar cobrar. Repetir con un correo sintético válido. | El POS solicita el correo y la API valida el destinatario antes de contactar al proveedor. | Cero solicitudes sin correo. La API respondió 400 ante omisión, espacios y formato inválido. El POS envió una orden con el correo ingresado. |
| Administrador · `FLOW-FEFO`, `FLOW-HISTORICO` | Vender una unidad de S/ 25,00. Hacer que el lote venza hoy e intentar reponerlo. Repetir con merma por vencimiento y dos anulaciones simultáneas. Probar una orden anterior sin constancia del origen del correo. | Rechazar reposición y destinatario incierto. Solicitar una única devolución por la merma. | El rechazo sanitario dejó la venta completada y generó cero solicitudes. La merma generó una, dirigida al correo del comprador. La orden heredada quedó bloqueada antes del envío. |
| Administrador y Gerente · `FLOW-CONCILIACION`, `E2E-C3` | Anular una venta de S/ 25,00. Simular cada estado, repetir la notificación, abrir Historial y Reportes, descargar PDF y CSV. | Mostrar el estado real y contar únicamente devoluciones confirmadas. | `created`, `accepted`, `rejected` y `canceled` mostraron S/ 0,00 devuelto. Con `refunded` las tres superficies registraron una devolución de S/ 25,00. La gaveta conservó S/ 100,00. Una respuesta perdida se concilió por notificación posterior, con un solo envío y un asiento. |
| Responsable de pruebas · `tests/unit/trazabilidad-plan.test.mjs` | Ejecutar el verificador y las mutaciones de las secciones 5.2 a 5.6. | Señalar referencias desconocidas y enlaces rotos, incluso si el elemento aparece en otra operación. | Inventario de 90 endpoints, 19 rutas, 116 vínculos de controles HTTP, 34 reglas, 17 tablas, 33 suites y 256 enlaces de operación. Cero huérfanos en el plan vigente. Las ocho alteraciones fallaron como se esperaba. Al agregar juntos un endpoint y una prueba ficticios aparecieron dos errores. |

**Criterio operativo** · El correo del comprador es obligatorio para crear una orden Flow y se valida su formato. La titularidad del buzón requiere confirmación del comprador. Los registros anteriores a `0008` con correo de origen incierto requieren revisión antes de iniciar una devolución digital. Una salida antigua sin confirmación se conserva en la base y queda excluida del saldo hasta que Flow confirme la devolución.

**Límites** · Flow se simuló en el servidor. Los resultados corresponden a datos sintéticos y consultas de estado simuladas. Si se pierde la respuesta del proveedor, el estado queda pendiente de conciliación. Si tampoco llega la notificación, se requiere revisión manual antes de tomar otra medida. El verificador contrasta referencias estáticas y relaciones declaradas por operación. La conducta funcional se demuestra al ejecutar las pruebas.

### 7.4 Checkout Pro de Mercado Pago para pruebas

El selector `MP_CHECKOUT_ENABLED=true` usa Checkout Pro con Orders API. El backend requiere `MP_ACCESS_TOKEN` del entorno seleccionado. En `MP_ENVIRONMENT=test` se puede consultar una orden desde la caja sin configurar un webhook. En producción, Mercado Pago solo se habilita con `MP_WEBHOOK_SECRET`. La ruta `POST /api/pagos/flow/mercadopago/notificacion` exige la firma en ambos entornos y recibe el tema `orders_v2`. El QR abre el checkout web. El servidor coteja orden, referencia externa, moneda PEN y monto acreditado. La migración `0009` identifica el proveedor y protege una orden Mercado Pago pendiente por turno. Las ventas conservan el canal contable digital existente y registran el proveedor.

Este alcance cobra una venta completa con una orden. Quedan pendientes la custodia de pagos parciales, los pagos mixtos, Plin y la conciliación bancaria. La devolución digital de órdenes en conflicto se inicia desde la API de reembolsos para supervisores. Las ventas emitidas se anulan en Historial de Ventas con reembolso digital al medio original. La decisión de reposición o merma y la solicitud quedan guardadas antes de contactar a la pasarela. El egreso digital se registra una vez cuando Orders confirma el reembolso total. Si la respuesta se pierde, el webhook o el botón **Resolver reembolso** concilian la misma solicitud. Caja exige resolverla antes de cerrar el turno. El uso productivo requiere un webhook en un entorno estable y validación con las credenciales del comercio.

El comprador escanea el QR desde la cámara y elige un medio de pago en Checkout Pro. La [tabla de disponibilidad de Mercado Pago](https://www.mercadopago.com.pe/developers/es/docs/getting-started) indica que el producto de integración **Código QR** carece de disponibilidad en Perú. En el checkout peruano de prueba se observaron tarjeta, Yape, banca y agentes y Pago Efectivo. Se acreditaron pagos con tarjeta y Yape en el sandbox. Banca y agentes y Pago Efectivo se observaron en el menú, con su acreditación pendiente de prueba.

| Rol y recorrido | Resultado esperado | Resultado observado en `4db1a6c` | Evidencia |
|---|---|---|---|
| Vendedor · Abre turno, inicia un cobro de S/ 25,00, pierde la respuesta, recarga Ventas y pulsa «Verificar pago en Mercado Pago». | La orden recupera su enlace con la referencia original y el carrito queda bloqueado mientras se resuelve. Solo se registra la venta tras la acreditación exacta. | Chromium recuperó el QR con la misma referencia. El pago de S/ 25,00 generó una venta y descontó una unidad. | Ensayo Chromium contra frontend compilado y `tests/integration/mercado-pago-checkout.test.mjs`. |
| Vendedor · Intenta abrir otro cobro o cerrar caja con la orden pendiente. Envía un aviso sin firma, un importe menor y dos avisos firmados válidos. Cancela una segunda orden sin pagar. | Mantener la caja abierta hasta resolver el cobro. Descartar avisos no válidos, registrar una única venta y cancelar la segunda orden sin afectar inventario. | El cierre y la segunda orden se bloquearon mientras había un cobro pendiente. Solo la acreditación exacta registró la venta. La cancelación en el proveedor simulado liberó el turno. | `tests/integration/mercado-pago-checkout.test.mjs`. |

Con `835e79c`, la API de pruebas de Mercado Pago Perú aceptó una orden del Minimarket por S/ 25,00 (`201`, `ORDTST`, `PEN`). El checkout en Brave mostró tarjeta y Yape. Al consultar la orden desde la caja, el backend obtuvo `Pendiente` (`200`) y no registró venta. Compilación aprobada, unitarias `190/190`, integración PostgreSQL local `38/38` y E2E Chromium `25/25`. La prueba de integración con proveedor simulado acredita una venta y descuenta stock una sola vez.

Para repetir el ensayo en el equipo configurado, usar el perfil excluido de Git `.env.mercadopago.test.local` y la instancia PostgreSQL local de pruebas en el puerto `55691`. Iniciar el servidor con `node --env-file=.env.mercadopago.test.local --env-file=.env.mercadopago.firma.local server/server.js` desde la raíz, en una terminal sin variables de producción. Abrir `http://127.0.0.1:55692/ventas` con el vendedor sintético, cargar **Producto de prueba Mercado Pago** por S/ 25,00 y verificar el estado desde la caja.

Si la instancia local de PostgreSQL de prueba se detuvo, iniciarla desde PowerShell antes del servidor web.

```powershell
$mpData = Join-Path $env:LOCALAPPDATA 'Minimarket\mercadopago-pruebas-pg'
& "$env:ProgramFiles\PostgreSQL\18\bin\pg_ctl.exe" -D $mpData -l (Join-Path $mpData 'server.log') -o '-h 127.0.0.1 -p 55691' -w start
```

Para probar la notificación automática, la aplicación de Mercado Pago debe tener una URL HTTPS de prueba alcanzable desde el proveedor. En **Configuración de webhooks → Prueba**, seleccionar **Order (Mercado Pago)**, registrar la ruta indicada y guardar la firma secreta en el backend de ese entorno. Con el cambio `68863b2`, el simulador oficial mostró **Simulación de webhook enviada con éxito** para una orden de S/ 25,00. El receptor HTTPS registró HTTP 200 tras validar la firma y consultar la orden. El comercio puede repetirlo desde **Prueba → Simular notificación**, evento **Order (Mercado Pago)**, usando el ID de una orden del entorno local. Para reabrir el receptor, ejecutar `node scripts/db/mercadopago-webhook-local.mjs` y `ngrok http http://127.0.0.1:55693 --inspect=false` en procesos separados y comprobar que el dominio coincide con el guardado en el panel. La prueba de regresión en `tests/integration/mercado-pago-checkout.test.mjs` confirma la aceptación del ID firmado en su formato original y el rechazo si cambia el identificador de la solicitud. La siguiente tabla registra la acreditación completada con tarjeta de prueba.

| Rol y recorrido en sandbox | Resultado esperado | Resultado observado | Evidencia |
|---|---|---|---|
| Vendedor · Genera un QR por S/ 25,00 y recarga la pantalla de Ventas. Comprador · Abre el enlace leído del QR y paga con la tarjeta de prueba. | Recuperar la misma orden. Al acreditarse, emitir una venta, descontar una unidad y registrar el ingreso solo en el canal digital. | El QR renderizado se decodificó y coincidió con el enlace de la misma orden después de recargar. Mercado Pago informó `processed / accredited` por `25.00 PEN`. El webhook respondió `200`. PostgreSQL registró una venta de S/ 25,00, stock de 5 a 4 y gaveta de S/ 100,00. | Chromium móvil emulado, Brave, sandbox del proveedor y PostgreSQL local con `9e1c521`. |
| Vendedor · Recupera una orden vencida o cancelada y vuelve a generar el QR. | Liberar el cobro anterior al confirmar su cancelación y mantener el stock. | La API de Mercado Pago devolvió una orden cancelada sin `total_paid_amount` ni transacciones. La caja devolvió HTTP 200 y liberó el cobro para crear la orden del ensayo. | Sandbox e integración en `9e1c521`. |
| Vendedor · Repite la solicitud original y después cambia la cantidad manteniendo su clave. El proveedor repite el aviso de acreditación. | Devolver la orden original solo para el mismo carrito y tipo de comprobante. Una orden pagada solo genera un movimiento de venta digital. | El cambio de cantidad devolvió HTTP 409. Dos solicitudes firmadas concurrentes a la orden acreditada devolvieron HTTP 200. La venta, el movimiento de S/ 25,00 y el stock de cuatro unidades se mantuvieron. | Integración y reenvío HTTPS a la orden del ensayo en `84e0d5e`. |
| Comprador · Paga S/ 25,00 con Yape en el checkout de una segunda orden. Vendedor · Comprueba el registro automático. | Reconocer Yape como medio de la orden de Mercado Pago y contabilizar el pago como digital. | El proveedor devolvió `processed / accredited` por `25.00 PEN` con medio `yape`. PostgreSQL registró la segunda venta, stock de 4 a 3, cobros digitales acumulados de S/ 50,00 y gaveta de S/ 100,00. | Sandbox de Mercado Pago y PostgreSQL local en `84e0d5e`. |
| Comprador · Envía un intento Yape rechazado. Vendedor · Permite reintentar con el mismo QR o cancela. | Mantener el QR de la orden sin emitir venta mientras el proveedor permita otro intento. Al cancelar, liberar la caja tras verificar que no hubo abono. | El checkout mostró rechazo y Orders devolvió `action_required / waiting_retry` con intento `failed`. Cancelada la orden, Orders omitió `total_paid_amount` y conservó un intento `canceled`. El POS devolvió HTTP 200 con estado Anulado. Se mantuvieron las dos ventas, las tres unidades y la gaveta de S/ 100,00. | Sandbox, PostgreSQL local y `tests/integration/mercado-pago-checkout.test.mjs` con `dd5a13f`. |
| Administrador · Anula desde Historial una venta digital de S/ 25,00 y decide reponer el producto devuelto. | Registrar una única solicitud idempotente. Tras confirmarse el reembolso, registrar un solo egreso digital y conservar el efectivo del turno. | Sandbox confirmó dos reembolsos de S/ 25,00, uno de tarjeta por API y otro de Yape desde Chromium. PostgreSQL registró dos egresos digitales, stock de 3 a 5 y gaveta de S/ 100,00. | Checkout Pro sandbox, API, Chromium y PostgreSQL con `da75344`. |
| Administrador · Anula la venta digital y se pierde la respuesta de la pasarela. Dos webhooks y un reintento manual notifican el resultado. | Mostrar la anulación y el reembolso pendiente por separado. Bloquear el cierre hasta resolverlo y contabilizar el reembolso una sola vez. | PostgreSQL conservó la solicitud con cero egresos y el cierre respondió HTTP 409. Los tres avisos posteriores devolvieron HTTP 200 con un único egreso digital de S/ 25,00 y el stock original. | `tests/integration/mercado-pago-checkout.test.mjs` con `9ab8480`, proveedor simulado. |
| Vendedores · Uno abre un QR y el otro vende las existencias restantes en efectivo antes de la acreditación. | Bloquear el cobro en efectivo de la misma caja mientras tenga QR pendiente. Si otra caja agota el stock, marcar el QR acreditado como conflicto y reembolsarlo bajo supervisión. | La misma caja recibió HTTP 409. La otra cobró S/ 125,00, dejó stock cero y el QR acreditado quedó en Conflicto. El supervisor lo reembolsó sin emitir una segunda venta por los mismos productos. | `tests/integration/mercado-pago-checkout.test.mjs` con `9ab8480`, proveedor simulado. |
| Vendedor · Para una venta de S/ 25,00 intenta cobrar S/ 24,99 y luego realiza dos solicitudes simultáneas con S/ 30,00 y la misma clave. Administrador · Anula y repone la unidad devuelta. | Rechazar la primera solicitud, emitir una sola venta, calcular S/ 5,00 de vuelto y registrar la devolución solo en efectivo. | API devolvió HTTP 400, luego HTTP 201 y 200 con la misma venta. La devolución dio HTTP 200. PostgreSQL registró un ingreso y un egreso de S/ 25,00 en efectivo y stock final de 5. | Express y PostgreSQL local con `da75344`. |

Verificación local del cierre de caja y devoluciones. Compilación aprobada, 190/190 unitarias y 38/38 de integración PostgreSQL en `da75344`. En `9ab8480` pasaron la prueba ampliada de Mercado Pago y las 25 pruebas E2E de Chromium. El verificador encontró 92 endpoints y 19 rutas UI con cero huérfanos.

**Simulador de Webhooks de producción (7003621).** Desde el panel de desarrollador, enviar Order con Data ID `123456`. El receptor debe devolver 200 con firma válida y 401 sin firma, sin registrar una venta. Observado en el receptor local de producción con petición firmada localmente: 200 y 401 respectivamente. La prueba de integración `tests/integration/mercado-pago-checkout.test.mjs` comprobó cero ventas tras el evento simulado. Al verificar la URL pública, el túnel todavía dirigía a pruebas y devolvía 404. Queda pendiente repetir desde el panel tras dirigirlo al receptor de producción y, por separado, comprobar una acreditación real.

**Comprobación desde Mercado Pago en producción (7003621).** El panel de la aplicación confirmó «Simulación de webhook enviada con éxito» para Order, Data ID `123456`, después de dirigir el dominio público del túnel al receptor local de producción. Una prueba directa observó 401 sin firma, 200 con una petición firmada localmente y 404 en el login por el dominio público. La consulta autenticada del comercio respondió 200 para Perú. La base exclusiva de la caja tenía cero ventas y cero órdenes después de la simulación. Queda pendiente confirmar una acreditación real desde el checkout y contrastarla con el stock y la caja.

**Reintento con otro medio (d67c38c).** El comprador primero intenta con Visa, recibe un rechazo y paga por Yape desde el mismo checkout. El vendedor espera una sola venta y el medio del intento efectivamente acreditado. La prueba de [Checkout Pro](../tests/integration/mercado-pago-checkout.test.mjs), con Orders simulado y PostgreSQL, reprodujo la etiqueta incorrecta Visa y verificó que con la corrección se registra Yape, una sola venta y un solo descuento de stock. Pasaron las 39 pruebas de integración. La caja local recibió la corrección y su URL pública respondió 200 al ensayo firmado.

**Aislamiento de ensayos (ac36f31).** La prueba de devolución dejaba abierto un turno sintético y alteraba la prueba siguiente de vendedor sin turno. Tras limpiar la base desechable al terminar la prueba, pasaron los 26 escenarios de Chromium sobre el frontend compilado y PostgreSQL.

### Catálogo peruano y ensayo de devoluciones del 3 de diciembre de 2026

La [lista de 23 presentaciones](../scripts/db/datos/catalogo-peru-2026-12-03.json) conserva el precio web de Tottus en céntimos, la página consultada y el precio de venta en soles enteros. Se usa el precio anunciado por una presentación completa, con redondeo al sol más cercano y medio sol hacia arriba. Las ofertas por cantidad se excluyen. Las fuentes son referencias minoristas que pueden cambiar según local y promoción. El costo del lote se toma del comprobante de compra cuando se recibe mercadería. En la caja real quedaron 23 fichas, cinco categorías y cero existencias iniciales. El entorno de ensayo dispone de tres unidades sintéticas por ficha. La segunda ejecución del importador en ensayo creó cero duplicados.

**Abastecimiento.** Tottus figura como vendedor publicado en las fichas de referencia. Para cotizar reposición por caja o bulto, [Makro Perú](https://www.makro.plazavea.com.pe/) ofrece venta al por mayor. Para bebidas San Luis, Inca Kola y Coca-Cola se puede consultar el canal de [Arca Continental Lindley](https://www.arcacontinentallindley.pe/wp-content/uploads/2026/05/DAA_Trujillo.pdf#page=17). Para marcas como AlaCena, el [portafolio de Alicorp](https://www.alicorp.com.pe/media/investor_kit/1794521101_AlicorpCorporatePresentation-3Q26.pdf#page=6) orienta la consulta a sus distribuidores. El proveedor efectivo se identifica por la empresa que factura la compra y se registra por Proveedores con la validación de RUC del sistema. Estos candidatos todavía carecen de un comprobante de compra del minimarket.

**Demostración en Ventas e Historial.** El vendedor abre un turno con S/ 100 y vende una leche Gloria UHT de 946 mL a S/ 6 y un agua con gas San Luis de 625 mL a S/ 2. Recibe S/ 10 y entrega S/ 2 de vuelto. El administrador abre la anulación de la venta completa, describe el motivo y revisa cada línea. Para el envase de leche roto desmarca «Repone stock» y elige «Dañado». Para la botella de agua devuelta sellada, inspeccionada, apta y vigente, mantiene la reposición. Separar físicamente la leche dañada de los artículos disponibles.

| Caso | Dinero | Mercadería y comprobación |
|---|---|---|
| Venta anterior devuelta en efectivo | Una salida de S/ 8. Cierre esperado S/ 100. | De tres unidades iniciales por producto quedan dos leches vendibles, tres aguas y una baja de leche. El segundo intento de anular recibe 400. Observado en [integración](../tests/integration/devolucion-productos.test.mjs) sobre 298f1a2 y en [Chromium](../tests/e2e/devolucion-productos.spec.mjs) sobre fc2b894 para la selección por línea, baja, stock y estado Anulada. |
| Producto cuyo lote vence hoy o ya venció | Validar el lote antes de confirmar la devolución con reposición. | Rechazar la reposición. Seleccionar «Vencido» y separar el producto del stock vendible. [Prueba de lotes y devolución](../tests/integration/invariantes-negocio.test.mjs). |
| Compra por Mercado Pago con devolución aceptada | Solicitar reembolso digital. Si se pierde la respuesta, la conciliación confirma el movimiento una sola vez. La gaveta conserva el efectivo. | Elegir el destino según el estado de cada línea antes de confirmar. Se ejercitó la reposición de producto apto en la [prueba con pasarela simulada](../tests/integration/mercado-pago-checkout.test.mjs). |
| Cliente conserva parte de la compra o entrega unidades de una misma línea en estados distintos | La operación disponible anula el importe íntegro. Una devolución parcial requiere otro flujo. | El control actual indica un solo destino para toda la cantidad de cada línea. No ejecutar la anulación completa para resolver ese caso. |

### Pago en banca o agente y acreditación tardía

| Rol y pasos para la demostración | Resultado esperado y observado |
| --- | --- |
| Vendedor · Generar una orden de S/ 10 con PagoEfectivo o PayCash, interrumpir la consulta y confirmar cuatro veces al recuperarse. | El código pendiente bloqueó el cobro alternativo y el cierre. Con la acreditación se creó una venta y salió una unidad. La gaveta cerró con los S/ 100 de apertura. |
| Vendedor y administrador · Vencer la orden, cobrar en efectivo y recibir después la acreditación digital. Abrir el historial y solicitar la devolución. | Se conservó la venta en efectivo. La acreditación quedó en conflicto, sin otra salida de inventario. Dos solicitudes sucesivas y otro aviso produjeron un solo reembolso en el proveedor simulado. |
| Administrador · Abrir el historial con un cobro en conflicto sin venta y cancelar el diálogo de devolución. | Chromium mostró turno, monto y motivo. La orden siguió en revisión al desistir. |

El servicio y la integración con PostgreSQL se verificaron sobre c054fce con Mercado Pago simulado. La prueba de navegador se incorporó en adaed92. Pasaron 43 pruebas de integración, 190 unitarias y 27 en Chromium. Las aserciones de montos incluyen un céntimo de más o de menos, tres decimales, moneda distinta y referencia u orden ajena. La acreditación comercial real requiere una compra del titular o comprador y conciliación en la cuenta del vendedor.

### Sustentación comercial del 3 de diciembre de 2026

La tienda de la universidad es ficticia. Para la demostración local se utiliza un trabajador por función. El segundo vendedor sintético queda disponible para pruebas de concurrencia. El público observa o propone incidencias al cajero. El número de asistentes no mide la capacidad del sistema bajo carga.

| Pregunta del dueño | Cómo responder frente al mostrador |
| --- | --- |
| ¿Con cuánto vuelto y cuántos productos termina el cajero? | En el entorno de demostración hay servilletas de S/ 4 y papel toalla de S/ 5. Anotar stock y saldo iniciales, vender un paquete de cada uno con S/ 10, entregar S/ 1 de vuelto y comparar el historial, una unidad menos de cada producto y S/ 9 más en la gaveta. Este recorrido queda preparado para la exposición. |
| ¿Puedo seguir atendiendo si un cliente se va con su código para pagar en un agente? | La orden pendiente bloquea otro cobro en efectivo de esa caja y el cierre. Con un solo vendedor esto puede detener la fila. Antes de ofrecer pagos diferidos en un comercio hay que decidir si se necesitan pedidos en espera independientes del turno. |
| ¿Puedo cobrar parte por Yape y parte en efectivo? ¿Puedo devolver solo una botella de un paquete? | El POS registra un medio por venta y admite anulación total. La reposición o merma se define por línea completa. Un comercio que requiera pagos mixtos o devoluciones parciales necesitará ampliar esos dos flujos. |
| ¿Puede el cajero sacar dinero sin que lo vea el dueño? | El egreso manual requiere un administrador autorizado. El vendedor realiza su cierre ordinario. Para aprobar o forzar el cierre de un turno propio se requiere otra persona autorizada. |

El 3 de diciembre se ejecutaron 10 pruebas de integración sobre 6473a57 en PostgreSQL desechable con las suites bloque3-criticos, mercado-pago-diferido y devolucion-productos. Los casos de banca y agentes usaron un proveedor simulado. La venta en efectivo de S/ 9 de la tabla es un guion con importes esperados. El entorno de demostración y la cuenta real del vendedor se verifican por separado.

Para instalar en una tienda, el dueño debe identificar su canal de emisión tributaria, su procedimiento de atención de reclamos y sus obligaciones como responsable de datos personales. El recibo del POS es interno. Fuentes oficiales consultadas el 3 de diciembre de 2026: [boleta electrónica de SUNAT](https://cpe.sunat.gob.pe/tipos_de_comprobantes/boleta), [Libro de Reclamaciones de Indecopi](https://consumidor.gob.pe/libro-de-reclamaciones/) y [Reglamento de la Ley 29733](https://www.gob.pe/institucion/smv/normas-legales/6426760-016-2024-jus).