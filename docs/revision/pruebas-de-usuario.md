# Guiones de pruebas de usuario y aceptación — Minimarket (Fase 02)

> **Propósito:** Plan de pruebas de aceptación de usuario (`E2E-*` y `UAT-*`) consolidado desde los cuatro informes de auditoría de área (`docs/revision/areas/*.md`), el guion del empresario (`docs/Prompts/guion-aceptacion-minimarket.md`) y el anexo de calidad (`docs/Prompts/revision-qa-mensajes-y-excepciones.md`), respetando la convención canónica de IDs de Fase 02.  
> **Estado actual en Fase 02:** Todos los guiones de este documento se encuentran en estado **`guion diseñado`**. En esta fase no se inició el servidor, no se ejecutaron pruebas en navegador ni contra PostgreSQL y **no existe aceptación firmada por usuario real**.

---

## 1. Identidad Git, entorno sintético y taxonomía de ejecución

### 1.1 Referencia de versiones

| Campo | Valor verificado |
|---|---|
| Repositorio | `BeennSn/minimarket` (copia local `c:\Users\walte\Videos\minimarket-main`) |
| Rama de planificación | `codex/fase-02-revision` |
| **SHA de código estudiado (`main`)** | `d9a0153786dec603f433ae0b0ced213d9f472ecb` |
| **SHA de línea base Fase 01 (`fase-01`, `HEAD`)** | `120bc270b77333d8702fcfd493f48e769217429f` |
| Documentos de referencia | `docs/Prompts/guion-aceptacion-minimarket.md`, `docs/Prompts/revision-qa-mensajes-y-excepciones.md`, `docs/ingenieria-inversa/actual/catalogo-interfaz.md`, `docs/revision/areas/{ventas-caja,stock-abastecimiento,acceso-seguridad-infra,reportes-dashboard-mensajes}.md` |

### 1.2 Reglas obligatorias de entorno y datos sintéticos

1. **Entorno aislado:** Toda ejecución futura (Fase 04 o demostración académica) debe correr contra una **instancia desechable de PostgreSQL** y una copia local/contenedor del servidor y cliente. Prohibido usar la base compartida o el dominio publicado del proyecto original.
2. **Cero PII real y cero secretos:** Nunca usar DNI, RUC, nombres, correos ni contraseñas reales de personas o empresas. Todo registro de ensayo usa el prefijo `UAT-` o el dominio sintético `@minimarket.test` y dobles controlados para RENIEC/SUNAT (`decolecta.com`), código de barras (`barcodeService`) y correo SMTP (`mail.service.js`).
3. **Catálogo base de cuentas sintéticas (preparar antes de ejecutar):**

| Alias | Rol en la app | Correo sintético | Nombre visible esperado | Uso principal |
|---|---|---|---|---|
| `CTA-SA` | `SuperAdmin` | `uat.superadmin@minimarket.test` | `UAT SuperAdmin` | Alta/baja/sesiones de usuarios, verificación total |
| `CTA-ADM` | `Administrador` | `uat.admin@minimarket.test` | `UAT Administrador` | Revisión Usuarios solo lectura, Historial Caja, anulaciones, configuración |
| `CTA-ALM` | `Almacenero` | `uat.almacenero@minimarket.test` | `UAT Almacenero` | Catálogo, entradas, lotes, bajas, ajustes, solicitudes |
| `CTA-VEN1` | `Vendedor` | `uat.vendedor1@minimarket.test` | `UAT Vendedor Uno` | Apertura/cierre turno, POS efectivo y Yape, historial propio |
| `CTA-VEN2` | `Vendedor` | `uat.vendedor2@minimarket.test` | `UAT Vendedor Dos` | Concurrencia de última unidad (`UAT-QA-06`) y aislamiento de historial |
| `CTA-GER` | `Gerente` | `uat.gerente@minimarket.test` | `UAT Gerente` | Dashboard, Reportes, conciliación, ver vs operar |

4. **Producto sintético común para el recorrido enlazado (`E2E-COM-01`):**
   - `PROD-UAT-01`: Nombre `Galleta Ensayo UAT`, Marca `Marca UAT`, Categoría `Abarrotes UAT`, Precio **`S/ 3.50`** (unidad entera), Código de barras sintético `7750000000350`, `maneja_vencimiento = true`, `stock_minimo = 5`.
   - `PROD-UAT-02` (para IEEE-754 `H-VEN-20`): Nombre `Agua Ensayo 1.10`, Precio **`S/ 1.10`**, stock vigente `10`.
   - Datos de empresa sintéticos en Configuración: Razón social `MINIMARKET ENSAYO S.A.C.`, RUC sintético `20000000001` (servido por doble), Dirección `Av. Ensayo 123, Trujillo`, Teléfono `044-123456`, IGV `18`, Serie Boleta `B001`, Serie Factura `F001`.

### 1.3 Taxonomía obligatoria de tres estados de ejecución y clasificación

En cada guion y en la tabla de cierre de la Sección 7 se distinguen **tres estados independientes**:
1. **`guion diseñado`:** Especificación cerrada y trazada contra el SHA `d9a01537...` (estado actual de todos los guiones en Fase 02).
2. **`ensayo simulado`:** Ejecución automatizada (Playwright/API en entorno desechable) o revisión técnica reproducible, con fecha, SHA de la versión candidata y entorno — **pendiente de Fase 04**.
3. **`aceptación por usuario real`:** Demostración presencial o validada por el responsable humano (empresario/docente), con fecha, nombre del responsable y dictamen (`apto` / `no apto` / `pendiente`) — **pendiente y nunca firmada por IA**.

Además, cada guion declara su **naturaleza de exigibilidad**:
- **`proteger correcto`:** Conducta ya sana en el SHA `d9a01537...` que no debe romperse (exigible de inmediato).
- **`caracterizar actual`:** Documenta cómo falla hoy el SHA `d9a01537...` antes de corregir (exigible como línea base).
- **`exigir nueva conducta`:** Corrección técnica o documental ya autorizada (p. ej. `CHG-01` / `DEC-QA-03` aceptada, o defectos técnicos sin alternativa comercial como `H-VEN-20`, `H-CAJ-20`, `H-AUT-20`, `H-REP-01` tras resolución).
- **`condicionado a DEC-*`:** Su resultado objetivo solo es exigible **cuando el responsable humano resuelva la decisión `DEC-*` indicada** (antes de esa resolución se ejecuta únicamente la rama de caracterización actual).

---

## 2. Bloque 1 — Recorridos E2E de los cinco roles (`E2E-ROL-01` a `E2E-ROL-05`)

> **Regla común a los 5 recorridos (`guion-aceptacion-minimarket.md`, §1):** Iniciar en ventana privada / sesión limpia (sin cookies ni `localStorage`), confirmar en la barra lateral que el nombre y rol visibles coinciden con la cuenta iniciada, comprobar el resultado desde otra pantalla o cuenta autorizada, cerrar sesión con el botón `Cerrar Sesión` del menú lateral, y pulsar el botón **Atrás** del navegador verificando que no expone pantallas ni datos protegidos (redirige a `/login`).

---

### <a id="e2e-rol-01"></a>E2E-ROL-01 · SuperAdmin — Alta, acceso, desactivación y revocación de sesión

- **Clasificación:** `caracterizar actual` + `exigir nueva conducta` (`CHG-01` / `DEC-QA-03` aceptada) + `condicionado a DEC-AUT-01` (revocación inmediata de JWT tras logout/reactivación)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `SuperAdmin` (`CTA-SA`) + cuenta sintética nueva `CTA-TEMP` (`uat.temporal@minimarket.test`, rol `Vendedor`)
- **Objetivo desde el puesto:** Comprobar el pedido del empresario: *«Necesito dar acceso a una persona nueva y retirárselo cuando deje de trabajar»*, dejando intactas las demás cuentas de la demo.
- **Estado inicial:** BD desechable con las 6 cuentas base activas (`CTA-SA..CTA-GER`). No existe `uat.temporal@minimarket.test`.
- **Datos sintéticos:** Nombre `UAT Cajero Temporal`, Correo `uat.temporal@minimarket.test`, Clave `Temp2026*`, Rol `Vendedor`.
- **Acciones en lenguaje del usuario:**
  1. En sesión limpia, abrir `/login`, iniciar sesión con `CTA-SA` y verificar identidad visible `UAT SuperAdmin` / `SuperAdmin` en el menú lateral (`MainLayout`).
  2. Abrir `Usuarios` (`/usuarios`), pulsar `Nuevo Usuario`, ingresar los datos de `CTA-TEMP` y pulsar `Guardar`.
  3. En una segunda ventana privada, iniciar sesión con `CTA-TEMP` y verificar acceso a `Ventas` y `Mi Caja` (y ausencia de `Usuarios` y `Reportes`). Mantener abierta la pestaña.
  4. De vuelta en `CTA-SA` (`/usuarios`), pulsar el botón de desactivar sobre `CTA-TEMP` y confirmar en el diálogo (`ConfirmDialog`). Recargar `/usuarios` (`F5`).
  5. En la ventana de `CTA-TEMP`, esperar hasta 12 s (heartbeat `/auth/me`) o realizar una acción en `Mi Caja` y observar el bloqueo.
  6. Comprobar también en `Logs de Acceso` (`/logs-acceso`) desde `CTA-SA` el registro `Login` y `Logout` de `CTA-TEMP`.
  7. Verificar adicionalmente que en `/usuarios` NO desaparece el rol `SuperAdmin` ni se permite autodegradarse si edita su propia cuenta (`H-USU-21`).
  8. En `CTA-SA`, pulsar `Cerrar Sesión` (si abrió turno, verificar aviso de turno abierto `H-AUT-23`), luego pulsar el botón **Atrás** del navegador.
- **Resultado visible:**
  - *Positivo:* Al crear `CTA-TEMP` aparece en tabla con rol `Vendedor` y estado `Activo`. Al desactivar, en la versión corregida (`CHG-01`) aparece **`Usuario desactivado correctamente`** (nunca `desactivardo` `H-QA-03`), el estado cambia a `Inactivo` y persiste tras `F5`. En `CTA-TEMP` aparece expulsión a `/login` con aviso de cuenta desactivada. Tras `Cerrar Sesión` + **Atrás**, el navegador vuelve a `/login` sin mostrar la tabla de usuarios.
  - *Negativo:* Si falla el servidor o se cancela el diálogo, **NO** debe mostrarse ningún aviso de éxito y `CTA-TEMP` debe seguir `Activo`. Las cuentas `CTA-ADM`, `CTA-ALM`, `CTA-VEN1`, `CTA-VEN2`, `CTA-GER` permanecen activas.
- **Efecto en registros relacionados:** `Usuario(CTA-TEMP).activo = false`, `sesion_activa = false` (y `session_version` incrementado al resolverse `DEC-AUT-01`); `LogAcceso` registra `Login` y `Logout` (`Sesión cerrada: usuario desactivado`).
- **Evidencia que guardar:** Capturas de alta, toast de desactivación, tabla tras `F5`, expulsión en ventana `CTA-TEMP`, fila en `Logs de Acceso` y pantalla `/login` tras botón Atrás; ID numérico de `CTA-TEMP`.
- **Vínculos:** `CA-USU-02`, `CA-USU-03`, `CA-AUT-01`, `CA-AUT-02` · `H-QA-03`, `H-AUT-01`, `H-AUT-23`, `H-USU-01`, `H-USU-21` · `DEC-QA-03` (`aceptada`), `DEC-AUT-01` (`pendiente`) · `PI-AUT-01`, `PI-AUT-02`.
- **Recuperación del empleado:** Si la clave inicial no cumple la regla (7+ caracteres, mayúscula, minúscula, dígito), el SuperAdmin corrige solo el campo contraseña sin perder nombre ni correo; si desactivó por error, puede reactivar la cuenta desde la misma fila (verificando `Usuario reactivado correctamente`).

---

### <a id="e2e-rol-02"></a>E2E-ROL-02 · Administrador — Revisión de usuarios (ver vs operar) y cierre de caja

- **Clasificación:** `proteger correcto` (separación ver vs operar en Usuarios) + `exigir nueva conducta` (`H-CAJ-05`, `H-LOG-20`)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Administrador` (`CTA-ADM`) verificando turno cerrado por `Vendedor` (`CTA-VEN1`)
- **Objetivo desde el puesto:** Comprobar *«Quiero revisar quién trabaja en la tienda y cómo cerró la caja»*, validando que la gestión de usuarios exclusiva de `SuperAdmin` está bloqueada tanto en UI como en API.
- **Estado inicial:** Existe al menos un turno `Cerrado` de `CTA-VEN1` (p. ej. el producido en `E2E-COM-01` o `E2E-ROL-04`) con diferencia `S/ 0.00`.
- **Datos sintéticos:** Cuenta `CTA-ADM`; intento de alta no autorizada vía API `POST /api/usuarios` con `{ nombre: "Intento Admin", email: "int@minimarket.test", rol: "Vendedor" }`.
- **Acciones en lenguaje del usuario:**
  1. En sesión limpia, iniciar sesión con `CTA-ADM` y confirmar identidad visible `UAT Administrador` / `Administrador`.
  2. Abrir `Usuarios` (`/usuarios`): verificar presencia del aviso `Modo solo lectura — la gestión de usuarios es exclusiva del SuperAdmin`, ausencia de botones `Nuevo Usuario`, `Editar`, `Desactivar` y `Forzar cierre`.
  3. Con el token de `CTA-ADM` (en prueba técnica complementaria `PI-AUT-01` o DevTools/Playwright request), enviar `POST /api/usuarios` y `PATCH /api/usuarios/:id/desactivar`.
  4. Abrir `Historial Caja` (`/caja/historial`), filtrar por fecha del ensayo, localizar el turno de `CTA-VEN1` y expandir su detalle de movimientos.
  5. Verificar apertura, ventas efectivo, ventas Yape, esperado, contado y diferencia; si corresponde aprobar el cierre, pulsar `Aprobar` y recargar `F5`.
  6. Abrir `Logs de Acceso` (`/logs-acceso`), consultar accesos recientes, cambiar filtro `Tipo` estando en página 2 si hay >25 eventos (`H-LOG-20`).
  7. Pulsar `Cerrar Sesión` y luego botón **Atrás** del navegador.
- **Resultado visible:**
  - *Positivo:* `/usuarios` muestra listado completo sin controles de escritura; API responde **`403`** sin crear ni modificar usuarios. `/caja/historial` muestra el turno de `CTA-VEN1` con totales conciliados y movimientos legibles; al aprobar, el estado de aprobación persiste tras `F5`. Al pulsar **Atrás** tras logout, vuelve a `/login`.
  - *Negativo:* En `/usuarios` no aparece ningún botón de mutación; ante fallo simulado de `Aprobar` o expandir detalle en `Historial Caja`, **NO** debe silenciarse el error (`H-CAJ-05`); cambiar filtro en Logs no debe dejar tabla vacía falsa por página >1 (`H-LOG-20`).
- **Efecto en registros relacionados:** Cero mutaciones en `Usuario` tras el 403; en `Turno` se actualiza `aprobado_por = CTA-ADM.id` solo si se confirmó `Aprobar`; `LogAcceso` registra `Login` y `Logout` de `CTA-ADM`.
- **Evidencia que guardar:** Captura de `/usuarios` en modo solo lectura, traza HTTP `403` saneada (sin token), captura de detalle de `Historial Caja` con ID de turno de `CTA-VEN1`, conciliación de montos y pantalla `/login` tras botón Atrás.
- **Vínculos:** `CA-USU-01`, `CA-CAJ-05`, `CA-LOG-01` · `H-CAJ-05`, `H-LOG-20` · `DEC-USU-01` (`pendiente`) · `PI-AUT-01`, `PI-CAJ-01`.
- **Recuperación del empleado:** Si un filtro en `Historial Caja` o `Logs de Acceso` no devuelve filas, puede pulsar `Limpiar` para restaurar la vista; si falla `Aprobar` en red, recibe error visible y puede reintentar sin duplicar registros.

---

### <a id="e2e-rol-03"></a>E2E-ROL-03 · Almacenero — Alta de producto, entrada con lote vigente y verificación tras venta

- **Clasificación:** `proteger correcto` (flujo base) + `exigir nueva conducta` (`H-INV-03`, `H-INV-21`, `H-DAS-23`) + `condicionado a DEC-INV-01` / `DEC-DAS-01`
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Almacenero` (`CTA-ALM`), enlazado con venta posterior de `CTA-VEN1` (`E2E-COM-01`)
- **Objetivo desde el puesto:** Comprobar *«Recibí mercadería. ¿Cuántas unidades están disponibles para vender?»*, verificando creación/identificación de producto, ingreso con lote vigente, lectura de stock vendible y actualización del saldo tras la venta.
- **Estado inicial:** Categoría `Abarrotes UAT` y proveedor activo `Proveedor UAT S.A.C.` creados; producto `PROD-UAT-01` aún sin entradas previas.
- **Datos sintéticos:** `PROD-UAT-01` (`Galleta Ensayo UAT`, `S/ 3.50`, `maneja_vencimiento = true`), entrada de `10` unidades con fecha de vencimiento `hoy Perú + 60 días`.
- **Acciones en lenguaje del usuario:**
  1. En sesión limpia, iniciar sesión con `CTA-ALM`, confirmar identidad `UAT Almacenero` / `Almacenero` y verificar que el menú solo muestra `Productos`, `Categorías`, `Proveedores`, `Inventario` y `Solicitudes`.
  2. En `Productos` (`/productos`), crear `PROD-UAT-01` (o identificarlo si ya existe) verificando precio `S/ 3.50` y stock inicial `0`.
  3. Abrir `Inventario` (`/inventario`) → pestaña `Entradas`, seleccionar `PROD-UAT-01`, cantidad `10`, fecha de vencimiento `hoy + 60 días`, y pulsar `Registrar Entrada`. Anotar `LOTE-ID`.
  4. Volver a `Productos` (`/productos`), abrir `Ver lotes` de `PROD-UAT-01` y comprobar `Stock: 10`, `Vendible: 10` y estado `Vigente` del lote.
  5. Comprobar el enlace `Inicio` del breadcrumb en `/inventario` (`H-DAS-23`): en versión corregida (`DEC-DAS-01`) lleva a `/productos` sin rebotar por `/dashboard`.
  6. Cerrar sesión y pulsar **Atrás** (debe volver a `/login`).
  7. *(Segunda entrada tras `E2E-COM-01` Paso 2):* Iniciar sesión nuevamente con `CTA-ALM`, abrir `Productos` y `Ver lotes` de `PROD-UAT-01`, verificar saldo `8` unidades y `cantidad_restante = 8` en `LOTE-ID`, cerrar sesión y probar botón **Atrás**.
