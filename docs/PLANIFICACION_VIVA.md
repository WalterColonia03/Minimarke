# Planificación Viva, Arquitectura de Invariantes y Trazabilidad Total — Minimarket

> **Fuente viva única y autosuficiente de verdad:** este documento gobierna íntegramente las reglas de negocio, cumplimiento normativo peruano, invariantes transaccionales, integración con **Pasarela Digital Flow Perú**, trazabilidad estática descrita en la sección 5 y evidencia ejecutable del sistema Minimarket (`16` módulos de gestión + módulo pasarela Flow Perú · `19` rutas UI · `93` endpoints API · `17` tablas PostgreSQL · `5` roles).
> **Cadena de commits sellados (`fase-03-cicd`):** Base `b43dfc92abf482602233d80c0895ec31c27390c4` → Bloque 1 `6020ead266d761a6180c041483b6ac4f78f06da1` → Bloque 2 `50286d7387b7aba859b7bae3f9c8010c04c9f2bd` → Bloque 3 `66a8347a6862629d42c693a373ffad8d2da2a873` → Bloque 4 `228e59f9f065ee5ae424e5ed936e4c73753fc33b` (base `785fb75`) → Pasarela Flow Perú `39b4d88` → **Conciliación de reembolsos y trazabilidad `e008dcb`**.
> **Verificación estática** · `node scripts/verify-plan-traceability.mjs` contrasta las tablas 5.2–5.6 con React, Express, las migraciones y el inventario de suites. La prueba del propio verificador se ejecuta con `npm run test:unit -- tests/unit/trazabilidad-plan.test.mjs`.
> **Regla aprobada para nuevas ventas de mostrador.** Efectivo y Mercado Pago. La sección 4.18 gobierna las ventas nuevas. Las matrices incluyen consultas y recuperación de operaciones anteriores.

> **Política de archivo histórico congelado:** `docs/Planificacion_Minimarket_Por_Modulos.xlsx` *(contiene errores e inconsistencias heredadas del proyecto original)*, `docs/ingenieria-inversa/`, `docs/revision/`, `docs/operaciones/`, `PROYECTO_CONTEXTO.md` y `binary-exploring-narwhal.md` se conservan intactos únicamente en modo lectura como archivo histórico y **no rigen el sistema actual**.

---

## 1. Arquitectura, Roles y Alcance Real del Sistema

### 1.1 Pila tecnológica y convenciones de estado
- **Backend:** Express 5 (`server/app.js`, `X-Powered-By` deshabilitado, límite JSON `1 MB`, middleware global anti-500 en `server/middlewares/validacionHttp.middleware.js`), Sequelize ORM sobre **PostgreSQL** (`17` tablas, migraciones reversibles `0001`..`0012` en `scripts/db/migrations/`), autenticación JWT (`12h`, `session_version`), `bcryptjs`, consulta RENIEC/SUNAT (`server/services/consulta.service.js`), auditoría Ley N.° 29733 (`server/services/auditoria.service.js`) y pasarela digital Flow Perú (`server/services/flow.service.js`).
- **Frontend:** React + Vite SPA (`client/dist`), enrutamiento en `client/src/App.jsx` (`19` rutas), generación de comprobantes internos con QR en `America/Lima` (`client/src/utils/comprobante.js`) y exportación PDF real (`jsPDF` + `jspdf-autotable`) y CSV UTF-8 con BOM `\uFEFF` (`client/src/modules/reportes/ReportesPage.jsx`).
- **Marcadores de evolución:** **`[Base]`** (`b43dfc9`) · **`[Bloque 1 · 6020ead]`** · **`[Bloque 2 · 50286d7]`** · **`[Bloque 3 · 66a8347]`** · **`[Bloque 4 · 228e59f]`** · **`[Cierre Final · 39b4d88]`** · **`[Fuera de alcance]`**.

### 1.2 Los 5 roles y herencia RBAC
En backend (`verificarRol` en `server/middlewares/auth.middleware.js`) y frontend (`rolSatisface` en `client/src/utils/roles.js`), **`SuperAdmin` satisface automáticamente todo permiso otorgado a `Administrador`**, sumando control exclusivo sobre mutaciones en `Usuarios` y acceso exclusivo a `Logs de Acceso`. Los 5 roles gestionan el cambio de contraseña desde `/login` → `/reset-password` (código por correo configurado en `.env`).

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
2. **Flow Perú y registro manual Yape/Plin.** los pagos digitales en línea integrados operan server-to-server con **Flow Perú** (`POST /api/pagos/flow/*`, firma `HMAC-SHA256`, `getStatus`, webhooks idempotentes y `refund/create` sin almacenamiento local de tarjetas). En paralelo, se conserva **Yape/Plin por QR del comercio en el flujo anterior**, donde el cajero registra la referencia del movimiento en la cuenta receptora. El registro nace `Pendiente de verificar` hasta conciliación supervisada (`PATCH /api/ventas/:id/verificar-yape`), sin API bancaria directa con Yape/Plin.
3. **Sin devolución ni canje de mercadería a proveedor:** no existen rutas de notas de retorno a distribuidores; los reingresos por anulación comercial solo ocurren por anulación de venta vigente cuando el lote no está vencido (`INV-06`).
4. **Sin venta a granel decimal ni conversión de empaques:** stock y consumo FEFO operan exclusivamente en **unidades enteras**.
5. **Sin rol de Compras independiente ni exportación `.xlsx` nativa:** el flujo se divide entre `Almacenero` y `Gerente`/`Administrador`; la exportación tabular se entrega en **CSV UTF-8 con BOM (`\uFEFF`)** y **PDF binario real**.

---

## 2. Cumplimiento Normativo Peruano y Aclaración `HU-VEN-03`

### 2.1 Reglas del POS relacionadas con la normativa
- **[NOR-MONEDA] Moneda oficial `S/` (Ley N.° 30381 / BCRP):** cero apariciones de `S/.` o `S./` en pantalla, PDF ni CSV. Cálculos monetarios ejecutados en **centavos enteros** (`server/utils/dinero.js`, `client/src/utils/format.js` y `client/src/utils/comprobante.js`), garantizando `gravadaCentavos + igvCentavos === totalCentavos`.
- **[NOR-BOLETA] Comprobante interno vs. Art. 8, numeral 3.10 R.S. N.° 007-99/SUNAT:** boletas `> S/ 700.00` (ej. `S/ 700.01`) **o** de cualquier monto menor cuando el comprador solicita identificación (`identificacion_solicitada = true`, ej. `S/ 50.00`) exigen obligatoriamente **`apellidos`**, **`nombres`**, **`tipo_documento`** (`DNI` | `CE` | `Pasaporte`) y **`numero_documento`** (`400` si falta alguno); boletas `<= S/ 700.00` sin solicitud emiten sin datos de adquirente. Toda copia de venta `Anulada` lleva sello rojo **`COMPROBANTE ANULADO — SIN VALOR`**, motivo/fecha y prefijo de archivo `ANULADO_`.
- **[NOR-RUC] Validación SUNAT RUC `10` / `20`:** dígito verificador **Módulo 11** (`server/utils/ruc.js`), bloqueo total sin bypass ante estados desfavorables (`BAJA DE OFICIO`, `NO HABIDO`, suspensión) en Proveedores y exigencia estricta de **`estado === 'ACTIVO'` y `condicion === 'HABIDO'`** en Facturas (`INV-04`), respetando bloqueo NRUS (`emite_factura = false`).
- **[NOR-PRIV] Protección de Datos Personales (Ley N.° 29733 y Art. 46.3 D.S. N.° 016-2024-JUS):** retención diferenciada (`datos_personales_art46_3` **>= 2 años** UTC con consulta inmediata exclusiva `SuperAdmin` vs. `operativo_comercial` **180 días** con `ip = NULL`); clasificación dinámica y bloqueo **fail-closed (`503`)** en `POST /api/logs-acceso/exportacion`; eliminación de `email` en JSON/búsqueda de Clientes para `Gerente`; las pruebas comprueban ausencia de valores sensibles sintéticos en los logs incluidos en el ensayo (I4/1).
- **[NOR-FECHA] Zona horaria oficial `America/Lima` (`UTC-5`):** cortes diarios `[>= inicio, < finExclusivo)` en reportes, historial y auditoría (`server/utils/fechas.js`), regla sanitaria FEFO **`fecha_vencimiento <= hoyPeru()` = Vencido** (no vendible, no ingresable y no reponible al anular), y estampado de fecha QR en hora peruana.

### 2.2 Nota histórica única de desambiguación (`HU-VEN-03`)
- En la prueba local histórica [`tests/historias/HU-VEN-03.test.mjs`](../tests/historias/HU-VEN-03.test.mjs) (`6/6 PASSED`), **`HU-VEN-03` corresponde a Cobro en Efectivo** (validación de monto recibido, vuelto exacto en centavos, control de efectivo disponible en caja, descuento FEFO y emisión de Boleta). En archivos históricos congelados de Fase 01/02 el código `HU-VEN-03` designaba Yape; en el sistema vivo **Cobro en Efectivo = `HU-VEN-03`**, **Cobro con Yape manual = `HU-VEN-04`** y **Cobro digital = Pasarela Flow Perú (`FLOW`)**.

### 2.3 Responsabilidades del comercio y alcance de la revisión

**Corte documental solicitado · 3 de diciembre de 2026.** Las fuentes oficiales sustentan las obligaciones descritas. Los ensayos verifican funciones específicas del POS y usan datos sintéticos. La emisión y la atención de reclamos dependen del comercio y de su canal externo.

