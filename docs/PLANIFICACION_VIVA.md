# Planificación Viva y Guía de Defensa en Vivo — Minimarket

> **Fuente viva única de verdad** alineada con [`docs/Planificacion_Minimarket_Por_Modulos.xlsx`](Planificacion_Minimarket_Por_Modulos.xlsx) (`16` módulos · `84` HUs · `84` CPs · `5` roles).  
> **Repositorio:** `BeennSn/minimarket` · **Rama:** `fase-03-cicd` · **SHA base:** `b43dfc92abf482602233d80c0895ec31c27390c4` · **SHA Bloque 1 verificado:** `6020ead266d761a6180c041483b6ac4f78f06da1` (`6020ead`) · **SHA Bloque 2 verificado:** `50286d7387b7aba859b7bae3f9c8010c04c9f2bd` (`50286d7`)  
> **Política de archivo histórico:** Las carpetas `docs/ingenieria-inversa/`, `docs/revision/` y `docs/operaciones/` se conservan **intactas solo como referencia histórica** y ya no se actualizan. Toda corrección verificada, regla vigente y decisión comercial pendiente se gestiona exclusivamente en este documento y en el Excel maestro.

---

## 1. Mapa rápido para defensa en vivo

### 1.1 Convención de estados en esta guía
- **`[Base]`**: comportamiento ya presente en `b43dfc9` (leído en código o validado en pruebas existentes) que se conserva.
- **`[Bloque 1]`**: corrección técnica pura (seguridad base, concurrencia, centavos exactos, SQL multilote y corte medianoche Perú) **implementada y sellada en `6020ead`** (reverificada en worktree limpio, ver [Sección 6](#registro-vivo-bloque-1)), sin alterar decisiones comerciales pendientes.
- **`[Bloque 2 · 50286d7]`**: reglas comerciales aprobadas en [Sección 5.1](#decisiones-aprobadas-bloque-2) e integridad de inventario, catálogo, proveedores, solicitudes y margen **implementadas y selladas en `50286d7`** con migración reversible `0003_bloque2_proveedores_auditoria` y verificación empírica en PostgreSQL 18.4 + Express + `client/dist` + Playwright Chromium (ver [Sección 7](#registro-vivo-bloque-2)).
- **`[Pendiente Bloque 3]`**: política comercial/tributaria esperando aprobación humana en [Sección 5.2](#decisiones-pendientes-bloque-3) o mejora técnica programada para Bloque 3. **Nunca afirmar en vivo que ya está implementada.**
- **`[Fuera de alcance]`**: capacidad expresamente excluida de esta versión.

### 1.2 Los 5 roles y la regla de herencia RBAC real
Tanto en el backend (`verificarRol` en `server/middlewares/auth.middleware.js:74-81`) como en el frontend (`rolSatisface` en `client/src/utils/roles.js:8-11`), **`SuperAdmin` satisface automáticamente cualquier permiso otorgado a `Administrador`**, además de poseer control exclusivo sobre mutaciones en `Usuarios`.

| Rol | Pantalla inicial real al iniciar sesión (`LoginPage.jsx:7-13`, `PrivateRoute.jsx:5-11`) | Resumen de responsabilidad |
|---|---|---|
| **`SuperAdmin`** | `/dashboard` | Control total de tienda + único autorizado para crear, editar, desactivar/reactivar y forzar cierre de sesiones de usuarios. |
| **`Administrador`** | `/dashboard` | Operación completa diaria (catálogo, inventario, caja propia, ventas, aprobaciones, reportes, clientes y configuración). En `Usuarios` es **solo lectura**. |
| **`Almacenero`** | **`/inventario`** *(nota: `HU-AUT-06` en Excel dice Productos; en código real entra a `/inventario`)* | Catálogo (sin eliminar categorías ni desactivar proveedores), primera carga inicial de productos nuevos, bajas, ajustes y creación/recepción de solicitudes. |
| **`Vendedor`** | `/ventas` | Abre/cierra su propio turno en `Mi Caja`, cobra en Efectivo/Yape en `Ventas`, emite comprobante PDF y consulta solo sus propias ventas. |
| **`Gerente`** | `/dashboard` | Supervisión comercial y financiera: Dashboard, Reportes, aprobación/rechazo de Solicitudes, supervisión/aprobación/cierre forzado en `Historial Caja`, anulación en `Historial Ventas`, consulta solo lectura en `Ventas` y `Clientes` (correo oculto en UI). |

### 1.3 Límites honestos `[Fuera de alcance]` (respuestas rápidas ante preguntas hostiles)
1. **Sin facturación electrónica SUNAT/OSE/PSE:** el sistema no genera XML UBL 2.1, no firma digitalmente, no envía a OSE/SUNAT ni obtiene CDR; tampoco emite Notas de Crédito Electrónicas ni Comunicación de Baja. El PDF local es un **comprobante interno de control** (`DEC-DOC-01`).
2. **Sin conciliación bancaria ni integración IziPay/Yape/Plin:** el código de 6 dígitos en Yape es una **declaración manual del cajero**, no una consulta en tiempo real a un banco o pasarela (`DEC-VEN-01`).
3. **Sin devolución ni canje de mercadería a proveedor:** no existen rutas, modelos ni pantallas para devoluciones a distribuidores. La etiqueta «Devolución» de inventario proviene únicamente de anulaciones de ventas de clientes (`BajaInventario.venta_id`).
4. **Sin venta a granel decimal ni conversión de cajas/paquetes:** todo el stock y los lotes operan exclusivamente en **unidades enteras**.
5. **Sin rol separado de «Compras» ni exportación Excel/CSV aún:** las compras se reparten entre `Almacenero`, `Gerente` y `Administrador`; CSV/Excel depende de `DEC-REP-03`.

---

## 2. Aclaración crítica de IDs: colisión de `HU-VEN-03` (Excel vs Fase 01/02)

> [!CAUTION]
> **`HU-VEN-03` NO significa lo mismo en el Excel/pruebas vigentes que en la documentación histórica de Fase 01/02.**  
> En la defensa en vivo, **los IDs oficiales vigentes son los de `docs/Planificacion_Minimarket_Por_Modulos.xlsx` y `tests/historias/`**:
> - **En `Planificacion_Minimarket_Por_Modulos.xlsx` (hoja `Punto de Venta`, fila 7) y `tests/historias/HU-VEN-03.test.mjs`:**  
>   **`HU-VEN-03` = Cobro en Efectivo** — *"Como Vendedor con turno abierto, quiero cobrar en efectivo ingresando el dinero que entrega el cliente, para calcular el vuelto exacto y validar que alcanza el efectivo disponible."* (`CU-VEN-03`, `CP-VEN-03`).
> - **En la documentación histórica Fase 01/02 (`docs/ingenieria-inversa/actual/historias-y-casos-de-uso.md:L337`, `matriz.md:L40`, `docs/revision/trazabilidad-objetivo.md`):**  
>   **`HU-VEN-03` (`FL-VEN-03`) = Cobro por Yape/Plin/IziPay y verificación** — *"Como Vendedor, Administrador, SuperAdmin, quiero cobrar por Yape y registrar verificación para atender y reconciliar la venta."*

### Tabla de equivalencia exacta (Ventas y Caja)

| Tema funcional | ID vigente en Excel (`Planificacion_Minimarket_Por_Modulos.xlsx`) y `tests/historias/` | ID histórico en Fase 01/02 (`docs/ingenieria-inversa/`, `docs/revision/`) |
|---|---|---|
| Buscar productos y armar carrito | **`HU-VEN-01`** (hoja `Punto de Venta`) | `FL-VEN-01` / `HU-VEN-01` |
| Bloqueo de venta sin turno abierto | **`HU-VEN-02`** (hoja `Punto de Venta`) | Integrado en `FL-VEN-02` / `CA-VEN-02` |
| **Cobrar venta en Efectivo (vuelto y sencillo)** | **`HU-VEN-03`** (hoja `Punto de Venta` · [`HU-VEN-03.test.mjs`](../tests/historias/HU-VEN-03.test.mjs)) | `FL-VEN-02` / `HU-VEN-02` |
| **Cobrar venta con Yape (6 dígitos irrepetibles)** | **`HU-VEN-04`** (hoja `Punto de Venta`) | **`FL-VEN-03` / `HU-VEN-03`** *(¡colisión!)* |
| Comprobantes (Boleta Simple / DNI / Factura) y PDF | **`HU-VEN-05`** (hoja `Punto de Venta`) | `FL-VEN-04` + `FL-VEN-05` / `HU-VEN-04..05` |
| Cobro por `Administrador`, `SuperAdmin` y consulta `Gerente` | **`HU-VEN-06`**, **`HU-VEN-07`**, **`HU-VEN-08`** (hoja `Punto de Venta`) | Consolidados por rol dentro de `FL-VEN-01..05` |
| Consultar historial, reimprimir PDF y anular ventas | **`HU-HVE-01..05`** (hoja `Historial Ventas`) | `FL-VEN-06..07` / `HU-VEN-06..07` |
| Abrir, consultar y cerrar turno propio | **`HU-CAJ-01..05`** (hoja `Mi Caja`) | `FL-CAJ-01..04` / `HU-CAJ-01..04` |
| Supervisar historial, aprobar y cierre forzado de caja | **`HU-HCA-01..04`** (hoja `Historial Caja`) | `FL-CAJ-05` / `HU-CAJ-05` |

---

## 3. Índice maestro de los 16 módulos (1:1 con las hojas del Excel)

| N.º | Módulo (hoja Excel) | HUs en Excel | Ruta UI | Prefijo API |
|---:|---|---|---|---|
| 1 | [Acceso y Sesiones](#m1-acceso-y-sesiones) (`Acceso y Sesiones`) | `HU-AUT-01..10` (10) | `/login`, `/reset-password` | `/api/auth/*` |
| 2 | [Dashboard](#m2-dashboard) (`Dashboard`) | `HU-DAS-01..04` (4) | `/dashboard` | `/api/reportes/*`, `/api/ventas`, `/api/productos`, `/api/caja/historial`, `/api/inventario/solicitudes` |
| 3 | [Usuarios](#m3-usuarios) (`Usuarios`) | `HU-USU-01..05` (5) | `/usuarios` | `/api/usuarios/*` |
| 4 | [Logs de Acceso](#m4-logs-de-acceso) (`Logs de Acceso`) | `HU-LOG-01..02` (2) | `/logs-acceso` | `/api/logs-acceso` |
| 5 | [Categorías](#m5-categorías) (`Categorias`) | `HU-CAT-01..04` (4) | `/categorias` | `/api/categorias/*` |
| 6 | [Proveedores](#m6-proveedores) (`Proveedores`) | `HU-PRV-01..08` (8) | `/proveedores` | `/api/proveedores/*`, `/api/consulta/ruc/:ruc` |
| 7 | [Productos](#m7-productos) (`Productos`) | `HU-PRO-01..06` (6) | `/productos` | `/api/productos/*` |
| 8 | [Inventario](#m8-inventario) (`Inventario`) | `HU-INV-01..07` (7) | `/inventario` | `/api/inventario/{entradas,bajas,ajustes}` |
| 9 | [Solicitudes](#m9-solicitudes) (`Solicitudes`) | `HU-SOL-01..06` (6) | `/solicitudes` | `/api/inventario/solicitudes/*` |
| 10 | [Punto de Venta](#m10-punto-de-venta) (`Punto de Venta`) | `HU-VEN-01..08` (8) | `/ventas` | `POST /api/ventas`, `/api/productos/*`, `/api/consulta/*`, `/api/clientes/dni/:dni` |
| 11 | [Historial de Ventas](#m11-historial-de-ventas) (`Historial Ventas`) | `HU-HVE-01..05` (5) | `/ventas/historial` | `GET /api/ventas`, `GET /api/ventas/:id`, `PATCH /api/ventas/:id/{anular,verificar-yape}` |
| 12 | [Mi Caja](#m12-mi-caja) (`Mi Caja`) | `HU-CAJ-01..05` (5) | `/caja` | `/api/caja/{abrir,cerrar,activo,movimientos}` |
| 13 | [Historial de Caja](#m13-historial-de-caja) (`Historial Caja`) | `HU-HCA-01..04` (4) | `/caja/historial` | `/api/caja/{historial,:id,:id/aprobar,:id/cerrar-forzado}` |
| 14 | [Reportes](#m14-reportes) (`Reportes`) | `HU-REP-01..04` (4) | `/reportes` | `/api/reportes/*` |
| 15 | [Clientes](#m15-clientes) (`Clientes`) | `HU-CLI-01..04` (4) | `/clientes` *(URL directa)* | `/api/clientes/*` |
| 16 | [Datos del Negocio](#m16-datos-del-negocio) (`Datos del Negocio`) | `HU-CFG-01..02` (2) | `/configuracion` | `/api/configuracion` |

---

## 4. Guía operativa por módulo (los 16 módulos)

<a id="m1-acceso-y-sesiones"></a>
### 4.1 Acceso y Sesiones (`Acceso y Sesiones` · `HU-AUT-01..10`)

- **Flujo real actual:** Login en `/login` con correo + contraseña (`bcryptjs`, sesión única por usuario mediante `session_version`), heartbeat/verificación vía `GET /api/auth/me`, salida con aviso de turno abierto en `MainLayout`, y recuperación en 2 pasos en `/reset-password` (`POST /forgot-password` y `/reset-password`, alias `/reset/solicitar` y `/reset/confirmar`).
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/login`, `/reset-password`, Cerrar sesión | Operar | Operar | Operar | Operar | Operar |
| API `POST /login`, `POST /forgot-password`, `POST /reset-password` | Público | Público | Público | Público | Público |
| API `POST /logout`, `GET /me` | Propia sesión | Propia sesión | Propia sesión | Propia sesión | Propia sesión |
| Aviso de turno abierto al salir (`MainLayout.jsx`) | **Sí `[Bloque 1]`** *(faltaba en base)* | Sí `[Base]` | No aplica | Sí `[Base]` | No aplica |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: Contraseña nueva requiere `>= 7` caracteres, 1 mayúscula, 1 minúscula y 1 dígito (`validatePassword`). Al 5.º intento fallido de login se bloquea `15 min` bajo `FOR UPDATE`. Una sesión nueva en otro dispositivo sube `session_version` e invalida la anterior. `forgotPassword` responde siempre HTTP `200` genérico anti-enumeración; el código vence en `15 min`. `authLimiter`: `10` intentos / `15 min` por IP (`1000` en `NODE_ENV=test`).
  - **`[Bloque 1]`**: (1) `logout` incrementa `session_version` y marca `sesion_activa=false` revocando el JWT de inmediato (`H-AUT-01` base). (2) `verificarToken` devuelve **`503`** ante caída de BD (nunca `401`) y valida `JWT_SECRET` (`H-AUT-21`). (3) El interceptor Axios `401` ya no recarga `/login` ni expulsa de `/reset-password` ni `/me/password` (`H-AUT-20`). (4) Correo buscado con igualdad exacta `LOWER(email)` sin comodines `%`/`_`, `password` validado como string (`400`), y `/reset-password` no incrementa intentos cuando `reset_code IS NULL` (`H-AUT-22`). (5) `MainLayout` usa `rolSatisface` para avisar turno abierto también a `SuperAdmin`, `AuthContext` limpia `localStorage` corrupto, sincroniza logout entre pestañas (`storage`) y protege contra Botón Atrás / `bfcache` (`pageshow`) (`H-AUT-23`).
  - **`[Pendiente Bloque 3 — DEC-AUT-01 / DEC-AUT-02]`**: Vigencia JWT actual `7d` (propuesta `12h` / `HttpOnly` en prod), código de recuperación de 4 dígitos `Math.random()` guardado después de SMTP (propuesta CSPRNG 6 dígitos hasheado BD→SMTP + UI condicional + rate limit `(IP + email)` para NAT), y revocación en cambio de rol.
- **Casos borde y defensa en vivo:**
  - Si preguntan por `HU-AUT-06`, aclarar con transparencia que en el código actual `Almacenero` redirige a `/inventario` (`LoginPage.jsx:12`, `PrivateRoute.jsx:10`), aunque accede a `/productos` desde el menú.
  - Mostrar cierre de sesión + botón «Atrás» del navegador y reutilización del JWT anterior en API (`401`) tras Bloque 1.

---

<a id="m2-dashboard"></a>
### 4.2 Dashboard (`Dashboard` · `HU-DAS-01..04`)

- **Flujo real actual:** Carga paralela (`Promise.allSettled`) de 6 KPIs (`Total Ventas`, `Ingresos`, `Ticket Promedio`, `Productos Activos`, `Sin Stock`, `Solicitudes Pendientes`), gráfico de ventas diarias, Top 5 Productos, Stock Crítico y alerta de turnos abiertos por más de `16 horas` (con enlace directo a `/caja/historial?estado=Abierto`). Incluye filtro de fechas `Desde`/`Hasta` y modales de detalle por tarjeta.
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/dashboard` | Ver + modales + accesos a Productos/Caja | Ver + modales + accesos a Productos/Caja | Sin acceso (redirige `/inventario`) | Sin acceso (redirige `/ventas`) | Ver + modales + acceso `Historial Caja` *(3 enlaces `/productos` rebotan hasta `DEC-DAS-01`)* |
| API lectura (`/api/reportes/*`, `/ventas`, `/productos`, `/caja/historial`, `/solicitudes`) | Ver (`200`) | Ver (`200`) | `403` en reportes/ventas/caja | `403` en reportes/caja historial/solicitudes | Ver (`200`) |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: Solo lectura (`100%` GET); excluye ventas `Anulada`; tolera fallos parciales mediante `Promise.allSettled`; modales cerrables con `Escape`.
  - **`[Bloque 1]`**: Las consultas de fechas en backend (`/api/reportes/*`, `/api/ventas`, `/api/caja/historial`) cortan exactamente en medianoche `America/Lima` (`[>= inicio, < finExclusivo)`) y `stockCritico` respeta `umbral=0` con `ORDER BY` determinista (`CHG-08`).
  - **`[Bloque 2 · 50286d7]`**: **`Sin Stock` y `Stock Crítico`** evalúan ahora **`stock_vigente` (vendible)** alineado 1:1 con el POS (`DEC-DAS-02`, `DEC-INV-01`: `fecha_vencimiento <= hoyPeru()` cuenta como vencido), exponen badge visible cuando existen unidades físicas vencidas pendientes de baja (`X vencida(s) en almacén`) y refrescan cachés de modales al actualizar (`H-DAS-21`).
  - **`[Pendiente Bloque 3 — DEC-DAS-01 / DEC-MSG-01]`**: Los 3 accesos a `/productos` aún rebotan al `Gerente` (`DEC-DAS-01`); KPIs enteros muestran `.00` (`H-DAS-20`); mezcla de símbolos `S./` y `S/.` (`DEC-MSG-01`).
- **Casos borde y defensa en vivo:**
  - Demostrar que un producto con `10` unidades vencidas hoy aparece de inmediato en `Sin Stock` y `Stock Crítico` del Dashboard con aviso de vencidas en almacén (1:1 con el bloqueo del POS). Reconocer honestamente que `Ticket Promedio` ordena las últimas 100 ventas en su modal y que el acceso del `Gerente` a `/productos` espera aprobación de `DEC-DAS-01`.

---

<a id="m3-usuarios"></a>
### 4.3 Usuarios (`Usuarios` · `HU-USU-01..05`)

- **Flujo real actual:** Listado filtrable por búsqueda, rol y estado; alta, edición, desactivación/reactivación y cierre forzado de sesión (`forzar-cierre-sesion`). Existe además `PATCH /api/usuarios/me/password` (solo API, sin pantalla UI).
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/usuarios` | Ver + Operar completo | **Solo lectura** (banner informativo) | Sin acceso | Sin acceso | Sin acceso |
| API `GET /api/usuarios`, `GET /:id` | Ver (`200`) | Ver (`200`) | `403` | `403` | `403` |
| API `POST`, `PUT`, `PATCH /:id/{desactivar,reactivar,forzar-cierre-sesion}` | Operar (`200/201`) | **`403`** | `403` | `403` | `403` |
| API `PATCH /api/usuarios/me/password` | Propia cuenta | Propia cuenta | Propia cuenta | Propia cuenta | Propia cuenta |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: `usuario.presenter.js` nunca expone `password_hash` ni `reset_code`. Roles asignables: `Administrador`, `Vendedor`, `Almacenero`, `Gerente`. Prohíbe autodesactivarse. `reactivar` limpia intentos fallidos y bloqueo. `forzarCierreSesion` sube `session_version` y escribe `LogAcceso`. `server/app.js` en `b43dfc9` ya no ejecuta `seedAdmin()` ni `sync({ alter: true })` al arrancar (`CHG-02`).
  - **`[Bloque 1]`**: (1) Unicidad de email exacta con `LOWER(email)`. (2) `PUT /usuarios/:id` rechaza `nombre` en blanco (`400`) y **bloquea degradar al último `SuperAdmin` activo**. (3) `desactivar` **bloquea desactivar al último `SuperAdmin` activo** e incrementa `session_version` + `sesion_activa=false` para que el JWT no reviva al reactivar (`H-AUT-01` base). (4) `PATCH /me/password` aplica `validatePassword` y valida tipo string (`400`). (5) El filtro `<select>` de `UsuariosPage` incluye `SuperAdmin`.
  - **`[Pendiente Bloque 3 — DEC-USU-01 / DEC-AUT-01]`**: Texto `"desactivardo/reactivardo"` (`CHG-01`); toast de cambio de rol vs revocación inmediata (`DEC-AUT-01`); decidir si `Administrador` sigue 100 % solo lectura o puede desbloquear cajeros, y si se crea pantalla UI para `/me/password` (`DEC-USU-01`).
- **Casos borde y defensa en vivo:**
  - Demostrar en vivo que `Administrador` puede ver la lista pero recibe `403` al intentar `POST /api/usuarios` o `PATCH .../desactivar`, y que `SuperAdmin` no puede autodegradarse ni quedar sin sucesor activo.

---

<a id="m4-logs-de-acceso"></a>
### 4.4 Logs de Acceso (`Logs de Acceso` · `HU-LOG-01..02`)

- **Flujo real actual:** Consulta paginada (25 por página por defecto, límite API `1..100`) de eventos `Login`, `Logout` y `Otro`, filtrable por nombre de trabajador, tipo de evento y rango `fecha_inicio`/`fecha_hasta`.
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/logs-acceso` | Solo lectura + filtros | Solo lectura + filtros | Sin acceso | Sin acceso | Sin acceso |
| API `GET /api/logs-acceso` | Ver (`200`) | Ver (`200`) | `403` | `403` | `403` |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: `tipo` validado contra `['Login', 'Logout', 'Otro']`; rechaza rango invertido (`fecha_inicio > fecha_hasta`) con `400`; solo lectura (sin mutación ni borrado de auditoría).
  - **`[Bloque 1]`**: Corte horario exacto `America/Lima` con `[Op.gte, Op.lt]` (elimina fuga de `00:00:00.000` del día siguiente); fechas inválidas (`"2026-02-30"`, `"abc"`), `usuario_id` no entero positivo o `pagina`/`limite` inválidos devuelven `400` en lugar de `500` (`H-LOG-20`, `H-REP-04`).
  - **`[Pendiente Bloque 3 — DEC-LOG-01]`**: En UI, cambiar filtro estando en página ≥ 2 todavía conserva `paginaActual` hasta Bloque 3; ampliar eventos auditados a fallos de login, bloqueos, cambios de rol y cambios en Configuración depende de `DEC-LOG-01`.
- **Casos borde y defensa en vivo:**
  - Aclarar honestamente qué audita hoy (`Login`, `Logout`, cierre forzado y solicitudes/resets en `Otro`) y que no existe borrado de logs por integridad de auditoría.

---

<a id="m5-categorías"></a>
### 4.5 Categorías (`Categorias` · `HU-CAT-01..04`)

- **Flujo real actual:** Catálogo de familias de productos con búsqueda, creación, edición y eliminación condicionada a que no existan productos asociados.
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/categorias` | Ver + Crear + Editar + Eliminar | Ver + Crear + Editar + Eliminar | Ver + Crear + Editar *(sin eliminar)* | Sin pantalla *(solo filtro en `/ventas`)* | Sin pantalla |
| API `GET /api/categorias` | Ver (`200`) | Ver (`200`) | Ver (`200`) | Ver (`200`, para filtro POS) | Ver (`200`) |
| API `POST`, `PUT /api/categorias` | Operar | Operar | Operar | `403` | `403` |
| API `DELETE /api/categorias/:id` | Operar | Operar | **`403`** | `403` | `403` |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: `nombre` obligatorio con `trim` y único insensible a mayúsculas. `DELETE` bloquea con `400` si existe **cualquier producto asociado (incluso inactivo)**, protegiendo integridad referencial (`FL-CAT-02`). Cancelar `ConfirmDialog` o modal no muta datos.
  - **`[Bloque 2 · 50286d7]`**: Escape de comodines `\`, `%` y `_` en `Op.iLike` (`escaparLike`), validación estricta de `nombre` no vacío (`400`), mapeo de colisión concurrente `SequelizeUniqueConstraintError` a **`409`** (cero `500`), y limpieza de banners de error obsoletos al reintentar, editar o cancelar en `CategoriasPage` (`DEC-CAT-20`, `H-CAT-20`).
  - **`[Pendiente Bloque 3 — DEC-QA-02 / DEC-MSG-01]`**: Separar mensaje «filtro sin coincidencias» de «No hay categorías registradas» (`DEC-QA-02`) y unificación de mensajes/símbolos (`DEC-MSG-01`).
- **Casos borde y defensa en vivo:**
  - Excelente módulo para demostrar `Ver vs Operar` con `Almacenero` (puede crear/editar pero recibe `403` en `DELETE`) e integridad referencial (categoría con producto inactivo no se borra).

---

<a id="m6-proveedores"></a>
### 4.6 Proveedores (`Proveedores` · `HU-PRV-01..08`)

- **Flujo real actual:** Directorio de distribuidores con búsqueda por RUC/nombre, consulta SUNAT (`GET /api/consulta/ruc/:ruc`), registro/edición con teléfono internacional (`libphonenumber-js` E.164) o correo opcional, y baja/reactivación lógica (`?soloActivos=true` en selects de Inventario/Solicitudes).
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/proveedores` | Ver + Crear + Editar + Desactivar/Reactivar | Ver + Crear + Editar + Desactivar/Reactivar | Ver + Crear + Editar *(sin desactivar/reactivar)* | Sin acceso | Sin pantalla *(ve proveedor en Solicitudes)* |
| API `GET /api/proveedores`, `/:id` | Ver (`200`) | Ver (`200`) | Ver (`200`) | `403` | Ver (`200`, para Solicitudes) |
| API `POST`, `PUT /api/proveedores` | Operar | Operar | Operar | `403` | `403` |
| API `PATCH /:id/{desactivar,reactivar}` | Operar | Operar | **`403`** | `403` | `403` |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: RUC de 11 dígitos único, razón social única; teléfono validado en formato E.164 (`libphonenumber-js`) o correo válido opcional; desactivar preserva todas las entradas históricas.
  - **`[Bloque 2 · 50286d7]`**: (1) **`DEC-PRV-20`**: validación estricta de **RUC `10` y `20`** con dígito verificador oficial **Módulo 11 SUNAT** en UI y API (`server/utils/ruc.js`, rechazando prefijos `15`/`17`/`99` y dígitos inválidos con `400`). (2) `consulta.service.js` con timeout explícito (`AbortSignal.timeout`), sin `console.log` de PII y clasificación en 3 estados (`encontrado` | `no_encontrado` | `no_disponible`); `ProveedoresPage` usa `AbortController` + contador secuencial en `verificarRuc`. (3) **Bloqueo duro sin bypass (`400`)** ante estado SUNAT desfavorable (`BAJA DE OFICIO`, `NO HABIDO`, suspensión) o RUC inexistente aun con `alta_manual: true` (en UI alerta roja sin checkbox y submit deshabilitado). (4) **Alta manual excepcional auditada solo ante caída SUNAT (`503 SUNAT_NO_DISPONIBLE`)** con motivo obligatorio (`5..255` chars) y migración reversible **`0003_bloque2_proveedores_auditoria`** (`alta_manual`, `verificacion_sunat_estado = 'pendiente_verificacion'`, `motivo_alta_manual`, `autorizado_manual_por`, `autorizado_manual_en`), visible en tabla como `Verificación pendiente`, `Motivo` y `Autorizado por: <usuario>`. (5) **`DEC-CAT-20`**: `escaparLike` en búsquedas `%`/`_` y mapeo `UNIQUE` → `409`.
  - **`[Pendiente Bloque 3 — CHG-01 / DEC-MSG-01]`**: Corregir texto `"desactivardo/reactivardo"` (`CHG-01`).
- **Casos borde y defensa en vivo:**
  - Demostrar en vivo la admisión de **RUC `10` y `20`** con Módulo 11, el **bloqueo duro sin bypass** ante `BAJA DE OFICIO` y el **escape manual auditado** exclusivo ante caída de SUNAT mostrando `Verificación pendiente`, motivo y responsable en la tabla (`E2E-B2-4`).

---

<a id="m7-productos"></a>
### 4.7 Productos (`Productos` · `HU-PRO-01..06`)

- **Flujo real actual:** Catálogo central con precio de venta, marca, categoría, código de barras opcional (con autocompletado externo `GET /api/productos/buscar-codigo/:codigo` previo chequeo local para evitar duplicados), `stock_minimo`, indicador `maneja_vencimiento`, visor de lotes FEFO (`ModalLotes`) y acciones rápidas (`ModalBaja`, `ModalSolicitud`).
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/productos` | Control total | Control total | Control operativo completo | Sin pantalla *(consulta activos en `/ventas`)* | Sin pantalla hoy *(rebote desde Dashboard hasta `DEC-DAS-01`)* |
| API `GET /api/productos` | Ver (`200`) | Ver (`200`) | Ver (`200`) | `403` | Ver (`200`, usado en Dashboard) |
| API `GET /activos`, `/vencer`, `/codigo/:c`, `/:id` | Ver (`200`) | Ver (`200`) | Ver (`200`) | Ver (`200`) | Ver (`200`) |
| API `GET /buscar-codigo/:c`, `POST`, `PUT`, `PATCH /{desactivar,reactivar}` | Operar | Operar | Operar | `403` | `403` |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: Todo producto **nace con `stock = 0`** para forzar trazabilidad desde el primer lote en Inventario. Nombre + marca únicos (insensible a mayúsculas). `codigo_barras` externo requiere `6–14` dígitos (`^\d{6,14}$`). Todos los `GET` (incluido `buscarPorCodigo`) enriquecen `stock_vigente` y próxima fecha de vencimiento.
  - **`[Bloque 2 · 50286d7]`**: (1) **`DEC-INV-01`**: criterio unificado **`fecha_vencimiento <= hoyPeru()` = Vencido** en `/productos`, `/activos`, `/vencer` y `ModalLotes` (un lote que vence hoy jamás se etiqueta «Por vencer»). (2) **`DEC-PRO-20` & `DEC-INV-20`**: tarjetas `Agotados`/`Stock bajo`, colores de fila y botón «Solicitar reposición» evalúan **`stock_vigente` contra `stock_minimo ?? 5`**; cuando hay unidades vencidas se muestra doble lectura (`0 vendible` + `10 físico (10 venc.)`); `GET /productos` y `/activos` adjuntan `stock_vigente`, `stock_vencido` y `tiene_entradas` en una consulta agregada. (3) **`ModalBaja` completo (`H-INV-02`)**: los 6 motivos (incluye `Error de registro`), selector de lote con `AbortController` (obligatorio para `Dañado`, seleccionable para `Vencido`), botón `Todo (N)` sobre el saldo elegible y botón oculto en inactivos o `stock <= 0`. (4) **`DEC-CAT-20` (`H-PRO-01`, `H-PRO-20`)**: `PUT /productos/:id` permite editar productos con `codigo_barras = null` aunque existan otros `null`, valida estrictamente `nombre`/`marca` no vacíos, `precio > 0` (`parsearMontoEstricto`) y `stock_minimo >= 0`, escapa `%`/`_` y mapea duplicados a `409`; `sanitizarPrecio` normaliza `"3,50"` → `"3.50"` respetando selección, y banner de advertencia con reintento ante fallos de carga parcial.
  - **`[Pendiente Bloque 3 — DEC-DAS-01 / DEC-QA-01 / CHG-01]`**: Abrir `/productos` solo lectura para `Gerente` (`DEC-DAS-01`); `barcodeService` diferenciando fallo de red vs no encontrado (`DEC-QA-01`); texto `"desactivardo/reactivardo"` (`CHG-01` / `DEC-MSG-01`).
- **Casos borde y defensa en vivo:**
  - Demostrar en vivo desde `/productos` como `Almacenero` cómo un producto con `10` unidades vencidas hoy aparece con `0 vendible` + `10 físico (10 venc.)`, y dar de baja directamente desde `ModalBaja` (`Vencido` → `Todo (10)` → `Registrar Baja`, dejando `stock = 0`), además de bajas `Dañado` (con lote) y `Error de registro` (`E2E-B2-1`, `T1`).

---

<a id="m8-inventario"></a>
### 4.8 Inventario (`Inventario` · `HU-INV-01..07`)

- **Flujo real actual:** 3 pestañas con trazabilidad por lote FEFO (`ConsumoLote`): **Entradas** (generan lote y suman `Producto.stock`), **Bajas** (`6` motivos: `Vencido`, `Dañado`, `Robo o faltante`, `Consumo interno`, `Error de registro`, `Otro`) y **Ajustes por conteo físico** (sobrante crea lote; faltante consume FEFO), cada una con historial filtrable por producto y fechas.
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/inventario` | Completo (reposiciones directas, bajas, ajustes, historiales, edición de costo) | Completo (reposiciones directas, bajas, ajustes, historiales, edición de costo) | **Primera carga única** de producto nuevo + bajas + ajustes + historiales | Sin acceso | Sin acceso |
| API `POST/GET /api/inventario/{entradas,bajas,ajustes}` | Operar / Ver | Operar / Ver | Operar *(solo primera entrada histórica por producto)* / Ver | `403` | `403` |
| API `PATCH /api/inventario/entradas/:id/costo` `[Bloque 2 · 50286d7]` | Operar (`200`) | Operar (`200`) | **`403`** | **`403`** | Operar (`200`) |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: Transacción atómica con rollback total. Vencimiento en perecibles validado hasta `+15 años`. En `Bajas`: `Vencido` solo descuenta lotes vencidos; `Dañado` exige `entrada_id` de lote específico; demás motivos consumen FEFO solo vigentes. En `Ajustes`: rechaza diferencia `0` y usa `FOR UPDATE` sobre `Producto`.
  - **`[Bloque 1]`**: Los 3 historiales (`listarEntradas`, `listarBajas`, `listarAjustes`) cambian `Op.between` a `[Op.gte, Op.lt]` en `America/Lima` y rechazan fechas malformadas o `desde > hasta` con `400` (`CHG-08`).
  - **`[Bloque 2 · 50286d7]`**: (1) **`DEC-INV-01`**: criterio unificado **`fecha_vencimiento <= hoyPeru()` = Vencido** en FEFO, stock y bajas; ingresos, recepciones y ajustes sobrantes exigen estrictamente **`fecha_vencimiento > hoyPeru()`** (desde mañana, rechazando hoy con `400`); `Producto.stock` físico se conserva hasta registrar `BajaInventario`. (2) **`DEC-INV-20`**: primera carga única histórica del `Almacenero` serializada con `Producto FOR UPDATE` antes de contar `EntradaMercaderia` (`403` en 2.ª entrada directa aun cuando `stock === 0`); selector UI desacoplado de filtros usando `producto.tiene_entradas === false`. (3) **`DEC-INV-21`**: campo **`costo_unitario` opcional (`NULL` si vacío)** en Entradas y Ajustes sobrantes + `PATCH /api/inventario/entradas/:id/costo` (`SuperAdmin`/`Administrador`/`Gerente`, `403` a `Almacenero`/`Vendedor`) y edición inline para completar costos posteriores. (4) **`DEC-INV-22`**: `codigo_lote` editable (`<= 100` chars) con sugerencia precargada. (5) **`DEC-CAT-20` (`H-INV-20`, `H-INV-03`, `H-INV-21`, `H-INV-22`)**: `POST /ajustes` usa `parsearEnteroEstricto` (acepta explícito `0`/`"0"` → `201` con `stock = 0` y rechaza `""`/`"   "`/`null`/`false`/`true`/`6.5`/`"abc"` → `400` sin tocar stock); orden canónico de locks `Producto → EntradaMercaderia`; guardias `useRef`, `try/catch` separado escritura/recarga, polling 15 s preservando filtros activos y `AbortController` en carga de lotes.
  - **`[Pendiente Bloque 3 — DEC-MSG-01]`**: Unificación del símbolo monetario oficial `S/` (`DEC-MSG-01`).
- **Casos borde y defensa en vivo:**
  - Demostrar que `Almacenero` realiza la primera carga con lote editable (`FAB-2026-XYZ`), pero aun tras llevar el stock a `0`, intentar una segunda entrada directa devuelve **`403`** (`tiene_entradas: true`), canalizando toda reposición por `Solicitudes` (`DEC-INV-20`), y que un ajuste vacío es rechazado (`400`) mientras un `0` explícito sí fija `stock = 0` (`DEC-CAT-20`).

---

<a id="m9-solicitudes"></a>
### 4.9 Solicitudes (`Solicitudes` · `HU-SOL-01..06`)

- **Flujo real actual:** Ciclo de reposición en 3 etapas: `Almacenero` (o `Admin`/`SuperAdmin`) crea solicitud (`Pendiente`) sugiriendo proveedor → `Gerente` (o `Admin`/`SuperAdmin`) aprueba (con fecha estimada y proveedor) o rechaza (con motivo) → `Almacenero` (o `Admin`/`SuperAdmin`) recibe la mercadería (`Completada`), creando el `EntradaMercaderia` vinculado por `solicitud_id`.
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/solicitudes` | Ciclo completo | Ciclo completo | Ver + Crear + Recibir *(sin aprobar/rechazar)* | Sin acceso | Ver + Aprobar/Rechazar *(sin crear ni recibir)* |
| API `GET /api/inventario/solicitudes` | Ver (`200`) | Ver (`200`) | Ver (`200`) | `403` | Ver (`200`) |
| API `POST /solicitudes`, `PATCH /:id/completar` | Operar | Operar | Operar | `403` | **`403`** |
| API `PATCH /:id/{aprobar,rechazar}` | Operar | Operar | **`403`** | `403` | Operar |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: Segregación cruzada estricta entre Almacenero y Gerente (`403` en API). Crear solicitud no toca stock. `enviandoRef` en modales. Solo solicitudes `Pendiente` se aprueban/rechazan; solo `Aprobada` se completa.
  - **`[Bloque 2 · 50286d7]`**: (1) **`DEC-SOL-20`**: `cantidad_recibida` editable en `ModalCompletar` (`1..cantidad_solicitada`) con vista previa en vivo del saldo; API rechaza sobreentregas (`> solicitada`), `0`, `""`, decimales o texto (`400`), serializa con `FOR UPDATE` sin `include` (concurrencia `Promise.all` → `[200, 400]`) y crea exactamente **1 solicitud hija `Pendiente`** vinculada por `solicitud_origen_id`, visible en la tabla con badge ámbar **`Saldo de #ID`**. (2) **`DEC-INV-21` & `DEC-INV-22` & `DEC-INV-01`**: `ModalCompletar` acepta `costo_unitario` opcional (`NULL` si vacío), `codigo_lote` editable (`<= 100` chars) y exige `fecha_vencimiento > hoyPeru()`. (3) **`H-SOL-20`**: `ModalAprobar` precarga `solicitud.proveedor`, columna renombrada **`"Resuelto por"`**, validación de producto/proveedor activo y motivo no vacío al rechazar, `useRef` anti-doble clic y `try/catch` separado escritura/recarga.
  - **`[Pendiente Bloque 3 — DEC-MSG-01]`**: Unificación del símbolo monetario `S/` (`DEC-MSG-01`).
- **Casos borde y defensa en vivo:**
  - Flujo estrella de segregación y parciales frente al docente: `Almacenero` crea por `10` (no puede aprobar: `403`) → `Gerente` aprueba (no puede recibir: `403`) → `Almacenero` recibe `6` con lote editable y doble clic → se registra exacto `+6` (`Recibido: 6 de 10`) y aparece automáticamente la hija **`Saldo de #1` (`4 und(s)`, `Pendiente`)** (`E2E-B2-2`, `T2`).

---

<a id="m10-punto-de-venta"></a>
### 4.10 Punto de Venta (`Punto de Venta` · `HU-VEN-01..08`)

> Recordatorio: aquí **`HU-VEN-03` = Cobro en Efectivo** (`tests/historias/HU-VEN-03.test.mjs`) y **`HU-VEN-04` = Cobro con Yape**.

- **Flujo real actual:** Búsqueda por texto/categoría o escáner de código de barras sobre productos activos → armado de carrito → verificación de turno propio abierto → cobro en **Efectivo** (cálculo de vuelto y control de efectivo disponible en gaveta) o **Yape** (código de autorización de 6 dígitos) → comprobante **Boleta Simple**, **Boleta con DNI** (consulta RENIEC + creación atómica de `Cliente`) o **Factura** (consulta RUC SUNAT `ACTIVO`/`HABIDO`) → descarga PDF local.
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/ventas` | Cobrar (con turno propio) | Cobrar (con turno propio) | Sin acceso | Cobrar (con turno propio) | **Solo consulta** *(sin botón cobrar; UX en revisión `DEC-USU-01`)* |
| API `POST /api/ventas` | Operar (`201`) | Operar (`201`) | `403` | Operar (`201`) | **`403`** |
| API `GET /api/productos/activos`, `/codigo/:c`, `/api/consulta/*` | Ver (`200`) | Ver (`200`) | Ver (`200`) | Ver (`200`) | Ver (`200`) |
| API `GET /api/clientes/dni/:dni` | Ver (`200`) | Ver (`200`) | `403` | Ver (`200`) | `403` |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: Transacción atómica en `POST /api/ventas`: exige turno propio abierto con `FOR UPDATE`, ordena locks de `Producto` por `id` (anti-deadlock), descuenta lotes **FEFO solo vigentes**, rechaza si `monto_recibido < total` o `vuelto > efectivoDisponible`, avanza correlativo atómico bajo lock en `Configuracion(id=1)` (`B001`/`F001`), preserva ceros iniciales en Yape (`"001234"`), y crea `Cliente` solo al confirmar venta (nunca en la consulta previa).
  - **`[Bloque 1]`**: (1) **Aritmética en centavos enteros** en UI y API (`server/utils/dinero.js` + `format.js`): `3 × S/ 1.10 = S/ 3.30` exacto pasa con `201` y vuelto `0.00` (nunca `"Faltan S/. 0.00"`); `S/ 3.29` se rechaza `400` sin tocar stock/caja (`H-VEN-20`). (2) **Idempotencia (`Idempotency-Key` + migración `0002_ventas_idempotency_key.sql`)** y `Venta.findByPk` **dentro de la transacción** antes del `commit` (reintentar tras fallo de red devuelve la misma venta `200` sin duplicar stock, correlativo ni caja; clave ajena → `409`, `H-VEN-01`, `CHG-07`). (3) Escáner rechaza `stock_vigente <= 0` y elimina `0 || 99` (`H-VEN-06`). (4) `tipo_comprobante` validado contra enum estricto (`Boleta`/`Factura`, `400`), prohíbe mezclar DNI+RUC (`400`), cancela carreras DNI/RUC y separa error de RUC no verificado (`H-VEN-23`). (5) Refresca `cargarTurno()` tras cada venta (`H-VEN-23`) y normaliza pegado `"6,99"` → `"6.99"` respetando selección (`H-VEN-24`).
  - **`[Bloque 2 · 50286d7]`**: Alineado con **`DEC-INV-01`** (`fecha_vencimiento <= hoyPeru()` = Vencido): un producto cuyas unidades vencen hoy reporta `stock_vigente = 0`, aparece atenuado como `Vencido` en `/ventas` (click no agrega al carrito) y `POST /api/ventas` rechaza la venta con `400`.
  - **`[Pendiente Bloque 3 — DEC-DOC-01 / DEC-VEN-01 / DEC-VEN-02 / DEC-VEN-03 / DEC-CAJ-02 / DEC-MSG-01]`**: Rotular PDF como comprobante interno + QR `America/Lima` + snapshot inmutable (`DEC-DOC-01`); umbral fiscal Boleta `> S/ 700` con DNI (`DEC-VEN-02`); invalidar check Yape al editar carrito y cambiar rótulo `"Pago confirmado en IziPay"` (`DEC-VEN-01`); trazabilidad de abono devuelto vs referencia vigente en `DEC-VEN-03`; máquina de 4 estados ante error temporal de `/api/caja/activo` (`DEC-CAJ-02`); símbolo `S/` (`DEC-MSG-01`).
- **Casos borde y defensa en vivo:**
  - Ejecutar `npm run test:HU-VEN-03` y demostrar en vivo el caso hostil **`3 × S/ 1.10` pagando `S/ 3.30` exacto** (pasa tras Bloque 1) y **`S/ 3.29`** (bloqueado sin tocar stock).
  - Si preguntan por SUNAT o Yape: responder de frente que no hay OSE/CDR ni API bancaria (`Fuera de alcance`) y mostrar las decisiones `DEC-DOC-01` y `DEC-VEN-01` esperando aprobación.

---

<a id="m11-historial-de-ventas"></a>
### 4.11 Historial de Ventas (`Historial Ventas` · `HU-HVE-01..05`)

- **Flujo real actual:** Consulta paginada con filtros por fechas y método de pago, modal de detalle de venta, reimpresión PDF y **anulación** (solo mientras el turno de origen sigue `Abierto`, eligiendo por ítem si vuelve a sus lotes originales o se registra como `BajaInventario` por merma).
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/ventas/historial` | Ver todas + PDF + Anular | Ver todas + PDF + Anular | Sin acceso | **Solo sus propias ventas** + PDF *(sin anular)* | Ver todas + PDF + Anular |
| API `GET /api/ventas`, `GET /:id` | Todas (`200`) | Todas (`200`) | `403` | Solo `usuario_id === propio` (`403` si ajena) | Todas (`200`) |
| API `PATCH /api/ventas/:id/anular` | Operar | Operar | `403` | **`403`** | Operar |
| API `PATCH /api/ventas/:id/verificar-yape` *(sin UI)* | Operar | Operar | `403` | Operar *(brecha `H-VEN-05`, pendiente `DEC-VEN-01`)* | `403` |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: Solo anula ventas `Completada` cuyo turno siga `Abierto`; bloquea `Venta` con `FOR UPDATE`; por ítem exige `reponer_stock` (devuelve cantidades exactas a sus `ConsumoLote`) o `motivo_perdida` válido del catálogo de 6 motivos. `Vendedor` queda aislado a sus propias ventas en lista y detalle.
  - **`[Bloque 1]`**: (1) `anular` bloquea el `Turno` con `FOR UPDATE` dentro de la transacción (`CHG-05`), recorta `MovimientoCaja.descripcion` a `<= 255` caracteres (`H-VEN-23`) y mueve la lectura final dentro de la transacción (`H-VEN-01`). (2) `listar` incorpora **`distinct: true`** en `findAndCountAll` (elimina conteo inflado por cantidad de ítems, `H-VEN-21`) y reemplaza `Op.between` por `[Op.gte, Op.lt]` con validación `400` de fechas `YYYY-MM-DD`. (3) UI corrige `"Error al carrar..."` → `"Error al cargar..."`, error de detalle ya no borra la tabla, botón `"Filtrar"` recarga en página 1, y `confirmarAnular` lleva `useRef` anti-doble clic.
  - **`[Pendiente Bloque 3 — DEC-VEN-03 / DEC-VEN-01 / DEC-DOC-01]`**: Elegir política de devolución Yape/efectivo y vínculo trazable del abono (condición expresa en `DEC-VEN-03`: dejar el abono original como **devuelto** si hubo devolución y solo permitir reutilizar la referencia si el abono sigue **vigente**, **no hubo devolución** y **ambas operaciones quedan vinculadas**); restringir/exponer `verificar-yape` a supervisores solo en ventas `Completada` (`DEC-VEN-01`); snapshot inmutable para que la reimpresión PDF no cambie si luego editan precio/empresa (`DEC-DOC-01`).
- **Casos borde y defensa en vivo:**
  - Demostrar que un `Vendedor` no puede ver una venta de otro cajero por URL/API (`403`) ni anular (`403`), y que una venta en turno ya cerrado no puede anularse (`400`).

---

<a id="m12-mi-caja"></a>
### 4.12 Mi Caja (`Mi Caja` · `HU-CAJ-01..05`)

- **Flujo real actual:** Gestión del turno personal del cajero: apertura con monto inicial, consulta de resumen (`efectivo esperado`, `Yape esperado`, lista de movimientos) y cierre declarando efectivo y Yape contados + observaciones para calcular diferencias.
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/caja` | Abrir / Ver / Cerrar turno propio | Abrir / Ver / Cerrar turno propio | Sin acceso | Abrir / Ver / Cerrar turno propio | Sin acceso *(supervisa en Historial Caja)* |
| API `POST /abrir`, `POST /cerrar`, `GET /activo`, `POST /movimientos` | Turno propio | Turno propio | `403` | Turno propio | `403` |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: 1 turno abierto por usuario protegido además en PostgreSQL por índice único parcial `turnos_usuario_abierto_unico` (`0001_initial_schema.sql`). Monto mínimo de apertura vigente hoy: **`S/ 500.00`** (`MONTO_MINIMO_APERTURA_CAJA`, hasta aprobar `DEC-CAJ-01`). Tope por movimiento manual: `S/ 5000.00`. Cálculo puro compartido (`caja.service.js` / `utils/caja.js`).
  - **`[Bloque 1]`**: (1) `cerrar` y `registrarMovimiento` ahora corren en transacción con `FOR UPDATE` sobre `Turno` (`H-CAJ-04`, `H-CAJ-22`). (2) `registrarMovimiento` valida `Egreso <= efectivoDisponible` en centavos enteros (`400` si no alcanza). (3) Validación numérica estricta `parsearMontoEstricto` (rechaza `"500abc"`, negativos, `NaN` y valores `> 99999999.99` `DECIMAL(10,2)`). (4) `CajaPage` añade guardias `useRef` en abrir/cerrar y pegado seguro de coma decimal `"100,50"` → `"100.50"`.
  - **`[Pendiente Bloque 3 — DEC-CAJ-01 / DEC-CAJ-02 / DEC-CAJ-03 / DEC-MSG-01]`**: Bajar piso de apertura a `S/ 100` configurable (`DEC-CAJ-01`); separar error de red de «No tienes turno abierto» con 4 estados (`DEC-CAJ-02`); exponer formulario UI de `Ingreso`/`Egreso` manual en `/caja` (`DEC-CAJ-03`, hoy solo API); reemplazar texto confuso `"Yape físico"` y símbolo `S/` (`DEC-MSG-01`).
- **Casos borde y defensa en vivo:**
  - Si el docente intenta abrir con `S/ 100`, explicar proactivamente que el piso `S/ 500` se conservó intencionalmente hasta aprobar **`DEC-CAJ-01`** (donde recomendamos hacerlo configurable desde `Configuración` con defecto `S/ 100.00`).

---

<a id="m13-historial-de-caja"></a>
### 4.13 Historial de Caja (`Historial Caja` · `HU-HCA-01..04`)

- **Flujo real actual:** Supervisión global de turnos abiertos y cerrados de todos los cajeros con filtros `Desde`/`Hasta` y `Estado`, despliegue de movimientos detallados, **Aprobación** de turnos cerrados y **Cierre forzado** de turnos olvidados (ingresando efectivo/Yape contado y motivo obligatorio).
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/caja/historial` | Ver todos + Aprobar + Cierre forzado | Ver todos + Aprobar + Cierre forzado | Sin acceso | Sin acceso | Ver todos + Aprobar + Cierre forzado |
| API `GET /historial`, `GET /:id`, `PATCH /:id/{aprobar,cerrar-forzado}` | Operar / Ver | Operar / Ver | `403` | `403` | Operar / Ver |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: Cierre forzado exige motivo obligatorio y guarda `cerrado_por` y `fecha_cierre`. Solo turnos `Cerrado` sin aprobar se aprueban; solo `Abierto` admite cierre forzado.
  - **`[Bloque 1]`**: (1) **Fix crítico PostgreSQL `H-CAJ-20`:** `cerrarForzado` bloquea únicamente `Turno` con `FOR UPDATE` (sin `LEFT OUTER JOIN`) y lee `MovimientoCaja` en una consulta separada dentro de la misma transacción, eliminando el error `500` (`0A000`) en PostgreSQL cuando el turno tenía movimientos. (2) `GET /api/caja/:id` ordena realmente `movimientos` por `createdAt ASC, id ASC`. (3) `GET /api/caja/historial` usa `[Op.gte, Op.lt]` `America/Lima` y valida fechas `YYYY-MM-DD` (`400`). (4) `HistorialCajaPage` muestra errores visibles al fallar detalle o aprobación (`H-CAJ-05`) y refresca respetando el filtro activo (`Abierto`) tras un cierre forzado.
  - **`[Pendiente Bloque 3 — DEC-CAJ-03 / DEC-REP-02 / DEC-MSG-01]`**: Segregación impidiendo que un `Administrador` apruebe o fuerce cierre de su propio turno (`DEC-CAJ-03`); nota explícita de cuadre en turnos nocturnos (`DEC-REP-02`); corregir `"Yape físicos"` (`DEC-MSG-01`).
- **Casos borde y defensa en vivo:**
  - Mostrar en vivo el **cierre forzado de un turno con ventas registradas** bajo el filtro `Estado = Abierto`: antes del Bloque 1 explotaba con HTTP `500` en PostgreSQL (`0A000`); tras el Bloque 1 cierra con arqueo exacto y desaparece de la lista de abiertos.

---

<a id="m14-reportes"></a>
### 4.14 Reportes (`Reportes` · `HU-REP-01..04`)

- **Flujo real actual:** 8 endpoints analíticos bajo `/api/reportes/*` (resumen de ventas, ventas por día, productos top, recaudación por método de pago, stock crítico por umbral, valorización del inventario, margen por producto y mermas por motivo) + botón `Exportar PDF` generado en el navegador con `jsPDF`.
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/reportes` | Ver todos + Exportar PDF | Ver todos + Exportar PDF | Sin acceso | Sin acceso | Ver todos + Exportar PDF |
| API `GET /api/reportes/*` (8 rutas) | Ver (`200`) | Ver (`200`) | `403` | `403` | Ver (`200`) |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: Solo lectura; excluye ventas `Anulada`; en `stockCritico`, el `stock_minimo` propio del producto prevalece sobre el umbral global.
  - **`[Bloque 1]`**: (1) **Fix crítico SQL `H-REP-01`:** `margenProductos` y `mermasPorMotivo` reescritos con **CTE / pre-agregación de `consumos_lote`** por `detalle_venta_id` / `baja_id` + `LEFT JOIN`, eliminando el fan-out `k×` multilote. (2) Corte exacto medianoche `America/Lima` (`[Op.gte, Op.lt]`) y validación `400` de fechas en todos los endpoints con rango (`H-REP-04`). (3) `umbral=0` respetado (ya no cae a `5`), `ORDER BY` determinista en `stockCritico`, y `limite` validado como entero `[1..100]` en `productosTop` (`H-REP-20`).
  - **`[Bloque 2 · 50286d7]`**: (1) **`DEC-REP-01` (regla parcial por unidades aprobada por el propietario):** `margenProductos` calcula **margen bruto sobre venta `(margen / ingreso_con_costo) × 100`** (`null` → `'—'` si `ingreso_con_costo <= 0`, sin crash en PDF) **únicamente sobre las unidades con `costo_unitario IS NOT NULL`**, manteniendo `total_vendido` e `ingreso_total` idénticos a Ventas y reportando explícitamente `unidades_sin_costo` e `ingreso_sin_costo` con banner ámbar en `/reportes` (*«Fuera del cálculo de margen (sin costo registrado): X unidad(es) · S/ Y.YY de ingreso»*). (2) **`DEC-DAS-02` & `DEC-INV-01`**: `stockCritico` y `resumenInventario` evalúan **`stock_vigente` (vendible)**, conservan `umbral=0` y orden determinista (`stock_vigente ASC, nombre ASC, id ASC`), exponen `stock_vencido` / `unidades_vencidas` / `productos_con_vencidos`, y muestran en UI el desglose físico/vencido (`10 físico (10 venc.)`) y estado de error honesto.
  - **`[Pendiente Bloque 3 — DEC-REP-02 / DEC-REP-03 / DEC-MSG-01]`**: Conciliación explícita de turnos nocturnos y desglose Yape conciliado vs pendiente (`DEC-REP-02`); reparación integral del PDF cliente (snapshot inmutable del rango aplicado, razón social de `Configuracion`, sección Stock Crítico) y exportación CSV UTF-8 (`DEC-REP-03`); unificación de símbolo `S/` (`DEC-MSG-01`).
- **Casos borde y defensa en vivo:**
  - Demostrar como `Gerente` en `/reportes` el caso exacto de **`2 × S/ 10.00`** (`1` ud @ `S/ 6.00` + `1` ud @ `NULL`): `Ingresos Totales S/ 20.00`, margen `S/ 4.00` sobre `S/ 10.00` = **`40.0%`**, y banner ámbar excluyendo `1 unidad · S/ 10.00 de ingreso` (`E2E-B2-3`, `T3`), explicando también que el demo multilote de Bloque 1 (`2 × S/ 5`, costos `3.00 + 3.50`) ahora refleja **`35.0%`** (margen bruto sobre venta) en vez de `53.85%` (markup anterior).

---

<a id="m15-clientes"></a>
### 4.15 Clientes (`Clientes` · `HU-CLI-01..04`)

- **Flujo real actual:** Directorio poblado automáticamente al confirmar Boletas con DNI. Permite buscar por nombre/DNI/correo, ver conteo de compras y editar/borrar el correo electrónico del cliente.
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/clientes` *(ruta montada, hoy sin enlace en `MainLayout`)* | Ver + Buscar + Editar correo | Ver + Buscar + Editar correo | Sin acceso | Sin pantalla *(consulta DNI en `/ventas`)* | Ver + Buscar *(columna correo y edición ocultas en JSX)* |
| API `GET /api/clientes` | Ver (`200`) | Ver (`200`) | `403` | `403` | Ver (`200`) *(aún incluye `email` en JSON hasta `DEC-CLI-01`)* |
| API `GET /api/clientes/dni/:dni` | Ver (`200`) | Ver (`200`) | `403` | Ver (`200`) | `403` |
| API `PUT /api/clientes/:id` | Operar (`200`) | Operar (`200`) | `403` | `403` | **`403`** |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: Un cliente nace únicamente al confirmar la venta (no quedan huérfanos si se cancela el cobro). `PUT /api/clientes/:id` valida formato de email (`EMAIL_REGEX`) y guarda `null` si se envía vacío; `Gerente` recibe `403`.
  - **`[Pendiente Bloque 3 — DEC-CLI-01 / DEC-QA-02]`**: Agregar enlace `Clientes` en el menú lateral (o retirar ruta), **omitir `email` en el backend para `Gerente` (Ley N.° 29733)**, contar solo ventas `Completada` en SQL (hoy cuenta anuladas), corregir error inicial simultáneo con `"0 clientes registrados"` y concordancia `"1 cliente registrados"`.
- **Casos borde y defensa en vivo:**
  - Ser 100 % honesto si el docente inspecciona Network/DevTools como `Gerente`: confirmar que hoy la ocultación de `email` es de UI y que el filtrado en servidor por Ley N.° 29733 + el ítem de menú están listos para aplicarse apenas se apruebe `DEC-CLI-01`.

---

<a id="m16-datos-del-negocio"></a>
### 4.16 Datos del Negocio (`Datos del Negocio` · `HU-CFG-01..02`)

- **Flujo real actual:** Ficha única (`Configuracion.id = 1`) con RUC, nombre comercial/razón social, dirección, teléfono, porcentaje de IGV y series de boleta/factura (`B001`/`F001`) consumidas al emitir comprobantes.
- **Matriz Ver vs Operar (UI y API):**

| Capa / Operación | SuperAdmin | Administrador | Almacenero | Vendedor | Gerente |
|---|---|---|---|---|---|
| UI `/configuracion` | Ver + Editar | Ver + Editar | Sin acceso | Sin acceso | Sin acceso |
| API `GET /api/configuracion` | Ver (`200`) | Ver (`200`) | Ver (`200`) | Ver (`200`) | Ver (`200`) |
| API `PUT /api/configuracion` | Operar (`200`) | Operar (`200`) | `403` | `403` | `403` |

- **Reglas, validaciones y recuperación ante fallo:**
  - **`[Base]`**: Campos obligatorios: `nombre_empresa`, `ruc` (`^20\d{9}$` actualmente), `direccion`, `telefono` (`9XXXXXXXX` o fijo con código de área `0XX-XXXXXX`), `igv` (`0..100`), `serie_boleta` y `serie_factura` (`^[A-Z]\d{3}$`, normalizadas a mayúsculas). Pedir confirmación explícita en UI cuando cambia el RUC.
  - **`[Pendiente Bloque 3 — DEC-CFG-01 / DEC-DOC-01 / DEC-CAJ-01]`**: Eliminar fallback silencioso `EMPRESA DE PRUEBA / 99999999999` si falla `GET /api/configuracion`, restaurar razón social/dirección al cancelar cambio de RUC, exigir `igv` entero estricto (hoy decimal da `500`), sincronizar pestañas (`BroadcastChannel`), y definir admisión de **RUC `10`** con control de régimen (NRUS sin Facturas) y manejo de correlativos al cambiar serie (`DEC-CFG-01`).
- **Casos borde y defensa en vivo:**
  - Aclarar que cambiar razón social o dirección hoy afecta reimpresiones de ventas anteriores hasta que se implemente el snapshot inmutable de `DEC-DOC-01`.

---

## 5. Decisiones comerciales (aprobadas en Bloque 2 y pendientes para Bloque 3)

<a id="decisiones-aprobadas-bloque-2"></a>
### 5.1 Decisiones APROBADAS e IMPLEMENTADAS en Bloque 2 (`50286d7`)

> [!IMPORTANT]
> **Divergencia explícita frente a la propuesta histórica de Fase 02 en `DEC-REP-01`:**  
> La propuesta histórica de Fase 02 excluía la **línea completa de venta** si cualquiera de sus lotes consumidos carecía de `costo_unitario`. La decisión aprobada por el propietario e implementada en `50286d7` **difiere explícitamente**: calcula el **margen bruto sobre venta `(margen / ingreso_con_costo) × 100` ÚNICAMENTE para las unidades con costo conocido**, conservando `total_vendido` e `ingreso_total` idénticos a Ventas y reportando por separado cuántas **unidades (`unidades_sin_costo`)** y cuánto **ingreso (`ingreso_sin_costo`)** quedaron fuera del cálculo de margen.  
> *Ejemplo defendible en vivo (`2 × S/ 10.00`, 1 ud @ `S/ 6.00` + 1 ud @ `NULL`):* `50286d7` reporta Ventas `S/ 20.00`, margen `S/ 4.00 / S/ 10.00 = 40.0%` y excluye `1 ud · S/ 10.00`; la propuesta histórica de Fase 02 habría excluido las `2` uds / `S/ 20.00` completos.

| ID | Decisión aprobada e implementada en `50286d7` | Impacto observable y verificación |
|---|---|---|
| **`DEC-INV-01`** | Unificar criterio **«vence hoy»** bajo `hoyPeru()` (`America/Lima`): **`fecha_vencimiento <= hoyPeru()` = Vencido** en POS, Productos, Inventario, Reportes y Dashboard; todo ingreso/recepción/ajuste sobrante exige estrictamente **`fecha_vencimiento > hoyPeru()`** (desde mañana). `Producto.stock` físico se conserva hasta registrar `BajaInventario` formal. | Ingreso con fecha de hoy → `400`; mañana → `201`. Un lote de `10` uds que vence hoy bloquea POS (`stock_vigente = 0`), aparece vencido en Productos/Dashboard/Reportes y permite baja `Vencido (10)` → `stock = 0` (`T1`, `E2E-B2-1`). |
| **`DEC-PRO-20`** | Evaluar tarjetas `Agotados`/`Stock bajo`, colores de fila y botón «Solicitar reposición» en `/productos` sobre **`stock_vigente` y `stock_minimo ?? 5`**, mostrando doble lectura (`0 vendible` + `10 físico (10 venc.)`), y dotar a `ModalBaja` de los **6 motivos** (incluye `Error de registro`) + selector de lote (`Dañado` obligatorio, `Vencido` seleccionable) + botón `Todo` sobre saldo elegible. | `Almacenero` identifica en `/productos` las `10 físico (10 venc.)` y registra la baja directamente desde `ModalBaja` sin pasar por `/inventario`; `Dañado` (con `entrada_id`) y `Error de registro` devuelven `201` (`T1`, `E2E-B2-1`). |
| **`DEC-DAS-02`** | Evaluar **`Sin Stock` en Dashboard** y **`Stock Crítico` / `resumenInventario` en Reportes** sobre **`stock_vigente` (vendible)**, alineado 1:1 con el POS, conservando y mostrando el desglose de unidades físicas vencidas pendientes de baja (`stock_vencido`, `unidades_vencidas`, `productos_con_vencidos`). | Con `10` uds vencidas hoy, Dashboard y Reportes marcan de inmediato `sin_stock: 1`, `stock_vigente: 0`, `unidades_vencidas: 10` con badge de vencidas en almacén (`T1`, `bloque2-margen-dash`). |
| **`DEC-INV-20`** | Conservar control estricto de **primera carga única histórica para el `Almacenero`**: lock `Producto FOR UPDATE` previo al conteo histórico de `EntradaMercaderia` (`403` en 2.ª entrada directa aun cuando `stock === 0`) y selector UI desacoplado de filtros vía `producto.tiene_entradas === false`. | `Almacenero` realiza 1.ª carga (`201`), el producto llega a `stock = 0`, `tiene_entradas: true` persiste y la 2.ª entrada directa devuelve **`403`** obligando a canalizar reposiciones por `Solicitudes` (`T2`). |
| **`DEC-SOL-20`** | Habilitar **`cantidad_recibida` editable en UI (`1..cantidad_solicitada`)** en `ModalCompletar` con vista previa del saldo, **rechazar sobreentregas (`> solicitada`)** y valores inválidos (`0`, `""`, decimales, texto) con `400`, serializar con `FOR UPDATE` (sin `include`) + guardia `useRef` anti-doble clic, y crear **1 solicitud hija `Pendiente`** trazable (`solicitud_origen_id`, badge ámbar **`Saldo de #ID`**). | Aprobada de `10` recibiendo `6` con doble clic/concurrencia (`Promise.all`) devuelve `[200, 400]`, suma exacto `+6`, marca padre `Completada` (`Recibido: 6 de 10`) y crea exactamente 1 hija `Pendiente` **`Saldo de #1`** por `4 und(s)` (`T2`, `E2E-B2-2`). |
| **`DEC-INV-21`** | Habilitar **`costo_unitario` opcional (`NULL` si vacío, `>= 0` si se informa)** en Entradas, Recepción de Solicitudes y Ajustes sobrantes, más endpoint **`PATCH /api/inventario/entradas/:id/costo`** restringido a `SuperAdmin`/`Administrador`/`Gerente` (`403` para `Vendedor`/`Almacenero`) para completar costos cuando llega la factura. | El `Almacenero` recibe mercadería sin factura (`costo_unitario: null`, `201`/`200`); `Vendedor`/`Almacenero` reciben `403` en `PATCH .../costo`, mientras `Gerente`/`Administrador` completan el costo con `200` (`T2`, `T3`). |
| **`DEC-REP-01`** | **Regla parcial aprobada (difiere de Fase 02):** calcular `Margen %` como **margen bruto sobre venta `(margen / ingreso_con_costo) × 100`** (`null` → `'—'` si `ingreso_con_costo <= 0`) **solo sobre unidades con costo conocido**, manteniendo `ingreso_total` igual a Ventas y mostrando banner/columnas explícitas de `unidades_sin_costo` e `ingreso_sin_costo` excluidos. | Demo `2 × S/ 10.00` (`1` @ `S/ 6.00` + `1` @ `NULL`) → Ventas `S/ 20.00`, margen `S/ 4.00 / S/ 10.00 = 40.0%`, excluidos `1 ud · S/ 10.00` (banner ámbar visible en `/reportes`); demo multilote Bloque 1 pasa a `35.0%` (`T3`, `E2E-B2-3`). |
| **`DEC-PRV-20`** | Admitir **RUC `10` (Persona Natural con Negocio) y RUC `20`** con dígito verificador **Módulo 11 SUNAT** en UI y API (`server/utils/ruc.js`), **bloquear sin bypass (`400`)** todo RUC con estado desfavorable (`BAJA DE OFICIO`, `NO HABIDO`, suspensión) o inexistente, y habilitar **alta manual excepcional auditada solo ante caída SUNAT (`503 SUNAT_NO_DISPONIBLE`)** con motivo obligatorio y migración `0003` (`alta_manual`, `verificacion_sunat_estado`, `motivo_alta_manual`, `autorizado_manual_por`, `autorizado_manual_en`). | RUC `10`/`20` válidos `ACTIVO`/`HABIDO` → `201` (`verificado`); prefijo `15`/checksum malo → `400`; `BAJA DE OFICIO` bloqueado `400` aun con `alta_manual: true` (UI alerta roja sin checkbox); caída SUNAT permite alta manual con motivo mostrando `Verificación pendiente` y `Autorizado por: UAT Administrador` (`T4`, `E2E-B2-4`). |
| **`DEC-INV-22`** | Hacer editable el **`codigo_lote`** (sugerencia precargada, `trim`, `<= 100` caracteres) en Entradas de Inventario y Recepción de Solicitudes para registrar el lote real del fabricante/envase. | Lotes reales `"FAB-2026-XYZ"`, `"ENV-2026-06"` y `"LOTE-PARCIAL-E2E"` persistidos exactamente en `entradas_mercaderia`; longitudes `> 100` rechazadas con `400` (`T2`, `E2E-B2-2`, `bloque2-inventario-sol`). |
| **`DEC-CAT-20`** | Integridad de catálogo, ajustes y concurrencia: `parsearEnteroEstricto` en `POST /api/inventario/ajustes` (acepta explícito `0`/`"0"` y rechaza `""`/`"   "`/`null`/`false`/`true`/`6.5`/`"abc"` con `400` sin tocar stock); `PUT /productos/:id` sin colisión entre `codigo_barras = null`; validación estricta `precio > 0` y `nombre`/`marca` no vacíos; escape `\`, `%`, `_` (`escaparLike`) en búsquedas; mapeo `UNIQUE` concurrente → `409` sin `500`; orden canónico de locks `Producto → EntradaMercaderia` y guardias UI (`useRef`, `AbortController`, polling preservando filtros). | Ajustes vacíos/inválidos → `400` (`stock` intacto, `0` ajustes) vs explícito `0`/`"0"` → `201` (`stock = 0`); edición sin código de barras → `200`; `precio <= 0`/nombre vacío → `400`; `%`/`_` escapados; duplicados concurrentes → `[201, 400/409]` sin `500` (`T5`). |

<a id="decisiones-pendientes-bloque-3"></a>
### 5.2 Decisiones comerciales PENDIENTES para Bloque 3 (esperando aprobación del propietario)

> [!NOTE]
> Ninguna decisión comercial, tributaria o de permisos de esta subsección ha sido alterada en código durante los Bloques 1 y 2. Todas permanecen intactas esperando aprobación expresa antes de implementarse en el Bloque 3.

| ID | Recomendación / Condición vigente para Bloque 3 | Ejemplo donde elegir otra opción cambia el resultado |
|---|---|---|
| **`DEC-CAJ-01`** | Hacer el **fondo mínimo de apertura configurable en `Datos del Negocio` con valor por defecto `S/ 100.00`** (rango `>= 0.00`), validado en API y comunicado dinámicamente en `/caja`. | El cajero abre turno con `S/ 100.00` de sencillo, cobra una venta de `S/ 7.00` recibiendo `S/ 10.00` (vuelto `S/ 3.00`) y cierra con `S/ 107.00`. Con **`S/ 500.00` actual**, la apertura falla con `400` y obliga al cajero a declarar `S/ 400` inexistentes (falseando el arqueo). Con **`S/ 0.00` sin mínimo**, puede abrir sin sencillo y trabarse en el primer cliente con billete de `S/ 20.00`. |
| **`DEC-CAJ-02`** | Implementar **máquina de 4 estados** (`cargando`, `error_consulta`, `sin_turno`, `abierto`) en `/ventas` y `/caja`: ante error temporal de `GET /api/caja/activo`, conservar el carrito, mostrar aviso honesto de conexión + botón **«Reintentar verificación»** y bloquear cobro hasta confirmar `abierto` (sin debilitar `POST /api/ventas`). | El cajero ya abrió turno y tiene 8 productos escaneados cuando ocurre un microcorte de 5 segundos. Con **Opción A (4 estados)**, conserva el carrito, pulsa «Reintentar verificación» y cobra sin perder tiempo. Con **Opción B (envío optimista)** o el estado actual, o bien miente «No tienes turno abierto» echándolo a `/caja`, o envía cobros a ciegas que fallan o confunden al cliente. |
| **`DEC-CAJ-03`** | Exponer en `/caja` el formulario de **`Ingreso`** (sencillo en efectivo) para todo cajero con turno abierto, restringir **`Egreso`** (con tope `<= efectivoDisponible` y motivo obligatorio) y **prohibir auto-aprobación / auto-cierre forzado** del propio turno (`usuario_id !== req.usuario.id`). | Un cliente paga `S/ 15.00` con billete de `S/ 200.00` cuando hay `S/ 120.00` en gaveta; el dueño trae `S/ 100.00` en sencillo. Con **Opción A**, el cajero registra el ingreso en `/caja` y cobra de inmediato, y otro supervisor aprueba su cierre. Con **Opción C (sin UI)**, el POS muestra una instrucción imposible y el Administrador puede auto-aprobar su propio faltante. |
| **`DEC-VEN-01`** | Mantener captura manual de los 6 dígitos Yape/IziPay con **rótulo honesto** (*«Referencia declarada — pendiente de conciliación»*), invalidar la confirmación al editar el carrito, y habilitar botón de conciliación en `/ventas/historial` solo para `SuperAdmin`/`Administrador`/`Gerente` sobre ventas `Completada` (declarando integración bancaria/IziPay **fuera de alcance**). | Un cajero confirma Yape por `S/ 12.00` (`001234`), el cliente agrega una gaseosa (`S/ 18.00`) y no transfiere la diferencia. Con la recomendación, editar el carrito exige reconfirmar y el supervisor detecta en conciliación el abono real. Si se **retira `verificar-yape`**, toda conciliación ocurre fuera del sistema y el historial no distingue cobros revisados de no revisados. |
| **`DEC-VEN-02`** | **Regla fiscal SUNAT vs documento interno (umbral `S/ 700.00`):** conforme al **Art. 8, numeral 3.10 del Reglamento de Comprobantes de Pago (R.S. N.° 007-99/SUNAT)**, una Boleta de Venta fiscal exige **apellidos y nombres, tipo y número de documento de identidad del adquirente** cuando el comprador lo solicita **o** cuando el importe total supera **`S/ 700.00`**. Recomendación: exigir DNI obligatorio en Boleta `> S/ 700.00` (y mantener opcional cuando el cliente lo pida en montos `<= S/ 700.00`). | Un cliente compra abarrotes por **`S/ 720.00`** en Boleta Simple sin dar DNI. Con **Opción A (bloqueo estricto alineado al Art. 8.3.10 R.S. 007-99/SUNAT)**, POS y API exigen ingresar y consultar el DNI del comprador antes de emitir (evitando infracción si se traslada a boleta fiscal). Con **Opción B (solo advertencia en nota interna no tributaria)**, permite cerrar la venta sin DNI bajo la responsabilidad de que el documento carece de valor fiscal. |
| **`DEC-VEN-03`** | Añadir selector de **método de devolución al anular una venta Yape** (`Extorno digital Yape/IziPay` vs `Devolución en Efectivo de gaveta`, validando saldo disponible) bajo **condición expresa del propietario**: **devolver `S/ 25` por Yape o en efectivo debe dejar el abono original identificado como devuelto; reutilizar la referencia al corregir una venta solo se aceptará si el abono sigue vigente, no hubo devolución y ambas operaciones quedan vinculadas.** | Cliente paga `S/ 25.00` por Yape (`004512`) y se anula la venta por error de ítem: **(a) si se devuelve `S/ 25` por Yape o en efectivo**, el abono `004512` queda marcado como **devuelto** (impidiendo reutilizarlo) y, si fue en efectivo, el efectivo esperado en gaveta baja `S/ 25.00`; **(b) si no hubo devolución y el abono sigue vigente**, se permite corregir/re-emitir la venta vinculando explícitamente ambas operaciones con `004512`. Sin este control, un `UNIQUE` global bloquea corregir ventas vigentes o un índice parcial ingenuo permitiría reutilizar un abono ya devuelto. |
| **`DEC-DOC-01`** | **Política de documento interno vs CPE SUNAT:** rotular el PDF local como **«COMPROBANTE INTERNO DE VENTA — Sin validez tributaria SUNAT»**, corregir la fecha del QR a `America/Lima` y guardar **snapshot inmutable** de emisor/IGV/producto al emitir; emitir comprobantes fiscales aparte en Portal SOL / OSE autorizado. | Una empresa pide Factura a las 20:30 hora Perú y luego el minimarket cambia de dirección o sube el precio del artículo. Con **Opción A (comprobante interno + snapshot + QR Lima)**, el cliente recibe una nota interna honesta con fecha correcta que jamás muta al reimprimir y sin contingencia tributaria. Si se exige **Opción B (CPE SUNAT válido)**, la apertura comercial queda bloqueada hasta contratar e integrar un OSE/SEE real (XML UBL 2.1, certificado digital, CDR, Nota de Crédito y Comunicación de Baja). |
| **`DEC-MSG-01`** | Unificar toda la app y PDFs al símbolo oficial **`S/`** (Ley N.° 30381 / BCRP), reemplazar `"Yape físico"`, corregir typos (`"desactivado"`, `"cargar"`) y sanear las 18 promesas sin respaldo (`PROM-01..18`). | Hoy conviven `S./ 12.50` (inválido), `S/. 12.50` (derogado 2018) y `S/ 12.50` (oficial) junto a textos como `"Todo el stock está en orden"` cuando falló la red. Con **Opción A**, toda pantalla y PDF usa `S/` y afirmaciones verificables; con **Opción B**, se mantiene solo un sello «ENTORNO DEMO» en comprobantes para clase. |
| **`DEC-AUT-01`** | Al cambiar el rol de un usuario, **incrementar `session_version` forzando re-login inmediato** con mensaje claro, y reducir `JWT_EXPIRES_IN` a **`12h`** (evaluando cookies `HttpOnly` para apertura comercial). | El `SuperAdmin` degrada a un `Administrador` a `Vendedor` mientras tiene la pestaña abierta. Con **Opción A**, su sesión se cierra de inmediato y vuelve a entrar con el menú correcto de `Vendedor` (y un token robado caduca en `12h`). Con **Opción B**, su menú se refresca en caliente si sube privilegios y conserva vigencia de `7d`. |
| **`DEC-AUT-02`** | Elevar el código de recuperación a **6 dígitos CSPRNG hasheados**, guardar en BD **antes** de enviar SMTP, redactar paso 2 de forma condicional con botón «Reenviar» real, y limitar intentos por **`(IP + email)`** compatible con NAT de tienda. | 3 cajeros detrás del mismo router Wi-Fi del minimarket se equivocan de clave. Con **Opción A (`IP + email` + 6 dígitos hasheados)**, solo se frena la cuenta afectada y un error SMTP nunca deja códigos fantasmas. Con el esquema actual (**IP sola + 4 dígitos texto plano**), 10 intentos fallidos bloquean a toda la tienda durante 15 minutos. |
| **`DEC-USU-01`** | Mantener CRUD de cuentas exclusivo de `SuperAdmin` (evaluar permitir a `Administrador` solo desbloqueo/cierre forzado), exponer modal **«Cambiar mi contraseña»** conectado a `PATCH /me/password`, y limpiar la vista de **`Gerente` en `/ventas`** ocultando el carrito vacío. | Un `Vendedor` se bloquea por 5 intentos cuando el `SuperAdmin` no está en tienda, o quiere cambiar su propia clave sin pedir reset por correo. Con **Opción A**, tiene modal seguro de cambio de clave y el `Gerente` ve un catálogo limpio en `/ventas`. Con **Opción B**, `Administrador` sigue 100 % lectura y se retira `/me/password` dejando solo recuperación por correo. |
| **`DEC-DAS-01`** | Habilitar **`/productos` en modo solo lectura para `Gerente`** (reutilizando `GET /api/productos` ya permitido en API), ocultando botones de edición/alta/baja y conservando los 3 accesos directos del Dashboard. | El `Gerente` hace clic en «Ver productos sin stock» en el Dashboard. Con **Opción A**, abre `/productos` en solo lectura y revisa precios/lotes sin poder editar. Con **Opción B**, se quitan los 3 botones del Dashboard para `Gerente` (evitando el rebote silencioso actual, pero obligándolo a revisar solo Reportes). |
| **`DEC-CLI-01`** | Mantener el módulo `Clientes`: **agregar ítem `Clientes` en el menú lateral** (`SuperAdmin`/`Administrador`/`Gerente`), **omitir `email` en el servidor para `Gerente` (Ley N.° 29733)** y contar solo ventas `Completada` en SQL (evaluando incluir clientes RUC). | Un cliente compró 3 veces y anuló 2. Con **Opción A**, la pantalla es navegable desde el menú, muestra `1` compra efectiva y el JSON al `Gerente` jamás contiene su correo personal. Con **Opción B**, se retira `/clientes` y la gestión de clientes se declara fuera de alcance de esta versión. |
| **`DEC-CFG-01`** | Admitir **RUC `10` y `20`** en Datos del Negocio con selector de régimen/habilitación de Facturas (bloqueando Factura en POS si es **NRUS**), bloquear edición de serie una vez emitida la primera venta y **prohibir emitir con `EMPRESA DE PRUEBA`** si falla `GET /api/configuracion`. | Un minimarket familiar opera con RUC `10` bajo **NRUS** (no puede emitir facturas). Con **Opción A**, puede configurar su RUC `10` real y el POS deshabilita «Factura» automáticamente; además, si cambia de `B001` a `B002` no mezcla correlativos. Con **Opción B (solo RUC `20`)**, un minimarket persona natural queda impedido de usar la app con su RUC real. |
| **`DEC-REP-02`** | Mantener Reportes por **fecha calendario `America/Lima` (`Venta.createdAt`)**, mostrar **aviso explícito de cruce de medianoche** al conciliar con `Historial Caja` (filtrado por `Turno.fecha_apertura`) y **desglosar Yape conciliado vs pendiente** en Reportes. | Un turno nocturno abre el **10/05 a las 22:00**; vende `S/ 80.00` a las **23:30** (día 10) y `S/ 50.00` a las **00:30** (día 11), incluidos `S/ 30.00` Yape aún no verificados. En `Historial Caja` filtrado al 10/05 el turno suma **`S/ 130.00`**; en `Reportes` del 10/05 las ventas del día suman **`S/ 80.00`** (y `S/ 50.00` pasan al 11/05). Sin desglose ni vista por turno, el contador ve un supuesto descuadre de `S/ 50.00` y asume acreditados los `S/ 30.00` Yape no verificados. |
| **`DEC-REP-03`** | Reparar el PDF cliente (snapshot inmutable del rango aplicado, razón social de `Configuracion`, incluir `Stock Crítico` o indicarlo claramente, manejo de error) **y añadir exportación CSV UTF-8 (con BOM para Excel)**. | El contador necesita conciliar el mes en Excel. Con **Opción A (PDF reparado + CSV)**, descarga la tabla exacta lista para abrir en Excel con tildes y `S/` sin digitar a mano. Con **Opción B (solo PDF reparado)**, el contador solo recibe documento impreso y Excel/CSV queda explícitamente fuera de alcance. |

---

<a id="registro-vivo-bloque-1"></a>
## 6. Registro vivo de correcciones aplicadas — Bloque 1 (Sellado en `6020ead`)

> **Commit verificado (Bloque 1 — código + migración `0002` + pruebas + `AGENTS.md`):** `6020ead266d761a6180c041483b6ac4f78f06da1` (`6020ead`, rama `fase-03-cicd`, 28 archivos sobre base `b43dfc9`).  
> **Re-verificación limpia en worktree desligado (`HEAD = 6020ead266d761a6180c041483b6ac4f78f06da1`, `git status` limpio, 0 ediciones):**  
> Reportes archivados permanentemente en `reports/archive/6020ead/{unit,integration,e2e}/summary.json`, todos sellados con `"sha": "6020ead266d761a6180c041483b6ac4f78f06da1"` y `jobConclusion: "success"`.  
> **Entorno de verificación empírica:** PostgreSQL 18.4 desechable local (`127.0.0.1:5434/minimarket_test`, protegido por `scripts/db/guard.js`), Express real (`server/app.js`), frontend compilado (`client/dist`) y Playwright Chromium real.  
> **Totales observados en ejecución sobre `6020ead`:**
> - **Migración `0002_ventas_idempotency_key`:** `node scripts/db/migrate.js up` (`total=2`) → `down` (revierte a `[0001_initial_schema]`) → `up` (`total=2`) — **PASS**.
> - **`npm run build`:** **PASS** (`3013` módulos transformados, `0` errores).
> - **`npm run test:unit` (`reports/archive/6020ead/unit/summary.json`, `runId: local-2026-12-02T15-50-13-578Z`):** **7/7 archivos, `50/50` PASSED** (`usuario-presenter` 2, `caja` 4, `db-guard` 4, `auth-rbac` 3, `ventas-caja.block1` 9, `reportes-fechas.block1` 12, `auth-sessions.block1` 16).
> - **`npm run test:integration` (`reports/archive/6020ead/integration/summary.json`, `runId: local-2026-12-02T15-50-40-122Z`):** **5/5 archivos, `15/15` PASSED** (`bloque1-criticos.test.mjs` 6, `ventas-sin-turno.pi-ven-02` 2, `venta-conciliada.pi-ven-01` 1, `rbac-roles.pi-aut-01` 3, `health-boot.pi-tec-01` 3).
> - **`npm run test:e2e` (`reports/archive/6020ead/e2e/summary.json`, `runId: local-2026-12-02T15-51-02-330Z`):** **2/2 archivos, `6/6` PASSED** en Chromium (`bloque1-demo.spec.mjs` 4 + `smoke-y-sin-turno.uat-ven-01.spec.mjs` 2). *(Regresión detectada y corregida antes de sellar: `navigate('/login', { replace: true })` en `MainLayout.jsx:86` hacía que «Atrás» saliera a `about:blank`; al conservar `navigate('/login')`, «Atrás» pasa por `PrivateRoute` → `/login` con `token=null` y pasan 6/6 E2E).*
> - **Prueba de historia local fuera del commit — `tests/historias/HU-VEN-03.test.mjs`:** identificada separadamente por su blob git **`872db58f8e0b4f87744a5782520e3495f85d7a63`** (estado `A` staged en el índice local, **fuera de `6020ead` y `50286d7`**) → `npx vitest run tests/historias/HU-VEN-03.test.mjs`: **1/1 archivo, `6/6` PASSED**.

| Corrección | Rol | Pasos frente al profesor | Resultado esperado | Observado en ejecución | Prueba vinculada al SHA |
|---|---|---|---|---|---|
| **`B1-AUT-01`** · Revocación real de JWT al cerrar sesión (`logout`) y al desactivar cuenta (`H-AUT-01` base) | `Vendedor` / `SuperAdmin` | 1) Iniciar sesión como `Vendedor` y copiar JWT. 2) Cerrar sesión (`POST /api/auth/logout`) e intentar `GET /api/auth/me` con el JWT copiado. 3) Repetir el ciclo `desactivar → reactivar` desde `SuperAdmin` intentando reutilizar el JWT previo. | Ambos intentos responden **`401`** (`sesion_cerrada`); `session_version` subió en `logout` y en `desactivar`, impidiendo reutilizar tokens antiguos. | **Observado en PostgreSQL 18.4:** `POST /api/auth/logout` y `PATCH /api/usuarios/:id/desactivar` incrementan `session_version` y fijan `sesion_activa=false`; reutilizar el JWT copiado devuelve **`401`** inmediatamente tras `logout` y también después de reactivar la cuenta. | `6020ead` · `tests/integration/bloque1-criticos.test.mjs` + `tests/unit/auth-sessions.block1.test.mjs` |
| **`B1-AUT-02`** · Error `503` ante fallo de PostgreSQL en `verificarToken` y validación de `JWT_SECRET` (`H-AUT-21`) | Cualquier rol autenticado | 1) Invocar ruta protegida con JWT válido simulando error de consulta/conexión a PostgreSQL. 2) Invocar ruta protegida con JWT manipulado o expirado. | Fallo de BD responde **`503`** (sin expulsar al usuario); JWT inválido/expirado sigue respondiendo **`401`**. | **Observado en prueba unitaria:** `verificarToken` ante fallo de `Usuario.findByPk` o `JWT_SECRET` ausente responde **`503`** (`Servicio temporalmente no disponible`); JWT expirado (`token_expirado`) o manipulado (`token_invalido`) responde **`401`**; interceptor `axios` ignora `503` sin cerrar sesión. | `6020ead` · `tests/unit/auth-sessions.block1.test.mjs` (16/16) + `tests/unit/auth-rbac.pu-aut-01.test.mjs` (3/3) |
| **`B1-AUT-03`** · Interceptor Axios `401` sin recarga en login/reset/password + protección Botón Atrás (`bfcache`) y multi-pestaña (`H-AUT-20`, `H-AUT-23`) | `Vendedor` / cualquier rol | 1) En `/login`, enviar clave incorrecta. 2) En `/reset-password`, enviar código inválido. 3) Iniciar sesión, ir a `/ventas`, cerrar sesión y pulsar «Atrás» en el navegador. | El error de login y reset permanece visible sin recargar la página ni borrar el correo; el botón «Atrás» tras logout permanece bloqueado en `/login` con `token=null`. | **Observado en Chromium Playwright (E2E-4) y unit:** Clave incorrecta en `/login` muestra error sin recargar (`window.__noReloadMarker` intacto); tras login → `/ventas` → Logout (`MainLayout.jsx:86` conserva `navigate('/login')`), `page.goBack()` permanece bloqueado en `/login` con `token=null`; rutas `/auth/login`, `/auth/reset-password`, `/usuarios/me/password` excluidas del redirect `401` (unit). | `6020ead` · `tests/e2e/bloque1-demo.spec.mjs` (E2E-4) + `tests/e2e/smoke-y-sin-turno.uat-ven-01.spec.mjs` + `tests/unit/auth-sessions.block1.test.mjs` |
| **`B1-AUT-04`** · Búsqueda exacta `LOWER(email)` sin comodines `%`/`_`, validación de tipo string en `password` y eliminación de DoS en `/reset-password` (`H-AUT-22`) | Público / `SuperAdmin` | 1) Intentar login con `%@minimarket.test` y con `password` no string (`123` / `null`). 2) Enviar 6 intentos a `/reset-password` contra una cuenta activa sin solicitud de reset (`reset_code IS NULL`) y luego hacer login legítimo. | Comodines rechazados (`401`); tipos inválidos responden `400` (nunca `500`); la cuenta sin reset activo **no queda bloqueada** y puede iniciar sesión normalmente. | **Observado en PostgreSQL 18.4:** Login con wildcard `%` responde **`401`**; `password` no string responde **`400`**; 6 envíos a `/reset-password` sobre cuenta con `reset_code IS NULL` mantienen **`intentos_fallidos = 0`** y permiten login normal posterior. | `6020ead` · `tests/integration/bloque1-criticos.test.mjs` + `tests/unit/auth-sessions.block1.test.mjs` |
| **`B1-USU-01`** · Protección del último `SuperAdmin`, `nombre` obligatorio, `validatePassword` en `/me/password`, aviso de turno para `SuperAdmin` y filtro `SuperAdmin` (`H-USU-21`, `H-AUT-23`) | `SuperAdmin` | 1) Intentar cambiar rol o desactivar al único `SuperAdmin` activo y enviar `nombre: "   "`. 2) Llamar `PATCH /api/usuarios/me/password` con `"1"`. 3) Abrir turno en `/caja` como `SuperAdmin` y pulsar «Cerrar sesión». 4) Filtrar por rol `SuperAdmin` en `/usuarios`. | API bloquea con `400` degradar/desactivar al último `SuperAdmin`, `nombre` vacío y clave débil; `MainLayout` usa `rolSatisface` para avisar turno abierto a `SuperAdmin`; el filtro lista `SuperAdmin`. | **Observado en PostgreSQL 18.4 y unit:** Degradar o desactivar al último `SuperAdmin` activo responde **`400`**; `PUT /api/usuarios/:id` con `nombre: "   "` responde **`400`**; `PATCH /api/usuarios/me/password` con clave débil responde **`400`**; `rolSatisface('SuperAdmin', ['Vendedor','Administrador']) === true` verificado en unit + build `client/dist` OK. | `6020ead` · `tests/integration/bloque1-criticos.test.mjs` + `tests/unit/auth-sessions.block1.test.mjs` |
| **`B1-CAJ-01`** · Cierre forzado sin `FOR UPDATE` sobre `LEFT OUTER JOIN` (`H-CAJ-20`) + errores visibles y refresco de filtro `Abierto` (`H-CAJ-05`) | `Administrador` / `Gerente` (sobre turno de `Vendedor`) | 1) `Vendedor` abre turno (`S/ 500`) y registra movimiento/venta. 2) `Administrador` entra a `/caja/historial`, filtra `Estado = Abierto` y ejecuta **Cierre forzado** con montos contados y motivo obligatorio. 3) Reintentar cierre forzado sobre turno ya cerrado. | Cierre forzado responde **`200`** en PostgreSQL real (cero error `0A000`), persiste cierre/diferencia y el turno desaparece del filtro `Abierto`; reintento devuelve `400`. | **Antes (`b43dfc9`):** `PATCH /api/caja/1/cerrar-forzado` devolvía **`500`** PG **`0A000`** (*`FOR UPDATE cannot be applied to the nullable side of an outer join`*), dejando el turno `Abierto`. **Después (`6020ead`, PG 18.4 + Chromium E2E-3):** HTTP **`200`**, `estado="Cerrado"`, `monto_esperado_efectivo="550.00"`, `monto_contado_efectivo="550.00"`, `diferencia_efectivo="0.00"`, `cerrado_por=2`, `motivo_cierre_forzado` persistido; reintento por `SuperAdmin` → **`400`**; en `/caja/historial?estado=Abierto` desaparece de inmediato del filtro `Abierto`. | `6020ead` · `tests/integration/bloque1-criticos.test.mjs` + `tests/e2e/bloque1-demo.spec.mjs` (E2E-3) |
| **`B1-CAJ-02`** · Transacción + `FOR UPDATE` en `cerrar`, `anular` y `registrarMovimiento`, tope `Egreso <= efectivoDisponible`, `parsearMontoEstricto` y `order` real (`H-CAJ-04`, `H-CAJ-22`) | `Vendedor` / `Administrador` | 1) Intentar `POST /api/caja/abrir` con `"500abc"` o `100000000.00`. 2) Intentar `POST /api/caja/movimientos` tipo `Egreso` mayor al efectivo disponible. 3) Consultar `GET /api/caja/:id` con múltiples movimientos y ejecutar cierre normal. | Entradas malformadas, fuera de `DECIMAL(10,2)` y egresos superiores al efectivo responden **`400`**; movimientos salen ordenados `createdAt ASC, id ASC`; `cerrar` y `anular` serializados con `FOR UPDATE`. | **Observado en PostgreSQL 18.4 y unit:** `"500abc"` y `100000000.00` responden **`400`**; `Egreso > efectivoDisponible` responde **`400`**; `GET /api/caja/:id` devuelve movimientos ordenados **`createdAt ASC, id ASC`**; `cerrar` normal cierra en transacción con `FOR UPDATE`. | `6020ead` · `tests/integration/bloque1-criticos.test.mjs` + `tests/unit/ventas-caja.block1.test.mjs` (9/9) + `tests/unit/caja.pu-caj-01.test.mjs` (4/4) |
| **`B1-VEN-01`** · Centavos exactos en POS y API (`3 × S/ 1.10 = S/ 3.30`) + pegado seguro de coma decimal `"6,99"` → `"6.99"` (`H-VEN-20`, `H-VEN-24`) | `Vendedor` (con turno abierto) | 1) Cargar 3 unidades de un producto de `S/ 1.10` (`total = S/ 3.30`). 2) Probar `monto_recibido = 3.29` y luego `3.30`. 3) Pegar `"6,99"` en monto recibido / caja seleccionando texto previo. | `3.29` se rechaza (`400`, sin tocar stock/caja); `3.30` se acepta (`201`, vuelto `0.00`, cero `"Faltan S/. 0.00"`); pegar `"6,99"` produce exactamente `"6.99"`. | **Antes (`b43dfc9`):** `POST /api/ventas` `3×1.10` con `3.30` devolvía **`400`** (`Monto recibido insuficiente` por `3*1.10=3.3000000000000003`). **Después (`6020ead`, PG 18.4 + Chromium E2E-1 + unit):** `3.29` → **`400`** (`ventas=0, stock=10`) y en `/ventas` muestra rojo `Faltan S/. 0.01` con `Realizar Venta` deshabilitado; `3.30` → **`201`** (`monto_total="3.30"`, `vuelto="0.00"`, `stock=7`) y en `/ventas` muestra `Vuelto S/. 0.00` + `¡Venta realizada! Boleta B001-00000001`; pegado `"6,99"` → `"6.99"` verificado en unit; `HU-VEN-03` **6/6 PASS**. | `6020ead` · `tests/integration/bloque1-criticos.test.mjs` + `tests/e2e/bloque1-demo.spec.mjs` (E2E-1) + `tests/unit/ventas-caja.block1.test.mjs` · *(aparte: `HU-VEN-03.test.mjs`, blob `872db58f`, `6/6`)* |
| **`B1-VEN-02`** · Idempotencia `Idempotency-Key` (migración `0002`) y lectura final `Venta.findByPk` intra-transacción (`H-VEN-01`, `CHG-07`) | `Vendedor` (con turno abierto) | 1) Enviar `POST /api/ventas` con cabecera `Idempotency-Key: <uuid-1>`. 2) Repetir la misma petición con idéntico `Idempotency-Key` (mismo usuario), con otro usuario y con cabecera vacía. | Primer envío crea la venta (`201`); reintento del mismo usuario devuelve `200` (`idempotente: true`) sin mutar stock/correlativo/caja; otro usuario recibe `409`; cabecera vacía recibe `400`. | **Observado en PostgreSQL 18.4:** Migración `0002_ventas_idempotency_key` verificada `up → down → up`; 1.ª llamada → **`201`**; reintento mismo usuario → **`200 { idempotente: true }`** con mismo `id`/`numero_comprobante`, stock descontado 1 vez y 1 solo `MovimientoCaja`; distinto usuario → **`409`**; cabecera vacía → **`400`**. | `6020ead` · `tests/integration/bloque1-criticos.test.mjs` |
| **`B1-VEN-03`** · Escáner sin stock `<= 0` ni `0 \|\| 99`, refresco de saldo en POS, enum `tipo_comprobante`, `distinct: true` en historial, recorte `descripcion <= 255` y UX de Historial Ventas (`H-VEN-06`, `H-VEN-21`, `H-VEN-23`, `H-VEN-24`) | `Vendedor` / `Administrador` | 1) Escanear producto con `stock_vigente = 0`. 2) Vender y verificar refresco de saldo. 3) Enviar `tipo_comprobante` inválido o mezclar DNI+RUC. 4) Consultar `GET /api/ventas` con ventas multi-ítem. 5) Anular venta con motivo de 250 caracteres y revisar textos de Historial Ventas. | Escáner bloquea stock `0`; `efectivoDisponible` se refresca; enum/DNI+RUC responden `400`; `pagination.total` cuenta ventas exactas; anulación con motivo de 250 chars guarda sin `500`; cero typos `"carrar"` y error de detalle conserva la tabla. | **Observado en PostgreSQL 18.4 y build:** `GET /api/ventas` con ventas multi-ítem devuelve `pagination.total = 2` exacto (`distinct: true`); `tipo_comprobante` inválido y mezcla DNI+RUC devuelven **`400`**; `PATCH /api/ventas/:id/anular` con motivo de 250 caracteres persiste **`200`** con `MovimientoCaja.descripcion.length <= 255`; `client/dist` compila con 0 errores. | `6020ead` · `tests/integration/bloque1-criticos.test.mjs` + `tests/integration/venta-conciliada.pi-ven-01.test.mjs` |
| **`B1-REP-01`** · Reescritura SQL con CTE/pre-agregación en `margenProductos` y `mermasPorMotivo` (`H-REP-01`) | `Gerente` / `Administrador` | 1) Crear producto a `S/ 5.00` con Lote A (`1` ud, costo `S/ 3.00`) y Lote B (`1` ud, costo `S/ 3.50`). 2) Vender `2` uds (`S/ 10.00`) consumiendo ambos lotes y registrar baja multilote + baja huérfana. 3) Conciliar en `/reportes`, `/ventas/historial` y `/caja/historial` como `Gerente`. | `margenProductos` devuelve `total_vendido: 2`, `ingreso_total: 10`, `costo_total: 6.5`, `margen: 3.5`, `margen_pct: 53.85`; `mermas-por-motivo` devuelve `num_bajas: 1`, `cantidad_total: 2` y conserva bajas huérfanas; las 3 pantallas cuadran exacto. | **Antes (`b43dfc9`):** `GET /api/reportes/margen/productos` devolvía `total_vendido: 4, ingreso_total: 20, costo_total: 6.5, margen: 13.5, margen_pct: 207.69`. **Después (`6020ead`, PG 18.4 + Chromium E2E-2):** API devuelve **`total_vendido: 2, ingreso_total: 10, costo_total: 6.5, margen: 3.5, margen_pct: 53.85`**; en 3 pantallas como `Gerente`: `/reportes` (`2` uds, `S/ 10.00`, `S/ 6.50`, `S/ 3.50`, `53.9%`), `/ventas/historial` (`#000001` `x2` `S/. 10.00`) y `/caja/historial` (`Efec. esperado S/ 510.00`, `+S/ 10.00` Venta); `mermas-por-motivo` devuelve **`num_bajas: 1, cantidad_total: 2, costo_valorizado: 6`** y preserva baja huérfana vía `LEFT JOIN`. *Nota Bloque 2 (`50286d7`, `DEC-REP-01` aprobado): este demo de 2 lotes (`2 × S/ 5`, costos `3.00 + 3.50`) muestra ahora **`35.0%`** (margen bruto sobre venta) en lugar de `53.85%` (markup sobre costo en `6020ead`).* | `6020ead` · `tests/integration/bloque1-criticos.test.mjs` + `tests/e2e/bloque1-demo.spec.mjs` (E2E-2) + `tests/unit/reportes-fechas.block1.test.mjs` (12/12) |
| **`B1-REP-02`** · Corte exacto medianoche `America/Lima` (`[Op.gte, Op.lt]`) + validación estricta `YYYY-MM-DD` en los 5 controladores + `umbral=0` y `limite` (`H-REP-04`, `H-REP-20`, `H-LOG-20`) | `Gerente` / `Administrador` | 1) Insertar registros en `2026-06-15T23:59:59-05:00` vs `2026-06-16T00:00:00-05:00` y filtrar `hasta=2026-06-15` y `desde=2026-06-16` en Reportes, Ventas, Caja, Inventario (entradas/bajas/ajustes) y Logs. 2) Enviar `desde=2026-02-30`, `desde > hasta`, `umbral=0` y `limite=-5`. | El registro de `00:00:00-05:00` del día `D+1` **no se filtra** en `D` y sí aparece en `D+1`; fechas inválidas, rangos invertidos y `limite <= 0` responden `400`; `umbral=0` filtra `<= 0` con orden determinista. | **Observado en PostgreSQL 18.4 y unit:** Verificado en los **5 controladores** (`reportes`, `ventas`, `caja`, `inventario` entradas/bajas/ajustes, `logs-acceso`): `hasta=2026-06-15` excluye exactamente `2026-06-16T00:00:00-05:00` y `desde=2026-06-16` lo incluye; `"2026-02-30"` y rango invertido devuelven **`400`** en los 5; `productosTop` `limite <= 0` → **`400`**; `stockCritico` respeta `umbral=0` con orden determinista. | `6020ead` · `tests/integration/bloque1-criticos.test.mjs` + `tests/unit/reportes-fechas.block1.test.mjs` (12/12) |

---

<a id="registro-vivo-bloque-2"></a>
## 7. Registro vivo de correcciones aplicadas — Bloque 2 · Sellado en `50286d7`

> **Commit verificado (Bloque 2 — código + migración `0003` + pruebas):** `50286d7387b7aba859b7bae3f9c8010c04c9f2bd` (`50286d7`, rama `fase-03-cicd`, 31 archivos sobre `8dd17a2`).  
> **Migración `0003_bloque2_proveedores_auditoria`:** `node scripts/db/migrate.js up` (`total=3`) → `down` (`total=2`) → `up` (`total=3`) — **PASS** en PostgreSQL 18.4 desechable (`127.0.0.1:5434/minimarket_test`).  
> **Reportes post-commit sellados con `"sha": "50286d7387b7aba859b7bae3f9c8010c04c9f2bd"`:** presentes en `reports/{unit,integration,e2e}/summary.json` y archivados permanentemente en `reports/archive/50286d7/{unit,integration,e2e}/summary.json` (`jobConclusion: "success"`).  
> **Totales observados en ejecución sobre `50286d7`:**
> - **`npm run build`:** **PASS** (`3013` módulos transformados, `0` errores, `18.38s`).
> - **`npm run test:unit` (`runId: local-2026-12-02T16-10-13-790Z`):** **10/10 archivos, `90/90` PASSED** (`bloque2-margen-dash` 7, `bloque2-inventario-sol` 17, `bloque2-catalogo-prov` 16 + 7 suites previas 50).
> - **`npm run test:integration` (`runId: local-2026-12-02T16-10-51-748Z`):** **6/6 archivos, `20/20` PASSED** en PostgreSQL 18.4 (`bloque2-criticos.test.mjs` 5 + `bloque1-criticos.test.mjs` 6 + 4 suites previas 9).
> - **`npm run test:e2e` (`runId: local-2026-12-02T16-11-23-040Z`):** **3/3 archivos, `10/10` PASSED** en Chromium Playwright (`bloque2-demo.spec.mjs` 4 + `bloque1-demo.spec.mjs` 4 + `smoke-y-sin-turno` 2).
> - **`npx vitest run tests/historias/HU-VEN-03.test.mjs`** *(archivo `staged A` fuera de `50286d7`, blob git **`872db58f8e0b4f87744a5782520e3495f85d7a63`**)*: **1/1 archivo, `6/6` PASSED**.

| ID / Decisión | Rol | Pantalla | Datos sintéticos | Resultado esperado | Resultado observado | Prueba vinculada al SHA |
|---|---|---|---|---|---|---|
| **`B2-INV-01`** (`DEC-INV-01`, `DEC-PRO-20`, `DEC-DAS-02`) | `Vendedor` / `Almacenero` / `Gerente` | `/ventas`, `/productos`, `/dashboard`, `/reportes` | Producto `Leche Vencida Hoy E2E` (`precio: S/ 4.50`, `stock_minimo: 5`, lote `LOTE-VENC-HOY` de `10` uds con `fecha_vencimiento = hoyPeru()`); intento de ingreso con `hoyPeru()` vs `mañana`; bajas `Vencido`, `Dañado` (con `entrada_id`) y `Error de registro`. | Ingreso con fecha de hoy → `400`, mañana → `201`; `10` vencidas hoy dan `stock_vigente = 0` (POS bloqueado, Dashboard/Reportes `sin_stock: 1`, `unidades_vencidas: 10`); `Almacenero` ubica `10 físico (10 venc.)` en `/productos` y da baja `Vencido (10)` → `stock = 0`; `Dañado` y `Error de registro` → `201`. | **Observado en PG 18.4 + Chromium (`E2E-B2-1`):** ingreso hoy → `400`, mañana → `201`; `/productos`, `/stock-critico` y `/inventario/resumen` reportan `stock: 10, stock_vigente: 0, stock_vencido: 10, sin_stock: 1, unidades_vencidas: 10`; POS rechaza `400` y `/ventas` muestra tarjeta `Vencido` bloqueada; en `/productos`, `Almacenero` ve `10 físico (10 venc.)`, pulsa `Dar de baja` → `Vencido` → `Todo (10)` → `Registrar Baja` → PG `stock = 0`; `Dañado` (con `entrada_id`) y `Error de registro` → `201`. | `50286d7` · `tests/integration/bloque2-criticos.test.mjs` (`T1`) + `tests/e2e/bloque2-demo.spec.mjs` (`E2E-B2-1`) + `tests/unit/bloque2-inventario-sol.test.mjs` + `tests/unit/bloque2-margen-dash.test.mjs` |
| **`B2-SOL-01`** (`DEC-INV-20`, `DEC-SOL-20`, `DEC-INV-22`) | `Almacenero` / `Gerente` | `/inventario`, `/solicitudes` | `Atún Parcial E2E` (`10` uds aprobadas por `Gerente`, recepción parcial `6` con lote `"LOTE-PARCIAL-E2E"` / `"ENV-2026-06"`, `costo_unitario: null`, doble clic / `Promise.all`); sobreentrega `11` y `0`/`""`/`6.5`/`"abc"`; 1.ª carga `"FAB-2026-XYZ"` y 2.ª entrada directa del `Almacenero` tras `stock = 0`. | 1.ª carga `Almacenero` → `201`, 2.ª directa aun con `stock = 0` → `403` (`tiene_entradas: true`); `11`/`0`/`""`/`6.5`/`"abc"` → `400`; doble clic/concurrencia registra exacto `+6`, marca padre `Completada` y genera **1** hija `Pendiente` `Saldo de #1` (`4` uds). | **Observado en PG 18.4 + Chromium (`E2E-B2-2`):** 1.ª carga `"FAB-2026-XYZ"` → `201`; tras `stock = 0`, `tiene_entradas: true` y 2.ª entrada directa → **`403`**; `11`/`0`/`""`/`6.5`/`"abc"` → `400`; `Promise.all([completar(6), completar(6)])` → `[200, 400]` con `stock: 6`, `codigo_lote: "ENV-2026-06"`, `costo_unitario: null`, padre `Completada` y 1 hija `Pendiente` (`cantidad: 4, solicitud_origen_id: parent.id`); en navegador, doble clic en `Registrar Entrada` produce `+6`, `Recibido: 6 de 10` y badge ámbar **`Saldo de #1`** (`4 und(s)`, `Pendiente`). | `50286d7` · `tests/integration/bloque2-criticos.test.mjs` (`T2`) + `tests/e2e/bloque2-demo.spec.mjs` (`E2E-B2-2`) + `tests/unit/bloque2-inventario-sol.test.mjs` |
| **`B2-REP-01`** (`DEC-INV-21`, `DEC-REP-01`) | `Vendedor` / `Gerente` / `Administrador` | `/reportes`, `/inventario` | `Café Mixto E2E` (`2` uds × `S/ 10.00`: `1` ud lote `CAFE-A` @ `S/ 6.00` + `1` ud lote `CAFE-B` @ `NULL`); `PATCH /api/inventario/entradas/:id/costo` por `Vendedor`, `Almacenero`, `Gerente` y `Administrador`. | Ventas totales `S/ 20.00`; margen bruto sobre venta **`S/ 4.00 / S/ 10.00 = 40.0%`** solo sobre la unidad con costo; excluidas `1` ud y `S/ 10.00` con banner visible; `PATCH .../costo` `403` para `Vendedor`/`Almacenero` y `200` para `Gerente`/`Administrador`. | **Observado en PG 18.4 + Chromium (`E2E-B2-3`):** API `/reportes/margen/productos` devuelve exacto `total_vendido: 2, ingreso_total: 20, unidades_con_costo: 1, ingreso_con_costo: 10, costo_total: 6, margen: 4, margen_pct: 40, unidades_sin_costo: 1, ingreso_sin_costo: 10`; `PATCH .../costo` → `403` (`Vendedor`/`Almacenero`) y `200` (`Gerente`/`Administrador`); en `/reportes`, `Gerente` ve `Ingresos Totales S/ 20.00`, banner ámbar `Fuera del cálculo de margen (sin costo registrado): 1 unidad · S/ 10.00 de ingreso`, fila `1 con costo / 1 sin costo`, `S/ 10.00 (Total: S/ 20.00)`, `S/ 6.00`, `S/ 4.00`, **`40.0%`** y `1 ud · S/ 10.00`. | `50286d7` · `tests/integration/bloque2-criticos.test.mjs` (`T3`) + `tests/e2e/bloque2-demo.spec.mjs` (`E2E-B2-3`) + `tests/unit/bloque2-margen-dash.test.mjs` |
| **`B2-PRV-01`** (`DEC-PRV-20`) | `Administrador` | `/proveedores` | RUCs sintéticos `10` y `20` válidos Módulo 11 (`1045678901X`, `2098765432X`); prefijo `15` y dígito verificador erróneo; SUNAT `BAJA DE OFICIO`/`no_habido`/`no_encontrado`; caída simulada `no_disponible` (`Distribuidora Contingencia E2E SAC` con motivo). | `10`/`20` válidos `ACTIVO`/`HABIDO` → `201` (`verificado`); `15`/checksum malo → `400`; desfavorable/`no_encontrado` bloqueado `400` sin bypass incluso con `alta_manual: true`; caída → `503 SUNAT_NO_DISPONIBLE` sin `alta_manual`, `400` sin motivo, `201` con `alta_manual: true` + motivo mostrando responsable. | **Observado en PG 18.4 + Chromium (`E2E-B2-4`):** RUC `10`/`20` válidos → `201` (`verificado`); `15`/checksum erróneo → `400`; `baja`/`no_habido`/`no_encontrado` bloqueados `400` aun con `alta_manual: true` (UI alerta roja `BAJA DE OFICIO`, 0 checkbox, submit deshabilitado); ante `no_disponible`: `503 SUNAT_NO_DISPONIBLE` sin `alta_manual`, `400` sin motivo, `201` con `alta_manual: true` + motivo persistiendo `pendiente_verificacion` + `autorizado_manual_por`; tabla muestra **`Verificación pendiente`**, motivo y **`Autorizado por: UAT Administrador`**. | `50286d7` · `tests/integration/bloque2-criticos.test.mjs` (`T4`) + `tests/e2e/bloque2-demo.spec.mjs` (`E2E-B2-4`) + `tests/unit/bloque2-catalogo-prov.test.mjs` |
| **`B2-CAT-01`** (`DEC-CAT-20`) | `Administrador` / `Almacenero` | `/inventario`, `/productos`, `/categorias`, `/proveedores` | `POST /api/inventario/ajustes` con `""`, `"   "`, `null`, `false`, `true`, `6.5`, `"abc"` vs `0` y `"0"`; `PUT /productos/:id` sin `codigo_barras` coexistiendo con otro `null`; `precio <= 0`/nombre vacío; búsqueda con `%` y `_`; alta duplicada concurrente en Categorías y Proveedores. | Ajustes vacíos/inválidos rechazados `400` sin tocar stock ni crear registro; `0`/`"0"` explícitos aceptados `201` (`stock = 0`); edición sin código de barras → `200`; `precio <= 0`/nombre vacío → `400`; `%`/`_` escapados; duplicados concurrentes → `[201, 400/409]` sin `500`. | **Observado en PG 18.4 + unit (`T5`):** `""`/`"   "`/`null`/`false`/`true`/`6.5`/`"abc"` → `400` (stock intacto, 0 ajustes), mientras `0` y `"0"` → `201` fijando `stock = 0`; `PUT /productos/:id` con `codigo_barras: null` junto a otro `null` → `200`; `precio <= 0`/nombre en blanco → `400`; búsqueda `%`/`_` escapada exactamente; duplicado concurrente en Categorías/Proveedores → `[201, 400/409]` (cero `500`). | `50286d7` · `tests/integration/bloque2-criticos.test.mjs` (`T5`) + `tests/unit/bloque2-inventario-sol.test.mjs` + `tests/unit/bloque2-catalogo-prov.test.mjs` |