- **Resultado visible:**
  - *Positivo:* `Entrada registrada` visible; `Productos` y `Ver lotes` muestran `10` antes de la venta y `8` después de la venta de 2 unidades (incluso tras `F5`).
  - *Negativo:* `CTA-ALM` no ve `Dashboard`, `Reportes`, `Usuarios`, `Ventas` ni `Mi Caja`; intentar registrar una **segunda** entrada directa del mismo producto con `CTA-ALM` devuelve rechazo `403` comprensible sin crear lote ni duplicar stock (`RN-INV-01`, regla vigente hasta `DEC-INV-20`).
- **Efecto en registros relacionados:** 1 registro en `EntradaMercaderia` (`cantidad = 10`, `cantidad_restante = 10` → luego `8`); `Producto.stock = 10` → luego `8`; `LogAcceso` registra accesos de `CTA-ALM`.
- **Evidencia que guardar:** IDs `PROD-ID` y `LOTE-ID`, capturas de creación, entrada de 10 uds, `Ver lotes` antes (`10`) y después (`8`) de la venta, y `/login` tras botón Atrás.
- **Vínculos:** `CA-PRO-01`, `CA-PRO-02`, `CA-INV-01`, `CA-INV-04` · `H-INV-01`, `H-INV-03`, `H-INV-04`, `H-INV-21`, `H-DAS-23` · `DEC-INV-01`, `DEC-INV-20`, `DEC-DAS-01` (pendientes) · `PI-INV-01`.
- **Recuperación del empleado:** Si ingresa fecha vencida o cantidad `0`, el formulario señala el campo y conserva el producto seleccionado para corregir sin reiniciar; si falla solo el refresco GET tras guardar (`H-INV-03`), en versión corregida avisa que ya se guardó y pide recargar sin inducir duplicado.

---

### <a id="e2e-rol-04"></a>E2E-ROL-04 · Vendedor — Apertura, cobro, vuelto, comprobante, rechazo sin efecto y arqueo

- **Clasificación:** `proteger correcto` (cálculos, aislamiento de historial) + `condicionado a DEC-CAJ-01` (monto de apertura S/ 100 vs S/ 500) + `condicionado a DEC-DOC-01` (rótulo del comprobante)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Vendedor` (`CTA-VEN1`)
- **Objetivo desde el puesto:** Comprobar *«Atiende a este cliente, cobra, dale su vuelto y cierra tu turno»*, incluyendo un rechazo que no altere stock, caja ni correlativos.
- **Estado inicial:** `PROD-UAT-01` tiene `10` unidades vigentes a `S/ 3.50`; `CTA-VEN1` no tiene turno abierto; `CTA-VEN2` tiene 1 venta propia previa (para comprobar aislamiento de historial).
- **Datos sintéticos:** Apertura `S/ 100.00` (si `DEC-CAJ-01` aprobada; en SHA actual `S/ 500.00`), venta de `2` uds con efectivo recibido `S/ 10.00`, intento rechazado de `9` uds.
- **Acciones en lenguaje del usuario:**
  1. En sesión limpia, iniciar sesión con `CTA-VEN1`, comprobar identidad `UAT Vendedor Uno` / `Vendedor` y menú restringido (`Ventas`, `Historial Ventas`, `Mi Caja`).
  2. Abrir `Mi Caja` (`/caja`), pulsar `Abrir turno`, ingresar fondo inicial y confirmar. Verificar cabecera `Turno en curso`, cajero `UAT Vendedor Uno` y anotar `TURNO-ID`.
  3. Abrir `Ventas` (`/ventas`), agregar `2` uds de `PROD-UAT-01` (total `S/ 7.00`), elegir `Boleta Simple` y `Efectivo`, ingresar `10.00`, comprobar vuelto `S/ 3.00` y pulsar `Realizar Venta`.
  4. Verificar modal de comprobante y descarga PDF; anotar `VENTA-ID` y `SERIE-NUM`.
  5. Intentar agregar/vender `9` uds de `PROD-UAT-01` (solo quedan `8`): comprobar rechazo claro sin mutar saldos.
  6. Abrir `Historial Ventas` (`/ventas/historial`), confirmar que aparece `VENTA-ID` (y **NO** aparecen las ventas de `CTA-VEN2`), abrir el detalle y recargar `F5`.
  7. Volver a `Mi Caja` (`/caja`), comprobar efectivo acumulado `S/ 7.00`, pulsar `Cerrar turno`, contar el efectivo exacto (`S/ 107.00` o `S/ 507.00`) y `Yape contado: 0.00`, confirmar cierre y verificar `Diferencia: S/ 0.00`.
  8. Pulsar `Cerrar Sesión` y luego botón **Atrás** del navegador.
- **Resultado visible:**
  - *Positivo:* Turno identificado con el cajero; venta de `S/ 7.00` con vuelto `S/ 3.00`; comprobante y fila en historial coinciden en serie/número, fecha, artículo, cantidad (`2`), precio (`3.50`) y total (`7.00`) tras `F5`; rechazo de `9` uds explica falta de stock; cierre muestra diferencia `S/ 0.00` contando apertura una sola vez.
  - *Negativo:* El intento de `9` uds **NO** genera toast de éxito, **NO** crea segunda venta, **NO** avanza correlativo y **NO** altera caja ni stock. `CTA-VEN1` no ve ventas de `CTA-VEN2` ni botones de anulación.
- **Efecto en registros relacionados:** 1 `Turno` (`Cerrado`), 1 `Venta` (`Completada`), 1 `DetalleVenta`, 1 `ConsumoLote` (`2` uds), 1 `MovimientoCaja` (`Venta`, `Efectivo`, `7.00`), `Producto.stock = 8`.
- **Evidencia que guardar:** Capturas de apertura, carrito con vuelto `S/ 3.00`, comprobante PDF, rechazo de `9` uds, historial tras `F5`, resumen de cierre con diferencia `0.00` y `/login` tras Atrás; IDs correlacionados.
- **Vínculos:** `CA-CAJ-01`, `CA-CAJ-02`, `CA-CAJ-04`, `CA-VEN-01`, `CA-VEN-02`, `CA-VEN-05`, `CA-VEN-06` · `H-CAJ-01`, `H-VEN-01`, `H-VEN-03`, `H-MSG-20` · `DEC-CAJ-01`, `DEC-DOC-01` (pendientes) · `PI-VEN-01`, `PI-CAJ-02`.
- **Recuperación del empleado:** Tras el rechazo de `9` uds, el vendedor puede reducir la cantidad a `<= 8` o vaciar el carrito sin recargar la página ni perder su turno abierto.

---

### <a id="e2e-rol-05"></a>E2E-ROL-05 · Gerente — Ventas, reportes, conciliación y matriz «ver vs operar»

- **Clasificación:** `proteger correcto` (lectura de reportes/historial) + `caracterizar actual` / `condicionado a DEC-DAS-01` (`H-DAS-01`, `H-USU-22`) + `condicionado a DEC-REP-02`
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Gerente` (`CTA-GER`)
- **Objetivo desde el puesto:** Comprobar *«Muéstrame cuánto vendimos y cómo sé que el dinero y el inventario cuadran»*, verificando además la frontera **ver vs operar** en todas las pantallas accesibles al rol.
- **Estado inicial:** Recorrido `E2E-COM-01` completado (`1` venta de `S/ 7.00` efectivo, `1` turno cerrado `S/ 107.00` o `S/ 507.00`, stock `8`).
- **Datos sintéticos:** Rango de fechas del día de la prueba (hora Perú); intento directo API `POST /api/ventas` con token de `CTA-GER`.
- **Acciones en lenguaje del usuario:**
  1. En sesión limpia, iniciar sesión con `CTA-GER` y comprobar identidad `UAT Gerente` / `Gerente` y menú (`Dashboard`, `Ventas`, `Historial Ventas`, `Historial Caja`, `Solicitudes`, `Reportes`).
  2. En `Dashboard` (`/dashboard`), revisar KPIs de ventas/ingresos/stock (comprobando si los conteos enteros ya se ven sin `.00`, `H-DAS-20`), abrir los modales y probar el enlace de `Stock crítico` (`H-DAS-01`).
  3. Abrir `Reportes` (`/reportes`), filtrar por el día del ensayo, verificar `Total de Ventas`, `Ingresos Totales`, `Ventas por Método de Pago` y exportar PDF (`Exportar PDF`).
  4. Abrir `Historial Ventas` (`/ventas/historial`) e `Historial Caja` (`/caja/historial`) con el mismo día y conciliar a mano: monto total, cantidad de ventas, método de pago y efectivo del turno de `CTA-VEN1`.
  5. Comprobar **ver vs operar**: abrir `Ventas` (`/ventas`), confirmar panel `Modo consulta` sin botón `Realizar Venta` (registrando si muestra carrito vacío `H-USU-22`), intentar `POST /api/ventas` por API (`403`), intentar navegar a `/usuarios` y `/configuracion` (redirección a `/dashboard`), y comprobar acceso a `/clientes` (`H-CLI-01`: correo oculto en tabla y verificado también en JSON tras corrección).
  6. Pulsar `Cerrar Sesión` y luego botón **Atrás** del navegador.
- **Resultado visible:**
  - *Positivo:* `Dashboard`, `Reportes`, `PDF exportado`, `Historial Ventas` e `Historial Caja` muestran exactamente el mismo monto de ventas (`S/ 7.00`, `1` venta, `Efectivo S/ 7.00`). En `/ventas` solo se permite consulta; API devuelve `403` en `POST /api/ventas` y `403` en `/api/usuarios`. Tras logout + **Atrás**, vuelve a `/login`.
  - *Negativo:* En SHA actual (`d9a01537`), pulsar `"Ver todos en Productos"` desde Dashboard rebota silenciosamente a `/dashboard` (`H-DAS-01`) — en versión corregida (`DEC-DAS-01`) el enlace o se oculta o abre `/productos` en modo solo lectura sin rebote silencioso.
- **Efecto en registros relacionados:** Cero escrituras en BD durante todo el recorrido (solo `LogAcceso` `Login`/`Logout` de `CTA-GER`).
- **Evidencia que guardar:** Capturas comparativas de Dashboard, Reportes, PDF exportado, Historial Ventas e Historial Caja mostrando la misma cifra (`S/ 7.00`), traza `403` saneada de `POST /api/ventas`, y pantalla `/login` tras Atrás.
- **Vínculos:** `CA-DAS-01`, `CA-REP-01`, `CA-REP-03`, `CA-VEN-06`, `CA-CAJ-05` · `H-DAS-01`, `H-DAS-20`, `H-USU-22`, `H-CLI-01`, `H-REP-03`, `H-VEN-21` · `DEC-DAS-01`, `DEC-REP-02`, `DEC-CLI-01` (pendientes) · `PI-AUT-01`, `PI-REP-02`.
- **Recuperación del empleado:** Si ingresa un rango de fechas invertido en `Reportes` o `Dashboard`, el mensaje señala el error y permite ajustar fechas sin perder los indicadores previos.

---

## 3. Bloque 2 — Recorrido comercial enlazado (`E2E-COM-01`, cuadrable a mano)

### <a id="e2e-com-01"></a>E2E-COM-01 · Una venta de S/ 3,50 × 2 unidades conciliada entre Almacén, Caja, Ventas y Reportes