- **Emisión.** El PDF de caja acredita una operación interna del POS. La boleta o factura con efecto tributario se emite por un sistema autorizado según la condición del contribuyente. Para emisión desde sistemas propios corresponden el formato electrónico exigido, la firma digital, el envío al canal SUNAT u OSE aplicable y el tratamiento de la constancia de recepción según ese sistema. Para una devolución comercial que afecte un CPE, el comercio gestiona el documento electrónico que corresponda en su sistema de emisión. El reembolso de la pasarela solo devuelve el dinero. [Sistemas del Contribuyente de SUNAT](https://cpe.sunat.gob.pe/sistema_emision/see_contribuyente) · [Conceptos generales de CPE](https://cpe.sunat.gob.pe/informacion_general/conceptos_generales) · [Guía XML UBL 2.1](https://cpe.sunat.gob.pe/sites/default/files/inline-files/guia%2Bxml%2Bfactura%2Bversion%202-1%2B1%2B0%20%282%29_0%20%282%29.pdf)
- **Identidad, régimen y moneda.** Para el supuesto del artículo 8.3.10, la identificación completa se exige cuando el adquirente la pide o la boleta supera S/ 700.00. El POS reproduce esa regla en su comprobante interno. El Nuevo RUS no permite emitir facturas. El POS usa el símbolo `S/`. El guardado de Configuración valida estructura y dígito del RUC. La consulta visible en esa pantalla es separada. Las pruebas de ACTIVO/HABIDO de Factura interna y Proveedores simulan SUNAT. [Reglamento de Comprobantes de Pago, capítulo III](https://www.sunat.gob.pe/legislacion/comprob/regla/capituloIII.pdf#page=13) · [Nuevo RUS](https://emprender.sunat.gob.pe/ruc/regimenes-tributarios-mype/nuevo-regimen-unico-simplificado-nuevo-rus) · [BCRP, Ley N.° 30381](https://www.bcrp.gob.pe/docs/Publicaciones/Nota-Semanal/2016/ns-09-2016.pdf#page=170)
- **Datos personales.** La Ley N.° 29733 y su reglamento alcanzan al tratamiento del comercio. El artículo 46, numeral 3, exige conservar al menos dos años los registros de trazabilidad que describe y mantenerlos disponibles para consulta inmediata. La regla de 180 días es interna y aplica a registros operativos ajenos a ese mínimo. El responsable documenta finalidades, medidas, accesos y procedimientos de derechos ARCO y tramita la inscripción de bancos de datos cuando corresponda. Los ensayos del POS cubren permisos, retención, ausencia de correos en la vista del gerente y fallo de auditoría al exportar. [Reglamento publicado por la ANPD](https://www.gob.pe/institucion/anpd/normas-legales/6554453-16-2024-jus) · [Derechos ARCO](https://www.gob.pe/9270-que-son-los-derechos-arco)
- **Reclamos.** El local necesita Libro de Reclamaciones físico o virtual, aviso visible y respuesta a quejas o reclamos en un máximo de 15 días hábiles improrrogables. La Ley N.° 32495 incluye a las plataformas digitales de comercio electrónico y exige para ellas un enlace visible, accesible y permanente. La R.M. N.° 244-2026-PCM hallada publica un proyecto de modificación del reglamento. El POS aporta el número de venta y los antecedentes. El comercio recibe y responde mediante su libro. [Indecopi](https://consumidor.gob.pe/libro-de-reclamaciones/) · [Ley 31435](https://leyes.congreso.gob.pe/Documentos/2021_2026/ADLP/Texto_Consolidado/31435-TXM.pdf) · [Ley 32495](https://leyes.congreso.gob.pe/Documentos/2021_2026/ADLP/Texto_Consolidado/32495-TXM.pdf) · [R.M. 244-2026-PCM](https://www.gob.pe/institucion/pcm/normas-legales/8406634-244-2026-pcm)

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

- **4.1 Acceso y Sesiones (`/login`, `/reset-password` · `/api/auth/*`):** JWT `12h` (`session_version` único), bloqueo 5.º intento fallido `15 min` con `FOR UPDATE`, `LOWER(email)` exacto, `503` si cae PostgreSQL en `verificarToken`, protección `bfcache`/botón Atrás (`MainLayout` sin `replace: true` en logout + aviso turno abierto para `Vendedor`/`Administrador`/`SuperAdmin`), revocación inmediata al cambiar rol (`401` + banner sin carrera vía `win.__minimarketRedirecting401`), y recuperación 6 dígitos CSPRNG guardada con bcrypt antes de SMTP + limitador NAT (`IP + email`) desde «¿Olvidaste tu contraseña?» en `/login` (sin botón de cambio de contraseña en `MainLayout`).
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
- **4.16 Datos del Negocio (`/configuracion` · `/api/configuracion`):** ficha única `id=1` para `SuperAdmin`/`Administrador` (todos leen `GET`), RUC `10`/`20` Módulo 11, `igv` entero `[0..100]`, régimen `NRUS` fuerza `emite_factura = false`, bloqueo de cambio de series si existen ventas emitidas, `monto_minimo_apertura >= 0` en múltiplos de `S/ 0.10`, y propagación entre pestañas sin sobreescribir snapshots históricos.
- **Regla transversal de montos monetarios (`S/ 0.10`):** todos los inputs de dinero en UI (`client/src/utils/format.js`, Productos, Inventario, Solicitudes, Ventas, Caja, Historial de Caja y Configuración) y sus endpoints en API (`server/utils/dinero.js` con `soloMultiplosDiezCentimos: true`) admiten únicamente múltiplos exactos de `S/ 0.10` (0.10, 0.20, 0.50, 1.00, etc.) y bloquean/rechazan céntimos de 1 o 5 céntimos (`3.99`, `99.77`, `0.01`, `0.05`). El cálculo interno de IGV y la conciliación histórica de pasarelas conservan precisión de 2 decimales.
- **Mercado Pago en Ventas e Historial.** El QR abre Checkout Pro. La espera y su liberación de carrito corresponden al ensayo histórico AG-01 a AG-08. Las ventas nuevas se rigen por 4.18. Los registros anteriores conservan el turno de origen y el importe. Una acreditación en conflicto se revisa desde Historial. El efectivo del turno excluye abonos y reembolsos digitales.

- **4.17 Pasarela Digital Flow Perú (`pagos_flow` · `/api/pagos/flow/*`):** checkout Flow con correo explícito del comprador (`Pendiente` → `Pagado` | `Rechazado` | `Anulado` | `Conflicto` | `ReembolsoPendiente` | `ReembolsoRechazado` | `Reembolsado`), `GET /api/pagos/flow/config`, creación de orden/QR con `Idempotency-Key`, webhooks públicos (`confirmacion`, `reembolso-callback`) verificados consultando `getStatus` firmado HMAC-SHA256, retorno navegador (`GET`/`POST /retorno` → `/ventas?flow_token=...`), confirmación idempotente `/:token/confirmar`, consulta `/:token/estado`, y reembolso de conflictos `/:token/reembolsar`.

### 4.18 Regla de caja aprobada y trabajo pendiente

**Regla para ventas nuevas.** Una compra activa por turno de mostrador, cobrada íntegramente en **efectivo en caja** o por **Mercado Pago Checkout Pro**. El servidor admite venta directa únicamente en efectivo y crea órdenes nuevas solo en Mercado Pago. El checkout solicita excluir los pagos en agente. Para iniciar Mercado Pago, el vendedor no pide correo del comprador. El cliente completa los datos que la pasarela solicite según el medio elegido (7.9). Si Mercado Pago está indisponible, la caja ofrece el efectivo y comunica la indisponibilidad en la opción digital. Un cobro en proceso debe verificarse o cancelarse antes de cobrar en efectivo o atender otro carrito. La consulta, la conciliación y los reembolsos de ventas anteriores conservan sus referencias.

**Identificación del comprador.** Cuando corresponde boleta identificada, nombres y apellidos vienen del proveedor. El vendedor introduce el dato de consulta de DNI o CE, o presenta una imagen para leer el pasaporte. Si la consulta falla, se conserva el carrito y se detiene el cobro identificado. En factura interna se consulta la ficha tributaria. En ambos comprobantes identificados el cajero coteja los datos con el comprador antes de habilitar el cobro (7.13).

| ID | Criterio de aceptación | Evidencia o pendiente |
|---|---|---|
| MOST-01 | Ventas presenta Efectivo y Mercado Pago. La API rechaza nuevos cobros directos con Yape/Plin y no usa Flow cuando Mercado Pago está deshabilitado. | Express, PostgreSQL y Chromium (7.7). APIs 37 y 86–88. |
| MOST-02 | El QR del POS abre Checkout Pro. Se registra la venta tras verificar referencia, moneda e importe acreditado. Una orden activa bloquea el cobro alternativo del turno. | Un checkout simulado de S/ 10 deja un asiento digital y una unidad descontada del lote. Pendiente verificar los medios habilitados y el abono real con el titular. |
| MOST-03 | Un doble aviso o un corte de respuesta conserva la referencia y evita duplicar la venta. Las órdenes nuevas excluyen PagoEfectivo y PayCash. | Reintentos y exclusiones comprobados con proveedor simulado (7.7, 7.10). Tras una cancelación confirmada, el cajero conserva el carrito y puede generar una nueva orden o elegir efectivo. |
| MOST-04 | Caja distingue efectivo, ventas por Mercado Pago y devoluciones. | Cuadre de S/ 100 con abono digital de S/ 10 en 7.7. Desglose de liquidaciones comerciales pendiente. |
| MOST-05 | La consulta, las notificaciones y las devoluciones de operaciones anteriores siguen disponibles. | Regresión de Flow, Yape manual y agente en modo exclusivo de pruebas. Revisar con el titular el estado de las órdenes en su cuenta. |
| MOST-06 | Un supervisor concilia incidentes y evita una segunda devolución. | Recuperación simulada en 7.5 y 7.7. DEV-08 sigue pendiente para devoluciones ordinarias de un turno cerrado. |

**Activación comercial pendiente.** Configurar Checkout Pro y el webhook de Orders en la cuenta de Mercado Pago. El servidor usa `MP_CHECKOUT_ENABLED`, `MP_ENVIRONMENT`, `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET`. El titular verifica el abono real. [Configuración de Orders](https://www.mercadopago.com.pe/developers/es/docs/checkout-pro-orders/create-order) · [Exclusión de medios en Checkout Pro Orders](https://www.mercadopago.com.pe/developers/en/docs/checkout-pro-orders/additional-settings/exclude-payment-methods)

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
| 11 | `/ventas/historial` | `HistorialVentasPage` | `SuperAdmin`, `Administrador`, `Gerente`, `Vendedor` (ventas propias y estado de órdenes de agente) | `GET /api/ventas`, `GET /api/ventas/:id`, `PATCH /api/ventas/:id/{anular,verificar-yape}`, `POST /api/pagos/flow/:token/reembolsar` | `E2E-2`, `E2E-B3-2`, `E2E-B4-1`, `E2E-C1` |
| 12 | `/inventario` | `InventarioPage` | `SuperAdmin`, `Administrador`, `Almacenero` | `/api/inventario/{entradas,bajas,ajustes}*` | `E2E-B2-1`, `E2E-B2-2` |
| 13 | `/solicitudes` | `SolicitudesPage` | `SuperAdmin`, `Administrador`, `Almacenero`, `Gerente` | `/api/inventario/solicitudes*`, `GET /api/proveedores` | `E2E-B2-2` |
| 14 | `/reportes` | `ReportesPage` | `SuperAdmin`, `Administrador`, `Gerente` | `GET /api/reportes/*`, `POST /api/logs-acceso/exportacion` | `E2E-2`, `E2E-B2-3`, `E2E-B3-3`, `E2E-B4-1..4`, `E2E-C1` |
| 15 | `/configuracion` | `ConfiguracionPage` | `SuperAdmin`, `Administrador` | `GET /api/configuracion`, `PUT /api/configuracion` | `E2E-B3-1`, `E2E-B3-2` |
| 16 | `/caja` | `CajaPage` | `SuperAdmin`, `Administrador`, `Vendedor` | `GET /api/caja/activo`, `POST /api/caja/{abrir,cerrar,movimientos}` | `E2E-B3-1`, `E2E-C1` |
| 17 | `/caja/historial` | `HistorialCajaPage` | `SuperAdmin`, `Administrador`, `Gerente` | `GET /api/caja/{historial,:id}`, `PATCH /api/caja/:id/{aprobar,cerrar-forzado}`, `POST /api/caja/movimientos` | `E2E-2`, `E2E-3` |
| 18 | `/clientes` | `ClientesPage` | `SuperAdmin`, `Administrador`, `Gerente` (sin email) | `GET /api/clientes`, `PUT /api/clientes/:id` | `E2E-B3-3`, `smoke-y-sin-turno` |
| 19 | `*` | `HomeRedirect` (ruta comodín) | Público / Autenticado | Redirige rutas inexistentes a `/` (o `/login` si no autenticado) | `smoke-y-sin-turno` |

### 5.3 Trazabilidad Inversa 100% de Endpoints API (`96/96` en `server/app.js` + `server/routes/*.js`)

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
| 13 | `PATCH /api/usuarios/me/password` | `usuario.routes.js` | Autenticado | Cambio propio clave vía API + revoca sesión · `bloque1-criticos` |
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
| 78 | `GET /api/consulta/ruc/:ruc` | `consulta.routes.js` | Autenticado | SUNAT RUC `10`/`20` Módulo 11 (`encontrado`\|`no_encontrado`\|`no_disponible`). Para factura en Ventas, Croma tiene prioridad cuando `CROMA_API_KEY` está configurada. · `bloque2-criticos` (`T4`), `invariantes-negocio`, `verifik-documentos` |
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
| 94 | `POST /api/consulta/ce` | `consulta.routes.js` | Vendedor, Administrador y SuperAdmin | Consulta por número y fecha de nacimiento. Con Croma configurado, los carnés de ocho dígitos se consultan en RREE, enviando solo el número. Los demás formatos admitidos se consultan con Verifik. Devuelve nombres y vigencia, sin almacenar la fecha. |
| 95 | `POST /api/consulta/pasaporte` | `consulta.routes.js` | Vendedor, Administrador y SuperAdmin | Lee una imagen JPEG o PNG con Verifik Scan Studio v3. Devuelve número y nombres para cotejar. |
| 96 | `POST /api/consulta/confirmar-identidad` | `consulta.routes.js` | Vendedor, Administrador y SuperAdmin | Registra cotejo con el cliente y valida los mismos datos de la consulta antes de cobrar. |

### 5.4 Controles HTTP del cliente

Cada número identifica el endpoint exacto de 5.3. El nombre anterior a `#` identifica el archivo relativo a `client/src/`. El resto identifica el componente, función o efecto donde se origina la operación. Las llamadas comunes de sesión y configuración figuran una vez. Los callbacks de Flow, los alias y las consultas exclusivas de API se conservan en 5.3 y 5.5 aunque carezcan de botón propio.

| Control o efecto | Endpoints de 5.3 |
|---|---|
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
| `modules/ventas/ConsultaVerifik.jsx#ConsultaVerifik.consultar` | 94, 95 |
| `modules/ventas/VentasPage.jsx#VentasPage.buscarRuc` | 78 |
| `modules/ventas/VentasPage.jsx#VentasPage.confirmarDatosComprador` | 96 |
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
| PRODUCTOS · Catálogo y stock vendible | 21, 22, 23, 24, 25, 26, 27, 28, 29, 30 | 4.7, INV-07, NOR-FECHA | productos, entradas_mercaderia, categorias | unit/bloque2-catalogo-prov.test.mjs, unit/bloque4-hardening.test.mjs, integration/invariantes-negocio.test.mjs, e2e/bloque2-demo.spec.mjs, e2e/montos-sin-centavos.spec.mjs |
| PROVEEDORES · Proveedor, consulta y auditoría | 31, 32, 33, 34, 35, 36, 78 | 4.6, NOR-RUC | proveedores, logs_acceso | unit/bloque2-catalogo-prov.test.mjs, integration/bloque2-criticos.test.mjs |
| VENTA · Cobro, comprobante y consulta del adquirente | 37, 38, 39, 43, 77, 78, 94, 95, 96 | 4.10, INV-01, INV-03, INV-04, INV-05, INV-09, NOR-MONEDA, NOR-BOLETA, NOR-RUC, NOR-PRIV | ventas, detalle_ventas, consumos_lote, movimientos_caja, clientes, configuracion, logs_acceso | unit/ventas-caja.block1.test.mjs, integration/venta-conciliada.pi-ven-01.test.mjs, integration/ventas-sin-turno.pi-ven-02.test.mjs, integration/invariantes-negocio.test.mjs, e2e/bloque1-demo.spec.mjs, e2e/cola-agente.spec.mjs, e2e/montos-sin-centavos.spec.mjs, e2e/verifik-documentos.spec.mjs |
| ANULACION · Anulación, abono y lote devuelto | 40, 41, 83, 90 | 4.11, INV-01, INV-02, INV-05, INV-06, INV-12 | ventas, pagos_flow, productos, entradas_mercaderia, consumos_lote, bajas_inventario, movimientos_caja | unit/bloque3-caja-ventas.test.mjs, integration/invariantes-negocio.test.mjs, e2e/cierre-flow-invariantes.spec.mjs, integration/devolucion-productos.test.mjs, e2e/devolucion-productos.spec.mjs |
| CLIENTES · Consulta y edición de clientes | 42, 43, 44 | 4.15, NOR-PRIV | clientes, ventas, logs_acceso | integration/bloque3-criticos.test.mjs, unit/bloque3-auth-cli-cfg.test.mjs |
| INVENTARIO · Entradas, bajas y conteos | 45, 46, 47, 48, 49, 50, 51 | 4.8, NOR-FECHA | productos, entradas_mercaderia, bajas_inventario, ajustes_inventario | unit/bloque2-inventario-sol.test.mjs, integration/bloque2-criticos.test.mjs, e2e/montos-sin-centavos.spec.mjs |
| SOLICITUDES · Solicitudes y recepción parcial | 52, 53, 54, 55, 56 | 4.9 | solicitudes_reposicion, entradas_mercaderia, productos | unit/bloque2-inventario-sol.test.mjs, integration/bloque2-criticos.test.mjs, e2e/bloque2-demo.spec.mjs, e2e/montos-sin-centavos.spec.mjs |
| REPORTES · Indicadores, márgenes, conciliación y exportación | 57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 81 | 4.2, 4.14, INV-11, NOR-FECHA, NOR-MONEDA, NOR-PRIV | ventas, detalle_ventas, consumos_lote, entradas_mercaderia, productos, bajas_inventario, turnos, movimientos_caja, logs_acceso | unit/reportes-fechas.block1.test.mjs, unit/bloque2-margen-dash.test.mjs, unit/bloque3-reportes-qa.test.mjs, unit/bloque4-reportes-dinero.test.mjs, e2e/bloque4-demo.spec.mjs, e2e/cierre-flow-invariantes.spec.mjs |
| CONFIG · Datos del negocio y series | 67, 68 | 4.16, NOR-RUC | configuracion, ventas | unit/bloque3-auth-cli-cfg.test.mjs, integration/bloque3-criticos.test.mjs, e2e/montos-sin-centavos.spec.mjs |
| CAJA · Apertura, movimientos, cierre y supervisión de turnos | 69, 70, 71, 72, 73, 74, 75, 76 | 4.12, 4.13, INV-02, INV-11 | turnos, movimientos_caja, configuracion | unit/caja.pu-caj-01.test.mjs, unit/bloque3-caja-ventas.test.mjs, integration/venta-conciliada.pi-ven-01.test.mjs, e2e/bloque3-demo.spec.mjs, e2e/cola-agente.spec.mjs, e2e/montos-sin-centavos.spec.mjs |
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
| API | 37, 38, 39, 77, 94, 95, 96 | VENTA |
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
| Regla | NOR-PRIV | SESION, CUENTAS, CLIENTES, REPORTES, DATOS, VENTA |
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
| Tabla | logs_acceso | SESION, CUENTAS, PROVEEDORES, CLIENTES, REPORTES, DATOS, VENTA |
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
| Suite | e2e/verifik-documentos.spec.mjs | VENTA |
| Suite | e2e/montos-sin-centavos.spec.mjs | PRODUCTOS, VENTA, INVENTARIO, SOLICITUDES, CONFIG, CAJA |
| Suite | integration/mercado-pago-checkout.test.mjs, integration/mercado-pago-diferido.test.mjs | FLOW |

---

### 5.7 Mapa de casos del dueño

Cada fila parte de un ensayo limpio salvo continuidad explícita. V es el vendedor titular, R el de relevo, L el almacenero, G el gerente, A el administrador y S el SuperAdmin. Un supervisor de caja es G, A o S distinto del titular. La audiencia observa. M = turno de V con S/ 100 de apertura, dos galletas de S/ 10 en un lote vigente, cero ventas y cero digital. En los casos ajenos al mostrador, la base parte sin turno ni ventas. «Sin efecto comercial» significa cero cambios en dinero, producto, lote y comprobantes. Los importes de las columnas están en soles.

Los números de API remiten a 5.3 y las operaciones en los subtítulos a 5.5–5.6 para localizar tablas y suites. I1–I4 son las suites de integración `bloque1-criticos` a `bloque4-auditoria-hostil`. E1–E4 son las suites Chromium `bloque1-demo` a `bloque4-demo`. MP, QR, DEV e INV remiten a `mercado-pago-diferido`, `cola-agente`, `devolucion-productos` e `invariantes-negocio`. Las cifras tras una barra identifican el caso de la suite. La evidencia común es Express y PostgreSQL 18 local desechable en `03683b3`, incluido Chromium con `client/dist`. Servicios externos simulados. «Pendiente de ejecución» indica que los pasos son un guion o derivan de lectura de código. Las observaciones citan solo los resultados medidos.

#### Arranque, sesión y usuarios · ARRANQUE, SESION, CUENTAS

| ID · pregunta | Rol, saldo inicial y dato | Pantalla, acción y API | Aceptación y efectos esperados | Observado · evidencia | Recuperación y responsable |
|---|---|---|---|---|---|
| SIS-01 ¿Arranca sin sembrar cuentas? | A, seis actores sintéticos | Iniciar servidor, consultar salud 1 | Salud 200 y sin efecto comercial | Sin administrador fijo y consulta real 200 · health-boot | A restablece servicio y repite consulta |
| SIS-02 ¿Detecta caída de la base? | A, consulta PostgreSQL interrumpida | Consultar salud 1 antes de abrir | 503, sin efecto comercial | 503 ante fallo simulado · health-boot | A restaura conexión y exige 200 |
| SES-01 ¿Si me equivoco al entrar? | V, un intento inválido y otro válido | /login, 2/4 | Error y luego acceso a Ventas sin turno, sin efecto comercial | 401 sin recarga, después /ventas · E1/4 | V corrige o usa recuperación |
| SES-02 ¿Atrás reabre una sesión cerrada? | V, sesión activa | Salir y Atrás, 3/4 | Regresa a /login, sin efecto comercial | Atrás siguió fuera · E1/4 | V reingresa con su cuenta |
| SES-03 ¿Y si falla el correo? | R, caída SMTP simulada | /reset-password → solicitar, 5/7 | Respuesta genérica y código protegido, sin efecto comercial | Código protegido antes del envío y 200 · I3/4 | R solicita otro al volver SMTP |
| SES-04 ¿Sirve un código corto? | R, código sintético de 4 y luego 6 dígitos | /reset-password → confirmar, 6/8 | Rechazo del corto, acepta el vigente | 400 y 200 · I3/4 | R entra con clave nueva |
| SES-05 ¿Quién cambia mi clave? | V autenticado | /login → ¿Olvidaste tu contraseña? → /reset-password, 5/6 | Sin botón en barra ni menú lateral; recuperación por correo | Layout sin botón y enlace a /reset-password · E3/4 | V solicita código y actualiza desde /reset-password |
| USU-01 ¿Puede el administrador crear cajeros? | A, seis actores | /usuarios → intentar registrar V, 9–11 | Lectura permitida, alta 403, sin efecto comercial | Sin alta persistida · rbac-roles | S ejecuta el alta y comprueba el registro |
| USU-02 ¿Quién da de alta y reactiva? | S, perfil sintético Turno Norte como V y R inactivo | /usuarios → Nuevo o Reactivar, 11/16 | Una cuenta activa con rol correcto, sin efecto comercial | Reactivación en pantalla · E3/4. Alta Turno Norte pendiente de ejecución | S revisa listado y logs |
| USU-03 ¿Cuándo cambia el permiso? | S, R conectado | /usuarios → editar rol, 12/4 | Revocación de sesión anterior, sin efecto comercial | Versión subió, sesión 401 · I3/4, E3/4 | R vuelve a ingresar |
| USU-04 ¿Quién desconecta o desactiva? | S, R conectado y A sin permiso | /usuarios → forzar sesión o desactivar, 14/15 | Revocar JWT, conservar saldo y turno | Baja y revocación · I1/CHG-04. Forzado con turno abierto pendiente de ejecución | S revisa log, G revisa turno |
| USU-05 ¿El gerente puede vender? | G, V y L | /ventas y /reportes, 37/38/57 | G solo lee ventas, V y L quedan fuera de reportes | Cruces de permiso 403 · rbac-roles | V cobra y G revisa |

#### Catálogo, precios y consultas · CATEGORIAS, PRODUCTOS, PROVEEDORES, VENTA

| ID · pregunta | Rol, saldo inicial y dato | Pantalla, acción y API | Aceptación y efectos esperados | Observado · evidencia | Recuperación y responsable |
|---|---|---|---|---|---|
| CAT-01 ¿Puedo crear dos categorías iguales? | L, dos altas del mismo nombre | /categorias → Nuevo dos veces, 17/18 | Una fila, sin efecto comercial | Duplicados rechazados en carrera · I2/5 | L usa la categoría existente |
| CAT-02 ¿Cómo corrijo una categoría? | L, Bebidas → Bebidas frías | /categorias → editar, 19 | Conserva productos y stock | Pendiente de ejecución | L verifica catálogo |
| CAT-03 ¿Puedo borrar una categoría con productos? | A y L, una ficha asociada | /categorias → borrar, 20 | L 403. A reasigna primero. Sin efecto comercial | L 403 · rbac-roles. Asociación pendiente de ejecución | A reasigna antes de borrar |
| PRO-01 ¿El alta inventa existencias? | L, Agua 625 mL a 2 | /productos → Nuevo, 21/27 | Stock 0, sin efecto comercial | Pendiente de ejecución con esta presentación | L registra lote por separado |
| PRO-02 ¿Acepta precio cero o negativo? | A, ficha de 10, editar 0 | /productos → guardar, 28 | Rechazo y precio previo | Precio inválido 400 · I2/5 | A corrige ficha |
| PRO-03 ¿Dos fichas sin código chocan? | L, dos productos con código nulo | /productos → guardar, 28 | Admite ambos, sin efecto comercial | Código nulo aceptado · I2/5 | L revisa detalle 26 |
| PRO-04 ¿Qué pasa al escanear? | V, M, código sintético 2000000000015 | /ventas → escanear, 24 | Una unidad al carrito, sin efecto comercial | Pendiente de ejecución con este código | V usa lista 22 |
| PRO-05 ¿Si falla la búsqueda externa? | L, mismo código, proveedor caído | /productos → Buscar código, 25 | Aviso y captura manual, sin efecto comercial | Pendiente de ejecución | L verifica la etiqueta física |
| PRO-06 ¿Desactivar borra la historia? | A, ficha activa, lote 1, venta previa | /productos → desactivar, 29/22 | Oculta en POS, conserva lote y documento | Pendiente de ejecución | A consulta con inactivos |
| PRO-07 ¿Puedo volver a ofrecerlo? | L, ficha inactiva con una unidad vigente | /productos → reactivar, 30/22 | Una vendible, sin movimiento de stock | Pendiente de ejecución | L revisa fecha y saldo |
| PRV-01 ¿Cómo verifico el RUC? | A, RUC sintético 20609876540, respuesta simulada | /proveedores → consultar y guardar, 78/33 | ACTIVO y HABIDO para estado verificado, sin efecto comercial | RUC 10/20 aceptados y estados desfavorables rechazados · I2/4 | A corrige ficha o cambia proveedor |
| PRV-02 ¿Qué pasa si SUNAT no responde? | A, fallo simulado, motivo de recepción urgente | /proveedores → alta manual, 33 | Alta pendiente con autor y motivo, sin efecto comercial | Sin motivo 400, con motivo autorización persistida · I2/4, E2/4 | A contrasta cuando vuelva SUNAT |
| PRV-03 ¿Cómo corrijo el teléfono? | A, ficha vigente, +51900000001 sintético | /proveedores → editar, 32/34 | Guarda formato válido, sin efecto comercial | Pendiente de ejecución | A consulta detalle |
| PRV-04 ¿Puedo retirar o recuperar un proveedor? | A, ficha con lote de 3 | /proveedores → desactivar y reactivar, 35/36 | Cambia disponibilidad de ficha, conserva el lote | Pendiente de ejecución | A revisa estado y RUC |
| CON-01 ¿Qué pasa si RENIEC no encuentra un DNI? | V, M, DNI sintético de ocho dígitos | /ventas → identificar → consultar, 43/77 | Muestra estado y permite captura aplicable, sin efecto comercial | Pendiente de ejecución para la combinación UI y consulta | V contrasta físicamente el documento |

#### Inventario · INVENTARIO, PRODUCTOS, SOLICITUDES, REPORTES

| ID · pregunta | Rol, saldo inicial y dato | Pantalla, acción y API | Aceptación y efectos esperados | Observado · evidencia | Recuperación y responsable |
|---|---|---|---|---|---|
| INV-A ¿Quién registra primera entrada? | L, Atún a 6.50 sin entradas | /inventario → 2, lote FAB-2026-XYZ, fecha Lima +15 días, 45 | Producto y lote 2, sin cobro ni documento | Código persistido, segunda carga de 5 tras agotar da 403 · I2/2 | L solicita reposición |
| INV-B ¿Puedo ingresar lo que vence hoy? | L, 10 unidades | /inventario → fecha hoy y luego mañana, 45 | Hoy rechaza, mañana +10 | 400 y 201 · I2/1 | L separa vencidos |
| INV-C ¿Por qué hay 10 y ninguna vendible? | V, 10 a 10 vencidas hoy, fondo 500 | /productos → lotes, /ventas → una a 10, 21/22/37/63/64 | 10 físicos, 0 vendibles, gaveta 500, sin documento | Producto y reporte 10/0, venta 400 y físico 10 · I2/1, E2/1 | L registra baja |
| INV-D ¿Quién registra la pérdida? | L, lote anterior de 10 | /productos → baja Vencido, 48/49 | Producto y lote 0, sin cobro ni comprobante | Ambos saldos 0 · I2/1, E2/1 | G consulta mermas por motivo 66 |
| INV-E ¿Qué pasa con un envase roto? | L, lote vigente 5 | /inventario → baja 2 Dañado y 1 Error de registro, 48 | Stock 2, sin venta | Ambas altas y físico 2 · I2/1 | L compara lote e historial antes de repetir |
| INV-F ¿Admite contar cero? | L, probar 6.5 y 0 | /inventario → ajuste, 50/51 | Rechaza fracción, 0 válido, sin cobro | 400 fracción y stock 0 con ajuste válido · I2/5 | L repite conteo, A concilia |
| INV-G ¿Puedo quitar control de vencimiento con saldo? | A, lotes de 2 y 5 | /productos → editar, 28/47 | Rechazo y 7 conservados | Cambio rechazado, suma final producto/lotes 6 tras ajustes · INV #6/#7 | L regulariza físicamente el saldo |
| INV-H ¿Quién completa costo de entrada? | G, lote sin costo, asignar 6 | /productos → Ver lotes → costo, 46/47 | Solo A/G/S, sin movimiento físico o monetario | L y V 403, A/G admitidos · I2/3 | G vuelve a consultar margen |
| SOL-01 ¿Pedir ya sube existencias? | L, Atún físico 0, solicitar 10 | /solicitudes → Nueva, 52/53 | Pendiente, sin efecto comercial | Solicitud creada · I2/2 | L consulta el número antes de repetir |
| SOL-02 ¿Quién autoriza? | G, 10 pendientes | /solicitudes → Aprobar, 54 | Aprobada sin movimiento físico | Aprobación habilita recepción · I2/2 | L coteja remisión |
| SOL-03 ¿Quién rechaza? | G, 10 pendientes, «Pedido duplicado» | /solicitudes → Rechazar, 55 | Rechazada con motivo, sin efecto comercial | Pendiente de ejecución | L lee motivo antes de solicitar |
| SOL-04 ¿Si solo llegan seis? | L, 10 aprobadas, físico 0 | /solicitudes → recibir 11, luego 6 dos veces, 56 | Exceso rechazado. +6 una vez. Saldo 4 | Una entrada de 6, lote LOTE-PARCIAL-E2E y una hija de 4 · I2/2, E2/2 | G revisa hija, L evita repetir padre |
| SOL-05 ¿Cómo cierro saldo? | G y L, físico 6, hija de 4 | /solicitudes → aprobar → recibir 4, 54/56 | Físico 10, hija completada | Pendiente de ejecución | A contrasta 47 y 53 |



#### Mostrador, cliente y documento · VENTA, FLOW, CLIENTES, CONFIG

| ID · pregunta | Rol, saldo inicial y dato | Pantalla, acción y API | Aceptación y efectos esperados | Observado · evidencia | Recuperación y responsable |
|---|---|---|---|---|---|
| VEN-01 ¿Se vende sin turno? | V sin turno o ya cerrado, 1 unidad vigente | /ventas → cobrar, 37/71 | Rechazo sin efecto comercial | Conservó caja, producto, lote y correlativo · ventas-sin-turno | V abre turno |
| VEN-02 ¿Cuánto vuelto entrego? | V, fondo 500, 10 a 3.50 | /ventas → 2, entrega 10, luego intentar 9, 37 | Vuelto 3, saldo 507, quedan 8, B001 n.º 1 | Un movimiento y consumo, rechazo de 9, cierre 507 · venta-conciliada | V verifica copia, G contrasta turno |
| VEN-03 ¿Y si falta un céntimo? | V, 500, 10 a 1.10 | /ventas → 3, probar 3.29 y 3.30, 37 | Primero rechazo, luego +3.30, quedan 7 y una venta | Botón bloqueado y stock 10, después vuelto cero y stock 7 · E1/1, I1 | V corrige el importe |
| VEN-04 ¿Se perdió la respuesta? | V, M, 10, doble clic y respuesta perdida tras guardar | /ventas → recargar → Recuperar cobro, 37/38 | Una venta, ingreso 10, stock y lote 1 | Antes dos ventas tras volver a pulsar. Ahora una venta, movimiento 10 y lote 1 · QR | V consulta en el mismo navegador, G concilia si cambió de equipo |
| VEN-05 ¿Puedo combinar 12 en efectivo y 8 por Yape? | V, 3 a 10, fondo 100, pedido de 2 | /ventas → un selector, 37 | No registra reparto, conserva saldos | API 400, cero ventas e ingresos, producto y lote 3 · DEV | G coteja ambos canales y decide devolución externa antes de un cobro íntegro |
| VEN-06 ¿Y si solo prosperan los 8? | G, pedido 20, abono externo 8 | /ventas → detener, /ventas/historial → verificar, 38 | Gaveta +0, 8 externos por resolver, cero salidas y documentos | Limitación comercial. Pendiente de ejecución externa | G verifica y documenta devolución externa de 8 |
| YAP-01 ¿La referencia acredita? | V, fondo 100, 20 unidades a 25, ref. 00002501-A | /ventas → Yape/Plin manual, 37 | Gaveta 100, declarado 25, confirmado 0, −1 y una venta | Conservó ceros y quedó pendiente · I3/2, E4/1 | G compara con terminal o cuenta |
| YAP-02 ¿Quién concilia? | G, caso previo por 25 | /ventas/historial → Verificar, 40/57 | Confirmado 25, pendiente 0, sin nueva entrega | V 403, G registrado, pantalla/CSV/PDF 25/0 · I3/2, E4/1 | G documenta diferencia antes de cobrar otra vez |
| FLW-01 ¿Puedo entregar al escanear? | V, fondo 100, 10 canastas a 40 | /ventas → Flow → QR → verificar, 87/88 | Espera y luego digital 40, gaveta 100, −1 y un documento | Pendiente y después comprobante, caja 100 y reporte 40 · E2E-C1 | V verifica de nuevo, G revisa historial |
| FLW-02 ¿El retorno vale como recibo? | V, 5 a 30 | Retorno a /ventas, 84/85/88 | Consulta al proveedor antes de registrar 30, −1 y documento | Se mostró venta verificada por 30 · E2E-C2 | V revisa orden antes de entregar |
| MP-00 ¿Lo lee cualquier banco? | V, M, correo sintético en el ensayo histórico (el recorrido vigente de 7.9 prescinde de ese dato) | /ventas → Mercado Pago → Generar cobro, 86–88 | QR abre Checkout Pro. El código se usa allí o en el canal indicado. Sin efecto hasta acreditación | Pantalla mostró código pendiente · QR, MP | V obtiene referencia y comprueba acreditación |
| CLI-01 ¿Quién ve el correo del cliente? | A y G, cliente sintético con compra 15 | /clientes → listar y buscar por correo, 42/44 | G sin campo ni búsqueda por correo, sin efecto comercial | G sin atributo y búsqueda vacía · I3/4, E3/3 | A corrige datos con auditoría |
| DOC-01 ¿Desde cuándo piden identidad? | V, fondo 100, probar 700 exactos, subir el total y volver a 700, o pedir identificación a un monto inferior | /ventas → Boleta interna, 37/43/77 | 700 exactos sin solicitud admite. Los otros requieren identidad completa, sin efectos en intentos rechazados | 201/400 según caso, campos guardados y cambio del carrito · I3/3, E3/1, 7.10 | V completa los datos antes de cobrar |
| DOC-02 ¿Puede emitir factura en NRUS? | A y V, RUC sintético y régimen NRUS | /configuracion → régimen, /ventas → Factura interna, 68/37/78 | Función deshabilitada, y en régimen habilitado exige RUC válido ACTIVO/HABIDO | Configuración NRUS y rechazos de RUC · I3/4, INV #1–4 | A gestiona canal tributario según régimen |
| DOC-03 ¿Se puede alterar el número emitido? | A, ya hay B001 y F001, intenta B002 | /configuracion → guardar serie, 68/39 | Rechazo y documento original | Cambios de serie bloqueados · I3/4 | A consulta correlativo en Historial |
| DOC-04 ¿Si cambio el nombre, cambia la copia anterior? | A y G, venta de 50 de la ficha original | /configuracion y /productos → editar → /ventas/historial → Detalle/PDF, 28/39/68 | Copia conserva datos al emitir, sin nuevo ingreso, stock o serie | Snapshot conservado · I3/3, E3/2. Bitácora de reimpresión por copia pendiente de ejecución | G recupera copia, verifica estado y número |
| DOC-05 ¿Si anulo sigue pareciendo vigente? | A, comprobante interno anulado | /ventas/historial → copia PDF, 39/41 | Sello COMPROBANTE ANULADO — SIN VALOR | Descarga ANULADO_ en navegador y sello cubierto por unitaria · E2E-C1, flow-y-cierre | G entrega copia rotulada si corresponde |
| CFG-01 ¿Si falla configuración puedo cobrar? | V, fondo 100, 1 artículo a 50, API 503 | /ventas → Reintentar, 67/37 | Cobro bloqueado mientras falta configuración | Bloqueo y recuperación observados · E3/1 | A restablece, V reintenta al recuperar |
| CFG-02 ¿La ficha confirma estado actual del RUC? | A, 20609876540 sintético | /configuracion → Guardar, 68/78 | Validación local y verificación externa distinguibles | Leído. Guardado valida formato y dígito. Verificación externa automática pendiente de ejecución e implementación | A consulta estado en fuente oficial |

#### Banca o agente · Evidencia del flujo anterior · FLOW, VENTA, CAJA

La referencia de mostrador es el número interno de orden. Para identificar el pago, el relevo coteja ese número e importe con el justificante del cliente. La vista muestra turnos, estado y ventas vinculadas. El relevo sin permiso de supervisión no recibe el correo del comprador. El sistema aún carece de un registro separado de entrega física y de búsqueda de órdenes resueltas fuera de las últimas 50 en esta vista.

| ID · pregunta | Rol, saldo inicial y dato | Pantalla, acción y API | Aceptación y efectos esperados | Observado · evidencia | Recuperación y responsable |
|---|---|---|---|---|---|
| AG-01 ¿A nunca paga y B llega? | V, M, ambos pedidos de 10 | /ventas → verificar A → Dejar en espera → B efectivo → /caja cerrar, 93/37/70 | A 0 digital y 0 por devolver. B deja gaveta 110, stock/lote 1 y un documento | Cierre 110 y diferencia 0 con A pendiente · MP, QR. Espera indefinida pendiente de ejecución | G o titular consulta orden en Historial, 86/88 |
| AG-02 ¿B lleva la última unidad? | V y G, M con solo 1 | Apartar A, cobrar B, acreditar A, /ventas/historial, 93/37/91/90 | Gaveta 110, digital acreditado 10 en conflicto, por devolver 10, stock 0, solo B con documento | Un ingreso y una salida física, sin venta digital, reembolso único y saldo final por devolver 0 · MP | G devuelve por la pasarela |
| AG-03 ¿A cambia a efectivo y paga también en agente? | V, M, misma cesta de 10 | /ventas/historial → Cancelar para cambiar de medio → /ventas → misma cesta y efectivo → aviso tardío, 92/37/91 | Una venta vinculada, gaveta 110, queda 1, digital tardío 10 por devolver | Segundo uso de la orden rechazado, vínculo persistido y devolución única · MP, QR | G verifica vínculo y devuelve excedente 90 |
| AG-04 ¿Aviso y devolución llegan juntos? | G, AG-02 con B atendido | Historial → Solicitar devolución al llegar 91, 90 | Rechazo mientras falte conflicto confirmado. Un reembolso cuando consta | Carrera acaba Reembolsado, un envío externo de 10, queda gaveta 110, stock 0 y un documento · MP | G actualiza y consulta resultado |
| AG-05 ¿La pasarela recibió la devolución y hubo corte? | G, AG-03 o AG-06, conflicto 10 | /ventas/historial → devolver → corte → Consultar devolución, 90/86 | Pendiente hasta confirmar. Digital bruto 10, devuelto 10, neto 0. Gaveta 110, stock 1, un documento | 503 y proveedor simulado ya reembolsó. Consulta confirmó sin otro envío · MP, QR | G consulta la misma orden. Si sigue acreditada, la reserva de 30 s limita reenvíos |
| AG-06 ¿El vendedor ya salió? | R y G, AG-01 cerrado, A acredita después | /ventas/historial → orden/turno → G verifica y devuelve, 86/88/90 | Incidencia en turno de origen, conserva 110 e inventario 1. A acredita 10 y queda 10 por devolver hasta confirmación | R vio espera sin control de verificación. G confirmó conflicto tras cierre y devolución · QR, MP | G confirma. R coteja referencia e informa |
| AG-07 ¿A y B compran lo mismo? | V, M, A se acredita antes del cierre | /ventas → apartar A → B efectivo → dos avisos y consulta, 93/37/91/88 | Gaveta 110, digital 10, sin deuda, 0 unidades y dos ventas distintas | Dos ventas y movimientos distintos, producto y lote 0 · MP | G coteja orden y números de venta |
| AG-08 ¿Qué recupera tras reiniciar? | A/G, AG-01 antes del cierre | Reiniciar servicio y consultar /ventas/historial, 1/86 | Orden 10 pendiente, gaveta 110, una venta y una unidad | Nueva aplicación leyó la espera, también se recuperó tras respaldo y reinicio PostgreSQL · MP y 7.5 | G confirma estado por 88 o receptor 91 |



#### Anulación, devolución e incidencia de pago · ANULACION, CAJA, VENTA, FLOW

| ID · pregunta | Rol, saldo inicial y dato | Pantalla, acción y API | Aceptación y efectos esperados | Observado · evidencia | Recuperación y responsable |
|---|---|---|---|---|---|
| DEV-01 ¿Por qué devolver tres si solo se dañó una? | G, 3 vendidas a 10, gaveta 130, lote 0 | /ventas/historial → anular, probar devolución 10 o cantidad 1, 41 | Ambos intentos se rechazan. Venta 30 vigente, gaveta 130, sin merma ni reposición | Antes egreso 30 y merma 3. Ahora ambos 400, lote 0 y ningún egreso ni baja · DEV | G cancela el diálogo y tramita una solución fuera del POS. Parcial de dinero y unidades pendiente de implementación |
| DEV-02 ¿Se puede separar apto y dañado? | A, leche 6 y agua 2, 3 iniciales de cada una, gaveta tras venta 108 | /ventas/historial → anular todo → leche Dañado y agua repone, 41 | Egreso único 8, gaveta 100, leche/lote 2, agua/lote 3, copia anulada | Una baja de 1, duplicado rechazado, saldos y lotes verificados · DEV, E2E devolucion-productos | A comprueba asiento y stock antes de repetir |
| DEV-03 ¿Qué pasa si venció después de la venta? | A, Flow 25 de un lote que vence hoy después de la venta | /ventas/historial → reponer y después elegir Vencido, 41/83 | Reposición rechazada, sin solicitud. Anulación con merma conserva lote 0 y solicita 25 | 400 y cero solicitudes para reposición, una solicitud de 25 al autorizar merma · INV FLOW-FEFO | A revisa resultado antes de informar que devolvió dinero |
| DEV-04 ¿Puede sacar más de la gaveta? | A, venta y efectivo insuficiente para revertir | /ventas/historial → anular en efectivo, 41 | Rechazo sin egreso ni reposición | Bloqueo de saldo confirmado · INV #1–4 | G concilia fondos y define la acción comercial |
| DEV-05 ¿Yape vuelve por cuál canal? | A y G, venta de 25 y referencias 002501/002502/002503 | /ventas/historial → elegir Efectivo, Extorno o Reutilizar abono, 41/37 | Efectivo resta 25. Extorno digital conserva gaveta. Reutilización exacta y una vez dentro del turno | Tres flujos y estados medidos · I3/2, E3/2 | G contrasta el extorno con su terminal |
| DEV-06 ¿La solicitud digital ya devolvió dinero? | G, venta Flow de 25, gaveta 100 | /ventas/historial y /reportes → verificar estados, 41/83/57 | Hasta refund confirmado, devuelto 0. Después 25 una vez, gaveta 100 | Cinco estados en pantalla, PDF y CSV. Doble aviso sin duplicar · E2E-C3 | G verifica el estado en historial |
| DEV-07 ¿Tras un corte se repite Mercado Pago? | A, venta 25, fondo 100, respuesta interrumpida | /ventas/historial → anular y consultar, 41/91 | Primero pendiente, luego egreso digital 25 único, sin efectivo | Un egreso Flow de 25 después de reprocesar dos avisos y una consulta · mercado-pago-checkout | A reconcilia por la orden |
| DEV-08 ¿Quién tramita una devolución ordinaria de un turno cerrado? | G, venta legítima de 10 luego del cierre | /ventas/historial → anular, 41 | El código exige el turno de origen abierto. Debe mantenerse la trazabilidad del reclamo | Leído. Ningún rol tiene una devolución ordinaria desde la UI para ese caso. Pendiente de ejecución exacta y decisión de custodia | G registra y atiende el reclamo por el canal externo, documenta decisión del comercio |

#### Caja y gerencia · CAJA, REPORTES, DATOS

| ID · pregunta | Rol, saldo inicial y dato | Pantalla, acción y API | Aceptación y efectos esperados | Observado · evidencia | Recuperación y responsable |
|---|---|---|---|---|---|
| CAJ-01 ¿Con cuánto abre la caja? | V sin turno, 99.99 y 100 | /caja → Abrir, 69 | Rechaza 99.99 y abre con efectivo 100, cero ventas | 400/201 y mensaje de mínimo · I3/1, E3/1 | V cuenta y confirma apertura |
| CAJ-02 ¿Quién ingresa sencillo? | V, fondo 100, refuerzo 20 | /caja → Ingreso, 72 | Efectivo 120, sin stock ni documento de venta | Apertura e ingreso de 20 · I3/1, E3/1 | V revisa historial de movimientos con G |
| CAJ-03 ¿Quién retira dinero? | V/A, gaveta 120, retiro 20, prueba 120.01 | /caja/historial → Egreso, 72 | V 403, excesivo 400, A con motivo deja 100 | Roles y saldo conciliados al cierre · I3/1 | G revisa movimientos y responsable |
| CAJ-04 ¿Quién cierra normalmente? | V, venta 7 sobre fondo 500 | /caja → Cerrar → declarar 507 y 0, 70 | Efectivo esperado 507, diferencia 0, conserva venta y existencias | Cierre exacto sin diferencia · venta-conciliada | V trata diferencia antes de presentar el turno |
| CAJ-05 ¿Quién aprueba? | A con turno propio cerrado 100, G disponible | /caja/historial → Aprobar, 75 | A 403. G queda como aprobador, sin efecto comercial | Rechazo y aprobador persistido · I3/1 | S u otro supervisor distinto concilia |
| CAJ-06 ¿Si el cajero se fue sin cerrar? | V, 500 más ingreso 50, A distinto | /caja/historial → cerrar forzado con motivo y conteo 550, 76 | Gastos/ventas existentes intactos. Turno cerrado, diferencia 0 y autor | Cerrado, 550 y motivo persistidos · E1/3, I3/1 | A ejecuta cierre. Si hay conflicto digital registrado, G revisa primero |
| REP-01 ¿Por qué difieren día y turno? | G, turno 10/11/2026 23:00 Lima con apertura 100. A las 23:30 efectivo 30 y Yape conciliado 50. El 11/11 00:30 Yape pendiente 50, además devolución efectivo 25 y extorno 25 | /reportes → aplicar cada día → Conciliación, 57/59/60/62 | D1 80, D2 50, turno 130 por 3 ventas vigentes, efectivo esperado 105, Yape pendiente 50 y devoluciones 25 por canal | Valores exactos en API y corte `America/Lima` · I3/5, I1/CHG-08 | G abre el turno y contrasta comprobantes y medios |
| REP-02 ¿El PDF y CSV dicen lo mismo? | G, turno sintético 80+50, dos devoluciones de 25 | /reportes → aplicar rango, editar fecha sin aplicar → PDF y CSV, 57/62/81 | Descargas conservan rango aplicado y total 130 | PDF binario y CSV conservan 130 y desglose 80/50 con devoluciones · E4/2 | G aplica rango antes de generar otra copia |
| REP-03 ¿La alerta cuenta lo que no se puede vender? | G, 10 vencidas de INV-C | /dashboard y /reportes → crítico umbral 0, 63/64 | 10 físicas, 0 vendibles, sin venta ni ingreso | Reporte crítico y resumen reflejan vencidas · I2/1, E2/1 | L da baja, G actualiza indicadores |
| REP-04 ¿De dónde sale el margen? | G, vende 2×10, un lote costo 6 y otro sin costo | /reportes → Margen, 65 | Ingreso 20, computa margen 4 sobre ingreso con costo 10, muestra excluido 10 | 40% con aviso de una unidad sin costo · I2/3, E2/3 | G obtiene costo y completa en 46 |
| REP-05 ¿Un código de agente cuenta como dinero? | G, AG-01, digital pendiente 10 | /ventas/historial y /reportes, 86/57 | Vista de órdenes 10 pendientes. Ventas conserva solo lo completado | Cero venta y movimiento para A pendiente · MP. Cruce específico con PDF/CSV pendiente de ejecución | G concilia también las incidencias sin venta en Historial |
| AUD-01 ¿Quién consulta los registros? | S y A, un login fallido sintético y una consulta a Clientes | /logs-acceso → filtrar, 79 | A excluido, S ve evento y categoría, sin efecto comercial | 403 al resto, eventos con/sin IP por tipo · I4/1, E4/3 | S revisa eventos y permisos |
| AUD-02 ¿Qué se conserva dos años? | S, registros de seguridad de 2 años ±1 día y operativos de 179/181 días | /logs-acceso → simular y depurar, 80 | Respeta mínimos y la simulación no elimina | Bordes y dry run verificados · I4/2 | S consulta resultado y política vigente |
| AUD-03 ¿Si falla el registro, se descarga? | G, rango con cajero identificable y luego rango vacío | /reportes → PDF/CSV, 81 | 503 bloquea descargas con datos personales. Exportación anónima se registra operativa | Bloqueo en navegador y clasificación persistida · I4/5, E4/4 | G reintenta al recuperarse auditoría, S verifica |
| OPS-01 ¿Restaura ventas y existencias? | A, AG-08, efectivo 110, 1 unidad y orden 10 pendiente | Respaldar y restaurar en segunda instancia, luego /ventas/historial, 1/86 | Igual caja, lote, venta y orden pendiente | Conciliación exacta tras restauración · 7.5 | A revisa copia, G verifica cobros sin resolver |
| OPS-02 ¿Recibe avisos después de recuperar? | A/G, copia restaurada, A pendiente de 10 | Dos avisos locales firmados, 91/86 | Una venta digital adicional, gaveta 110, lote 0 | Dos 200, digital 10 una vez, stock/lote 0 · 7.5 | G consulta orden si falta un aviso. HTTPS público y acreditación real pendientes para esta versión |
| NOR-01 ¿Puedo presentar el PDF a SUNAT como CPE? | A, venta interna 10 | /ventas/historial → PDF, 39 | Evidencia interna, emisión tributaria por canal autorizado | Rotulado del POS y revisión oficial en 2.3 | A gestiona emisión y, cuando corresponda, nota de crédito tributaria |
| NOR-02 ¿Dónde se atiende una queja? | Dueño/G, reclamo por compra 10 | Libro de Reclamaciones del establecimiento. El POS aporta número de venta, 39 | Registro, copia y respuesta dentro del plazo legal, sin mutar venta automáticamente | Función externa al POS. Pendiente de ejecución para un comercio real · 2.3 | Responsable del comercio conserva hoja y respuesta |

---

## 6. Banco de Defensa ante QA Hostil (Exposición en Vivo)

Para la demostración prevista se usa una tienda ficticia y un trabajador por función. El recorrido objetivo de mostrador es el de 4.18. Los recorridos de agente y el registro manual de billeteras corresponden a ensayos del flujo anterior y a consultas históricas. Los documentos impresos son internos. Los ensayos de este plan usan datos sintéticos.

| Pregunta del dueño | Respuesta y estado |
|---|---|
| ¿Me queda la fila parada si A se va? | **Cubierto en ensayo.** Aparto A por 10 y cobro B. Cierro con 110 y una unidad en el lote (AG-01). |
| ¿Puedo entregar por una captura del código? | **Cubierto en ensayo.** El código pendiente no crea venta ni descuenta unidades. Verifico acreditación primero (MP-00). |
| ¿B se lleva la última unidad y luego A paga? | **Cubierto en ensayo.** La orden queda en conflicto por 10. El gerente devuelve por el mismo canal (AG-02). |
| ¿A vuelve con efectivo? | **Cubierto en el turno de origen.** Cancelo desde la orden original o Historial. Solo después reconstruyo y cobro la misma compra (AG-03). |
| ¿El banco confirmó el reembolso cuando se cortó? | **Cubierto en ensayo.** El gerente consulta la misma orden y una confirmación cierra la deuda sin sacar efectivo (AG-05). |
| ¿El empleado siguiente puede entregar? | **Parcial.** Ve la referencia y el estado. Si falta conciliación pasa al gerente. La entrega previa requiere confirmación del responsable (AG-06). |
| ¿Si recargo después de cobrar se duplica? | **Cubierto en el mismo navegador.** Recuperar cobro recuperó la venta de 10 y dejó un solo ingreso y consumo (VEN-04). |
| ¿Puedo combinar 12 en efectivo y 8 por Yape? | **Fuera del flujo actual.** Solo hay un medio. Si prosperaron únicamente 8 externos, el gerente los concilia antes de cobrar de nuevo (VEN-05/06). |
| ¿Se puede devolver solo una botella de tres? | **Fuera del flujo actual.** La anulación afecta las tres. El intento parcial se rechaza sin perdonar 30 ni registrar tres mermas (DEV-01). |
| ¿Por qué hay diez botellas y el sistema dice cero? | **Cubierto en ensayo.** Las diez vencen hoy. El físico queda en diez y el vendible en cero hasta la baja (INV-C/D). |
| ¿Por qué el reporte del día difiere del turno? | **Cubierto en ensayo.** El turno cruza medianoche Lima y suma 130. Los días contienen 80 y 50. PDF y CSV reproducen el rango aplicado (REP-01/02). |
| ¿Sirve el papel ante SUNAT y dónde reclamo? | **Alcance comercial.** Es un comprobante interno. El responsable del negocio usa su sistema de emisión tributaria y su Libro de Reclamaciones (NOR-01/02). |
| ¿Si se apaga la laptop pierdo la orden? | **Cubierto en restauración aislada.** Recuperé la referencia de la orden, una venta, gaveta 110 y una unidad. El receptor local procesó los avisos al recuperar (OPS-01/02). |

### Revisión independiente del plan y del mostrador

El revisor parte de `AGENTS.md`, de la regla 4.18 y de las secciones 2.3, 5.2–5.7 y 7. Comprueba rama, SHA e índice. Usa la skill `contraparte-realista`. Por cada hallazgo indica gravedad, caso afectado, regla vigente, evidencia en archivo y línea o aserción, resultado esperado, resultado observado y responsable. Marca **leído**, **reproducido**, **pendiente de ejecución** o **decisión pendiente**. Si ejecuta pruebas, usa PostgreSQL desechable con guardia, frontend compilado y datos sintéticos. Conserva los cambios locales.

- **Dinero y cola.** Dos abonos iguales de S/ 10 en pocos minutos, una confirmación repetida, un importe de S/ 9.99 y un abono que aparece justo cuando se quiere cambiar a efectivo. La evidencia debe identificar referencia, importe, cuenta receptora y saldo final. Un solo carrito operativo. Ningún documento o descuento por un abono todavía incierto.
- **Recarga y última unidad.** Interrumpir la respuesta al registrar el pago. Abrir otra pestaña y luego simular la entrega al relevo. Probar dos vendedores sobre la última unidad de un lote vigente. Seguir venta, movimiento, producto, lote y comprobante. Verificar también una orden antigua pendiente durante el retiro de las pasarelas.
- **Cierre y devoluciones.** Comparar gaveta, confirmados, incidencias y devoluciones. Separar el cierre propio, el forzado y el informe cruzando medianoche Lima. Revisar los montos en pantalla, PDF y CSV. Precisar quién decide y financia una devolución de turno cerrado.
- **Normativa y permisos.** Contrastar 2.3 con SUNAT, la ANPD e Indecopi. Verificar qué solo depende del comercio. Revisar el rotulado del comprobante, RUC en Configuración, acceso del gerente a datos personales, exportación cuando falla la auditoría y atención de un reclamo. El verificador de trazabilidad acredita enlaces. Revisar además si las pruebas verifican la regla y sus efectos.

### Ensayo previo de mostrador con pago por agente

1. En el ensayo local preparar M y entrar como V. Crear el cobro de una unidad de S/ 10 en Mercado Pago. Pulsar **Verificar pago** hasta ver que se generó el código. Anotar la orden y el importe. Mantener la mercadería en el local.
2. Pulsar **Dejar en espera y atender a otro cliente**. Cargar la segunda compra de S/ 10 de B y cobrar en efectivo. Mostrar su comprobante interno, la unidad restante y el efectivo esperado de S/ 110. Cerrar en Mi Caja con 110 de efectivo y 0 de Yape/Plin.
3. Abrir **Historial Ventas** con el relevo, cotejar la orden e identificar «Pendiente». Con el gerente, reproducir acreditación tardía y verificar que quede en el turno ya cerrado. Solicitar devolución. Tras el corte simulado, pulsar **Consultar devolución** y mostrar confirmación y gaveta de S/ 110.
4. Reiniciar escenario para el cambio de medio. A vuelve antes del cierre. V abre Historial, cancela para cambiar de medio, reconstruye el mismo pedido y cobra S/ 10. Mostrar el vínculo entre orden y venta. El aviso tardío se devuelve por la pasarela.
5. Para repetir con Chromium y proveedor simulado, preparar las variables sintéticas de la base `minimarket_mp_suite_test` y comprobar `node scripts/db/guard.js`. Ejecutar `npm run build` y `npm run test:e2e -- cola-agente --headed`. Las pruebas crean su aplicación y sus actores, dejan capturas del relevo y restablecen la base dedicada. Para observar las acciones paso a paso, usar `--debug` en lugar de `--headed`.

**Decisión aplicada para el ensayo.** Sin reserva, B compra la última botella de 10. Si A acredita después, quedan 10 digitales por devolver y ninguna unidad adicional por entregar. Con reserva, se promete esa botella a A y B recibe un rechazo aunque la botella siga físicamente en tienda. Esa opción requiere vencimiento de reserva y manejo de códigos aún pagables al liberarla. El ensayo conserva la primera política.

**Custodia al cerrar.** Elegí conservar la orden pendiente asociada al turno de origen y permitir cerrar la gaveta. Un abono de 10 después del cierre queda como conflicto y se devuelve bajo supervisión. Otra política razonable sería admitir una entrega diferida con una cuenta de conciliación digital de la tienda separada de cualquier cajón. Habría que definir cuándo nace la venta, quién custodia el producto, quién acredita la entrega y cómo concilia contabilidad. Asignar el abono tardío al cajero siguiente confundiría su custodia con una orden ajena.

**Veredicto de la contraparte.** CAJ-06 y AG-06 tienen responsables distintos. La devolución ordinaria poscierre de DEV-08 carece de flujo en el POS. El comercio debe definir quién financia y registra esa devolución antes de instalar. En la defensa muestra primero la referencia de A y el asiento de B, luego el saldo y el lote. Identifica expresamente los servicios simulados y presenta el documento como interno.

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

### Registro previo de pago en banca o agente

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
| ¿Puedo seguir atendiendo si un cliente se va con su código para pagar en un agente? | El bloqueo reproducido en esa versión se corrigió con la espera explícita. Para la evidencia previa, ver AG-01 a AG-07. El recorrido nuevo se rige por 4.18. |
| ¿Puedo cobrar parte por Yape y parte en efectivo? ¿Puedo devolver solo una botella de un paquete? | El POS registra un medio por venta y admite anulación total. La reposición o merma se define por línea completa. Un comercio que requiera pagos mixtos o devoluciones parciales necesitará ampliar esos dos flujos. |
| ¿Puede el cajero sacar dinero sin que lo vea el dueño? | El egreso manual requiere un administrador autorizado. El vendedor realiza su cierre ordinario. Para aprobar o forzar el cierre de un turno propio se requiere otra persona autorizada. |

El 3 de diciembre se ejecutaron 10 pruebas de integración sobre 6473a57 en PostgreSQL desechable con las suites bloque3-criticos, mercado-pago-diferido y devolucion-productos. Los casos de banca y agentes usaron un proveedor simulado. La venta en efectivo de S/ 9 de la tabla es un guion con importes esperados. El entorno de demostración y la cuenta real del vendedor se verifican por separado.

Para instalar en una tienda, el dueño debe identificar su canal de emisión tributaria, su procedimiento de atención de reclamos y sus obligaciones como responsable de datos personales. El recibo del POS es interno. Fuentes oficiales consultadas el 3 de diciembre de 2026: [boleta electrónica de SUNAT](https://cpe.sunat.gob.pe/tipos_de_comprobantes/boleta), [Libro de Reclamaciones de Indecopi](https://consumidor.gob.pe/libro-de-reclamaciones/) y [Reglamento de la Ley 29733](https://www.gob.pe/institucion/smv/normas-legales/6426760-016-2024-jus).
### 7.5 Cola en agente, recuperación de cobro y devoluciones · `03683b3`

**Versión y entorno.** Código y pruebas en `03683b3c4c6eaf82b5ff3e5bf621b8c9cb628cd4`. Ensayo local iniciado el 3 y revalidado el 4 de diciembre de 2026. Express, PostgreSQL 18.4 en la base desechable `minimarket_mp_suite_test`, Chromium con `client/dist` y pasarelas simuladas. Aplicación, reversión y nueva aplicación de la migración 0010 observadas en el ensayo inicial con esa migración. La reversión se verifica sin esperas abiertas ni vínculos de cambio de medio. El script rechaza una reversión que perdería vínculos o ignoraría esperas abiertas.

**Antes del arreglo · `5f70242`.** V abre con S/ 100 y dos galletas de S/ 10. Genera A y ve «Pago pendiente. El código de pago está generado. Espera la acreditación de Mercado Pago antes de entregar los productos». Se deshabilitan método y vaciado de carrito incluso tras recargar. Solo queda verificar o cancelar la orden. Mi Caja devuelve 409 con «Resuelve el cobro o reembolso pendiente de Mercado Pago antes de cerrar el turno». El cobro directo de B devuelve 409 en integración. Quedan cero ventas, dos unidades y S/ 100 de gaveta. Capturas locales [Ventas antes](../reports/e2e/cola-antes.png) y [cierre antes](../reports/e2e/cierre-antes.png). El ensayo de respuesta de caja interrumpida observó dos ventas al recargar y volver a pulsar. La anulación con un campo parcial desconocido observó egreso de S/ 30 y tres unidades de merma. Esos dos ensayos fallaron antes de la corrección y forman parte de las pruebas actuales.

| Rol y recorrido | Aceptación y resultado observado | Evidencia |
|---|---|---|
| V genera A de 10, deja en espera, cobra B y cierra. R consulta Historial. | Un recibo por B, la orden de A permanece pendiente y sin reserva, caja 110 y producto/lote 1. R ve estado e importe. G comprueba y devuelve si acredita tras el cierre. | [Chromium cola-agente](../tests/e2e/cola-agente.spec.mjs), [integración Mercado Pago](../tests/integration/mercado-pago-diferido.test.mjs) AG-01/06 |
| V cobra última unidad y llegan el aviso y la devolución. | Se conserva una venta de efectivo y caja 110. A aporta 10 digitales en conflicto y se devuelve una vez. No queda deuda ni una segunda salida. | [Integración Mercado Pago](../tests/integration/mercado-pago-diferido.test.mjs) AG-02/04/05 |
| V recupera a A desde Historial y cambia a efectivo. | Cancelación confirmada, cesta de 10 y vínculo a un solo documento. Si el digital se acredita tarde, debe devolverse. Ante corte tras la aceptación, G pudo consultar la confirmación. | [Chromium cola-agente](../tests/e2e/cola-agente.spec.mjs), [integración Mercado Pago](../tests/integration/mercado-pago-diferido.test.mjs) AG-03 |
| V pierde la respuesta tras registrar efectivo, recarga y recupera. | Recuperó la venta de 10 con un movimiento y con una unidad en producto y lote. | [Chromium cola-agente](../tests/e2e/cola-agente.spec.mjs) |
| A intenta devolver 10 de 30 o dar de baja una de tres mediante anulación total. | 400 para ambos. Venta vigente por 30, cero egresos y cero mermas. La anulación total de dos líneas distintas mantiene separado el destino por línea. | [Integración devoluciones](../tests/integration/devolucion-productos.test.mjs), [Chromium devoluciones](../tests/e2e/devolucion-productos.spec.mjs) |
| G verifica el reporte nocturno y L contrasta vencimiento. | Turno 130 frente a 80/50 por día, devoluciones y Yape pendiente, texto de PDF y CSV verificados. Diez unidades que vencen hoy quedan con cero vendibles. La baja deja producto/lote 0. El retorno de una unidad vencida rechaza la reposición. | [Conciliación Lima](../tests/integration/bloque3-criticos.test.mjs) T5, [PDF/CSV de reportes](../tests/e2e/bloque4-demo.spec.mjs) B4-2, [Inventario](../tests/integration/bloque2-criticos.test.mjs) T1 y [Reembolso FEFO](../tests/integration/invariantes-negocio.test.mjs) |
| A reinicia PostgreSQL y restaura la copia en una segunda instancia guardada. G confirma recepción después de restaurar. | Se recuperaron seis actores, caja 110, una venta de 10, un consumo, un correlativo y un lote de 1. Orden 10 seguía pendiente. Dos avisos firmados localmente devolvieron 200 y generaron una sola venta digital de 10, con gaveta 110, producto/lote 0 y total dos ventas. Los 519 ms del informe miden la carga SQL en la segunda instancia. | [AG-08](../tests/integration/mercado-pago-diferido.test.mjs), [simulacro de respaldo](../scripts/db/backup-restore.mjs), [resultado local](../reports/ops/cola-restaurada-03683b3.json) |

**Resultados post-commit.** Compilación exitosa, 190/190 unitarias, 49/49 de integración, 30/30 en Chromium, cero omitidas en las corridas completas. Los informes locales de `reports/{unit,integration,e2e}/summary.json` identifican el SHA. La prueba de trazabilidad incluye mutaciones de enlaces para comprobar que detecta una referencia rota. El verificador de enlaces obtuvo 93 endpoints, 19 rutas UI, 124 vínculos control–API, 34 reglas, 17 tablas, 38 suites y cero huérfanos. La cifra acredita los enlaces de las secciones 5.2–5.6. Cada ficha de 5.7 identifica la evidencia de negocio correspondiente.

**Límites para la exposición.** Quedan pendientes la primera acreditación comercial real con comprobación del abono por el titular, la disponibilidad del receptor HTTPS público para esta versión, el registro persistente de retiro de producto, el cobro mixto, la devolución parcial y la devolución ordinaria tras el cierre. El simulacro de respaldo acredita una copia aislada concreta. La ficha de configuración aplica validación local de RUC. El software de caja y sus pruebas no emiten CPE ni sustituyen la atención del Libro de Reclamaciones.

### 7.6 Ensayo anterior de registro manual Yape/Plin

**Versión y entorno.** Cambio funcional en `c0f9963` y verificación en `c255bce`. Express, PostgreSQL 18.4 desechable y Chromium con `client/dist`. Se aplicó, revirtió y reaplicó la migración 0011 en el entorno sintético. La reversión se niega a acortar referencias largas ya registradas.

| Rol y recorrido | Aceptación y resultado observado | Evidencia |
|---|---|---|
| V abre con S/ 100 y elige Yape/Plin para un artículo de S/ 25 en un lote inicial de 20. | Ventas indica usar el QR del comercio y buscar el abono en la cuenta receptora. Se acepta `00002501-A` con ceros. Queda una venta por S/ 25, lote y producto de 19 y un movimiento digital. El abono se registra como pendiente de conciliación. | [Integración T2](../tests/integration/bloque3-criticos.test.mjs) y [Chromium B3-2](../tests/e2e/bloque3-demo.spec.mjs) |
| V intenta una referencia vacía, de formato inválido, de más de 32 caracteres, numérica enviada como tipo incorrecto y repetida. G concilia la válida. | Los intentos rechazados conservan producto, lote y un solo movimiento. V queda excluido de conciliación. G concilia desde Historial y los reportes distinguen registrado de confirmado. | [Integración T2](../tests/integration/bloque3-criticos.test.mjs) y [Chromium B4](../tests/e2e/bloque4-demo.spec.mjs) |
| V inicia sesión con pasarelas deshabilitadas y luego se prueba cada pasarela con simulación. | En la demo aparecen Efectivo y Yape/Plin. La integración sigue mostrando el checkout configurado cuando está habilitado y conserva la recuperación de órdenes activas. | [Chromium B3-2](../tests/e2e/bloque3-demo.spec.mjs), [Flow](../tests/e2e/cierre-flow-invariantes.spec.mjs) y [Mercado Pago](../tests/e2e/cola-agente.spec.mjs) |

**Verificación de la versión.** Compilación exitosa, 190 pruebas unitarias, 49 de integración y 30 de Chromium aprobadas. El verificador de enlaces devolvió cero huérfanos.

**Alcance de cobros reales.** La demo ejecuta el registro manual de un abono y no mueve dinero. El checkout integrado de Flow devuelve un enlace. En la cuenta comercial de Flow, activar Yape en línea y activar QR interoperable son opciones distintas. Flow documenta Yape y Plin entre las billeteras del QR interoperable. El cobro real del proyecto exige una cuenta de producción con el medio habilitado y verificar la acreditación de una venta con autorización. Mercado Pago figura cuando su integración está habilitada en el servidor. En la demo ambas pasarelas están deshabilitadas. [Yape en Flow Perú](https://web.flow.cl/es-pe/preguntas-frecuentes/yape/) · [QR interoperable en Flow Perú](https://web.flow.cl/en-pe/preguntas-frecuentes/qr-interoperable/) · [Checkout Pro de Mercado Pago](https://www.mercadopago.com.pe/developers/es/docs/checkout-pro-orders/overview)

### 7.7 Mercado Pago como único cobro digital de mostrador

**Versión comprobada.** Código y compilación del commit `9315173422ff00471dc00c580e81b6b76f645a49`, 4 de diciembre de 2026. Express, PostgreSQL 18.4 en `minimarket_mp_suite_test` bajo guardia, Chromium con `client/dist` y Mercado Pago simulado. Corridas por separado sobre los cambios funcionales del mismo commit, excluyendo las ediciones locales de otras tareas. Pasaron 190 pruebas unitarias, 50 de integración y 31 de Chromium. El verificador encontró cero vínculos huérfanos.

| Rol y recorrido | Resultado esperado y observado | Prueba |
|---|---|---|
| V abre Mi Caja con S/ 100 y selecciona Mercado Pago para una unidad de S/ 10. Genera el enlace, verifica la espera y luego confirma el abono simulado. | El selector contiene Efectivo y Mercado Pago. El estado pendiente conserva dos unidades antes de la acreditación. Se registran una venta y un ingreso digital de S/ 10 al confirmar. Producto y lote quedan en una unidad. El cierre espera S/ 100 físicos. | [Mostrador en Chromium](../tests/e2e/cola-agente.spec.mjs) |
| V prueba con Mercado Pago deshabilitado, luego cobra el mismo artículo en efectivo. | El nuevo checkout devuelve 503 sin llamar al proveedor. El registro directo digital devuelve 400. El intento de aparcar devuelve 409. El cobro en efectivo deja un ingreso de S/ 10 y consume solamente una unidad. | [Integración de Checkout Pro](../tests/integration/mercado-pago-checkout.test.mjs) |
| V y G recuperan órdenes de prueba y reconcilian avisos repetidos. | El nuevo pedido envía exclusiones de ticket y agentes al proveedor. Los ensayos de confirmación y devolución mantienen la referencia. Las regresiones de pasarela anterior usan una opción exclusiva del entorno de pruebas. | [Integración de Checkout Pro](../tests/integration/mercado-pago-checkout.test.mjs), [Chromium Flow anterior](../tests/e2e/cierre-flow-invariantes.spec.mjs) |

**Demostración.** En el entorno local con simulador, V abre turno, agrega un artículo y elige Mercado Pago. Desde el cambio de 7.9, la caja inicia el cobro sin pedir correo. Pulsa **Generar cobro en Mercado Pago**, **Abrir pasarela Mercado Pago** y **Simular pago aprobado**. En la pestaña de caja puede pulsar **Verificar pago en Mercado Pago**. La simulación no genera abonos bancarios. Pendiente comprobar el checkout que ofrece la cuenta del comercio, la recepción pública del webhook y la liquidación del primer abono real.

### 7.8 Regla monetaria sin céntimos de 1 o 5 céntimos (múltiplos exactos de S/ 0.10)

**Alcance implementado.** En UI (`client/src/utils/format.js` vía `sanitizarMonto`, `propsMonto` y `esMontoMultiploDiezCentimos`) y en las rutas de entrada del servidor (`server/utils/dinero.js` con `soloMultiplosDiezCentimos: true`, `server/utils/validacion.js`, `producto.controller.js`, `venta.controller.js`, `caja.controller.js` y `configuracion.controller.js`), todo campo monetario acepta únicamente montos en múltiplos exactos de `S/ 0.10` (ej. `0.10`, `0.20`, `0.50`, `1.00`, `3.90`, `100.00`) y bloquea en escritura/pegado y rechaza con HTTP `400` valores como `3.99`, `99.77`, `0.01` o `0.05`. El cálculo tributario interno del IGV (18%) y las conciliaciones externas/históricas de pasarelas preservan 2 decimales (`soloMultiplosDiezCentimos: false` por defecto).

| Rol y recorrido frente al usuario | Resultado esperado y observado | Evidencia |
|---|---|---|
| Administrador/Almacenero en Productos, Inventario, Solicitudes o Configuración intenta escribir o pegar `3.99`, `99.77`, `0.01` o `0.05` (precio, costo unitario, fondo mínimo). | El segundo dígito decimal distinto de `0` queda bloqueado en pantalla (`3.9`, `99.7`, `0.0`); la API devuelve `400` si se envía por HTTP directo. | [Unitarias dinero/format](../tests/unit/ventas-caja.block1.test.mjs), [Unitarias inventario](../tests/unit/bloque2-inventario-sol.test.mjs), [Unitarias config](../tests/unit/bloque3-auth-cli-cfg.test.mjs), [E2E montos](../tests/e2e/montos-sin-centavos.spec.mjs) |
| Vendedor en Mi Caja y Punto de Venta intenta abrir con `99.77`, registrar movimiento `10.05` o cobrar con `3.29` / `3.99` / `6.99`. | El campo bloquea el segundo decimal distinto de `0` (ej. `3.29` queda en `3.2` mostrando `Faltan S/ 0.10`, `99.77` en `99.7`), la API rechaza con `400` y solo acepta múltiplos de `S/ 0.10` (`3.30`, `100.00`, `700.10`). | [HU-VEN-03](../tests/historias/HU-VEN-03.test.mjs), [Integración B1/B3](../tests/integration/bloque1-criticos.test.mjs), [Chromium B1/B3](../tests/e2e/bloque1-demo.spec.mjs), [E2E montos](../tests/e2e/montos-sin-centavos.spec.mjs) |

**Verificación observada (4 de diciembre de 2026).** Compilación `client/dist` exitosa (`npm run build`), `192/192` pruebas unitarias aprobadas (`npm run test:unit`), `7/7` casos de `HU-VEN-03` aprobados (`npm run test:HU-VEN-03`), `50/50` pruebas de integración aprobadas sobre PostgreSQL 18.4 efímero local (`npm run test:integration`), y en Chromium sobre `client/dist` + PostgreSQL 18.4 efímero pasaron `10/10` pruebas de `montos-sin-centavos.spec.mjs` (los 13 campos monetarios UI + los 9 endpoints monetarios), `bloque1-demo.spec.mjs` y `bloque3-demo.spec.mjs`. Límite honesto observado en la corrida completa previa (`npm run test:e2e`, `30/31`): la prueba preexistente `cola-agente.spec.mjs:152` (`@mostrador`) falló por selector desactualizado (`getByRole('combobox', { name: 'Medio de pago' })` sin `aria-label` y con 3 opciones en el `<select>`), sin relación con las validaciones monetarias.

### 7.9 Compra de mostrador sin correo en Mercado Pago

**Rol y recorrido.** Vendedor con turno abierto y un fondo de S/ 100. En Ventas, agrega una unidad de S/ 10 de un producto con dos unidades en su lote. Deja desmarcada la identificación del comprador, elige Mercado Pago y pulsa **Generar cobro en Mercado Pago**. En la demo puede abrir la pasarela, simular la aprobación y verificar el pago de vuelta en Ventas.

**Observado.** El formulario no muestra campo de correo. Express inicia la orden y envía la solicitud al proveedor simulado sin `payer`. La espera deja dos unidades y cero ventas. Al confirmar se registra una sola venta y un ingreso digital de S/ 10, la apertura de S/ 100 queda intacta en la gaveta y producto y lote quedan con una unidad cada uno. La orden pagada guarda `email_pagador = NULL`. Repetir la creación con la misma clave conserva la referencia. La conciliación y la devolución de Mercado Pago usan la referencia del cobro.

**Trazabilidad y entorno.** Commit `2da8548d0775bf86666b3f03b3a3367d83452995`, 4 de diciembre de 2026. /ventas → `POST /api/pagos/flow/crear` → `pagos_flow`, `ventas`, `movimientos_caja`, `productos` y `entradas_mercaderia`. Express y PostgreSQL desechable `minimarket_mp_suite_test`, guardia del proyecto, frontend compilado y proveedor simulado. Compilación, 190 unitarias, 50 de integración y 11 pruebas de las suites Chromium seleccionadas. En una copia, reintroducir el objeto `payer` hizo fallar la creación en integración. Restaurar el cambio devolvió los dos casos a verde. La migración 0012 se aplicó, revirtió y reaplicó antes de crear órdenes sin correo. Por diseño, su reversión rechaza alterar el historial si ya existen esas órdenes. [Chromium Mostrador](../tests/e2e/cola-agente.spec.mjs) · [Integración Checkout Pro](../tests/integration/mercado-pago-checkout.test.mjs)

**Alcance.** Mercado Pago documenta `payer` como condicional y exige correo si el comercio incluye ese objeto. El medio elegido puede solicitar datos dentro de la pasarela. La cuenta comercial, sus medios disponibles y el primer abono real siguen pendientes de comprobación. El documento impreso por el sistema es interno. Para la regla tributaria de identificación en boletas, el artículo 8.3.10 se refiere a nombres y documento del adquirente cuando este lo solicita o cuando se superan S/ 700.00. [Crear una orden de Mercado Pago](https://www.mercadopago.com.pe/developers/es/docs/checkout-pro-orders/create-order) · [Reglamento de Comprobantes de Pago de SUNAT](https://www.sunat.gob.pe/legislacion/comprob/regla/capituloIII.pdf#page=13)

### 7.10 Reintento de Mercado Pago e identificación de documentos

**Antes del cambio.** En Chromium sobre `2da8548`, cancelar Mercado Pago de S/ 10 cambiaba el selector a Efectivo y deshabilitaba Mercado Pago. Con una Boleta de S/ 710, la casilla de solicitud aparecía marcada y bloqueada aunque el comprador no la hubiera solicitado. El total ya se calculaba en centavos. El error de presentación confundía el umbral automático con la solicitud voluntaria.

| Rol y recorrido en Ventas | Resultado observado |
|---|---|
| Vendedor con S/ 100 de apertura y dos unidades en el lote. Genera una orden de S/ 10, cancela, verifica el estado tras perder la respuesta y genera otra orden. Pierde también la primera respuesta de la nueva creación, vuelve a pulsar y acredita el pago en el simulador. | Se recupera la cancelación y se mantiene el carrito. La segunda referencia se reutiliza tras el corte. Una venta de S/ 10, un asiento digital, cero efectivo de ventas, producto y lote bajan de 2 a 1. Una acreditación tardía de la primera orden notificada por el proveedor entra en conflicto y queda para conciliación, sin segunda venta ni salida. |
| Vendedor prepara Boleta interna con S/ 700 exactos, agrega un artículo de S/ 10 y luego lo quita. | A S/ 710 exige nombres y documento, con la casilla voluntaria independiente. Al volver a S/ 700 no se piden datos si el cliente no los solicita. Los datos ya digitados para ese requisito desaparecen. La boleta de S/ 700 se registra sin identificación y con un ingreso de S/ 700 en gaveta. |
| Vendedor arma una compra de S/ 500. Primero activa la solicitud de identificación para boleta y comprueba los datos requeridos. Luego elige Factura interna, valida RUC, genera Mercado Pago, recarga y verifica la acreditación. | La identificación voluntaria bloquea el cobro hasta completar los datos. La factura depende del RUC y del régimen configurado. Al recargar, el selector conserva Factura durante el cobro. Se registra una factura de S/ 500, un movimiento digital de S/ 500 y una unidad descontada del producto y del lote. |

**Trazabilidad.** Commit `edd9fdf93b364c6eca882d312e2ca4e0fff73352`, 4 de diciembre de 2026. /ventas → endpoints 37, 77, 78 y 86–88 y cancelación de Mercado Pago → `pagos_flow`, `ventas`, `clientes`, `movimientos_caja`, `productos`, `entradas_mercaderia`. Express, PostgreSQL desechable `minimarket_mp_suite_test` bajo guardia y Chromium con `client/dist`. Compilación, 17 casos de navegador y 16 de integración en las suites seleccionadas. [Casos Chromium](../tests/e2e/cola-agente.spec.mjs) · [Integración documentos](../tests/integration/bloque3-criticos.test.mjs) · [Integración de acreditación tardía](../tests/integration/mercado-pago-diferido.test.mjs)

**Operación.** Hasta que Mercado Pago confirme la cancelación, caja debe verificar la orden antes de intentar cobrar por otro medio. Tras la confirmación, el efectivo alternativo se vincula si corresponde a la misma cesta y documento. Si el proveedor acredita una orden cancelada, el supervisor la concilia desde Historial Ventas. La demo en el puerto 55699 cuenta con la categoría **Pruebas de comprobantes**, simuladores de Mercado Pago y consulta de RUC, y las canastas de S/ 700 y S/ 500 más la bolsa de S/ 0.10. El POS emite un documento interno por venta. Para emitir comprobantes tributarios, el comercio usa su canal habilitado. [SUNAT, identificación en boletas, art. 8.3.10](https://www.sunat.gob.pe/legislacion/comprob/regla/capituloIII.pdf#page=13) · [SUNAT, casos de emisión, art. 4](https://www.sunat.gob.pe/legislacion/comprob/regla/capituloI.pdf#page=2)

### 7.11 Consulta de carné y lectura de pasaporte con Verifik · comportamiento anterior a 7.12

| Caso y recorrido del vendedor | Resultado observado |
|---|---|
| VER-DOC-01. Turno S/ 100, un artículo de S/ 10 con tres unidades físicas. Ventas → Boleta Interna → solicitar identificación → CE. Usa `000123456` y 01/01/1990, ambos sintéticos. | Verifik simulado devuelve nombres y vigencia. Fecha imposible devuelve 400 y Gerente recibe 403 antes de consultar. Con 404 o caída, el vendedor digita datos y emite la boleta. La caja recibe S/ 10 y producto y lote pasan de 3 a 2. |
| VER-DOC-02. La misma compra sintética con Pasaporte. El vendedor elige una imagen PNG de prueba y pulsa **Enviar imagen y leer**. | Express envía Base64 a Scan Studio v3 como documento PA. La pantalla permite cotejar y editar los campos leídos. Se registra una boleta interna con pasaporte, un ingreso de S/ 10 y una unidad menos en producto y lote. Al navegador regresan solo número y nombres. Una URL externa pegada como imagen se rechaza. |

**Versión y entorno.** `12dd5bf` integra los documentos, `a1d1cae` limpia la fecha y el selector de archivos al cambiar de documento y `68507f21f969c6a19bd667fa732f8b5c4952cf59` registra la consulta en auditoría. 4 de diciembre de 2026. PostgreSQL desechable bajo guardia y Express con Chromium y `client/dist`. Se ejecutaron seis casos de las dos suites de navegador y 190 pruebas unitarias. Los endpoints 94 y 95 consultan sin persistir foto ni fecha de nacimiento en el POS. Se registra el operador, el tipo y el resultado de la consulta con la categoría de datos personales, sin número, fecha, foto ni nombres del documento. Solo la venta posterior (37 u 87–88) puede guardar el documento y nombre en `ventas` y `clientes`. [Pruebas de documentos extranjeros](../tests/e2e/verifik-documentos.spec.mjs)

**Activación y alcance.** El backend lee `VERIFIK_API_TOKEN` de su entorno. Si falta, el servicio externo no está disponible y la boleta admite el ingreso manual. El usuario configuró la clave desde una ventana con entrada oculta para su propia cuenta de Windows. La demo de 55700 usa un proveedor simulado. La instancia local de 55701 carga la clave real y conserva los cobros simulados. La primera consulta comercial de cada tipo queda pendiente de ejecución. El carné consulta el registro que ofrece Verifik. La lectura OCR del pasaporte ayuda a transcribir y cotejar con el documento físico. La API de OCR recibe la imagen y la respuesta documentada incluye una referencia de almacenamiento de Verifik. El comercio debe definir el tratamiento con ese proveedor antes de usar imágenes reales. Las opciones de Verifik son voluntarias para registrar la boleta interna. [Carné de extranjería](https://docs.verifik.co/identity-validation/peru/peruvian-foreigner-resident/) · [Scan Studio v3](https://docs.verifik.co/ocr-engines/scan-studio/) · [Reglamento de protección de datos](https://www.gob.pe/institucion/anpd/normas-legales/6554453-16-2024-jus)

### 7.12 Datos del comprador procedentes del proveedor

**Regla vigente.** Para una boleta identificada, la API exige una validación de proveedor vinculada a la sesión, el tipo de documento, el número y los nombres completos. La validación dura 15 minutos para iniciar el cobro. Se vuelve a consultar si caduca o cambian los datos. La acreditación de una orden ya creada usa los datos guardados en esa orden. Las boletas simples elegibles se pueden cobrar durante una caída. Para facturas internas continúa la consulta de RUC con SUNAT. La lectura de pasaporte extrae datos de la imagen para cotejo en caja.

| Caso | Rol y recorrido | Evidencia de negocio |
|---|---|---|
| DOC-VAL-01 | Vendedor con turno de S/ 100, una unidad de S/ 10 en el carrito y tres unidades en producto y lote. Selecciona CE y consulta número sintético `000123456` con fecha 01/01/1990. Ensaya 404, caída, datos alterados a mano y validación de otra sesión. | Se mantiene el carrito. API rechaza los intentos de cobro sin validación, con nombres alterados o provenientes de otra sesión. Cero ventas e ingresos y tres unidades hasta la consulta exitosa. Entonces entra S/ 10 en gaveta, sale una unidad del lote y la boleta contiene los nombres devueltos por el proveedor. |
| DOC-VAL-02 | Vendedor abre la lectura de pasaporte, carga la imagen sintética y coteja número, nombres y apellidos. | Campos de solo lectura. Una boleta interna guarda el pasaporte leído, un ingreso de S/ 10 y una unidad descontada de producto y lote. |
| DOC-VAL-03 | Vendedor intenta iniciar Mercado Pago por S/ 10 para una boleta identificada sin haber consultado. Luego consulta el carné, genera el QR e intenta reutilizar la referencia con otros nombres. | Se rechaza la primera creación y el reintento que cambió el comprobante. La acreditación de la orden correcta produce una boleta, un asiento digital de S/ 10 y cero efectivo. Producto y lote pasan de tres a dos. La validación firmada no queda guardada en la orden. |
| DOC-VAL-04 | Vendedor prepara una venta de S/ 500 y solicita identificación por DNI. Simula 404, una respuesta con otro DNI y luego una respuesta coincidente. Cambia a Factura interna con RUC validado. | El cajero puede reconsultar el mismo DNI. La respuesta incompatible no habilita el cobro identificado. Mantiene los requisitos de factura, registra una sola factura digital y descuenta una unidad de producto y lote. |

**Trazabilidad.** Commit `8d918968acc5a543f8263fda63183e842d5158ec`, 4 de diciembre de 2026. /ventas → 37, 77, 78, 87, 88, 94 y 95 → `ventas`, `clientes`, `pagos_flow`, `movimientos_caja` y `consumos_lote`. Express, PostgreSQL desechable bajo guardia y frontend compilado. Se ejecutaron 190 pruebas unitarias, 50 de integración y 13 de Chromium en las suites seleccionadas. Los ensayos usan proveedores simulados. No acreditan el acceso comercial a los registros. [Documentos y cobros](../tests/e2e/verifik-documentos.spec.mjs) · [DNI y factura](../tests/e2e/cola-agente.spec.mjs) · [Contrato de consulta de DNI](https://decolecta.gitbook.io/docs/servicios/integrations-2)

**Demo.** Puerto 55703. En Ventas, agrega un producto, marca **El comprador solicita identificación** y elige DNI `45678912` o CE `000123456` con fecha 01/01/1990. Pulsa la consulta correspondiente. La pantalla muestra datos sintéticos de solo lectura. Para reintentar un documento inválido o una falla del proveedor, el mismo vendedor usa la consulta. El gerente puede revisar la operación sin registrar nombres manuales.

### 7.13 Cotejo de datos del comprador antes del cobro

**Regla.** El vendedor registra el número que dicta el comprador como entrada de búsqueda. Para carné, Verifik también requiere fecha de nacimiento. Para pasaporte, el número, los nombres y los apellidos salen de la imagen. El nombre de la persona, la razón social y la dirección tributaria se muestran como datos de solo lectura. La boleta simple sigue el criterio de monto y solicitud. La factura interna exige ficha compatible con el régimen del emisor y RUC ACTIVO/HABIDO.

| Caso | Rol y recorrido | Resultado |
|---|---|---|
| DOC-VAL-05 | Vendedor y comprador. Digitar DNI o CE, o cargar pasaporte. Leer los datos. Pulsar **El cliente confirma sus datos** si coinciden o **Los datos no coinciden** para descartarlos. | El cobro identificado permanece bloqueado hasta el cotejo. Descartar limpia el resultado y deja los artículos en el carrito. Los pagos y las órdenes previas conservan sus comprobantes. |
| DOC-VAL-06 | Vendedor. Consultar RUC por S/ 500 y cotejar razón social y dirección. | La aplicación verifica la ficha antes de mostrarla. La factura usa los mismos datos cotejados, sin una segunda lectura del padrón al cobrar. Si la dirección supera el límite persistible, la consulta se rechaza antes del cobro. |
| DOC-VAL-07 | API. Intentar registrar efectivo utilizando la respuesta inicial de la consulta y luego con la dirección alterada. Por último cobrar una factura correcta de S/ 10. | Rechazo de los intentos no cotejados o alterados. Una sola factura, S/ 10 en gaveta y existencia de producto y lote de tres a dos. |

**Trazabilidad.** Commit `3624f045db1083762bcae414c7d7b78a8e760766`. Ventas usa 77, 78, 94 y 95 para consultar, 96 para confirmar y 37 u 87–88 para cobrar. Datos, etapa y sesión quedan vinculados criptográficamente durante un máximo de 15 minutos desde la consulta. El cotejo registra el actor y el tipo de documento sin guardar sus datos en auditoría. El comprobante y la orden guardan su propia copia. La ficha histórica de Clientes sigue identificada por número y su separación por tipo queda pendiente. [Pruebas de Verifik y ventas](../tests/e2e/verifik-documentos.spec.mjs) · [Facturas e identificación en Chromium](../tests/e2e/cola-agente.spec.mjs)

**Entorno.** PostgreSQL desechable, Express, frontend compilado y proveedores simulados. En el commit indicado pasaron 190 pruebas unitarias, 14 de Chromium y 14 de integración de las suites seleccionadas. Antes del ajuste de límites y descarte pasaron las 50 de integración. Verifik respondió HTTP 200 al comprobar la autenticación de la cuenta, sin consultar un documento. La instancia de 55704 usa Verifik real para DNI, carné, pasaporte y RUC de caja y separa sus datos y cobros simulados. Si la instalación tiene Decolecta configurado, sigue siendo la fuente preferida para DNI y RUC. La confirmación de autenticación no acredita cobertura ni saldo de cada servicio. Pendientes la primera consulta real autorizada de cada documento, la acreditación comercial de Mercado Pago y el despliegue público. [DNI en Verifik](https://docs.verifik.co/verifik-es/identidad/peru/) · [RUC en Verifik](https://docs.verifik.co/verifik-es/validacion-empresarial/peru/)

### 7.14 Selector de Mercado Pago y consulta de Croma en caja

**Mostrador.** En `/ventas`, elegir entre **Efectivo** y **Mercado Pago**. Si una API anterior anuncia Flow sin indicar un ensayo histórico, la caja bloquea la creación de un cobro digital y muestra la indisponibilidad de Mercado Pago. Habilitar Checkout en producción requiere `MP_CHECKOUT_ENABLED=true`, `MP_ENVIRONMENT=production`, `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET` en el servidor. Las referencias y endpoints históricos se conservan.

**Documentos.** Para una factura interna, el vendedor digita el RUC y pulsa **Consultar SUNAT**. Con `CROMA_API_KEY` en el backend, Croma devuelve la ficha y se exige coincidencia, ACTIVO y HABIDO. Para carné de ocho dígitos, Croma consulta RREE y el POS coteja número y fecha de nacimiento. El carné de nueve dígitos sigue la consulta de Verifik. DNI sigue Decolecta o Verifik. Pasaporte sigue la lectura de la foto con Verifik, seguida de cotejo físico. La búsqueda de Croma por DNI o pasaporte solo encuentra contribuyentes de SUNAT. Los datos devueltos se muestran en campos de solo lectura. Si la ficha falta, cambia de documento o falla la consulta, el vendedor vuelve a consultar antes del cobro identificado. [Croma SUNAT](https://docs.usecroma.com/guides/peru/sunat) · [Croma RREE](https://docs.usecroma.com/guides/peru/rree) · [Consultas asíncronas de Croma](https://docs.usecroma.com/async-jobs)

| Caso | Rol, insumos y recorrido | Aceptación y evidencia |
|---|---|---|
| MOST-07 | Vendedor con turno de S/ 100 selecciona Mercado Pago para un producto sintético de S/ 10. Backend con pasarela desactivada y ensayo con respuesta antigua de Flow. | Selector de dos opciones, aviso de indisponibilidad y sin acción de generar cobro. En esa prueba no se cobra ni descuenta stock. `/ventas` → 86–87 · `pagos_flow`. |
| DOC-VAL-08 | Vendedor con turno de S/ 100 y tres unidades de S/ 10 consulta CE sintético `00123456`, fecha 01/01/1990. Croma devuelve primero otra fecha y después los datos coincidentes. Coteja y cobra en efectivo. | El primer intento no genera venta ni ingreso. El segundo deja una boleta interna, S/ 10 en efectivo y dos unidades en producto y lote. `logs_acceso` guarda actor, fuente y tipo sin número ni fecha de nacimiento. `/ventas` → 94, 96 y 37. |
| DOC-VAL-09 | Vendedor con turno de S/ 100 y tres unidades de S/ 10 consulta RUC sintético `20511223343` para factura interna. Simula familia de ficha ausente, ajena, inhabilitada, HTTP 429 y trabajo asíncrono exitoso. Coteja e intenta cambiar la razón social antes de cobrar. | Solo la ficha activa, habida y cotejada permite el cobro. El trabajo asíncrono se lee por su referencia. Se rechaza el cambio de razón social. Una factura, S/ 10 de efectivo y dos unidades en producto y lote. `/ventas` → 78, 96 y 37 · `ventas`, `clientes`, `movimientos_caja`, `consumos_lote`. |

**Versión.** `642cccaede157b5490ff927105d183931fdd593d`. Express, PostgreSQL desechable bajo guardia (`minimarket_mp_suite_test`) y frontend compilado en Chromium. Pasaron 11 casos de navegador, 2 de integración de Mercado Pago y 190 unitarios en ese commit. Los ensayos automatizados usaron datos sintéticos. En una copia, quitar el cotejo de fecha del CE hizo fallar su caso de Chromium en el rechazo esperado. La comparación se restauró. [Pruebas de caja y documentos](../tests/e2e/verifik-documentos.spec.mjs) · [Integración de Mercado Pago](../tests/integration/mercado-pago-checkout.test.mjs)

**Producción de Croma y demo local.** La demo de `127.0.0.1:55692` usa una base aislada y las llaves de identidad del servidor. Mercado Pago queda desactivado. Para el RUC empresarial `20100070970` la API REST autenticada aceptó un trabajo (`202`), el POS obtuvo `503` y tras reintentar Croma devolvió `502 job_failed`. Para el RUC público de SUNAT `20131312955`, el POS agotó los 40 segundos y mostró un aviso de demora. En ambos casos la ficha de factura quedó sin validar. No hubo venta ni cobro. Queda pendiente recibir una ficha real de Croma y cotejar DNI, carné y pasaporte con sus titulares autorizados. [Ejemplo REST de Croma](https://docs.usecroma.com/guides/peru/sunat) · [RUC publicado por SUNAT](https://www.sunat.gob.pe/padronesnotificaciones/UsuarioIQ/IQBF_Hexano.pdf#page=4)

**Recorrido.** Vendedor → Ventas → agregar producto → **Boleta Interna** con identificación solicitada para DNI, carné o pasaporte, o **Factura Interna** para RUC. Enviar la consulta o cargar la foto desde la caja, cotejar el resultado y detener la prueba antes de realizar la venta. Si la ficha falla, el mismo vendedor lee el aviso y puede reintentar. La acreditación de un pago real de Mercado Pago sigue pendiente.

### 7.15 Publicación de mostrador y checkout de producción

**Versión del código, 4 de diciembre de 2026.** `c4ac2568d83dc4d4506c350fc4e2f4f8e3c56d7d` en la rama `codex/minimarket-produccion`. Vercel publicó manualmente el despliegue `dpl_4pd7LCZWwCxed3vRet4dw4WbWesN`. La URL de Ventas redirige al inicio de sesión y el control de salud público comprobó conexión con PostgreSQL. El dominio usa la rama `mostrador-produccion` del proyecto Neon `Minimarke`, con las 12 migraciones aplicadas. Se trasladaron cinco accesos activos, cinco categorías y 23 fichas desde la caja local. El origen tenía cero ventas, clientes o pagos pendientes y cero unidades. Se añadió un solo producto sintético con tres unidades, lote `UAT-CHECKOUT`, precio S/ 5,00 y costo S/ 1,00. [Caja publicada](https://minimarke.vercel.app/ventas) · [Rama de publicación](https://github.com/WalterColonia03/Minimarke/tree/codex/minimarket-produccion)

| Caso | Rol y pasos | Aceptación y resultado observado |
|---|---|---|
| MOST-08 | Vendedor de verificación inicia sesión, abre turno con S/ 100, selecciona Mercado Pago para una unidad del producto de S/ 5, genera el enlace, cancela la orden impaga y cierra. | La cuenta comercial de Perú creó una orden real. Quedó `Anulado`, sin venta asociada. La rama de Neon conservó cero ventas, tres unidades en producto y lote y ningún turno abierto. El usuario temporal quedó desactivado. |
| MOST-09 | Configurar el evento **Order (Mercado Pago)** en producción hacia `POST /api/pagos/flow/mercadopago/notificacion`. Enviar la simulación oficial con `123456` y verificar la firma por separado. | El panel guardó la nueva URL y mostró envío exitoso. El endpoint público devolvió `200` con firma válida y `401` sin firma. El ID sintético del simulador no acredita dinero. |

**Regresión antes de publicar.** Compilación de frontend, 192 pruebas unitarias y 13 casos de Chromium sobre Express, proveedores simulados y `minimarket_mp_suite_test` con guardia. En la base alojada se hicieron comprobaciones puntuales de despliegue, autenticación, orden impaga y webhook. [Pruebas de Chromium](../tests/e2e/verifik-documentos.spec.mjs) · [Pruebas de Mercado Pago](../tests/integration/mercado-pago-checkout.test.mjs)

**Primera compra real.** El vendedor entra con su acceso existente, abre Mi Caja, carga una unidad de **Producto sintético de prueba** por S/ 5,00 y elige **Mercado Pago**. El comprador decide si autoriza el pago desde su propio dispositivo. El vendedor verifica el estado y el titular coteja el importe bruto, comisión, neto y fecha de disponibilidad en Mercado Pago. Antes de vender mercadería real, el administrador completa **Datos del negocio** y el almacenero registra los lotes reales. El comprobante de caja es interno. La primera acreditación y liquidación reales quedan pendientes. [Notificaciones Orders](https://www.mercadopago.com.pe/developers/es/docs/checkout-pro-orders/notifications) · [Reporte de liberaciones](https://www.mercadopago.com.pe/developers/es/docs/links-and-debts/additional-content/reports/released-money/introduction)

### 7.16 Continuidad de la consulta de identidad en producción

**Versión.** `633daa5aa388458255f318909d512ee6626a02e3`, despliegue `dpl_svYtUYzCDLuw8x2yggydfWUTHBZj`. Después de que Croma agotara el tiempo y Decolecta devolviera HTTP 401, se verificó que Verifik sí devolvía una ficha activa y habida para el RUC público de SUNAT. Para factura interna, el POS consulta Croma primero y usa Verifik si la primera consulta no está disponible. Cuando ambos están configurados, caja espera hasta 12 segundos a Croma antes de probar el respaldo. Un documento ausente, ajeno o tributariamente desfavorable no se sustituye. La UI indica el proveedor que devolvió los datos. Para DNI, una falla técnica de Decolecta permite consultar Verifik, con cotejo del número y nombres. La lectura del carné y del pasaporte conserva la regla de 7.14.

**Verificación.** 192 pruebas unitarias y 7 casos de Chromium sobre PostgreSQL desechable. Se probó que una ficha ausente, inhabilitada o ajena no usa el respaldo, que una falla por HTTP 429 sí lo usa y que una falla de ambos proveedores impide emitir una prueba de identidad. Los datos válidos quedan de solo lectura y el servidor exige su cotejo antes de cobrar. [Regresión de documentos](../tests/e2e/verifik-documentos.spec.mjs)

**Ejecución alojada.** El dominio público sirvió el despliegue nuevo y comprobó PostgreSQL. Las consultas de factura para los RUC públicos `20131312955` y `20100070970` devolvieron HTTP 400 con estado reportado `BAJA DE OFICIO`, sin devolver ficha utilizable ni habilitar el cotejo. La consulta directa de Verifik para `20131312955` había devuelto `ACTIVO` y `HABIDO`. La discrepancia queda pendiente de confirmar con la fuente oficial. El sistema bloqueó ambas facturas. Queda pendiente probar los documentos personales con sus titulares y confirmar la primera acreditación real de Mercado Pago.