- **Clasificación:** `caracterizar actual` (variante A con piso `S/ 500` por `H-CAJ-01`) + `condicionado a DEC-CAJ-01` (variante B objetivo con apertura `S/ 100` del guion del empresario) + `proteger correcto` (cálculos y saldos)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Almacenero` (`CTA-ALM`) → `Vendedor` (`CTA-VEN1`) → `Administrador` (`CTA-ADM`) / `Gerente` (`CTA-GER`)
- **Objetivo desde el puesto:** Demostrar de punta a punta el apartado 2 de `guion-aceptacion-minimarket.md`: con un único producto sintético a **S/ 3,50** e IDs compartidos (`PROD-ID`, `LOTE-ID`, `TURNO-ID`, `VENTA-ID`, `SERIE-NUM`), el empresario cuadra a mano stock (`10 → 8`), efectivo (`+S/ 7,00`, vuelto `S/ 3,00`), comprobante, arqueo (`diferencia S/ 0,00`) y reportes.
- **Estado inicial:** Tienda de ensayo limpia para el período del día (o turno aislado por fecha/cajero). `PROD-UAT-01` configurado a **`S/ 3.50`**, `stock = 0`, sin entradas previas. `CTA-VEN1` sin turno abierto.
- **Datos sintéticos:** `PROD-UAT-01` (`Galleta Ensayo UAT`, `S/ 3.50`), ingreso `10` uds vencimiento `hoy + 60 días`, apertura `S/ 100.00` *(objetivo `DEC-CAJ-01`)* / `S/ 500.00` *(actual `H-CAJ-01`)*, venta `2` uds, efectivo recibido `S/ 10.00`, intento rechazado `9` uds.
- **Acciones paso a paso en lenguaje del usuario:**
  - **Paso 1 (Almacén + Apertura de turno):**
    1. Con `CTA-ALM`, verificar precio `S/ 3.50` en `Productos`, ir a `Inventario → Entradas`, ingresar `10` uds vigentes de `PROD-UAT-01`, anotar `PROD-ID` y `LOTE-ID` y confirmar `stock = 10` (`stock_vigente = 10`). Cerrar sesión.
    2. Con `CTA-VEN1`, ir a `Mi Caja → Abrir turno`:
       - *Variante actual (`H-CAJ-01`, antes de resolver `DEC-CAJ-01`):* intentar abrir con `100.00` y documentar el rechazo por mínimo rígido `S/ 500.00`; luego abrir con **`500.00`** para completar la demostración (`apertura = 500.00`, cierre esperado `507.00`).
       - *Variante objetivo (`DEC-CAJ-01` aprobada a `<= S/ 100`):* abrir directamente con **`100.00`** (`apertura = 100.00`, cierre esperado `107.00`).
       - Anotar `TURNO-ID` y confirmar `Ventas del turno: S/ 0.00`.
  - **Paso 2 (Venta en efectivo y vuelto):**
    3. Con `CTA-VEN1`, abrir `Ventas` (`/ventas`), añadir `2` uds de `PROD-UAT-01`, comprobar `Subtotal: S/ 7.00` y `Total: S/ 7.00`, seleccionar `Boleta Simple` y `Efectivo`, escribir `10.00`, verificar `Vuelto: S/ 3.00`, pulsar `Realizar Venta`. Anotar `VENTA-ID` y `SERIE-NUM`.
  - **Paso 3 (Comprobante, historial, recarga y verificación en Almacén):**
    4. En el modal de comprobante y en el PDF descargado, verificar `SERIE-NUM`, fecha Perú, `Galleta Ensayo UAT`, `2`, `3.50`, `7.00` y vuelto `3.00`.
    5. Abrir `Historial Ventas`, localizar `VENTA-ID`, recargar la página (`F5`) y confirmar que sigue visible con exactamente los mismos valores.
    6. En otra ventana con `CTA-ALM`, abrir `Productos` y `Ver lotes` de `PROD-UAT-01` y confirmar `stock = 8` (`cantidad_restante = 8` en `LOTE-ID`).
  - **Paso 4 (Rechazo por exceso de stock sin efectos contables):**
    7. Con `CTA-VEN1` en `Ventas`, intentar vender `9` uds de `PROD-UAT-01`. Verificar mensaje de rechazo por disponibilidad.
    8. Comprobar que siguen existiendo `8` uds en `Productos`/`LOTE-ID`, `1` sola venta en `Historial Ventas`, mismo correlativo `SERIE-NUM` sin saltos y `Efectivo acumulado: S/ 7.00` en `Mi Caja`.
  - **Paso 5 (Arqueo, cierre y conciliación gerencial):**
    9. Con `CTA-VEN1` en `Mi Caja`, pulsar `Cerrar turno`, ingresar `Efectivo contado` = **`107.00`** *(variante objetivo)* o **`507.00`** *(variante actual)*, `Yape contado` = `0.00`, y confirmar cierre. Verificar `Diferencia: S/ 0.00`. Cerrar sesión.
    10. Con `CTA-ADM` o `CTA-GER`, abrir `Historial Caja` y verificar en `TURNO-ID` que la apertura se cuenta **una sola vez**, ingresos por ventas = `S/ 7.00`, efectivo esperado = declarado (`S/ 107.00` o `S/ 507.00`) y diferencia `S/ 0.00`.
    11. Con `CTA-GER`, abrir `Reportes` (`/reportes`) para el mismo día y conciliar `Total de Ventas = 1`, `Ingresos Totales = S/ 7.00`, `Efectivo = S/ 7.00` y `Productos Top: Galleta Ensayo UAT (2 uds / S/ 7.00)`.
- **Resultado visible:**
  - *Positivo:* Todos los cálculos cuadran al céntimo (`2 × 3.50 = 7.00`, `10.00 − 7.00 = 3.00`, `10 − 2 = 8`, `apertura + 7.00`, `diferencia = 0.00`), los 5 IDs coinciden entre cuentas y persisten tras `F5`.
  - *Negativo:* El Paso 4 **NO** muestra éxito ni altera stock, caja ni correlativo; la apertura nunca se suma dos veces en el cierre.
- **Efecto en registros relacionados:** `EntradaMercaderia(LOTE-ID).cantidad_restante = 8`, `Producto(PROD-ID).stock = 8`, `Venta(VENTA-ID)` única (`Completada`), `DetalleVenta` (1 fila, `cantidad = 2`, `subtotal = 7.00`), `ConsumoLote` (1 fila, `cantidad = 2`), `MovimientoCaja` (1 fila `Venta`, `Efectivo`, `7.00`), `Turno(TURNO-ID)` `Cerrado` con `diferencia_efectivo = 0.00`, `Configuracion.correlativo_boleta` incrementado en exactamente `+1`.
- **Evidencia que guardar:** Ficha de conciliación antes/después con tabla de los 5 IDs (`PROD-ID`, `LOTE-ID`, `TURNO-ID`, `VENTA-ID`, `SERIE-NUM`), capturas de los 5 pasos, comprobante PDF y reporte PDF del día.
- **Vínculos:** `CA-INV-01`, `CA-CAJ-01`, `CA-CAJ-02`, `CA-CAJ-04`, `CA-CAJ-05`, `CA-VEN-01`, `CA-VEN-02`, `CA-VEN-05`, `CA-VEN-06`, `CA-REP-01` · `H-CAJ-01`, `H-VEN-03`, `H-VEN-21`, `H-MSG-20` · `DEC-CAJ-01` (`pendiente`), `DEC-DOC-01` (`pendiente`) · `PI-VEN-01`, `PU-CAJ-01`.
- **Recuperación del empleado:** En Paso 1 (variante actual) el rechazo con `S/ 100` indica el mínimo vigente y permite ajustar el importe en el mismo modal; en Paso 4 el rechazo de `9` uds indica disponibilidad (`8`) y permite corregir la cantidad o vaciar carrito.

---

## 4. Bloque 3 — Escenarios independientes de Caja y POS (`UAT-CAJ-01..02`, `UAT-VEN-01..05`)

---

### <a id="uat-caj-01"></a>UAT-CAJ-01 · Fallo temporal al consultar `/api/caja/activo` con turno abierto *(caso obligatorio del prompt 02)*

- **Clasificación:** `caracterizar actual` (`H-CAJ-02`, `H-CAJ-21`) + **`condicionado a DEC-CAJ-02`** (el nuevo mensaje y botón de reintento solo son exigibles al resolverse `DEC-CAJ-02`; la regla API de turno abierto se verifica independientemente en `PI-VEN-02`)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Vendedor` (`CTA-VEN1`)
- **Objetivo desde el puesto:** Comprobar que ante un corte breve de red o HTTP 503 al consultar el estado de caja cuando el vendedor **sí tiene un turno abierto**, la aplicación no miente diciendo *"no tienes un turno abierto"*, le permite reintentar sin perder su carrito ni duplicar ventas, y mantiene intacta la regla de servidor que impide vender sin turno.
- **Estado inicial:** `CTA-VEN1` tiene un turno `Abierto` en BD (`TURNO-ID`, apertura `S/ 500.00` o `S/ 100.00`). En Playwright/proxy de ensayo se intercepta `GET /api/caja/activo` para responder `503` (o abortar red) en el primer intento y `200` a partir del segundo intento.
- **Datos sintéticos:** `PROD-UAT-01` (`1` ud, `S/ 3.50`, efectivo `S/ 5.00`).
- **Acciones en lenguaje del usuario:**
  1. Con `CTA-VEN1` ya autenticado y `GET /api/caja/activo` fallando (`503`), abrir `Ventas` (`/ventas`).
  2. Observar el aviso mostrado y comprobar si permite armar el carrito agregando `1` ud de `PROD-UAT-01`.
  3. Repetir la observación abriendo `Mi Caja` (`/caja`) mientras `GET /api/caja/activo` sigue fallando (`503`).
  4. Restablecer la respuesta normal (`200`) de `GET /api/caja/activo`, pulsar el control de reintento (`Reintentar verificación` en versión objetivo) en `/ventas`, confirmar que el turno abierto aparece sin crear otro turno, y completar la venta de `1` ud (`S/ 3.50`, efectivo `S/ 5.00`).
  5. Verificar en `Historial Ventas` y `Mi Caja` que existe exactamente `1` venta y `1` solo turno abierto.
- **Resultado visible:**
  - *Caracterización actual (SHA `d9a01537`, defecto `H-CAJ-02`/`H-CAJ-21`):* En `/ventas` aparece falsamente `"No puedes realizar ventas porque no tienes un turno de caja abierto."` con botón `"Ir a Mi Caja"` y sin botón de reintento; en `/caja` aparecen a la vez `"No se pudo cargar el turno activo."` y `"No tienes un turno abierto"` + botón `"Abrir turno"`.
  - *Resultado objetivo (exigible **solo al resolverse `DEC-CAJ-02`**):*
    - *Positivo:* En `/ventas` se muestra aviso de error temporal de conexión con botón `"Reintentar verificación"`, el carrito se conserva y al restablecer la red el reintento recupera el turno abierto y permite cobrar una sola vez. En `/caja` se muestra solo el error con botón de reintento.
    - *Negativo:* **NO** debe aparecer *"no tienes un turno abierto"* ni el panel `"Abrir turno"` durante el error; **NO** debe permitir emitir `POST /api/ventas` mientras el estado sea `error_consulta`; **NO** debe duplicar la venta ni abrir un segundo turno.
- **Efecto en registros relacionados:** Durante el fallo `503`: cero escrituras en `Turno`, `Venta` y `MovimientoCaja`. Tras recuperación y cobro: `1` venta en el `TURNO-ID` preexistente, stock `-1`, `1` movimiento de caja. *(Regla independiente protegida por `PI-VEN-02`: `POST /api/ventas` sin turno real sigue respondiendo `400`.)*
- **Evidencia que guardar:** Capturas de `/ventas` y `/caja` durante el `503`, traza de red mostrando `503` seguido de `200`, captura de recuperación y conciliación confirmando 1 turno y 1 venta.
- **Vínculos:** `CA-CAJ-02`, `CA-VEN-02` · `H-CAJ-02`, `H-CAJ-21` · **`DEC-CAJ-02`** (`pendiente`) · `PI-VEN-02` (independiente).
- **Recuperación del empleado:** El cajero pulsa `"Reintentar verificación"` sin perder los productos escaneados ni abandonar `/ventas` hacia `/caja`.

---

### <a id="uat-caj-02"></a>UAT-CAJ-02 · Cierre forzado de turno olvidado, aprobación y fallos en Historial de Caja

- **Clasificación:** `exigir nueva conducta` (`H-CAJ-20`, `H-CAJ-05`) + `condicionado a DEC-CAJ-03` (segregación de auto-aprobación/auto-cierre)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Administrador` (`CTA-ADM`) o `Gerente` (`CTA-GER`) sobre un turno abierto de `CTA-VEN1`
- **Objetivo desde el puesto:** Comprobar que un supervisor puede cerrar forzosamente un turno olvidado (incluso sin ventas) en PostgreSQL real sin sufrir error HTTP 500 (`H-CAJ-20`), que la vista filtrada se actualiza y que los fallos de aprobación o detalle nunca quedan en silencio (`H-CAJ-05`).
- **Estado inicial:** `CTA-VEN1` tiene un turno `Abierto` de ayer sin movimientos (caso crítico para `LEFT OUTER JOIN FOR UPDATE`) y otro turno `Cerrado` pendiente de aprobación.
- **Datos sintéticos:** Motivo de cierre forzado `Cajero se retiró sin cerrar turno de prueba UAT`, Efectivo contado `500.00`, Yape contado `0.00`.
- **Acciones en lenguaje del usuario:**
  1. Con `CTA-GER`, abrir `Dashboard`, comprobar banner amarillo de turnos olvidados y pulsar `"Ir a Historial de Caja →"` (`/caja/historial?estado=Abierto`).
  2. Verificar que el filtro `Estado` carga en `Abierto` y muestra el turno de `CTA-VEN1`.
  3. Pulsar `Cerrar turno` (forzado), ingresar efectivo contado, Yape contado y motivo, y confirmar.
  4. Comprobar si el turno recién cerrado desaparece de la vista filtrada por `Abierto` (`H-CAJ-05`) y aparece al cambiar filtro a `Cerrado` (tras `F5`).
  5. En otro turno `Cerrado`, simular error `500` al pulsar `Aprobar` y al expandir el detalle, verificando mensaje de error visible; luego restablecer API y aprobar con éxito.
- **Resultado visible:**
  - *Positivo:* En versión corregida (`H-CAJ-20`), el cierre forzado responde `200`, guarda motivo y `cerrado_por = CTA-GER`, y el turno desaparece del filtro `Abierto`. En error simulado de `Aprobar` o detalle, se muestra banner/toast de error explícito (`H-CAJ-05`).
  - *Negativo:* En SHA actual (`d9a01537`), el cierre forzado falla con HTTP 500 en PostgreSQL (`ERROR 0A000`), y los errores en `Aprobar`/detalle fallan en silencio; en versión corregida **NO** debe quedar en silencio ni mostrar éxito ante `500`.
- **Efecto en registros relacionados:** `Turno.estado = 'Cerrado'`, `cerrado_forzado = true`, `motivo_cierre_forzado`, `cerrado_por` persistidos; al aprobar, `aprobado_por` actualizado.
- **Evidencia que guardar:** Captura del banner en Dashboard, petición/respuesta `PATCH /api/caja/:id/forzar-cierre` (`200`), vista filtrada `Abierto` y `Cerrado` tras `F5`, y captura del aviso de error al fallar `Aprobar`.
- **Vínculos:** `CA-CAJ-05`, `CA-DAS-01` · `H-CAJ-20`, `H-CAJ-05`, `H-CAJ-22` · `DEC-CAJ-03` (`pendiente`) · `PI-CAJ-01`.
- **Recuperación del empleado:** Si falta el motivo o falla la red al aprobar/cerrar, el modal o fila muestra el error sin borrar los datos ingresados y permite reintentar.

---

### <a id="uat-ven-01"></a>UAT-VEN-01 · Venta intentada sin turno abierto

- **Clasificación:** `proteger correcto` (regla API y bloqueo UI en ausencia real de turno)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Vendedor` (`CTA-VEN1`)
- **Objetivo desde el puesto:** Garantizar que ningún vendedor puede registrar una venta cuando realmente no tiene un turno abierto (HTTP 200 `{ turno: null }`), ni desde la pantalla ni invocando la API.
- **Estado inicial:** `CTA-VEN1` no tiene ningún turno `Abierto` en BD. `PROD-UAT-01` tiene stock `10`.
- **Datos sintéticos:** `1` ud de `PROD-UAT-01` (`S/ 3.50`).
- **Acciones en lenguaje del usuario:**
  1. Iniciar sesión con `CTA-VEN1` y abrir `Ventas` (`/ventas`).
  2. Comprobar el aviso de ausencia de turno y el enlace `"Ir a Mi Caja"`.
  3. Verificar que no se puede completar el cobro (`Realizar Venta` deshabilitado/bloqueado).
  4. Contrastar con la ejecución de `PI-VEN-02` (petición directa `POST /api/ventas` con token de `CTA-VEN1` sin turno).
- **Resultado visible:**
  - *Positivo:* Banner claro indicando que debe abrir un turno en `Mi Caja` y enlace operativo a `/caja`; API devuelve `400` (`No tienes un turno de caja abierto`).
  - *Negativo:* **NO** se genera venta, **NO** se descuenta stock, **NO** avanza correlativo de boleta y **NO** aparece comprobante.
- **Efecto en registros relacionados:** `Producto.stock` intacto (`10`), `Venta` count sin cambios, `Configuracion.correlativo_boleta` sin cambios.
- **Evidencia que guardar:** Captura del bloqueo en `/ventas`, respuesta `400` de `PI-VEN-02` y conteo antes/después de ventas y stock.
- **Vínculos:** `CA-VEN-02`, `RN-VEN-02` · `H-CAJ-02` · `PI-VEN-02` *(independiente de `DEC-CAJ-02`)*.
- **Recuperación del empleado:** Pulsa `"Ir a Mi Caja"`, abre su turno y regresa a `Ventas` para atender normalmente.

---

### <a id="uat-ven-02"></a>UAT-VEN-02 · Efectivo insuficiente, frontera IEEE-754 (`3 × S/ 1,10`), pegado con coma y vuelto sin sencillo

- **Clasificación:** `exigir nueva conducta` (`H-VEN-20`, `H-VEN-24`) + `proteger correcto` (rechazo efectivo insuficiente) + `condicionado a DEC-CAJ-03` (vuelto mayor a efectivo disponible)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Vendedor` (`CTA-VEN1`) con turno abierto
- **Objetivo desde el puesto:** Validar cuatro situaciones reales de mostrador con efectivo: pago corto (`6,99` vs `7,00`), pago exacto con decimales críticos (`3 × S/ 1,10 = S/ 3,30`), pegado con coma decimal desde otra hoja (`"6,99"`), y vuelto que supera el sencillo en caja.
- **Estado inicial:** Turno abierto de `CTA-VEN1` con `S/ 100.00` (o `S/ 500.00`); `PROD-UAT-01` (`S/ 3.50`, stock `10`) y `PROD-UAT-02` (`S/ 1.10`, stock `10`).
- **Datos sintéticos:** Caso A: `2 × 3.50 = 7.00`, recibido `6.99`. Caso B: pegar `"6,99"` desde portapapeles. Caso C: `3 × 1.10 = 3.30`, recibido exacto `3.30`. Caso D: `1 × 3.50`, recibido `1000.00` (vuelto `996.50 > disponible`).
- **Acciones en lenguaje del usuario:**
  1. **Caso A (insuficiente):** Añadir `2` uds de `PROD-UAT-01` (`S/ 7.00`), ingresar `6.99` en `Monto recibido`. Verificar aviso `Faltan S/ 0.01` y botón `Realizar Venta` deshabilitado.
  2. **Caso B (pegado con coma, `H-VEN-24`):** Limpiar el campo y pegar `"6,99"` desde el portapapeles. Verificar que en versión corregida representa `6.99` (nunca `699`!).
  3. **Caso C (frontera IEEE-754, `H-VEN-20`):** Vaciar carrito, añadir `3` uds de `PROD-UAT-02` (`S/ 1.10`, total `S/ 3.30`), escribir `3.30` en `Monto recibido`, verificar `Vuelto: S/ 0.00` y pulsar `Realizar Venta`.
  4. **Caso D (vuelto > efectivo en caja, `H-CAJ-03`):** Añadir `1` ud de `PROD-UAT-01`, ingresar `1000.00` en `Monto recibido`. Comprobar bloqueo por efectivo insuficiente y si el mensaje orienta a una acción que realmente exista en la UI (`DEC-CAJ-03`).
- **Resultado visible:**
  - *Positivo:* Caso A muestra `Faltan 0.01` y no permite cobrar; Caso B interpreta `6.99` sin multiplicarlo ×100; Caso C acepta el pago exacto `3.30` con `Vuelto: 0.00` y completa la venta (eliminando el bug actual `"Faltan S/. 0.00"`); Caso D informa el efectivo disponible exacto.
  - *Negativo:* En Casos A y D **NO** se registra venta ni se altera stock/caja; en Caso C **NO** debe aparecer `"Faltan S/. 0.00"` ni HTTP `400`.
- **Efecto en registros relacionados:** Solo Caso C crea `1` venta (`monto_total = 3.30`, `vuelto = 0.00`), descuenta `3` uds de `PROD-UAT-02` y suma `3.30` en `MovimientoCaja`.
- **Evidencia que guardar:** Capturas de los 4 casos (antes/después de pegar `"6,99"`, cobro exacto de `3.30`, rechazo de vuelto) y conciliación del turno.
- **Vínculos:** `CA-VEN-02`, `CA-CAJ-03` · `H-VEN-20`, `H-VEN-24`, `H-CAJ-03`, `H-MSG-20` · `DEC-CAJ-03` (`pendiente`) · `PU-VEN-01`, `PU-VEN-02`, `PI-VEN-06`.
- **Recuperación del empleado:** Al corregir el monto recibido a `7.00` o `10.00`, el botón `Realizar Venta` se habilita al instante sin rearmar el carrito.

---

### <a id="uat-ven-03"></a>UAT-VEN-03 · Cobro por Yape / Plin (`001234`), edición posterior del carrito y conciliación

- **Clasificación:** `exigir nueva conducta` (`H-VEN-22`) + `condicionado a DEC-VEN-01` / `DEC-VEN-03` (alcance manual vs conciliación y unicidad de referencia)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Vendedor` (`CTA-VEN1`) + `Gerente` (`CTA-GER`)
- **Objetivo desde el puesto:** Verificar el flujo Yape/Plin/IziPay: preservación de ceros iniciales en referencia `001234`, invalidación obligatoria de confirmación si el carrito cambia tras confirmar (`H-VEN-22`), honestidad del mensaje (autodeclaración del cajero, `H-VEN-02`), y conciliación en cierre y reportes.
- **Estado inicial:** `CTA-VEN1` con turno abierto; `PROD-UAT-01` (`S/ 3.50`, stock `10`). Ninguna venta activa con referencia `001234`.
- **Datos sintéticos:** Referencia de autorización válida `001234` (6 dígitos con ceros iniciales); inválidas: `12345`, `1234567`, `12a456`.
- **Acciones en lenguaje del usuario:**
  1. En `Ventas` (`/ventas`), añadir `2` uds de `PROD-UAT-01` (`S/ 7.00`), seleccionar método `Yape`, avanzar al paso 2 de cobro IziPay.
  2. Probar `12345` y `12a456` → comprobar validación de 6 dígitos y botón deshabilitado.
  3. Escribir `001234` y pulsar el botón de confirmación.
  4. **Prueba crítica `H-VEN-22`:** Antes de pulsar `Realizar Venta`, aumentar la cantidad en el carrito de `2` a `3` uds (`S/ 10.50`). En versión corregida, la confirmación Yape debe **invalidarse automáticamente** exigiendo reconfirmar por `S/ 10.50`.
  5. Confirmar nuevamente con `001234` para el monto vigente (`S/ 10.50`) y pulsar `Realizar Venta`.
  6. Abrir `Historial Ventas` y el comprobante PDF: comprobar que la referencia se muestra exactamente como **`001234`** (no `1234`) y revisar el etiquetado honesto de verificación según `DEC-VEN-01`.
  7. Con `CTA-VEN1` en `Mi Caja` y `CTA-GER` en `Reportes`, comprobar que el monto suma en `Yape` (`S/ 10.50`) y **NO** en `Efectivo` (`S/ 0.00`).
- **Resultado visible:**
  - *Positivo:* `001234` se guarda y visualiza con sus dos ceros iniciales; editar el carrito reinicia la confirmación Yape; el mensaje aclara la verificación humana realizada por el cajero (`DEC-VEN-01`); `Efectivo` del turno permanece inalterado.
  - *Negativo:* En versión corregida **NO** puede mantenerse el check verde `"confirmado — S/ 10.50"` cuando se confirmó por `S/ 7.00` (`H-VEN-22`); **NO** se puede registrar una segunda venta activa con la misma referencia `001234`.
- **Efecto en registros relacionados:** `Venta.metodo_pago = 'Yape'`, `referencia_pago = '001234'`, `monto_yape = 10.50`, `MovimientoCaja(metodo = 'Yape', monto = 10.50)`, `Producto.stock` reducido en `3`.
- **Evidencia que guardar:** Capturas de validación de 6 dígitos, invalidación al cambiar carrito, historial mostrando `001234`, `Mi Caja` mostrando Yape vs Efectivo y cruce en `Reportes`.
- **Vínculos:** `CA-VEN-03` · `H-VEN-02`, `H-VEN-05`, `H-VEN-22` · `DEC-VEN-01`, `DEC-VEN-03` (pendientes) · `PI-VEN-05`, `PU-VEN-04`.
- **Recuperación del empleado:** Si el cliente cambia de opinión y paga en efectivo o modifica el carrito, el vendedor cambia el selector o vuelve a confirmar con el nuevo número sin perder el carrito.

---

### <a id="uat-ven-04"></a>UAT-VEN-04 · Anulación de venta (efectivo y Yape), destino de mercadería y re-emisión

- **Clasificación:** `proteger correcto` (transacción y elección reponer vs merma) + `exigir nueva conducta` (`H-CAJ-04`, `H-VEN-24`) + `condicionado a DEC-VEN-03` (devolución Yape y reutilización de `referencia_pago`)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Administrador` (`CTA-ADM`) o `Gerente` (`CTA-GER`) sobre ventas del turno actualmente abierto de `CTA-VEN1`
- **Objetivo desde el puesto:** Comprobar que anular una venta del turno abierto exige motivo, permite decidir por producto si vuelve a stock o se registra como pérdida (`BajaInventario`), revierte correctamente el saldo de caja y deja fuera la venta de los totales de Reportes.
- **Estado inicial:** Turno abierto de `CTA-VEN1` con: (a) Venta 1 en `Efectivo` por `2` uds de `PROD-UAT-01` (`S/ 7.00`, stock quedó en `8`), y (b) Venta 2 en `Yape` (`001234`) por `1` ud (`S/ 3.50`, stock quedó en `7`).
- **Datos sintéticos:** Motivo 1 `Cliente desistió antes de salir del local (reponer stock)`; Motivo 2 `Envase roto al entregar — pérdida por daño` (con un motivo adicional de >240 caracteres para probar límite `VARCHAR(255)` `H-VEN-24`).
- **Acciones en lenguaje del usuario:**
  1. Con `CTA-ADM`, abrir `Historial Ventas` (`/ventas/historial`), seleccionar Venta 1 y pulsar `Anular`.
  2. Probar confirmar sin motivo → comprobar bloqueo; luego ingresar Motivo 1, elegir **Reponer stock** y confirmar.
  3. Verificar en `Productos`/`Ver lotes` que el stock subió `+2` al lote original; en `Mi Caja` de `CTA-VEN1` que aparece movimiento `Anulacion` `-S/ 7.00` (Efectivo); y en `Reportes` que Venta 1 ya no suma en ingresos.
  4. Anular Venta 2 (Yape) eligiendo **No reponer (registrar como pérdida / Dañado)** y revisando el método de devolución según `DEC-VEN-03`.
  5. Verificar en `Inventario → Bajas` y `Reportes → Mermas por Motivo` que existe `1` baja por `1` ud ligada a Venta 2 (sin duplicación multilote `H-REP-01`) y que `Producto.stock` no se re-incrementó.
  6. Intentar anular una venta perteneciente a un turno ya `Cerrado` → comprobar rechazo claro.
- **Resultado visible:**
  - *Positivo:* Estado cambia a `Anulada` con motivo y responsable tras `F5`; stock y caja reflejan exactamente la decisión elegida; Reportes excluye ambas ventas anuladas.
  - *Negativo:* **NO** se permite anular dos veces la misma venta ni anular ventas de un turno cerrado; un motivo largo **NO** debe provocar HTTP 500 (`H-VEN-24`).
- **Efecto en registros relacionados:** `Venta.estado = 'Anulada'`, `motivo_anulacion`, `anulado_por`; `ConsumoLote` revertido a `cantidad_restante` (Venta 1) o convertido a `tipo = 'Baja'` + `BajaInventario(venta_id)` (Venta 2); `MovimientoCaja(tipo = 'Anulacion')`.
- **Evidencia que guardar:** Capturas de ambos modales de anulación, antes/después de stock/lote, tabla de movimientos de caja, baja en `Inventario` y exclusión en `Reportes`.
- **Vínculos:** `CA-VEN-07`, `CA-REP-01`, `CA-REP-02` · `H-CAJ-04`, `H-VEN-22`, `H-VEN-24`, `H-REP-01` · `DEC-VEN-03` (`pendiente`) · `PI-VEN-05`, `PI-REP-01`.
- **Recuperación del empleado:** Si pulsa `Cancelar` en el modal de anulación, la venta sigue `Completada` sin cambios; si intenta anular con motivo vacío, corrige el texto en el mismo modal.

---

### <a id="uat-ven-05"></a>UAT-VEN-05 · Comprobante PDF, Boleta > S/ 700 con DNI y consulta DNI/RUC

- **Clasificación:** `caracterizar actual` (`H-VEN-03`, `H-VEN-04`, `H-VEN-23`) + `condicionado a DEC-DOC-01` / `DEC-MSG-01` (rotulación no tributaria del PDF y regla > S/ 700)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Vendedor` (`CTA-VEN1`) con dobles de consulta RENIEC/SUNAT activos
- **Objetivo desde el puesto:** Comprobar la emisión y reimpresión del comprobante PDF (honestidad legal del rótulo, fecha del QR en hora Perú tras las 19:00, inmutabilidad en reimpresión), la exigencia de DNI para Boleta > S/ 700 y el manejo de consultas DNI/RUC con dobles.
- **Estado inicial:** Turno abierto de `CTA-VEN1`. Doble RENIEC devuelve `PEREZ UAT MARIA` para DNI sintético `00000001`; doble SUNAT devuelve `EMPRESA CLIENTE UAT S.A.C.` (`ACTIVO / HABIDO`) para RUC `20000000002` y `BAJA DE OFICIO` para `20000000009`. Reloj/escenario de prueba incluye una venta emitida a las `20:30` hora Perú (`01:30 UTC` día siguiente).
- **Datos sintéticos:** Venta 1: `BoletaSimple` por `S/ 705.00` (ej. producto sintético `S/ 705.00`). Venta 2: `BoletaDNI` con DNI `00000001`. Venta 3: `Factura` con RUC `20000000002` y prueba negativa con `20000000009` y RUC sin verificar.
- **Acciones en lenguaje del usuario:**
  1. Intentar emitir `Boleta Simple` por `S/ 705.00`: verificar en versión objetivo (`H-VEN-23`) exigencia de DNI obligatorio (> S/ 700, R.S. 007-99/SUNAT).
  2. Cambiar a `Boleta con DNI`, consultar `00000001`, emitir y descargar PDF.
  3. En `Factura`, digitar 11 dígitos `20000000002` **sin** pulsar el botón buscar y pulsar `Realizar Venta`: verificar que el mensaje pide verificar el RUC (no el mensaje erróneo `"El RUC debe tener 11 dígitos"`, `H-VEN-23`).
  4. Consultar `20000000009` (`BAJA DE OFICIO`) → verificar rechazo; luego consultar `20000000002` (`ACTIVO / HABIDO`), emitir Factura y abrir el PDF.
  5. Inspeccionar el PDF generado a las `20:30` hora Perú: revisar encabezado/pie tributario (`DEC-DOC-01`/`DEC-MSG-01`), símbolo `S/` (`H-MSG-20`), y comparar la fecha impresa contra la fecha codificada dentro del QR (`H-VEN-04`).
  6. Modificar el nombre del producto o razón social de la empresa en Configuración y **reimprimir** el comprobante desde `Historial Ventas` para constatar si mantiene los datos originales (`H-VEN-04`).
- **Resultado visible:**
  - *Positivo (versión corregida tras `DEC-DOC-01`):* El PDF declara honestamente que es comprobante interno sin validez tributaria SUNAT (mientras no exista OSE/SEE); fecha del QR coincide con la fecha Perú impresa después de las 19:00; Boleta > S/ 700 pide DNI; RUC en baja es rechazado; la reimpresión conserva los datos históricos.
  - *Negativo:* **NO** debe imprimirse `"FACTURA ELECTRÓNICA"` ni `"Consérvela para efectos tributarios"` sin emisión XML/CDR real (`PROM-01`); **NO** debe generarse comprobante con `EMPRESA DE PRUEBA / 99999999999` (`H-CFG-01`).
- **Efecto en registros relacionados:** `Cliente` creado atómicamente solo al concretar Boleta con DNI (`00000001`), sin clientes huérfanos en consultas canceladas; `correlativo_boleta` y `correlativo_factura` independientes.
- **Evidencia que guardar:** Archivos PDF descargados (emisión y reimpresión), lectura decodificada del texto QR mostrando fecha Perú, capturas de rechazos (> S/ 700, RUC sin verificar, RUC en baja).
- **Vínculos:** `CA-VEN-04`, `CA-VEN-05`, `CA-CFG-01` · `H-VEN-03`, `H-VEN-04`, `H-VEN-23`, `H-CFG-01`, `H-MSG-20` · `DEC-DOC-01`, `DEC-MSG-01`, `DEC-CFG-01` (pendientes) · `PU-VEN-04`, `PI-VEN-06`.
- **Recuperación del empleado:** Si la consulta RENIEC/SUNAT cae o el RUC está en baja, el cajero puede cambiar a `Boleta Simple` (si <= S/ 700) o reintentar sin perder el carrito armado.

---

## 5. Bloque 4 — Ronda de QA minucioso (`UAT-QA-01` a `UAT-QA-13`)

> Cubre íntegramente los **3 hallazgos iniciales** (`H-QA-01`, `H-QA-02`, `H-QA-03`) y los **10 ensayos obligatorios** de la tabla *«Ronda de QA minucioso»* de `docs/Prompts/revision-qa-mensajes-y-excepciones.md`.

---

### <a id="uat-qa-01"></a>UAT-QA-01 · `H-QA-01` · Búsqueda por código de barras (4 escenarios de fuentes + borrador)

- **Clasificación:** `caracterizar actual` + `condicionado a DEC-QA-01` (texto de resultado incompleto y botón/disparador `MAP-PRO-21`)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Almacenero` (`CTA-ALM`)
- **Objetivo desde el puesto:** Verificar que en `Productos → Nuevo Producto` el empleado distingue cuándo un código realmente **no existe** en las 3 bases externas frente a cuándo **fallaron por red/timeout** o solo respondieron parcialmente, conservando siempre su borrador.
- **Estado inicial:** Doble de `barcodeService` configurable en 4 modos: (1) coincidencia, (2) las 3 fuentes responden `404` (ausencia confirmada), (3) las 3 fuentes fallan por timeout/`503`, (4) 1 fuente falla y 2 informan ausencia.
- **Datos sintéticos:** Códigos `7750000001111` (coincidencia), `7750000002222` (ausencia), `7750000003333` (todas caídas), `7750000004444` (fallo parcial), `12345` (inválido <6 dígitos). Borrador previo: Precio `4.50`, Stock mínimo `3`.
- **Acciones en lenguaje del usuario:**
  1. Abrir `Productos → Nuevo Producto`, llenar Precio `4.50` y Stock mínimo `3`.
  2. Digitar `12345` en Código de Barras y pulsar `Enter` (`MAP-PRO-21`): comprobar que informa el formato inválido (`6–14 dígitos`) y conserva el borrador.
  3. Probar cada uno de los 4 modos del doble (`coincidencia`, `ausencia confirmada`, `todas indisponibles`, `fallo parcial`) pulsando `Enter`.
  4. En el modo `todas indisponibles`, restablecer el doble a `coincidencia` y reintentar la consulta para confirmar que continúa sin reescribir el formulario.
- **Resultado visible:**
  - *Positivo (versión objetivo `DEC-QA-01`):* Coincidencia completa nombre/marca sin borrar precio ni mínimo; ausencia confirmada dice claramente que no figura en las fuentes consultadas; caída total y fallo parcial informan indisponibilidad temporal e invitan a **reintentar** o llenar manualmente, conservando el borrador.
  - *Negativo:* Ante caída total o fallo parcial **NO** debe afirmar *"No se encontró información para este código"* como si hubiera confirmado ausencia (`H-QA-01`); ante `12345` **NO** debe decir que falló el servicio externo.
- **Efecto en registros relacionados:** Ninguna escritura en BD hasta pulsar `Guardar`.
- **Evidencia que guardar:** Capturas de los 5 mensajes distintos (incluyendo borrador intacto) y respuesta JSON de `GET /api/productos/buscar-codigo/:codigo`.
- **Vínculos:** `CA-PRO-03`, `H-QA-01`, `MAP-PRO-21` · `DEC-QA-01` (`pendiente`) · `PU-PRO-01`.
- **Recuperación del empleado:** El almacenero puede reintentar tras caída temporal o completar nombre y marca a mano sin perder precio, categoría ni stock mínimo ya escritos.

---

### <a id="uat-qa-02"></a>UAT-QA-02 · `H-QA-02` · Clientes — Carga, vacío real, filtro, error inicial sin «0 clientes» y recuperación

- **Clasificación:** `caracterizar actual` + `condicionado a DEC-QA-02` / `DEC-CLI-01` (estado de error, concordancia y visibilidad en menú)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Administrador` (`CTA-ADM`) y `Gerente` (`CTA-GER`)
- **Objetivo desde el puesto:** Comprobar que en `Clientes` (`/clientes`) una caída de red inicial nunca hace creer al gerente que la tienda perdió toda su base de clientes (`"0 clientes registrados"` + `"No hay clientes registrados aún"`), y que existe recuperación limpia.
- **Estado inicial:** (a) Fase 1: BD sin clientes y `GET /api/clientes` forzado a `500`; (b) Fase 2: `GET /api/clientes` `200 []`; (c) Fase 3: `1` cliente sintético en BD (`UAT Cliente Uno`, DNI `00000001`).
- **Datos sintéticos:** Búsqueda sin coincidencia `ZZZZZZ`; edición de email `cliente1@minimarket.test` y borrado a vacío.
- **Acciones en lenguaje del usuario:**
  1. Con `CTA-GER`, abrir `/clientes` con `GET /api/clientes` devolviendo `500` (Fase 1). Observar cabecera, banner y tabla.
  2. Restablecer `GET /api/clientes` devolviendo `200 []` (Fase 2), pulsar `Reintentar` (versión objetivo) o recargar, y comprobar estado vacío real.
  3. Con `1` cliente en BD (Fase 3), cargar `/clientes`, revisar el texto del contador (`1 cliente registrado`, sin `"s"` sobrante), buscar `ZZZZZZ` (filtro sin coincidencias) y limpiar búsqueda.
  4. Con `CTA-ADM`, editar el email a un formato inválido (`correo-mal`), pulsar `Cancelar` y verificar que el error desaparece (`H-QA-02`); luego guardar email válido y recargar `F5`.
- **Resultado visible:**
  - *Positivo (objetivo `DEC-QA-02`):* Fase 1 muestra únicamente aviso de error de carga + botón `Reintentar`; Fase 2 muestra vacío real; Fase 3 muestra **`1 cliente registrado`** (singular correcto), y `ZZZZZZ` muestra `"Sin resultados para esa búsqueda"`. Tras recuperar de Fase 1, desaparece el banner de error y aparecen los datos.
  - *Negativo:* En fallo inicial (Fase 1) **NO** debe mostrar `"0 clientes registrados"` ni `"No hay clientes registrados aún"`. Para `CTA-GER`, el email no debe aparecer en tabla ni en la respuesta API tras corregir `H-CLI-01`.
- **Efecto en registros relacionados:** Solo la edición válida del email de `CTA-ADM` actualiza `Cliente.email`; cancelar no persiste cambios.
- **Evidencia que guardar:** Capturas de los 4 estados (carga, fallo inicial, vacío real, 1 registro + filtro vacío) y de la recuperación limpia tras `Reintentar`.
- **Vínculos:** `CA-CLI-01`, `CA-CLI-02` · `H-QA-02`, `H-CLI-01` · `DEC-QA-02`, `DEC-CLI-01` (pendientes).
- **Recuperación del empleado:** Pulsa `Reintentar` ante caída de red sin recargar todo el navegador; al cancelar edición de email se borra el aviso de error previo.

---

### <a id="uat-qa-03"></a>UAT-QA-03 · `H-QA-03` · Primer cambio elegible `CHG-01` — Confirmaciones «desactivado / reactivado» en 3 módulos

- **Clasificación:** **`exigir nueva conducta`** (**`DEC-QA-03` aceptada** — cambio demostrable `CHG-01`, exigible de inmediato sin decisión comercial pendiente)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `SuperAdmin` (`CTA-SA`) — cubre los 3 módulos en una misma sesión (o `CTA-ADM` en Productos/Proveedores + `CTA-SA` en Usuarios)
- **Objetivo desde el puesto:** Verificar el cierre integral de `H-QA-03` en las **6 combinaciones** (desactivar y reactivar × `Productos`, `Usuarios` y `Proveedores`), incluyendo persistencia tras recarga y prueba negativa ante rechazo del servidor.
- **Estado inicial:** 1 producto sintético activo (`PROD-UAT-CHG`), 1 usuario sintético activo distinto a `CTA-SA` (`CTA-TEMP`), y 1 proveedor sintético activo (`PRV-UAT-CHG`).
- **Datos sintéticos:** Entidades sintéticas `PROD-UAT-CHG`, `CTA-TEMP`, `PRV-UAT-CHG`.
- **Acciones en lenguaje del usuario:**
  1. En `Productos` (`/productos`): desactivar `PROD-UAT-CHG`, leer toast exacto, recargar `F5` y confirmar estado `Inactivo`; luego reactivar, leer toast exacto, recargar `F5` y confirmar `Activo`.
  2. En `Usuarios` (`/usuarios`): repetir desactivar → leer toast → `F5` → reactivar → leer toast → `F5` sobre `CTA-TEMP`.
  3. En `Proveedores` (`/proveedores`): repetir desactivar → leer toast → `F5` → reactivar → leer toast → `F5` sobre `PRV-UAT-CHG`.
  4. **Caso negativo:** Interceptar `PATCH /api/productos/:id/desactivar` (y repetir en Usuarios/Proveedores) para devolver `403` o `500`, confirmar en `ConfirmDialog` y comprobar que aparece error y el estado no cambió tras `F5`.
- **Resultado visible:**
  - *Positivo:* Los 6 toasts muestran exactamente participio correcto y entidad correcta: `Producto desactivado correctamente`, `Producto reactivado correctamente`, `Usuario desactivado correctamente`, `Usuario reactivado correctamente`, `Proveedor desactivado correctamente`, `Proveedor reactivado correctamente`. El estado persiste tras `F5` en los 6 casos.
  - *Negativo:* **NUNCA** aparece `desactivardo` ni `reactivardo`; ante `403`/`500` **NO** aparece ningún toast verde de éxito y la entidad conserva su estado previo tras `F5`.
- **Efecto en registros relacionados:** `activo` alterna `true ↔ false` únicamente en las peticiones `200`; cero cambios en peticiones `403`/`500`.
- **Evidencia que guardar:** 6 capturas de toasts correctos + estado tras `F5` + captura de rechazo `500` sin toast de éxito.
- **Vínculos:** `CA-PRO-02`, `CA-USU-03`, `CA-PRV-02` · `H-QA-03`, `CHG-01` · **`DEC-QA-03` (`aceptada`)** · `PU-MSG-01`.
- **Recuperación del empleado:** Ante rechazo `500`, el usuario cierra el aviso de error y puede reintentar la acción cuando vuelva el servicio sin perder filtros de la tabla.

---

### <a id="uat-qa-04"></a>UAT-QA-04 · Ronda QA 1 — «¿Y si hago clic dos veces en cobrar?» (doble clic y respuesta lenta)

- **Clasificación:** `proteger correcto` (`enviandoVentaRef` en Ventas) + `exigir nueva conducta` (`H-VEN-24` falta de `useRef` en Caja abrir/cerrar y Anulación, y en Inventario)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Vendedor` (`CTA-VEN1`) y `Administrador` (`CTA-ADM`)
- **Objetivo desde el puesto:** Comprobar que dos clics rápidos sobre `Realizar Venta` (y sobre `Abrir turno`, `Cerrar turno`, `Confirmar anulación`), incluso con latencia de red de 2 s, producen exactamente una operación y nunca duplican cobro ni descuento de stock.
- **Estado inicial:** Turno abierto de `CTA-VEN1`, `PROD-UAT-01` con stock `10`. Proxy añade latencia de `2000 ms` a `POST /api/ventas`.
- **Datos sintéticos:** `1` ud de `PROD-UAT-01` (`S/ 3.50`, efectivo `S/ 5.00`).
- **Acciones en lenguaje del usuario:**
  1. Armar venta de `1` ud (`S/ 3.50`, efectivo `5.00`) y ejecutar doble clic rápido (o dos pulsaciones seguidas en <100 ms) sobre `Realizar Venta`.
  2. Observar que el botón pasa a `Procesando...` y queda deshabilitado; esperar respuesta.
  3. Verificar en red (DevTools/Playwright) que salió exactamente `1` petición `POST /api/ventas`.
  4. Verificar en `Historial Ventas`, `Productos` y `Mi Caja` que hay `1` venta, `1` comprobante, stock `9` y `1` movimiento de caja `S/ 3.50`.
  5. Repetir doble clic rápido con latencia en `Abrir turno`, `Cerrar turno` y `Anular venta` (`H-VEN-24`).
- **Resultado visible:**
  - *Positivo:* Una sola venta, un solo comprobante, botón deshabilitado durante el envío.
  - *Negativo:* **NO** aparecen dos ventas, **NO** se descuentan `2` uds y **NO** se duplican movimientos de caja ni cierres.
- **Efecto en registros relacionados:** Conteo exacto `+1` en `Venta`, `DetalleVenta`, `ConsumoLote`, `MovimientoCaja` y `correlativo_boleta`; `Producto.stock = 9`.
- **Evidencia que guardar:** Log de red mostrando 1 sola petición POST, conciliación antes/después de stock/ventas/caja.
- **Vínculos:** `CA-VEN-02`, `CA-CAJ-01`, `CA-CAJ-04` · `H-VEN-01`, `H-VEN-24` · `PI-VEN-03`.
- **Recuperación del empleado:** El bloqueo visual `Procesando...` le indica esperar hasta ver el comprobante.

---

### <a id="uat-qa-05"></a>UAT-QA-05 · Ronda QA 2 — «El cobro tardó. ¿Puedo intentarlo otra vez?» (descarte previo vs respuesta perdida tras guardar)

- **Clasificación:** `caracterizar actual` (`H-VEN-01`, `H-INV-03`) + `condicionado a DEC-VEN-02` (`Idempotency-Key` en ventas) + `exigir nueva conducta` (separar `try/catch` en Inventario `H-INV-03`)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Vendedor` (`CTA-VEN1`) y `Almacenero` (`CTA-ALM`)
- **Objetivo desde el puesto:** Distinguir dos fallos de red totalmente distintos: (A) fallo **antes** de guardar en BD (se puede reintentar con seguridad), y (B) corte de conexión o `500` **después** de hacer commit (el reintento jamás debe duplicar la venta ni el ingreso de inventario).
- **Estado inicial:** Turno abierto de `CTA-VEN1`, `PROD-UAT-01` stock `10`. Entorno de ensayo capaz de: (A) abortar antes de llegar al controlador, y (B) dejar completar el commit en PostgreSQL y cortar la respuesta al navegador (o fallar el GET de refresco en `InventarioPage`).
- **Datos sintéticos:** Venta de `2` uds (`S/ 7.00`, efectivo `10.00`); entrada de `5` uds en `Inventario` para `H-INV-03`.
- **Acciones en lenguaje del usuario:**
  1. **Escenario A (descarte previo):** Simular corte de red antes de procesar `POST /api/ventas`. Comprobar error visible y que stock sigue en `10` y ventas en `0`. Restablecer red y reintentar `Realizar Venta` → comprobar `1` venta y stock `8`.
  2. **Escenario B (respuesta perdida tras commit, `H-VEN-01`):** Simular pérdida de respuesta tras commit en `POST /api/ventas` (y también `500` post-commit). Observar aviso en pantalla; intentar pulsar `Realizar Venta` nuevamente (en versión objetivo con `Idempotency-Key` de `DEC-VEN-02`, debe devolver la venta ya creada sin duplicar!).
  3. **Escenario C (`H-INV-03` en Inventario):** Con `CTA-ALM`, registrar entrada dejando pasar `POST /api/inventario/entradas` (`201`) pero forzando `500` en el `GET /api/inventario/entradas` de refresco inmediato. Comprobar que en versión corregida **NO** afirma `"Error al registrar entrada"` sino que indica que se guardó pero falló actualizar la lista.
- **Resultado visible:**
  - *Positivo:* Escenario A permite retomar sin pérdida de carrito y deja `1` sola venta; Escenario B (con `DEC-VEN-02`) advierte estado incierto / reutiliza la misma clave idempotente y deja exactamente `1` venta; Escenario C no engaña al almacenero haciéndole re-enviar el ingreso.
  - *Negativo:* En Escenarios B y C **NO** deben crearse 2 ventas, 2 descuentos de stock ni 2 lotes por el mismo intento.
- **Efecto en registros relacionados:** Conteo de `Venta`, `MovimientoCaja` y `EntradaMercaderia` concilia 1:1 con las operaciones intencionales del usuario.
- **Evidencia que guardar:** Traza de red del fallo + reintento y consulta de BD/historial demostrando ausencia de duplicados.
- **Vínculos:** `CA-VEN-02`, `CA-INV-01` · `H-VEN-01`, `H-INV-03` · `DEC-VEN-02` (`pendiente`) · `PI-VEN-03`.
- **Recuperación del empleado:** Ante error de red ambiguo, la UI orienta explícitamente a verificar `Historial Ventas` (o reintenta de forma idempotente) antes de volver a cobrar al cliente.

---

### <a id="uat-qa-06"></a>UAT-QA-06 · Ronda QA 3 — «Dos vendedores quieren la última unidad» (concurrencia)

- **Clasificación:** `proteger correcto` (lock `FOR UPDATE` en `venta.controller.js:191–193`)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Vendedor 1` (`CTA-VEN1`) y `Vendedor 2` (`CTA-VEN2`) en dos navegadores simultáneos con turnos propios
- **Objetivo desde el puesto:** Demostrar que cuando solo queda `1` unidad vendible en estante y dos cajeros cobran a la vez, exactamente uno concreta la venta, el stock queda en `0` (nunca `-1`) y el otro recibe explicación clara sin alterar su propia caja.
- **Estado inicial:** `PROD-UAT-01` con exactamente `1` unidad vigente (`stock = 1`, `cantidad_restante = 1`). `CTA-VEN1` y `CTA-VEN2` tienen sendos turnos abiertos independientes (`TURNO-1`, `TURNO-2`).
- **Datos sintéticos:** Ambos arman carrito con `1` ud de `PROD-UAT-01` (`S/ 3.50`, efectivo `S/ 5.00`).
- **Acciones en lenguaje del usuario:**
  1. En ambas sesiones, abrir `Ventas` y cargar `1` ud de `PROD-UAT-01` en el carrito (ambos ven `1 ud.`).
  2. Disparar `Realizar Venta` simultáneamente desde ambas sesiones (sincronizado en Playwright).
  3. Observar el resultado en cada pantalla y revisar luego `Productos`, `Historial Ventas` y `Mi Caja` de ambos turnos.
- **Resultado visible:**
  - *Positivo:* Exactamente **una** sesión muestra el comprobante; la otra muestra error comprensible de stock insuficiente (`Disponible: 0`).
  - *Negativo:* **NO** se aprueban dos ventas, **NO** queda stock negativo (`-1`), **NO** aparece movimiento de caja en el turno del vendedor rechazado ni toast de éxito en la sesión rechazada.
- **Efecto en registros relacionados:** `Producto.stock = 0`, `EntradaMercaderia.cantidad_restante = 0`, `1` sola `Venta`, `1` solo `MovimientoCaja` en el turno ganador; turno perdedor con `ventas = S/ 0.00`.
- **Evidencia que guardar:** Capturas simultáneas de ambas sesiones, registros de ambos turnos y saldo final `0` en `Productos`.
- **Vínculos:** `CA-VEN-02`, `RN-VEN-02` · `PI-VEN-04`.
- **Recuperación del empleado:** El vendedor rechazado retira el producto agotado del carrito (o actualiza catálogo) y continúa atendiendo otros ítems sin perder su turno.

---

### <a id="uat-qa-07"></a>UAT-QA-07 · Ronda QA 4 — «Dejé el carrito abierto y cerré el turno en otra pestaña»

- **Clasificación:** `proteger correcto` (rechazo backend) + `exigir nueva conducta` (`H-CAJ-04` lock en `cerrar`, mensaje claro de estado vigente)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Vendedor` (`CTA-VEN1`) con dos pestañas (Pestaña A: `/ventas`, Pestaña B: `/caja`)
- **Objetivo desde el puesto:** Comprobar que una pestaña vieja de `Ventas` no puede colar un cobro después de que el turno fue cerrado desde otra pestaña (o cerrado forzosamente por un supervisor).
- **Estado inicial:** Turno abierto de `CTA-VEN1`, `PROD-UAT-01` stock `10`.
- **Datos sintéticos:** `2` uds de `PROD-UAT-01` (`S/ 7.00`, efectivo `S/ 10.00`).
- **Acciones en lenguaje del usuario:**
  1. En Pestaña A (`/ventas`), armar el carrito con `2` uds y escribir `10.00` en efectivo, sin pulsar aún `Realizar Venta`.
  2. En Pestaña B (`/caja`), cerrar el turno normalmente (contado = apertura, diferencia `S/ 0.00`).
  3. Volver a Pestaña A sin recargar y pulsar `Realizar Venta`.
  4. Revisar stock, historial de ventas y el turno cerrado en `Historial Caja`.
- **Resultado visible:**
  - *Positivo:* Pestaña A muestra el rechazo del servidor explicando que no hay un turno abierto; el cierre en Pestaña B conserva su saldo exacto.
  - *Negativo:* **NO** se emite comprobante, **NO** se inserta movimiento en el turno ya cerrado (`H-CAJ-04`), **NO** se descuenta stock (`10` intactas).
- **Efecto en registros relacionados:** `Turno` cerrado intacto (sin nuevos movimientos), `Producto.stock = 10`, cero ventas nuevas.
- **Evidencia que guardar:** Captura del error en Pestaña A, detalle del turno cerrado confirmando 0 ventas posteriores y stock `10`.
- **Vínculos:** `CA-VEN-02`, `CA-CAJ-04` · `H-CAJ-04` · `PI-VEN-02`, `PI-CAJ-01`.
- **Recuperación del empleado:** El cajero sabe por el mensaje que su turno ya está cerrado; abre un turno nuevo en `Mi Caja` si corresponde iniciar una nueva jornada.

---

### <a id="uat-qa-08"></a>UAT-QA-08 · Ronda QA 5 — «Lo cancelé. ¿Seguro que no cambió?» (cancelar diálogos y formularios)

- **Clasificación:** `proteger correcto` (verificado en código para 10 modales de almacén + diálogos) + `exigir nueva conducta` (`H-CFG-01` cancelación de cambio de RUC en Configuración)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `SuperAdmin` (`CTA-SA`) / `Administrador` (`CTA-ADM`) / `Almacenero` (`CTA-ALM`)
- **Objetivo desde el puesto:** Confirmar transversalmente que cancelar un diálogo de confirmación o cerrar un formulario sin guardar deja intactos los datos al reabrir y recargar, y que en `Configuración` cancelar un cambio de RUC restaura también razón social y dirección (`H-CFG-01`).
- **Estado inicial:** Registros sintéticos existentes en Categorías, Proveedores, Productos, Usuarios, Configuración (`MINIMARKET ENSAYO S.A.C.`, RUC `20000000001`), 1 venta completada en turno abierto y 1 solicitud pendiente.
- **Datos sintéticos:** Ediciones temporales con sufijo `EDIT-DESCARTADO` y RUC alternativo `20000000002` en Configuración.
- **Acciones en lenguaje del usuario:**
  1. En **Categorías, Proveedores, Productos, Usuarios y Solicitudes**: abrir modal de edición/aprobación/rechazo, modificar campos, pulsar `Cancelar` (o `X`), reabrir el mismo registro y recargar `F5`.
  2. En **ConfirmDialog** (eliminar categoría, desactivar producto/usuario/proveedor, forzar cierre sesión, anular venta): abrir diálogo, pulsar `Cancelar`, comprobar estado y recargar `F5`.
  3. **Prueba crítica `H-CFG-01` en Configuración (`/configuracion`):** Cambiar el RUC a `20000000002`, consultar SUNAT (cargará nombre/dirección de otra empresa), pulsar `Guardar cambios` (aparece advertencia amarilla de confirmación de RUC) y pulsar **`Cancelar`**. Comprobar que razón social y dirección vuelven a `MINIMARKET ENSAYO S.A.C.` / `Av. Ensayo 123, Trujillo` (y no quedan pegados los datos de la empresa ajena!).
- **Resultado visible:**
  - *Positivo:* Todos los registros conservan sus datos originales al reabrir y tras `F5`; en Configuración (versión corregida `H-CFG-01`) se restauran RUC, razón social y dirección originales.
  - *Negativo:* **NO** sale ninguna petición de escritura (`POST`/`PUT`/`PATCH`/`DELETE`) al cancelar; **NO** aparece ningún toast verde de éxito.
- **Efecto en registros relacionados:** Cero mutaciones en PostgreSQL en todas las tablas probadas.
- **Evidencia que guardar:** Log de red con cero peticiones mutadoras tras cancelar y capturas antes/después tras `F5` (especialmente Configuración).
- **Vínculos:** `CA-CFG-01`, `CA-CAT-01..02`, `CA-PRO-02`, `CA-USU-02..03`, `CA-SOL-02` · `H-CFG-01` · `DEC-CFG-01` (`pendiente`).
- **Recuperación del empleado:** Puede arrepentirse en cualquier diálogo o formulario sabiendo con certeza que nada se guardó ni se contaminó el formulario.

---

### <a id="uat-qa-09"></a>UAT-QA-09 · Ronda QA 6 — «Elegí otro producto mientras cargaba el primero» (condición de carrera en consultas)

- **Clasificación:** `exigir nueva conducta` (`H-INV-22`, `H-PRV-20`, `H-VEN-23`)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Almacenero` (`CTA-ALM`) y `Vendedor` (`CTA-VEN1`)
- **Objetivo desde el puesto:** Comprobar que cuando el empleado cambia rápidamente de selección (producto o RUC/DNI) y la respuesta de la primera consulta llega **después** de la segunda, la pantalla jamás mezcla datos del elemento anterior con el nuevo ni guarda información cruzada.
- **Estado inicial:** Proxy en Playwright retrasa `1500 ms` la consulta del elemento `A` y responde en `50 ms` la del elemento `B`.
- **Datos sintéticos:** Productos `PROD-A` (lote `L-A`) y `PROD-B` (lote `L-B`); RUCs `20000000002` (`EMPRESA A`) y `20000000003` (`EMPRESA B`).
- **Acciones en lenguaje del usuario:**
  1. **Proveedores (`H-PRV-20`):** Abrir `Nuevo Proveedor`, consultar RUC `A` (lento 1500 ms), inmediatamente cambiar a RUC `B` y consultar (rápido 50 ms). Esperar 2 s a que llegue la respuesta tardía de `A` y observar qué nombre queda en pantalla antes de guardar.
  2. **Inventario → Bajas (`H-INV-22`):** Seleccionar `PROD-A` (carga de lotes lenta 1500 ms) y de inmediato cambiar a `PROD-B` (rápida 50 ms). Esperar 2 s y revisar los lotes desplegados.
  3. **Productos → Ver lotes / ModalProducto (`H-INV-22`):** Repetir cambio rápido de código de barras / apertura consecutiva de lotes.
  4. **Ventas → Factura RUC (`H-VEN-23`):** Repetir consulta rápida RUC `A` (lento) → RUC `B` (rápido).
- **Resultado visible:**
  - *Positivo (versión corregida con `AbortController`/token de petición):* En las 4 pantallas la respuesta tardía de `A` es descartada; el nombre, lotes y datos guardados corresponden siempre al último elemento elegido (`B`).
  - *Negativo:* **NO** debe quedar guardado RUC `B` con la razón social de `A`, ni lotes de `PROD-A` bajo `PROD-B`.
- **Efecto en registros relacionados:** Si el usuario guarda después de la carrera, en BD el registro de `Proveedor`/`Baja`/`Venta` contiene exclusivamente los datos coherentes de `B`.
- **Evidencia que guardar:** Traza de red mostrando orden invertido de respuestas (`B` antes que `A`), captura del formulario final y registro guardado coherente.
- **Vínculos:** `CA-PRV-01`, `CA-INV-02`, `CA-PRO-01`, `CA-VEN-04` · `H-INV-22`, `H-PRV-20`, `H-VEN-23`.
- **Recuperación del empleado:** El usuario puede cambiar de opinión rápido sin tener que esperar ni recargar para evitar mezcla de datos.

---

### <a id="uat-qa-10"></a>UAT-QA-10 · Ronda QA 7 — «¿Qué significa que no hay registros?» (estados vacío, filtro, error y recuperación transversales)

- **Clasificación:** `exigir nueva conducta` (`H-REP-03`, `H-CAJ-21`, `H-QA-02`, `H-CAT-20`, `H-INV-23`, `H-PRO-20`, `H-LOG-20`, `H-USU-21`)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Administrador` (`CTA-ADM`), `Gerente` (`CTA-GER`), `Almacenero` (`CTA-ALM`)
- **Objetivo desde el puesto:** Comprobar en las pantallas clave que jamás se confunden cuatro realidades distintas: (1) cargando, (2) catálogo/período realmente vacío, (3) filtro sin coincidencias, y (4) fallo de consulta + recuperación limpia.
- **Estado inicial:** Control de red en Playwright para inyectar `500` y luego `200` en las consultas GET de cada módulo.
- **Datos sintéticos:** Texto de búsqueda inexistente `NOEXISTE-UAT-999`; rango de fechas sin ventas `2020-01-01..2020-01-02`.
- **Acciones en lenguaje del usuario:**
  1. **Reportes (`H-REP-03`, `PROM-03`):** Forzar `500` en `GET /api/reportes/inventario/stock-critico` al abrir `/reportes`. Verificar en versión corregida aviso de error (y **NUNCA** `"✓ Todo el stock está en orden"`). Restablecer API y verificar recuperación.
  2. **Dashboard (`H-DAS-21`):** Aplicar rango personalizado `2020-01-01..2020-01-02` sin ventas, abrir modales de Ventas e Ingresos y verificar que dicen *"en el período seleccionado"* (no `"este mes"`). Pulsar `Actualizar` tras generar una venta y comprobar que los modales muestran datos nuevos (caché invalidada).
  3. **Productos (`H-PRO-20`):** Forzar `500` en `/productos/vencer?dias=30` y `/proveedores?soloActivos=true` → verificar aviso visible en lugar de mostrar silencio/cero alertas.
  4. **Categorías, Proveedores, Inventario, Solicitudes, Usuarios y Logs (`H-CAT-20`, `H-INV-23`, `H-USU-21`, `H-LOG-20`):** Comparar en cada tabla: (a) fallo `500` inicial, (b) búsqueda `NOEXISTE-UAT-999` con datos existentes, (c) clic en `Limpiar` y recuperación tras restablecer API.
- **Resultado visible:**
  - *Positivo:* Cada pantalla distingue explícitamente error de carga, vacío real y filtro sin coincidencias; al recuperarse desaparece por completo el banner de error previo; el conteo y la exportación reflejan el mismo alcance.
  - *Negativo:* **NO** aparecen a la vez un error rojo y *"No hay registros"* / *"0 registrados"* / *"Todo el stock está en orden"*; el botón `Exportar PDF` en Reportes **NO** queda habilitado cuando hay error activo.
- **Efecto en registros relacionados:** Cero escrituras (solo lectura).
- **Evidencia que guardar:** Matriz de capturas (error vs filtro vacío vs vacío real vs recuperación) por pantalla auditada.
- **Vínculos:** `CA-MSG-00..17`, `CA-REP-01`, `CA-DAS-01`, `CA-LOG-01` · `H-REP-03`, `H-DAS-21`, `H-QA-02`, `H-CAT-20`, `H-INV-23`, `H-PRO-20`, `H-LOG-20`, `H-USU-21`, `PROM-03`, `PROM-09`, `PROM-16`.
- **Recuperación del empleado:** Ante cualquier caída temporal, el usuario sabe que los datos no se perdieron y puede reintentar desde la misma pantalla.

---

### <a id="uat-qa-11"></a>UAT-QA-11 · Ronda QA 8 — «¿Puedo pegar este valor desde otra hoja?» (los 4 campos guía del guion)

- **Clasificación:** `exigir nueva conducta` (`H-VEN-24`, `H-PRO-20`, `H-INV-20`) + `proteger correcto` (caracteres en español y ceros iniciales)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Almacenero` (`CTA-ALM`) y `Vendedor` (`CTA-VEN1`)
- **Objetivo desde el puesto:** Ejercitar los **4 campos guía** de `guion-aceptacion-minimarket.md` (§3) con particiones de equivalencia, fronteras y pegado desde portapapeles, confirmando que lo aceptado se persiste y relee sin alteración.
- **Estado inicial:** `PROD-UAT-01` tiene stock `8` a `S/ 3.50`; turno abierto de `CTA-VEN1`.
- **Datos sintéticos (los 4 campos guía exactos):**
  1. **Cantidad vendida por unidad (stock = 8):** vacío `""`, `0`, `-1`, `1`, `8`, `9`, `1,5`, `"abc"`.
  2. **Importe recibido (compra de S/ 7,00):** `6,99`, `7,00`, `10,00`, `"1.200,50"`, `"S/ 10.50"`, `10.555` (exceso decimales), `"10abc"`, vacío `""`. *(También probar pegado `"3,50"` en Precio de Producto `H-PRO-20`.)*
  3. **Nombre o descripción (Producto/Categoría/Motivo):** vacío `""`, solo espacios `"   "`, con tilde/ñ/apóstrofo **`"Café Ñandú d'Ensayo"`**, límite máximo acordado y `límite + 1`.
  4. **Código, documento o referencia (Yape y código de barras):** referencia Yape **`"001234"`**, `"12345"` (5 dígitos), `"1234567"` (7 dígitos), `"12a456"`; código de barras con cero inicial `"0775000012345"`.
- **Acciones en lenguaje del usuario:**
  1. En `Ventas`, probar cada valor del campo **Cantidad** sobre `PROD-UAT-01` (stock `8`), registrando aceptación/rechazo y mensaje.
  2. Para `2` uds (`S/ 7.00`), pegar cada valor del campo **Importe recibido** (incluyendo pegado sobre texto ya escrito) y verificar valor mostrado, vuelto calculado y monto persistido en `Historial Ventas` para `7,00` y `10,00`.
  3. En `Productos`/`Categorías`, probar los casos de **Nombre**; guardar **`"Café Ñandú d'Ensayo"`** con precio pegado `"3,50"` (`H-PRO-20`), recargar `F5`, volver a abrir `Editar` y confirmar que texto y precio (`3.50`) están intactos.
  4. En `Ventas` (Yape), probar los casos de **Referencia**; concretar venta con **`"001234"`** y verificar en `Historial Ventas` y comprobante PDF que conserva exactamente los ceros iniciales (`001234`).
- **Resultado visible:**
  - *Positivo:* `1` y `8` aceptados; `0`, `-1`, `9`, `1,5`, `"abc"` rechazados con mensaje claro; `"6,99"` interpretado como `6.99` (no `699`), `"3,50"` como `3.50` (no `350`); `"Café Ñandú d'Ensayo"` guardado y releído idéntico; `"001234"` y `"0775000012345"` conservan ceros iniciales como texto.
  - *Negativo:* Ningún valor pegado se multiplica ×100 ni se concatena al final del texto ya seleccionado (`H-VEN-24`, `H-PRO-20`); ningún valor inválido produce HTTP 500.
- **Efecto en registros relacionados:** Valores válidos persistidos con exactitud en `Venta`, `Producto`, `Categoria`; rechazos dejan 0 mutaciones.
- **Evidencia que guardar:** Tabla de resultados de las 4 familias de entradas (valor pegado → valor UI → resultado API → valor releído tras `F5`).
- **Vínculos:** `CA-VEN-01`, `CA-VEN-02`, `CA-VEN-03`, `CA-PRO-02`, `CA-CAT-01` · `H-VEN-24`, `H-PRO-20`, `H-INV-20` · `PU-VEN-02`.
- **Recuperación del empleado:** Si pega un formato inválido o ambiguo, el mensaje señala el campo y el formato esperado sin borrar el resto del formulario.

---

### <a id="uat-qa-12"></a>UAT-QA-12 · Ronda QA 9 — «¿Qué pasa si mi sesión termina a mitad de la tarea?»

- **Clasificación:** `exigir nueva conducta` (`H-AUT-21`) + `condicionado a DEC-AUT-01` (revocación en logout/baja/cambio de rol)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Vendedor` (`CTA-VEN1`) + `SuperAdmin` (`CTA-SA`)
- **Objetivo desde el puesto:** Comprobar que si la sesión de un empleado expira, es forzada a cerrar o su cuenta es desactivada mientras está trabajando, la app identifica la pérdida de acceso con motivo claro, impide confirmar escrituras rechazadas y —ante una caída temporal de BD— devuelve error de servicio (`503`) sin expulsarlo falsamente a `/login` (`H-AUT-21`).
- **Estado inicial:** `CTA-VEN1` autenticado en `/ventas` con turno abierto y carrito armado (`2` uds `PROD-UAT-01`); `CTA-SA` autenticado en otra ventana en `/usuarios`.
- **Datos sintéticos:** Carrito de `2` uds (`S/ 7.00`); cuenta `CTA-VEN1` (reactivarla al finalizar para no romper pruebas posteriores).
- **Acciones en lenguaje del usuario:**
  1. **Subcaso A (desactivación/cierre forzado en vivo):** Con `CTA-VEN1` listo para cobrar, desde `CTA-SA` pulsar `Forzar cierre de sesión` (y repetir con `Desactivar`).
  2. Desde la pestaña de `CTA-VEN1` pulsar `Realizar Venta`. Verificar expulsión a `/login` con mensaje explicativo del motivo (`Cierre forzado por SuperAdmin` / `Tu cuenta ha sido desactivada`).
  3. Desde `CTA-ADM` en `Historial Ventas` y `Productos`, comprobar que la venta rechazada **no se guardó** y el stock permanece intacto.
  4. **Subcaso B (JWT expirado / logout previo):** Intentar operar con token expirado → aviso claro de sesión vencida en `/login` (sin redirección muda `H-AUT-21`).
  5. **Subcaso C (caída temporal de PostgreSQL, `H-AUT-21`):** Simular fallo de BD durante una consulta autenticada → en versión corregida responde `503` con mensaje de servicio no disponible, **sin** borrar sesión ni expulsar a `/login`.
- **Resultado visible:**
  - *Positivo:* Subcasos A y B expulsan a `/login` con motivo comprensible; Subcaso C mantiene la sesión y muestra error temporal de servidor.
  - *Negativo:* En ningún subcaso aparece comprobante ni toast de venta completada cuando la escritura fue rechazada; `503` de BD **NO** se disfraza de `401`.
- **Efecto en registros relacionados:** Cero ventas ni descuentos de stock en escrituras rechazadas; `LogAcceso` registra el cierre forzado/desactivación.
- **Evidencia que guardar:** Capturas del mensaje de motivo en `/login`, comprobación desde `CTA-ADM` de cero efectos persistidos, y traza `503` (sin borrado de `localStorage`) en Subcaso C.
- **Vínculos:** `CA-AUT-02`, `CA-USU-03` · `H-AUT-01`, `H-AUT-21`, `H-USU-01` · `DEC-AUT-01` (`pendiente`) · `PI-AUT-02`.
- **Recuperación del empleado:** El mensaje le dice exactamente por qué salió (sesión cerrada, expirada o cuenta desactivada) para volver a ingresar o contactar al administrador sin adivinar si su venta se cobró.

---

### <a id="uat-qa-13"></a>UAT-QA-13 · Ronda QA 10 — «¿El reporte dice lo mismo que la caja?» (medianoche hora Perú, multilote y PDF)

- **Clasificación:** `exigir nueva conducta` (`H-REP-01`, `H-REP-03`, `H-REP-04`, `H-VEN-21`, `H-REP-23`, `H-DAS-20`) + `condicionado a DEC-REP-01` / `DEC-REP-02` / `DEC-REP-03` / `DEC-DAS-02`
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Gerente` (`CTA-GER`) y `Administrador` (`CTA-ADM`)
- **Objetivo desde el puesto:** Responder a la pregunta más exigente del empresario: comprobar que Dashboard, Reportes, Historial Ventas, Historial Caja y el archivo PDF exportado concilian con exactitud en el límite de medianoche hora Perú (`UTC-5`), con ventas multilote, anulaciones, pagos Yape y botón `Limpiar`.
- **Estado inicial:** Semilla sintética controlada en PostgreSQL desechable para dos días consecutivos `Día D` (`2026-05-01`) y `Día D+1` (`2026-05-02`):
  - Producto multilote con Lote 1 (`1 ud`, costo `S/ 2.00`) y Lote 2 (`1 ud`, costo `S/ 3.00`), precio venta `S/ 4.00`.
  - **Venta A** (`2026-05-01 23:59:50-05:00`, `Día D`): `2` uds del producto multilote (`S/ 8.00`, `Efectivo`, consume Lote 1 + Lote 2).
  - **Venta B** (`2026-05-02 00:00:00.000-05:00`, medianoche exacta `Día D+1`): `1` ud (`S/ 5.00`, `Yape`, ref `001235`).
  - **Venta C** (`Día D`): `1` ud (`S/ 10.00`, `Anulada` con pérdida/baja multilote de `2` uds en 2 lotes).
  - Turno nocturno abierto `2026-05-01 22:00-05:00` y cerrado `2026-05-02 01:00-05:00` conteniendo Ventas A, B y C.
- **Datos sintéticos:** Filtros `Desde = 2026-05-01`, `Hasta = 2026-05-01`; luego pulsar `Limpiar`; luego `Desde = 2026-05-02`, `Hasta = 2026-05-02`.
- **Acciones en lenguaje del usuario:**
  1. Con `CTA-GER`, abrir `Reportes` (`/reportes`), filtrar `2026-05-01..2026-05-01` y pulsar `Filtrar`.
  2. Verificar:
     - `Resumen`: `1` venta completada (`Venta A`), `Ingresos = S/ 8.00`, `Efectivo = S/ 8.00`, `Yape = S/ 0.00` (Venta B de las `00:00:00` **NO** entra en `Día D`, y `Ventas por Día` solo lista `2026-05-01`, nunca `2026-05-02`, `H-REP-04`).
     - `Margen por Producto` (`H-REP-01`): `unidades = 2` (NO `4`), `ingreso = S/ 8.00` (NO `16.00`), `costo = S/ 5.00`, `margen = S/ 3.00`, y `%` según `DEC-REP-01`.
     - `Mermas por Motivo` (`H-REP-01`): `num_bajas = 1` (NO `2`), `cantidad_total = 2` (NO `4`).
  3. Pulsar `Exportar PDF` y comprobar que el PDF tiene la razón social de Configuración (`MINIMARKET ENSAYO S.A.C.`, no `'MiniMarket'`), el rango `2026-05-01..2026-05-01`, símbolo `S/` y cifras 100 % idénticas a la tabla en pantalla (`H-REP-03`, `H-REP-23`).
  4. **Prueba crítica stale closure (`H-REP-03`):** Pulsar `Limpiar` → comprobar que las tablas se recargan con **todo el historial** (`Venta A + Venta B = S/ 13.00`), y que el PDF exportado después dice `"Todo el historial"` con `S/ 13.00`.
  5. Editar `Desde` sin pulsar `Filtrar` y comprobar que el PDF **NO** miente mezclando las fechas nuevas con datos viejos (`H-REP-03`).
  6. Abrir `Historial Ventas` para `2026-05-01..2026-05-01` y confirmar `pagination.total` cuenta **ventas** (no líneas de detalle, `H-VEN-21`) y excluye Venta B (`00:00:00`).
  7. Abrir `Historial Caja` y conciliar el turno nocturno según la regla acordada en `DEC-REP-02`.
- **Resultado visible:**
  - *Positivo:* Cero duplicación en margen y mermas; cero fuga de `00:00:00` de `Día D+1` dentro de `Día D`; `Limpiar` actualiza pantalla y PDF por igual; razón social real y `S/` oficial; paginación de Historial Ventas exacta.
  - *Negativo:* **NO** aparece `2026-05-02` dentro de un filtro de `2026-05-01`; **NO** se duplican unidades/ingresos/bajas multilote; **NO** se exporta un PDF con rango distinto a las cifras impresas.
- **Efecto en registros relacionados:** Lectura pura; el archivo PDF descargado queda como evidencia auditable.
- **Evidencia que guardar:** Capturas de Reportes (`Día D` y tras `Limpiar`), ambos PDFs descargados, captura de `Historial Ventas` (`pagination.total`) y hoja de conciliación contra `Historial Caja`.
- **Vínculos:** `CA-REP-01`, `CA-REP-02`, `CA-REP-03`, `CA-VEN-06`, `CA-CAJ-05` · `H-REP-01`, `H-REP-02`, `H-REP-03`, `H-REP-04`, `H-REP-21`, `H-REP-22`, `H-REP-23`, `H-VEN-21`, `H-MSG-20` · `DEC-REP-01`, `DEC-REP-02`, `DEC-REP-03` (pendientes) · `PI-REP-01`, `PI-REP-02`, `PI-VEN-06`.
- **Recuperación del empleado:** Si ingresa rango invertido o fecha inválida, la pantalla explica el error y conserva el último reporte válido sin permitir descargar un PDF inconsistente.

---

## 6. Bloque 5 — UATs críticos de Almacén, Solicitudes, Seguridad y Configuración (`UAT-INV-01..03`, `UAT-SOL-01`, `UAT-AUT-01`, `UAT-CFG-01`)

---

### <a id="uat-inv-01"></a>UAT-INV-01 · Baja por motivo «Dañado», botón «Todo» en Productos vs Inventario y regla «vence hoy»

- **Clasificación:** `exigir nueva conducta` (`H-INV-02`, `MAP-INV-20`, `MAP-INV-21`) + `condicionado a DEC-INV-01` (política uniforme para lotes que vencen hoy)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Almacenero` (`CTA-ALM`)
- **Objetivo desde el puesto:** Comprobar que dar de baja mercadería dañada o vencida funciona coherentemente tanto desde `Productos → Dar de Baja` como desde `Inventario → Bajas`, sin rechazos inesperados por falta de selector de lote o por el botón `Todo`, y que la regla para lotes con vencimiento hoy es idéntica en todas las vistas.
- **Estado inicial:** Producto sintético `PROD-PEREC-01` con 2 lotes: Lote 1 (`2` uds vencidas ayer) y Lote 2 (`3` uds vigentes `hoy + 30 días`) → stock físico `5`, vendible `3`.
- **Datos sintéticos:** Baja de `1` ud motivo `Dañado` sobre Lote 2; baja motivo `Vencido` usando botón `Todo` (`2` uds vencidas, nunca `5`); intento de entrada con `fecha_vencimiento = hoy Perú`.
- **Acciones en lenguaje del usuario:**
  1. En `Productos` (`/productos`), abrir `Dar de Baja` sobre `PROD-PEREC-01`, elegir motivo `Dañado`. Verificar que en versión corregida (`H-INV-02`) permite elegir lote (`Lote 2`) y completar la baja de `1` ud (eliminando el 400 actual), y que está disponible el motivo `Error de registro` (`MAP-INV-21`).
  2. Abrir `Dar de Baja` nuevamente, elegir motivo `Vencido` y pulsar el botón `Todo`: verificar que rellena `2` (saldo vencido elegible) y **NO** `4` ni `5` (`MAP-INV-20`). Confirmar y recargar `F5`.
  3. Probar ingreso de un lote con `fecha_vencimiento = hoy Perú` y contrastar en `Productos` (alerta), `Ver lotes` y `Ventas` que todas las vistas aplican la misma regla definida en `DEC-INV-01` (`H-INV-01`).
- **Resultado visible:**
  - *Positivo:* Baja por `Dañado` desde Productos se completa con éxito sobre el lote elegido; `Todo` en `Vencido` propone exactamente el saldo vencido; alertas, `Ver lotes` y POS coinciden sobre «vence hoy».
  - *Negativo:* **NO** falla con `400` por ausencia de `entrada_id` en `Dañado`; `Todo` **NO** copia stock vigente dentro de una baja por `Vencido`.
- **Efecto en registros relacionados:** `BajaInventario` (2 filas: `1` Dañado, `2` Vencido), `Lote 2.cantidad_restante = 2`, `Lote 1.cantidad_restante = 0`, `Producto.stock = 2`, `stock_vigente = 2`.
- **Evidencia que guardar:** Capturas del modal en Productos con selector de lote y valor rellenado por `Todo`, más `Ver lotes` tras `F5`.
- **Vínculos:** `CA-INV-02`, `CA-PRO-01` · `H-INV-01`, `H-INV-02`, `MAP-INV-20`, `MAP-INV-21` · `DEC-INV-01` (`pendiente`) · `PI-INV-01`.
- **Recuperación del empleado:** Si selecciona un lote sin saldo suficiente, el aviso indica el saldo del lote y le permite corregir la cantidad sin cerrar el modal.

---

### <a id="uat-inv-02"></a>UAT-INV-02 · Ajuste por conteo físico — Campo vacío / `null` vs `0` explícito y conteo igual

- **Clasificación:** `exigir nueva conducta` (`H-INV-20`) + `proteger correcto` (rechazo cuando conteo = sistema)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Almacenero` (`CTA-ALM`)
- **Objetivo desde el puesto:** Garantizar que un campo vacío (o `null`/`false` en API) jamás se interpreta como conteo `0` vaciando el stock de un producto, mientras que un `0` digitado deliberadamente sí ejecuta el ajuste a cero con trazabilidad completa.
- **Estado inicial:** Producto sintético `PROD-AJU-01` con `stock = 6` (`1` lote vigente de `6` uds).
- **Datos sintéticos:** Vacío `""`, conteo igual `6`, conteo `0` explícito con observación `Conteo físico UAT: estante vacío`.
- **Acciones en lenguaje del usuario:**
  1. En `Inventario → Ajustes`, seleccionar `PROD-AJU-01` (`Stock sistema: 6`), dejar `Cantidad contada` vacío y pulsar `Registrar Ajuste` (y en prueba técnica `PI-INV-02` enviar `""`, `"   "`, `null` y `false` a la API).
  2. Ingresar `6` (igual al sistema) y pulsar `Registrar Ajuste` → verificar rechazo claro (`no se requiere ajuste`).
  3. Ingresar `0` explícitamente con observación y confirmar → verificar descuento de `6` uds y recargar `F5`.
- **Resultado visible:**
  - *Positivo:* Vacío se rechaza exigiendo número entero `>= 0` (en UI y API); `6` informa que no hay diferencia; `0` explícito registra ajuste con `diferencia = -6` y deja stock en `0` tras `F5`.
  - *Negativo:* Enviar vacío/`null` **NUNCA** puede poner el stock en `0` (`H-INV-20`).
- **Efecto en registros relacionados:** Solo el paso 3 crea `AjusteInventario(cantidad_sistema=6, cantidad_contada=0, diferencia=-6)`, `ConsumoLote(tipo='Ajuste', cantidad=6)` y `Producto.stock = 0`.
- **Evidencia que guardar:** Respuesta `400` para vacío/`null` (`PI-INV-02`), captura de rechazo con `6` y fila de ajuste `-6` en historial tras `F5`.
- **Vínculos:** `CA-INV-03` · `H-INV-20`, `H-INV-22` · `PI-INV-02`.
- **Recuperación del empleado:** Ante rechazo por campo vacío o conteo igual, corrige la cifra en el mismo formulario sin volver a elegir el producto.

---

### <a id="uat-inv-03"></a>UAT-INV-03 · Sondeo 15 s / selector de primeras cargas en Inventario y escaneo de producto vencido en POS

- **Clasificación:** `exigir nueva conducta` (`H-INV-21`, `H-VEN-06`, `MAP-PRO-20`) + `condicionado a DEC-INV-20`
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Almacenero` (`CTA-ALM`) y `Vendedor` (`CTA-VEN1`)
- **Objetivo desde el puesto:** Comprobar que filtrar el historial de `Inventario` no rompe el selector de primeras cargas ni es borrado a los 15 segundos por el sondeo automático (`H-INV-21`), y que escanear en POS un producto cuyo stock está 100 % vencido lo bloquea de inmediato (`H-VEN-06`, `MAP-PRO-20`).
- **Estado inicial:** `PROD-UAT-01` ya tiene una entrada en `2026-05-01`; producto `PROD-VENC-01` (`codigo_barras: 7750000009999`) tiene `stock = 5` todos en un lote vencido ayer (`stock_vigente = 0`).
- **Datos sintéticos:** Filtro de fechas sin resultados `2020-01-01..2020-01-02` en `Inventario → Entradas`; escaneo de `7750000009999` en `Ventas`.
- **Acciones en lenguaje del usuario:**
  1. Con `CTA-ALM` en `Inventario → Entradas`, aplicar filtro `2020-01-01..2020-01-02` (tabla queda vacía).
  2. Abrir el selector de productos para primera carga: en versión corregida (`H-INV-21`), `PROD-UAT-01` (que ya tuvo carga previa) **NO** debe reaparecer como elegible.
  3. Esperar `16 segundos` (ciclo de `StockSyncContext`) sin tocar la pantalla y comprobar que la tabla **mantiene** el filtro aplicado `2020-01-01..2020-01-02` (no se sobrescribe con todo el historial).
  4. Con `CTA-VEN1` (turno abierto) en `Ventas`, escanear o escribir `7750000009999` + `Enter`: comprobar que en versión corregida (`H-VEN-06`, `MAP-PRO-20`) el POS rechaza añadirlo al carrito informando que todo el stock está vencido (sin permitir añadir 1 ni subir a 99!).
- **Resultado visible:**
  - *Positivo:* Filtros de Inventario estables tras >15 s; selector de primeras cargas independiente del filtro; POS bloquea el escaneo de producto 100 % vencido al instante.
  - *Negativo:* **NO** desaparece el filtro al segundo 15; **NO** se agrega `PROD-VENC-01` al carrito ni aparece `max = 99`.
- **Efecto en registros relacionados:** Cero escrituras en BD.
- **Evidencia que guardar:** Capturas de `Inventario` al segundo 0 y al segundo 16 con filtros intactos, y captura del aviso inmediato al escanear `7750000009999` en POS.
- **Vínculos:** `CA-INV-01`, `CA-INV-04`, `CA-VEN-01`, `CA-PRO-01` · `H-INV-21`, `H-VEN-06`, `MAP-PRO-20` · `DEC-INV-20` (`pendiente`) · `PU-VEN-03`.
- **Recuperación del empleado:** El almacenero puede pulsar `Limpiar` voluntariamente para ver todo el historial; el vendedor escanea otro artículo vigente sin tener que limpiar ítems inválidos del carrito.

---

### <a id="uat-sol-01"></a>UAT-SOL-01 · Solicitudes de reposición — Proveedor sugerido, rechazo y recepción parcial/excedente

- **Clasificación:** `exigir nueva conducta` (`H-SOL-20`, `MAP-SOL-21`) + `condicionado a DEC-SOL-20` (recepción parcial en UI y política de exceso)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Almacenero` (`CTA-ALM`) y `Gerente` (`CTA-GER`)
- **Objetivo desde el puesto:** Comprobar el ciclo completo de reposición: que el gerente vea el proveedor sugerido por almacén al aprobar (`H-SOL-20`), que un rechazo muestre claramente quién rechazó (no bajo `"Aprobado por"`), y que la recepción maneje entregas parciales y bloquee/controle sobreentregas según `DEC-SOL-20`.
- **Estado inicial:** Producto `PROD-UAT-01` activo y proveedor `Proveedor UAT S.A.C.` activo.
- **Datos sintéticos:** Solicitud 1: `10` uds, proveedor sugerido `Proveedor UAT S.A.C.`. Solicitud 2: `5` uds para rechazar con motivo `Sobrestock temporal UAT`. Recepción parcial: `6` de `10` uds (y prueba negativa `15` de `10` uds).
- **Acciones en lenguaje del usuario:**
  1. Con `CTA-ALM` en `Solicitudes` (`/solicitudes`), crear Solicitud 1 (`10` uds, eligiendo `Proveedor UAT S.A.C.`) y Solicitud 2 (`5` uds).
  2. Con `CTA-GER` en `Solicitudes`, abrir `Aprobar` sobre Solicitud 1: verificar en versión corregida (`H-SOL-20`, `MAP-SOL-21`) que el selector viene precargado con **`Proveedor UAT S.A.C.`** (no `"Sin proveedor registrado"`). Indicar fecha estimada y aprobar.
  3. Con `CTA-GER`, abrir `Rechazar` sobre Solicitud 2, escribir motivo y confirmar. Verificar que la tabla identifica claramente el revisor/rechazador sin etiquetarlo como `"Aprobado por"` (`H-SOL-20`).
  4. Con `CTA-ALM` en `Solicitudes`, abrir `Completar` sobre Solicitud 1:
     - En versión objetivo (`DEC-SOL-20`), ingresar recepción parcial `6` (con vencimiento `hoy + 60 días`) y confirmar → comprobar creación de lote por `6` uds y solicitud hija `Pendiente` por las `4` uds faltantes.
     - Probar entrada inválida (`0`, `-1`, `"abc"`, o exceso `15` si `DEC-SOL-20` prohíbe sobreentrega) → comprobar rechazo claro.
- **Resultado visible:**
  - *Positivo:* `ModalAprobar` muestra el proveedor real de la solicitud; la columna de revisor es inequívoca en rechazos; recepción parcial crea lote de `6` y solicitud pendiente de `4` persistentes tras `F5`.
  - *Negativo:* **NO** muestra `"Sin proveedor registrado"` cuando la solicitud sí tiene proveedor; **NO** provoca HTTP 500 ante `"abc"` (`MAP-SOL-20`).
- **Efecto en registros relacionados:** `SolicitudReposicion` 1 `Completada` + solicitud hija `Pendiente` (`cantidad = 4`, `solicitud_origen_id`); `EntradaMercaderia` (`cantidad = 6`); `Producto.stock` `+6`; Solicitud 2 `Rechazada`.
- **Evidencia que guardar:** Capturas de `ModalAprobar` precargado, tabla con rechazo, recepción parcial y saldo en `Productos` tras `F5`.
- **Vínculos:** `CA-SOL-01`, `CA-SOL-02`, `CA-SOL-03` · `H-SOL-01`, `H-SOL-20`, `MAP-SOL-20`, `MAP-SOL-21` · `DEC-SOL-20` (`pendiente`) · `PI-SOL-01`.
- **Recuperación del empleado:** Si ingresa cantidad recibida fuera de rango o sin fecha de vencimiento en perecedero, corrige en el mismo modal sin perder el estado `Aprobada` de la solicitud.

---

### <a id="uat-aut-01"></a>UAT-AUT-01 · HTTP 401 en `/login` y `/reset-password` sin recarga destructiva y recuperación honesta

- **Clasificación:** `exigir nueva conducta` (`H-AUT-20`, `MAP-AUT-02`) + `condicionado a DEC-AUT-02` (texto condicional en recuperación y botón Reenviar real)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** Usuario anónimo probando con cuenta sintética `CTA-VEN2` (`uat.vendedor2@minimarket.test`)
- **Objetivo desde el puesto:** Comprobar que equivocarse de contraseña en `/login` o estar bloqueado temporalmente en `/login` o `/reset-password` **muestra el mensaje de error en pantalla** sin recargar ni borrar el correo tecleado (`H-AUT-20`), y que el flujo de recuperación no engaña cuando el correo no existe (`H-AUT-02`).
- **Estado inicial:** Sesión limpia, sin token; `CTA-VEN2` activa con `intentos_fallidos = 0`; doble SMTP captura correos en memoria.
- **Datos sintéticos:** Clave incorrecta `WrongPass99*`; correo inexistente `noexiste.uat@minimarket.test`.
- **Acciones en lenguaje del usuario:**
  1. Abrir `/login`, ingresar `uat.vendedor2@minimarket.test` y clave incorrecta `WrongPass99*`, pulsar `Iniciar Sesión`.
  2. Verificar que la página **NO** se recarga, que aparece visible `"Credenciales incorrectas"` y que el correo tecleado permanece en el campo (`H-AUT-20`).
  3. Repetir hasta alcanzar el 5.º fallo consecutivo → verificar que aparece visible `"Cuenta bloqueada temporalmente. Intente en 15 minutos."` sin recarga destructiva.
  4. Abrir `/reset-password`, solicitar código para `noexiste.uat@minimarket.test`: verificar en versión objetivo (`DEC-AUT-02`) que el paso 2 mantiene redacción condicional honesta mostrando el correo tecleado (sin afirmar categóricamente que el correo salió).
  5. En `/reset-password` con la cuenta bloqueada `CTA-VEN2`, intentar confirmar código (`401`): verificar que el aviso de bloqueo se muestra **en `/reset-password`** sin expulsar silenciosamente a `/login` (`H-AUT-20`). *(Desbloquear/limpiar `CTA-VEN2` al finalizar.)*
- **Resultado visible:**
  - *Positivo:* Todos los avisos `401` se leen claramente en la pantalla donde ocurrió el error; el correo digitado no se pierde; paso 2 de recuperación explica la condición real.
  - *Negativo:* En versión corregida **NO** ocurre `window.location.href = '/login'` durante fallos de `/auth/login` ni `/auth/reset-password`; el doble SMTP **NO** envía correo para `noexiste.uat@minimarket.test`.
- **Efecto en registros relacionados:** `Usuario(CTA-VEN2).bloqueo_hasta` poblado tras 5 fallos; cero envíos SMTP a correos inexistentes.
- **Evidencia que guardar:** Capturas del mensaje `"Credenciales incorrectas"`, del aviso de bloqueo en `/login` y en `/reset-password`, y conteo de recargas de navegación (`0`).
- **Vínculos:** `CA-AUT-01`, `CA-AUT-03`, `CA-AUT-04` · `H-AUT-02`, `H-AUT-20`, `H-AUT-22`, `MAP-AUT-02` · `DEC-AUT-02` (`pendiente`) · `PI-AUT-02`.
- **Recuperación del empleado:** Al ver por qué falló (clave incorrecta o minutos restantes de bloqueo), corrige su contraseña sin reintentar a ciegas ni bloquear toda la tienda.

---

### <a id="uat-cfg-01"></a>UAT-CFG-01 · Configuración del negocio sin respaldo `EMPRESA DE PRUEBA` y reflejo en PDFs

- **Clasificación:** `exigir nueva conducta` (`H-CFG-01`, `H-REP-23`, `MAP-CFG-01`) + `condicionado a DEC-CFG-01` / `DEC-DOC-01` (RUC 10 vs 20 y series)
- **Estado de ejecución:** `guion diseñado` · Ensayo simulado: `pendiente` · Aceptación usuario real: `pendiente`
- **Rol(es) y cuentas:** `Administrador` (`CTA-ADM`) y `Gerente` (`CTA-GER`)
- **Objetivo desde el puesto:** Comprobar que nunca se emiten comprobantes con datos falsos de respaldo (`EMPRESA DE PRUEBA` / `99999999999`) si falla la carga de configuración, que las validaciones visuales coinciden con las de API (`Teléfono` marcado obligatorio, `IGV` entero), y que el nombre configurado se refleja tanto en comprobantes como en el PDF de `Reportes`.
- **Estado inicial:** Configuración con `MINIMARKET ENSAYO S.A.C.`, RUC `20000000001`, IGV `18`, `B001`, `F001`.
- **Datos sintéticos:** Nombre actualizado `MINIMARKET CENTRAL UAT S.A.C.`; prueba de fallo `500` en `GET /api/configuracion`; intento de `IGV = 18.5` y teléfono vacío.
- **Acciones en lenguaje del usuario:**
  1. **Fallo de carga en POS (`H-CFG-01`):** Forzar `500` en `GET /api/configuracion` al abrir `/ventas` con turno abierto. Comprobar en versión corregida que se muestra aviso de configuración no disponible e impide emitir PDF con `EMPRESA DE PRUEBA / 99999999999`.
  2. **Validaciones en `/configuracion`:** Con `CTA-ADM`, intentar guardar teléfono vacío y `IGV = 18.5` → verificar rechazo claro coherente en UI y API (`H-CFG-01`, `MAP-CFG-01`).
  3. **Actualización real y reflejo en PDFs:** Cambiar razón social a `MINIMARKET CENTRAL UAT S.A.C.`, guardar (`Configuración guardada correctamente`), recargar `F5`.
  4. Con `CTA-GER`, abrir `Reportes` y pulsar `Exportar PDF`: comprobar que el encabezado del PDF muestra **`MINIMARKET CENTRAL UAT S.A.C.`** en lugar del literal fijo `'MiniMarket'` (`H-REP-23`).
- **Resultado visible:**
  - *Positivo:* `MINIMARKET CENTRAL UAT S.A.C.` persiste tras `F5` y aparece en el PDF de Reportes y en nuevos comprobantes; `Teléfono` muestra indicador obligatorio y `IGV` rechaza decimales no enteros.
  - *Negativo:* **NUNCA** se imprime `EMPRESA DE PRUEBA` ni RUC `99999999999` en un comprobante tras fallo de red; **NUNCA** aparece `'MiniMarket'` fijo en el PDF de Reportes.
- **Efecto en registros relacionados:** `Configuracion(id=1)` actualizada con nueva razón social; comprobantes históricos previos mantienen su emisor original (cuando se resuelva `H-VEN-04`).
- **Evidencia que guardar:** Captura de aviso ante `500` en `/api/configuracion`, captura de validaciones, y PDF de Reportes mostrando `MINIMARKET CENTRAL UAT S.A.C.`.
- **Vínculos:** `CA-CFG-01`, `CA-REP-03`, `CA-VEN-05` · `H-CFG-01`, `H-REP-23`, `H-VEN-04`, `MAP-CFG-01` · `DEC-CFG-01`, `DEC-DOC-01`, `DEC-REP-03` (pendientes).
- **Recuperación del empleado:** Si falla la consulta de configuración o el guardado, reintenta desde la misma pantalla sin perder los datos editados.

---

## 7. Resumen cuantitativo y plantilla de registro de ejecución y aceptación humana

### 7.1 Conteo exacto de guiones y condicionamiento a `DEC-*`

| Bloque | IDs cubiertos | Cantidad | Exigibles de inmediato *(proteger / caracterizar / `DEC-QA-03` aceptada / bugs técnicos puros)* | Con rama objetivo condicionada a `DEC-*` pendiente |
|---|---|---|---|---|
| **Bloque 1 · E2E por rol (5 roles)** | `E2E-ROL-01` a `E2E-ROL-05` | **5** | 5 *(en variante actual / proteger)* | 5 (`E2E-ROL-01`→`DEC-AUT-01`; `E2E-ROL-02`→`DEC-USU-01`; `E2E-ROL-03`→`DEC-INV-01`/`DEC-DAS-01`; `E2E-ROL-04`→`DEC-CAJ-01`/`DEC-DOC-01`; `E2E-ROL-05`→`DEC-DAS-01`/`DEC-REP-02`/`DEC-CLI-01`) |
| **Bloque 2 · E2E comercial enlazado** | `E2E-COM-01` (5 pasos, S/ 3,50) | **1** | 1 *(variante actual S/ 500)* | 1 (`E2E-COM-01` variante objetivo S/ 100 → `DEC-CAJ-01`, rótulo PDF → `DEC-DOC-01`) |
| **Bloque 3 · UAT Caja y POS** | `UAT-CAJ-01..02`, `UAT-VEN-01..05` | **7** | 7 *(incl. `UAT-VEN-01` 100 % independiente)* | 6 (`UAT-CAJ-01`→`DEC-CAJ-02`; `UAT-CAJ-02`→`DEC-CAJ-03`; `UAT-VEN-02`→`DEC-CAJ-03`; `UAT-VEN-03`→`DEC-VEN-01`/`03`; `UAT-VEN-04`→`DEC-VEN-03`; `UAT-VEN-05`→`DEC-DOC-01`/`DEC-MSG-01`/`DEC-CFG-01`) |
| **Bloque 4 · Ronda QA minucioso** | `UAT-QA-01` a `UAT-QA-13` | **13** | 13 *(incl. `UAT-QA-03` **`CHG-01` / `DEC-QA-03` aceptada**, y `UAT-QA-04/06/07/08/09/10/11` exigibles de inmediato)* | 5 (`UAT-QA-01`→`DEC-QA-01`; `UAT-QA-02`→`DEC-QA-02`/`DEC-CLI-01`; `UAT-QA-05`→`DEC-VEN-02`; `UAT-QA-12`→`DEC-AUT-01`; `UAT-QA-13`→`DEC-REP-01..03`/`DEC-DAS-02`) |
| **Bloque 5 · UAT Almacén, Solicitudes, Acceso y Config.** | `UAT-INV-01..03`, `UAT-SOL-01`, `UAT-AUT-01`, `UAT-CFG-01` | **6** | 6 *(incl. `UAT-INV-02` 100 % técnico inmediato)* | 5 (`UAT-INV-01`→`DEC-INV-01`; `UAT-INV-03`→`DEC-INV-20`; `UAT-SOL-01`→`DEC-SOL-20`; `UAT-AUT-01`→`DEC-AUT-02`; `UAT-CFG-01`→`DEC-CFG-01`/`DEC-DOC-01`/`DEC-REP-03`) |
| **TOTAL** | **`6 E2E-*` + `26 UAT-*`** | **32** | **32** *(10 sin ninguna dependencia `DEC-*` pendiente + 22 con base inmediata y rama objetivo condicionada)* | **22** guiones con rama objetivo condicionada a `DEC-*` pendiente |

### 7.2 Plantilla de registro de ejecución y aceptación humana (para Fase 04 y examen presencial)

> **Instrucción de uso:** No marcar como `aprobado` ni rellenar `Aceptación por usuario real` con resultados generados por IA. Completar una fila por guion ejecutado sobre la **versión candidata**, registrando el SHA exacto, entorno desechable, enlace a evidencias (capturas + conciliación antes/después) y responsable humano.

| ID Guion | Rol(es) | `DEC-*` condicionante | Estado diseño (Fase 02) | Ensayo simulado / automatizado (SHA, entorno, fecha, resultado) | Aceptación por usuario real (fecha, responsable humano, dictamen) | Enlace a evidencia / incidencia |
|---|---|---|---|---|---|---|
| `E2E-ROL-01` | SuperAdmin | `DEC-AUT-01` *(parcial)* | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `E2E-ROL-02` | Administrador | `DEC-USU-01` *(parcial)* | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `E2E-ROL-03` | Almacenero | `DEC-INV-01`, `DEC-DAS-01` | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `E2E-ROL-04` | Vendedor | `DEC-CAJ-01`, `DEC-DOC-01` | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `E2E-ROL-05` | Gerente | `DEC-DAS-01`, `DEC-REP-02`, `DEC-CLI-01` | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `E2E-COM-01` | Alm → Ven → Adm/Ger | `DEC-CAJ-01`, `DEC-DOC-01` | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-CAJ-01` | Vendedor | **`DEC-CAJ-02`** | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-CAJ-02` | Admin / Gerente | `DEC-CAJ-03` *(parcial)* | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-VEN-01` | Vendedor | Ninguna *(independiente)* | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-VEN-02` | Vendedor | `DEC-CAJ-03` *(Caso D)* | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-VEN-03` | Vendedor / Gerente | `DEC-VEN-01`, `DEC-VEN-03` | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-VEN-04` | Admin / Gerente | `DEC-VEN-03` *(Yape)* | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-VEN-05` | Vendedor | `DEC-DOC-01`, `DEC-MSG-01`, `DEC-CFG-01` | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-QA-01` | Almacenero | `DEC-QA-01` | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-QA-02` | Admin / Gerente | `DEC-QA-02`, `DEC-CLI-01` | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-QA-03` | SuperAdmin *(CHG-01)* | Ninguna (`DEC-QA-03` aceptada) | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-QA-04` | Vendedor / Admin | Ninguna | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-QA-05` | Vendedor / Almacenero | `DEC-VEN-02` *(Escenario B)* | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-QA-06` | Vendedor 1 y 2 | Ninguna | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-QA-07` | Vendedor | Ninguna | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-QA-08` | SA / Admin / Almacenero | Ninguna *(cancelación pura)* | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-QA-09` | Almacenero / Vendedor | Ninguna | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-QA-10` | Admin / Gerente / Alm | Ninguna | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-QA-11` | Almacenero / Vendedor | Ninguna | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-QA-12` | Vendedor / SuperAdmin | `DEC-AUT-01` *(parcial)* | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-QA-13` | Gerente / Admin | `DEC-REP-01..03`, `DEC-DAS-02` | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-INV-01` | Almacenero | `DEC-INV-01` *(vence hoy)* | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-INV-02` | Almacenero | Ninguna | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-INV-03` | Almacenero / Vendedor | `DEC-INV-20` *(parcial)* | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-SOL-01` | Almacenero / Gerente | `DEC-SOL-20` | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-AUT-01` | Anónimo (`CTA-VEN2`) | `DEC-AUT-02` *(parcial)* | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |
| `UAT-CFG-01` | Admin / Gerente | `DEC-CFG-01`, `DEC-DOC-01`, `DEC-REP-03` | `guion diseñado` | `pendiente` | `pendiente` (sin firma humana) | — |

### 7.3 Espacio de dictámenes independientes de cierre (Fase 04 / examen presencial)

- **Dictamen 1 — Demostración académica:** Estado `pendiente` · SHA evaluado: `___` · Entorno: `___` · Alcance ofrecido: `___` · Responsable humano (Docente): `___` · Fecha: `___`.
- **Dictamen 2 — Apertura comercial:** Estado `pendiente` · SHA evaluado: `___` · Entorno: `___` · Bloqueos críticos abiertos (p. ej. `DEC-DOC-01` SUNAT, `DEC-CAJ-01`, `H-REP-01`, `H-VEN-01/20`, `H-CAJ-20`, `H-AUT-20`, `H-USU-20`, `H-TEC-01/20/21`): `___` · Responsable humano (Propietario): `___` · Fecha: `___`.
