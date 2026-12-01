# Especificación de Pruebas Unitarias (`PU-*`) e Integración con PostgreSQL (`PI-*`) · Fase 02

> **Propósito:** Especificación implementable lista para entrega a QA y ejecución automatizada en Fases 03 y 04 sobre `BeennSn/minimarket`. Consolida los cuatro informes de área (`docs/revision/areas/*.md`), la línea base Fase 01 (`120bc270b77333d8702fcfd493f48e769217429f`), la convención canónica de IDs y las reglas de `AGENTS.md`, `docs/Prompts/02-revision-negocio-y-plan.md`, `docs/Prompts/guion-aceptacion-minimarket.md` y `docs/Prompts/revision-qa-mensajes-y-excepciones.md`.
>
> | Atributo | Valor verificado |
> |---|---|
> | **Repositorio y rama** | `BeennSn/minimarket` · `codex/fase-02-revision` |
> | **SHA del código fuente referenciado (`main`)** | `d9a0153786dec603f433ae0b0ced213d9f472ecb` (abreviado `d9a01537`) |
> | **SHA de línea base Fase 01 (`fase-01`, `HEAD`)** | `120bc270b77333d8702fcfd493f48e769217429f` |
> | **Estado de ejecución en Fase 02** | **Diseñadas (pendientes de implementación en Fase 04).** Ninguna `PU-*` ni `PI-*` se ejecutó aún contra servidor ni PostgreSQL; las únicas evidencias previas ejecutadas son `CP-EVI-01..07` (Fase 01) y las expresiones puras aisladas en Node de `docs/revision/areas/ventas-caja.md#15`. |
> | **Entorno exigido para Fase 03/04** | `PU-*`: Vitest/Jest + React Testing Library/jsdom en Node sin BD ni red real. `PI-*`: Express + Supertest contra **PostgreSQL desechable real** (Docker/CI), esquema por migraciones/limpieza entre casos, datos 100 % sintéticos y dobles declarados para SMTP, RENIEC/SUNAT (`api.decolecta.com`) y código de barras. |

---

## 1. Resumen cuantitativo y criterios de exigibilidad

| Capa | Total especificadas | **100 % inmediatas** *(sin ninguna `DEC-*` pendiente)* | **Mixtas o condicionadas a `DEC-*` pendiente** *(base técnica/caracterización inmediata; conducta objetivo exigible al aceptar la `DEC-*`)* |
|---|---|---|---|
| **Pruebas Unitarias (`PU-*`)** | **28** (`7` Caja/Ventas · `7` Stock/Catálogo/Solicitudes · `7` Acceso/Seguridad/Usuarios/Clientes/Config · `7` Dashboard/Reportes/Logs/Mensajes) | **16** (`PU-CAJ-01`, `PU-VEN-01..03`, `PU-PRO-02`, `PU-INV-02..03`, `PU-AUT-01..02`, `PU-AUT-04`, `PU-USU-01`, `PU-CLI-01`, `PU-REP-02`, `PU-LOG-01`, `PU-MSG-01` [`CHG-01` / `DEC-QA-03` aceptada], `PU-MSG-03`) | **12** (`PU-CAJ-02` [`DEC-CAJ-01`], `PU-VEN-04` [`DEC-DOC-01`], `PU-VEN-05` [`DEC-CAJ-02`], `PU-PRO-01` [`DEC-QA-01`], `PU-INV-01` [`DEC-INV-01`], `PU-PRV-01` [`DEC-PRV-20`], `PU-SOL-01` [`DEC-SOL-20`], `PU-AUT-03` [`DEC-AUT-02`], `PU-CFG-01` [`DEC-CFG-01`], `PU-REP-01` [`DEC-REP-01`], `PU-DAS-01` [`DEC-DAS-01`], `PU-MSG-02` [`DEC-MSG-01`]) |
| **Pruebas de Integración PostgreSQL/API (`PI-*`)** | **19** (`6` Ventas · `2` Caja · `2` Inventario · `1` Solicitudes · `2` Reportes/Fechas · `2` Acceso/Permisos · `1` Catálogo · `1` Clientes · `1` Configuración · `1` Infraestructura/Health) | **6** (`PI-VEN-02` *[regla API sin turno, independiente de `DEC-CAJ-02`]*, `PI-VEN-04`, `PI-CAJ-01`, `PI-INV-02`, `PI-AUT-01`, `PI-TEC-01`) | **13** (`PI-VEN-01` [`DEC-CAJ-01`], `PI-VEN-03` [`DEC-VEN-02`], `PI-VEN-05` [`DEC-VEN-03`], `PI-VEN-06` [`DEC-VEN-02`], `PI-CAJ-02` [`DEC-CAJ-01`/`03`], `PI-INV-01` [`DEC-INV-01`/`20`], `PI-SOL-01` [`DEC-SOL-20`], `PI-CAT-01` [`DEC-PRV-20`], `PI-REP-01` [`DEC-REP-01`], `PI-REP-02` [`DEC-DAS-02`], `PI-AUT-02` [`DEC-AUT-01`/`02`], `PI-CLI-01` [`DEC-CLI-01`], `PI-CFG-01` [`DEC-CFG-01`]) |

> **Nota sobre el caso guía del prompt (`DEC-CAJ-02` vs regla API):** **`PI-VEN-02`** (venta intentada sin turno abierto) es **inmediata e independiente** de `DEC-CAJ-02` porque protege una regla inviolable vigente del servidor. En cambio, la aserción de nuevo mensaje/UX en **`PU-VEN-05`** (y `UAT-CAJ-01`) solo se vuelve exigible cuando se resuelva `DEC-CAJ-02`; mientras tanto, `PU-VEN-05` puede correr en modo `caracterizar actual` documentando `H-CAJ-02` y `H-CAJ-21`.
>
> **Reglas transversales de diseño aplicadas:** particiones de equivalencia y valores frontera (vacío `""`, solo espacios `"   "`, `0`, `-1`, `1`, límite, límite+1, decimales con coma `"6,99"`/`"3,50"` y punto `"6.99"`, aritmética IEEE-754 `3 × 1.10`, texto mezclado `"500abc"`, identificadores con cero inicial `"001234"`, texto con tilde/ñ/apóstrofo `"Café d'Ensayo Ñ"`, `null`, `undefined`, `true`, `false`); aserciones **positivas y negativas** en cada prueba; verificación explícita de **efectos que DEBEN ocurrir** y **efectos que NO DEBEN ocurrir**.

---

## 2. Catálogo de Pruebas Unitarias (`PU-*` — 28 especificaciones)

### 2.1 Bloque A · Caja y Ventas (`PU-CAJ-01..02`, `PU-VEN-01..05`)

#### <a id="pu-caj-01"></a>`PU-CAJ-01` · Cálculo puro de arqueo y resumen de turno
- **Objetivo / exigibilidad:** `proteger correcto` · **Inmediata** (amplía `CP-EVI-01..03`).
- **IDs vinculados:** `FL-CAJ-02`, `FL-CAJ-04`, `RN-CAJ-02`, `RN-CAJ-04`, `CA-CAJ-02`, `CA-CAJ-04`, `CP-EVI-01..03`.
- **Función y coordenadas (`d9a01537`):** `calcularResumenTurno` en `server/services/caja.service.js:6-30` y `client/src/utils/caja.js:11-28`.
- **Entradas y frontera:**
  1. Caso guion del empresario: `[{ tipo: 'Apertura', metodo: 'Efectivo', monto: '100.00' }, { tipo: 'Venta', metodo: 'Efectivo', monto: '7.00' }]` (apertura contada una sola vez).
  2. Venta Yape: Apertura `100.00` + Venta `Yape` `7.00`.
  3. Anulación espejo en Efectivo y en Yape (regreso a `100.00` / `0.00`).
  4. Combinación con `Ingreso` (`50.00`), `Egreso` (`20.00`), múltiples decimales (`0.10`, `0.20`, `3.30`) y lista vacía `[]`.
  5. Diferencias de cierre: contado igual (`0.00`), sobrante (`+2.50`), faltante (`-1.75`).
- **Dobles / mocks:** Ninguno (funciones puras).
- **Salida o error esperado:** Ambos helpers (cliente y servidor) devuelven resultados **idénticos**: caso 1 → `esperado_efectivo = 107`, `esperado_yape = 0`, `ventas_efectivo = 7`; caso 2 → `100` y `7`; caso 3 → `100` y `0`; caso 4 → `130` efectivo sin deriva flotante (`0.10 + 0.20 = 0.30`); lista vacía → todos en `0` sin `NaN`.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** mantenerse paridad exacta cliente ↔ servidor y contar `Apertura` una sola vez. **NO DEBE** mutar el arreglo de entrada ni producir `NaN` o imprecisión binaria.

#### <a id="pu-caj-02"></a>`PU-CAJ-02` · Validación estricta de montos de apertura, cierre y movimientos en Caja
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Mixta:** rechazo de cadenas sucias y overflow `DECIMAL(10,2)` es **inmediata** (`H-CAJ-22`); umbral mínimo `S/ 100` vs `S/ 500` es **condicionado a `DEC-CAJ-01`** (`caracterizar actual` hoy con `500`).
- **IDs vinculados:** `H-CAJ-01`, `H-CAJ-22`, `DEC-CAJ-01`, `FL-CAJ-01`, `FL-CAJ-03`, `RN-CAJ-01`, `RN-CAJ-03`, `CA-CAJ-01`, `CP-CAJ-21`.
- **Función y coordenadas (`d9a01537`):** validación de `monto_inicial`, `monto_contado_*` y `monto` en `server/controllers/caja.controller.js:11,32-38,88-96,225-232` y helper extraído en refactor.
- **Entradas y frontera:** `""`, `"   "`, `null`, `undefined`, `-0.01`, `0`, `99.99`, `100.00`, `499.99`, `500.00`, `5000.00`, `5000.01`, `99999999.99`, `100000000.00`, `"500abc"`, `"100,50"`, `Infinity`, `NaN`, `true`, `false`.
- **Dobles / mocks:** Doble de `Configuracion` (si `DEC-CAJ-01` elige mínimo configurable) y mock de `req`/`res` si se prueba el controlador directo.
- **Salida o error esperado:** Rechazo `400` con mensaje claro para `"500abc"`, `NaN`, `Infinity`, `null`, `""`, `-0.01`, `true`, `false`, `>= 100000000.00` (y `> 5000` o `<= 0` en movimientos). Con `DEC-CAJ-01 = S/ 100`: `99.99` rechazado, `100.00` aceptado. *(En caracterización actual `d9a01537`: `499.99` rechazado y `"500abc"` erróneamente aceptado por `parseFloat`).*
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** rechazar antes de abrir transacción. **NO DEBE** invocar `Turno.create` ni `MovimientoCaja.create` ante entrada inválida.

#### <a id="pu-ven-01"></a>`PU-VEN-01` · Aritmética exacta en centavos enteros para totales, recibido y vuelto
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (defecto técnico puro `H-VEN-20`, reproducido en Node).
- **IDs vinculados:** `H-VEN-20`, `FL-VEN-01`, `RN-VEN-02`, `CA-VEN-02`, `CP-VEN-24`.
- **Función y coordenadas (`d9a01537`):** acumulación y comparación de montos en `server/controllers/venta.controller.js:151,159,199-200,210` (`registrar`) y `client/src/modules/ventas/VentasPage.jsx:404-405,434,1049-1052`.
- **Entradas y frontera:**
  - `3 × 1.10` con recibido `3.30` (caso fallido reproducido: `3.3000000000000003 > 3.30`).
  - `7 × 1.10` con recibido `7.70` (caso fallido reproducido).
  - `1 × 0.10 + 1 × 0.20` con recibido `0.30`.
  - Caso guion: `2 × 3.50 = 7.00` con recibido `6.99` (insuficiente, falta `0.01`), `7.00` (exacto, vuelto `0.00`), `10.00` (vuelto `3.00`).
  - Múltiples líneas con céntimos (`0.99 × 3 + 1.01 × 2 = 4.99`) y monto recibido vacío/`0`/`-1`.
- **Dobles / mocks:** Ninguno (función pura de cálculo monetario en centavos enteros).
- **Salida o error esperado:** `3 × 1.10` produce `330` centavos (`3.30`), `recibido >= total` es `true` y `vuelto === 0.00`. `6.99` vs `7.00` marca insuficiente con `faltan = 0.01`. Jamás se produce `"Faltan S/. 0.00"` o `"Faltan S/ 0.00"`.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** concordar al céntimo entre cálculo UI y servidor. **NO DEBE** rechazar pagos exactos ni redondear silenciosamente un faltante real de `0.01`.

#### <a id="pu-ven-02"></a>`PU-VEN-02` · Sanitización y pegado de montos locales (coma decimal, separadores y selección)
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (defecto reproducido `H-VEN-24`).
- **IDs vinculados:** `H-VEN-24`, `FL-VEN-01`, `FL-CAJ-01`, `RN-VEN-02`, `CA-VEN-02`, `CP-VEN-24` (guion § 3 campo «Importe recibido»).
- **Función y coordenadas (`d9a01537`):** `sanitizarMontoRecibido` en `client/src/modules/ventas/VentasPage.jsx:20-38`, `sanitizarMonto` en `client/src/utils/format.js:56-74` y manejadores `onPaste` en `VentasPage.jsx` y `CajaPage.jsx:20-24`.
- **Entradas y frontera:** `"6,99"`, `"6.99"`, `"7,00"`, `"10.00"`, `"1,200.50"`, `"1.200,50"`, `"S/ 10.50"`, `"S/. 10,50"`, `"7.129"` (3 decimales), `"1e5"`, `"-5"`, `"abc"`, `""`, `"   "`, `"10..50"`, pegado sobre texto seleccionado (`selectionStart=0, selectionEnd=4`).
- **Dobles / mocks:** Evento sintético de portapapeles (`ClipboardEvent` en jsdom).
- **Salida o error esperado:** `"6,99"` → `"6.99"` (NUNCA `"699"`); `"1.200,50"` → `"1200.50"` (NUNCA `"1.20"`); `"S/ 10.50"` → `"10.50"`; `"7.129"` truncado o rechazado con aviso explícito según contrato (sin multiplicar ×100); `"1e5"` y letras descartados; pegar sobre selección **reemplaza** la selección en lugar de concatenar al final.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** preservar el valor numérico real introducido por el usuario. **NO DEBE** multiplicar silenciosamente por 100 ni aceptar notación científica `1e5`.

#### <a id="pu-ven-03"></a>`PU-VEN-03` · `stockVendible`, escaneo sin stock vigente y reinicio de confirmación Yape al editar carrito
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-VEN-06`/`MAP-PRO-20`, `H-VEN-22`).
- **IDs vinculados:** `H-VEN-06`, `H-VEN-22`, `MAP-PRO-20`, `FL-VEN-01`, `FL-VEN-02`, `FL-VEN-03`, `RN-VEN-01`, `RN-VEN-03`, `CA-VEN-01`, `CP-VEN-25`.
- **Función y coordenadas (`d9a01537`):** `stockVendible`, `buscarPorCodigo`, `agregarAlCarrito`, `cambiarCantidad` y estado `yapeVerificado`/`nroAutorizacion` en `client/src/modules/ventas/VentasPage.jsx:272-279,374-402,1104-1126`.
- **Entradas y frontera:**
  1. Producto escaneado con `{ stock: 10, stock_vigente: 0 }` (100 % vencido) y con `{ stock: 8, stock_vigente: 8 }`.
  2. Cantidades en carrito con stock vigente `8`: `""`, `0`, `-1`, `1`, `8`, `9`, `1.5`, `"abc"`.
  3. Secuencia Yape: agregar 1 unidad a `S/ 10.00` → confirmar Yape con referencia `"001234"` (conservando ceros iniciales como string) → modificar cantidad a 2 (`S/ 20.00`) o añadir otro producto.
- **Dobles / mocks:** Mock de `axios` para `/productos/activos`, `/productos/codigo/:codigo` y `/caja/activo` (turno abierto).
- **Salida o error esperado:**
  1. Con `stock_vigente === 0`: el escaneo muestra aviso comprensible de producto sin stock vigente y **no** lo añade al carrito; `cambiarCantidad` jamás usa fallback `0 || 99`.
  2. Con stock `8`: `1` y `8` aceptados; `0`/`-1`/`9`/`1.5`/`abc` bloqueados o acotados con mensaje claro.
  3. Al modificar el carrito tras confirmar Yape: `yapeVerificado` vuelve a `false`, desaparece `"Pago Yape/Plin confirmado"` y se exige reconfirmar el nuevo total. Referencia `"001234"` mantiene longitud 6 y ceros iniciales.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** bloquear en UI antes de cobrar y resetear confirmación Yape. **NO DEBE** disparar `POST /api/ventas` ni mostrar confirmación verde sobre un monto no verificado.

#### <a id="pu-ven-04"></a>`PU-VEN-04` · Comprobante PDF local: fecha `America/Lima` en QR, ceros iniciales y rótulo sin promesa tributaria falsa
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Condicionada a `DEC-DOC-01`** para redacción final definitiva (corrección de fecha UTC `H-VEN-04` y preservación `"001234"` son **inmediatas**).
- **IDs vinculados:** `H-VEN-03`, `H-VEN-04`, `H-VEN-23`, `H-CFG-01`, `DEC-DOC-01`, `DEC-MSG-01`, `FL-VEN-05`, `RN-VEN-05`, `CA-VEN-05`, `CP-EVI-07`.
- **Función y coordenadas (`d9a01537`):** `generarDatosQR`, `generarResumen`, `numeroALetras` y generador HTML/PDF en `client/src/utils/comprobante.js:15-59,111-179,195-318`.
- **Entradas y frontera:**
  - Venta sintética a las `2026-11-30T20:30:00-05:00` (`2026-12-01T01:30:00Z`), total `S/ 7.00`, IGV `18 %`, serie `B001-00000001`, referencia Yape `"001234"`, empresa sintética `"Bodega Ensayo SAC"`.
  - Variante con `TZ=UTC` en el proceso Node/jsdom.
  - Variante sin integración OSE/SEE (modo actual) y reimpresión usando snapshot guardado frente a `Configuracion` modificada.
- **Dobles / mocks:** Mock de `html2pdf.js` y `qrcode`; reloj/zona UTC forzada.
- **Salida o error esperado:**
  1. Fecha dentro de `generarDatosQR` es `2026-11-30` (hora `America/Lima`), coincidente con la fecha impresa y **nunca** `2026-12-01`.
  2. Referencia `"001234"` se conserva literal con ceros iniciales.
  3. Sin bandera de CPE SUNAT certificado, el HTML generado **NO contiene** `"BOLETA DE VENTA ELECTRÓNICA"`, `"FACTURA ELECTRÓNICA"` ni `"Consérvela para efectos tributarios"`; rotula comprobante interno sin validez tributaria (conforme a `DEC-DOC-01`).
  4. Al cambiar `Configuracion` externa, reimprimir usando el snapshot de `Venta` produce el mismo emisor e IGV original.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** entregar HTML consistente con los montos y zona Perú. **NO DEBE** emitir afirmación legal falsa ni perder ceros iniciales.

#### <a id="pu-ven-05"></a>`PU-VEN-05` · Máquina de 4 estados de turno ante error temporal de `GET /api/caja/activo` en POS y Mi Caja
- **Objetivo / exigibilidad:** `caracterizar actual` (inmediata) / `exigir nueva conducta` (**condicionada a `DEC-CAJ-02`** — caso obligatorio del prompt).
- **IDs vinculados:** `H-CAJ-02`, `H-CAJ-21`, `MAP-CAJ-03`, `DEC-CAJ-02`, `FL-CAJ-01`, `FL-CAJ-02`, `RN-CAJ-02`, `CA-CAJ-02`, `CA-MSG-09`, `CA-MSG-11`, `CP-VEN-22`.
- **Función y coordenadas (`d9a01537`):** `cargarTurno` y render condicional en `client/src/modules/ventas/VentasPage.jsx:221-240,429,898-908` y `client/src/modules/caja/CajaPage.jsx:66-75,139-160`.
- **Entradas y frontera:** Simular los 4 desenlaces de `GET /api/caja/activo`: (1) promesa pendiente (`cargando`), (2) fallo HTTP `503` o error de red (`error`), (3) HTTP `200` con `{ turno: null }` (`sin_turno`), (4) HTTP `200` con turno abierto (`abierto`), y transición `error → clic en "Reintentar verificación" → abierto`.
- **Dobles / mocks:** Mock de `axios` y `AuthContext` (rol `Vendedor`).
- **Salida o error esperado (objetivo tras `DEC-CAJ-02`):**
  - En `cargando`: botón `"Realizar Venta"` deshabilitado con estado de verificación.
  - En `error`: en `/ventas` muestra aviso honesto de fallo temporal + botón `"Reintentar verificación"`, permite armar el carrito, mantiene `"Realizar Venta"` deshabilitado y **NUNCA** muestra `"No puedes realizar ventas porque no tienes un turno de caja abierto"`. En `/caja` muestra solo el error + reintento y **NUNCA** renderiza simultáneamente `"No tienes un turno abierto"` ni el formulario `"Abrir turno"`.
  - Tras reintentar con `200` turno abierto: el banner de error desaparece y habilita el cobro normalmente.
  - Solo en `200` con `turno: null` aparece el aviso real de sin turno.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** preservar el carrito durante la recuperación. **NO DEBE** enviar `POST /api/ventas` ni `POST /api/caja/abrir` mientras el estado sea `cargando` o `error`. *(Nota: la regla del backend se prueba independientemente en [`PI-VEN-02`](#pi-ven-02)).*

---

### 2.2 Bloque B · Catálogo, Almacén, Lotes, Inventario y Reposición (`PU-PRO-01..02`, `PU-INV-01..03`, `PU-PRV-01`, `PU-SOL-01`)

#### <a id="pu-pro-01"></a>`PU-PRO-01` · `barcodeService`: distinción entre ausencia confirmada, caída total y fallo parcial
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Condicionada a `DEC-QA-01`** para redacción de fallo parcial (la separación de estados en el servicio para `H-QA-01` es **inmediata**).
- **IDs vinculados:** `H-QA-01`, `DEC-QA-01`, `FL-PRO-03`, `RN-PRO-03`, `CA-PRO-03`, `CP-EVI-04`.
- **Función y coordenadas (`d9a01537`):** `buscarPorCodigoExterno` en `server/services/barcodeService.js:22-51` y `buscarInfoExterna` en `server/controllers/producto.controller.js:123-169` + manejo en `ProductosPage.jsx:102-127`.
- **Entradas y frontera:**
  1. Código válido `"7750123456789"` con 1.ª fuente devolviendo coincidencia (debe cortar sin llamar fuentes 2 y 3).
  2. Código válido con las 3 fuentes respondiendo `200`/`404` de ausencia confirmada.
  3. Código válido con las 3 fuentes fallando (timeout `AbortError`, rechazo de red, HTTP `503`).
  4. Fallo parcial: 1 fuente falla con `503` y 2 confirman ausencia; y variante donde fuente 1 falla y fuente 2 acierta.
  5. Fronteras de formato en controlador: 5 dígitos (`"12345"`), 6 dígitos (`"001234"`), 14 dígitos, 15 dígitos, letras (`"ABC123"`).
- **Dobles / mocks:** Doble controlado de `global.fetch` y mock de `Producto.findOne` (local = `null`).
- **Salida o error esperado:**
  - Caso 1 y 4b: `{ encontrado: true, estado: 'encontrado', ... }`.
  - Caso 2: `{ encontrado: false, estado: 'no_encontrado' }`.
  - Caso 3: `{ encontrado: false, estado: 'servicio_no_disponible' }` (NUNCA indistinguible del caso 2).
  - Caso 4a: `{ encontrado: false, estado: 'parcial' }` con detalle de fuentes fallidas.
  - En UI: códigos de 5/15 dígitos o letras muestran el motivo `400` real (no «No se pudo consultar») y el borrador escrito del usuario se conserva.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** respetar el timeout y distinguir ausencia de fallo. **NO DEBE** escribir en BD ni sobrescribir campos ya editados si llega una respuesta tardía cancelada.

#### <a id="pu-pro-02"></a>`PU-PRO-02` · `sanitizarPrecio`, validación de ficha de producto y `codigo_barras: null`
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-PRO-01`, `H-PRO-20`).
- **IDs vinculados:** `H-PRO-01`, `H-PRO-20`, `DEC-CAT-20`, `FL-PRO-02`, `RN-PRO-02`, `CA-PRO-02`, `CP-PRO-02`.
- **Función y coordenadas (`d9a01537`):** `sanitizarPrecio` y `onPaste` en `client/src/modules/productos/ProductosPage.jsx:29-47,317-321`; `sanitizarMonto` en `client/src/utils/format.js:56-74`; validación en `server/controllers/producto.controller.js:189-335` (`crear`, `actualizar`).
- **Entradas y frontera:**
  - Precio UI/API: `"3.50"`, `"3,50"`, `"0"`, `"-1"`, `"0.01"`, `"999999.99"`, `"1000000"`, `"abc"`, `""`, `null`, `NaN`.
  - Nombre/marca: `""`, `"   "`, `"Café d'Ensayo Ñ"`, longitud límite y límite+1.
  - `actualizar` con `{ codigo_barras: null }` o `{ codigo_barras: "" }` cuando ya existe otro producto con `codigo_barras: null`.
- **Dobles / mocks:** Mock de modelo `Producto` (`findByPk`, `findOne`, `update`).
- **Salida o error esperado:** `"3,50"` → `"3.50"` (NUNCA `"350"`); `actualizar` rechaza con `400` precios `<= 0`/`NaN` y nombre/marca vacíos (nunca `500`); cuando `codigo_barras` es `null` o vacío, `actualizar` **NO ejecuta** búsqueda de duplicado `where: { codigo_barras: null }` y guarda normalmente.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** preservar nombre con tilde/ñ/apóstrofo. **NO DEBE** bloquear productos sin código de barras ni lanzar `500`.

#### <a id="pu-inv-01"></a>`PU-INV-01` · `validarFechaVencimiento` y consistencia de frontera «vence hoy» en hora Perú
- **Objetivo / exigibilidad:** `caracterizar actual` (inmediata) / `exigir nueva conducta` (**condicionada a `DEC-INV-01`**).
- **IDs vinculados:** `H-INV-01`, `DEC-INV-01`, `FL-INV-01`, `FL-PRO-01`, `RN-INV-01`, `CA-INV-01`, `CP-INV-23`.
- **Función y coordenadas (`d9a01537`):** `validarFechaVencimiento` en `server/controllers/inventario.controller.js:34-47`, `hoyPeru` en `server/utils/fechas.js:31-33`, `estadoLote` en `client/src/modules/productos/ProductosPage.jsx:428,859-861`.
- **Entradas y frontera:** Con reloj fijado a `2026-11-30T20:00:00-05:00` (`2026-12-01T01:00:00Z`, cruce UTC):
  - `fecha_vencimiento`: ayer (`2026-11-29`), **hoy Perú (`2026-11-30`)**, mañana (`2026-12-01`), `+15 años` exactos (`2041-11-30`), `+15 años + 1 día` (`2041-12-01`), `null` con `maneja_vencimiento = true`, `null` con `maneja_vencimiento = false`, `"2026-02-30"`, `"abc"`.
- **Dobles / mocks:** Reloj falso (`vi.useFakeTimers` / `jest.useFakeTimers`) en `TZ=UTC`.
- **Salida o error esperado:** `hoyPeru()` devuelve `'2026-11-30'` incluso a las 20:00 Lima bajo `TZ=UTC`. Ayer y `+15 años + 1 día` siempre rechazados (`400`); no perecedero acepta `null`. Para **hoy (`2026-11-30`)**, todas las funciones (entrada, stock vigente, baja y alertas de Productos) deben devolver exactamente la misma clasificación acordada en `DEC-INV-01` (Opción A recomendada: `<= hoy` vencido e inaceptable como alta nueva).
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** eliminar la contradicción entre alta, venta, baja y alertas. **NO DEBE** depender de la zona horaria del host UTC.

#### <a id="pu-inv-02"></a>`PU-INV-02` · Validación estricta de cantidades enteras en Entradas, Bajas, Ajustes y Solicitudes
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-INV-20`, `MAP-SOL-20`, `DEC-CAT-20`).
- **IDs vinculados:** `H-INV-20`, `H-SOL-01`, `MAP-SOL-20`, `DEC-CAT-20`, `FL-INV-01..03`, `FL-SOL-01`, `FL-SOL-03`, `RN-INV-03`, `CA-INV-03`.
- **Función y coordenadas (`d9a01537`):** parseo de `cantidad`, `cantidad_contada` y `cantidad_recibida` en `server/controllers/inventario.controller.js:63,185,311-323,433,572-578`.
- **Entradas y frontera:** `""`, `"   "`, `null`, `undefined`, `false`, `true`, `"abc"`, `-1`, `0`, `"0"`, `1`, `6.5`, `"6.5"`, `10`, `Number.MAX_SAFE_INTEGER`.
- **Dobles / mocks:** Mocks de modelos y `sequelize.transaction` (para asegurar rechazo antes de iniciar transacción).
- **Salida o error esperado:**
  - En `registrarAjuste` (`cantidad_contada`): `""`, `"   "`, `null`, `undefined`, `false`, `true`, `-1`, `6.5`, `"abc"` → **`400`** (NUNCA se coerciona a `0` ni vacía el stock); `0` explícito (numérico o `"0"` válido según contrato) sí se acepta cuando el conteo físico real es cero.
  - En `registrarEntrada`, `registrarBaja`, `crearSolicitud` y `completarSolicitud`: `""`, `null`, `false`, `true`, `0`, `"0"`, `-1`, `6.5`, `"abc"` → **`400`** (NUNCA `true → 1`, `0 → solicitud.cantidad`, `6.5 → 6` ni `"abc" → 500`).
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** fallar de forma rápida con `400`. **NO DEBE** abrir transacción ni invocar `consumirStockFIFO` o `crearLote`.

#### <a id="pu-inv-03"></a>`PU-INV-03` · Separación `POST`/`GET`, guardia `enviandoRef` y preservación de filtros ante sondeo 15 s en Inventario
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-INV-03`, `H-INV-21`, `H-INV-22`, `DEC-CAT-20`).
- **IDs vinculados:** `H-INV-03`, `H-INV-21`, `H-INV-22`, `FL-INV-01..04`, `FL-TEC-02`, `RN-INV-01`, `RN-INV-04`, `CA-INV-01`, `CA-INV-04`, `CA-TEC-02`.
- **Función y coordenadas (`d9a01537`):** `cargarDatos`, `productosElegiblesEntrada`, `registrarEntrada`/`Baja`/`Ajuste` y `limpiarFiltros*` en `client/src/modules/inventario/InventarioPage.jsx:76-255,278-318,397-418` + `StockSyncContext.jsx:31-45`.
- **Entradas y frontera:**
  1. `POST /api/inventario/entradas` devuelve `201` y el `GET` de refresco posterior falla con `500`.
  2. Doble clic síncrono en «Registrar Entrada» / «Registrar Baja» / «Registrar Ajuste».
  3. Almacenero filtra historial de Entradas a un rango vacío → revisar selector de primeras cargas; luego dispara evento de sondeo `stockVersion++` (15 s / foco de pestaña).
  4. Cambio rápido de producto A → producto B en pestaña Bajas con respuesta de lotes de A resuelta después de B.
- **Dobles / mocks:** Mock de `axios`, `AuthContext` (`Almacenero`), `StockSyncContext` con `vi.useFakeTimers`.
- **Salida o error esperado:**
  1. Muestra aviso diferenciado («Guardado, pero no se pudo actualizar la lista...») y **NUNCA** `"Error al registrar entrada"`.
  2. Dos clics rápidos disparan exactamente **1** `POST`.
  3. Filtrar Entradas no hace reaparecer productos ya cargados en el selector de primeras cargas; el sondeo de 15 s conserva los filtros activos en lugar de pisarlos.
  4. La respuesta tardía de lotes de A se descarta (`AbortController`/versión) y solo se muestran lotes de B.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** aislar errores de lectura de escrituras ya confirmadas. **NO DEBE** inducir reenvíos duplicados ni mezclar lotes de otro producto.

#### <a id="pu-prv-01"></a>`PU-PRV-01` · Validación de contacto E.164, escape `Op.iLike`, carrera de RUC y política de prefijo en Proveedores/Categorías
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Mixta:** E.164, escape `%`/`_`, `AbortController` y distinción red caída vs 404 son **inmediatas**; aceptación/bloqueo de RUC prefijo `10` es **condicionada a `DEC-PRV-20`**.
- **IDs vinculados:** `H-PRV-20`, `H-CAT-20`, `MAP-PRV-20`, `DEC-PRV-20`, `DEC-CAT-20`, `FL-PRV-01`, `FL-CAT-01`, `RN-PRV-01`, `RN-CAT-01`.
- **Función y coordenadas (`d9a01537`):** `contactoInvalido` en `server/controllers/proveedor.controller.js:11-26,58-60`; escape de búsqueda en `categoria.controller.js:28,56`; `verificarRuc` en `client/src/modules/proveedores/ProveedoresPage.jsx:30-137`.
- **Entradas y frontera:**
  - Teléfonos/emails: vacío (opcional), celular PE válido (`+51987654321`), inválido (`+51123`), email válido sintético (`proveedor@ejemplo.test`), inválido (`sin-arroba`).
  - Categoría/proveedor con comodines SQL: `"100% Natural"`, `"Snack_Local"`, `"Café d'Ensayo"`, duplicado `"BEBIDAS"` vs `"bebidas"`.
  - RUC: 10 dígitos, 12 dígitos, prefijo `10`, `15`, `20`, `99`; fallo de red (`!err.response`) vs `404`; respuesta tardía RUC A tras consultar RUC B.
- **Dobles / mocks:** Mock de `axios` con promesas diferidas para RUC A y RUC B; mock de modelos Sequelize.
- **Salida o error esperado:** Escape correcto de `%` y `_` en búsquedas `iLike`; red caída muestra aviso de indisponibilidad (no `"No se encontró información para ese RUC"`); respuesta tardía de RUC A se descarta y **jamás** sobreescribe razón social de RUC B; prefijo RUC consistente en UI y API según `DEC-PRV-20`.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** impedir cruzar RUC B con razón social A. **NO DEBE** habilitar `Guardar` sobre un RUC inconsistente ni silenciar errores previos al recargar.

#### <a id="pu-sol-01"></a>`PU-SOL-01` · Precarga de proveedor en `ModalAprobar`, columna de resolución y límites de recepción en `SolicitudesPage`
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Mixta:** precarga de `solicitud.proveedor?.id` y etiqueta de columna (`H-SOL-20`) son **inmediatas**; edición de `cantidad_recibida` parcial/exceso es **condicionada a `DEC-SOL-20`**.
- **IDs vinculados:** `H-SOL-01`, `H-SOL-20`, `MAP-SOL-21`, `DEC-SOL-20`, `FL-SOL-02`, `FL-SOL-03`, `RN-SOL-02`, `RN-SOL-03`.
- **Función y coordenadas (`d9a01537`):** `ModalAprobar`, `ModalCompletar` y tabla en `client/src/modules/solicitudes/SolicitudesPage.jsx:156-167,328-462,535-575`.
- **Entradas y frontera:** Solicitud pendiente con `solicitud.proveedor = { id: 4, nombre: 'Dist. Ensayo' }` mientras `producto.proveedor = null`; solicitud rechazada por Gerente; recepción con cantidad `6` de `10`, `10` de `10`, `11` de `10`, `0`, `-1`; error inicial de carga `GET /inventario/solicitudes`.
- **Dobles / mocks:** Mock de `axios` y `AuthContext` (`Gerente`, `Almacenero`).
- **Salida o error esperado:** `ModalAprobar` inicializa el selector en `proveedorId = '4'` (no vacío ni `"Sin proveedor registrado"`); la columna de auditoría no etiqueta al rechazador como «Aprobado por»; error inicial no renderiza simultáneamente `"No hay solicitudes registradas"`; recepción respeta la política de `DEC-SOL-20`.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** conservar el proveedor sugerido al abrir el modal. **NO DEBE** enviar doble petición (`enviandoRef` preservado).

---

### 2.3 Bloque C · Acceso, Seguridad, Usuarios, Clientes, Configuración y Logs (`PU-AUT-01..04`, `PU-USU-01`, `PU-CLI-01`, `PU-CFG-01`)

#### <a id="pu-aut-01"></a>`PU-AUT-01` · Middleware `verificarToken` y herencia `verificarRol` ante fallo BD, baja y versión de sesión
- **Objetivo / exigibilidad:** `proteger correcto` (herencia `SuperAdmin`→`Administrador`) + `exigir nueva conducta` (`503` ante fallo BD) · **Inmediata** (`H-AUT-21`).
- **IDs vinculados:** `H-AUT-01`, `H-AUT-21`, `DEC-AUT-01`, `FL-AUT-02`, `RN-AUT-02`, `CA-AUT-02`.
- **Función y coordenadas (`d9a01537`):** `verificarToken` y `verificarRol` en `server/middlewares/auth.middleware.js:13-81`.
- **Entradas y frontera:**
  1. Sin header `Authorization`, formato sin `Bearer`, token malformado, token expirado, firma con otro secreto.
  2. Token válido de usuario `activo = false` → `401` `cuenta_desactivada`.
  3. Token válido con `sv: 1` frente a BD `session_version: 2` → `401` `sesion_cerrada`.
  4. `Usuario.findByPk` lanza `SequelizeConnectionError` / error de red BD.
  5. `verificarRol(['Administrador'])` con `SuperAdmin` (permitido), `Administrador` (permitido), `Gerente`/`Vendedor`/`Almacenero` (`403`).
- **Dobles / mocks:** Mock de `Usuario.findByPk` y `req`/`res`/`next`; `JWT_SECRET` sintético de prueba.
- **Salida o error esperado:** Casos 1–3 → `401` con `motivo` exacto y `next` NO llamado; caso 4 (caída BD) → **`503`** (NUNCA `401` que cierre la sesión del usuario); caso 5 → `next()` solo para roles autorizados y `403` para el resto.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** distinguir error de autenticación de indisponibilidad de BD. **NO DEBE** invocar `next()` ante fallo ni aceptar `JWT_SECRET` vacío/indefinido.

#### <a id="pu-aut-02"></a>`PU-AUT-02` · Interceptor Axios 401 y resiliencia de `AuthContext`
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-AUT-20`, `H-AUT-23`, `MAP-AUT-02`).
- **IDs vinculados:** `H-AUT-20`, `H-AUT-23`, `MAP-AUT-02`, `FL-AUT-01`, `FL-AUT-02`, `FL-AUT-04`, `RN-AUT-01`, `CA-AUT-01`, `CA-AUT-04`.
- **Función y coordenadas (`d9a01537`):** interceptor de respuesta en `client/src/utils/axios.js:15-29` y lectura de `localStorage` en `client/src/context/AuthContext.jsx:13-73`.
- **Entradas y frontera:**
  1. Respuesta `401` originada en `POST /api/auth/login` (clave errónea o cuenta bloqueada).
  2. Respuesta `401` originada en `POST /api/auth/reset-password` (cuenta bloqueada).
  3. Respuesta `401` originada en `PATCH /api/usuarios/me/password` (clave actual incorrecta).
  4. Respuesta `401` en `GET /api/ventas` con `{ motivo: 'cuenta_desactivada', mensaje: '...' }`.
  5. `localStorage.usuario = "{json-corrupto"` al montar `AuthContext`.
- **Dobles / mocks:** Mock de adaptador Axios, `window.location` y `localStorage`.
- **Salida o error esperado:** Casos 1, 2 y 3 rechazan la promesa entregando el mensaje al formulario **sin** redirigir ni recargar `/login`; caso 4 limpia `token`/`usuario`, guarda `auth_logout_mensaje` y redirige a `/login`; caso 5 limpia el `localStorage` corrupto de forma segura sin lanzar excepción ni bucle de redirección.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** permitir ver errores de login y reset. **NO DEBE** borrar el correo escrito ni expulsar al usuario desde `/reset-password`.

#### <a id="pu-aut-03"></a>`PU-AUT-03` · `validatePassword`, recuperación de contraseña y mensaje condicional en `/reset-password`
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Mixta:** validación `password` no-string (`400`, no `500`) es **inmediata** (`H-AUT-22`); formato de código CSPRNG, orden BD→SMTP y textos de paso 2 son **condicionados a `DEC-AUT-02`**.
- **IDs vinculados:** `H-AUT-02`, `H-AUT-22`, `MAP-AUT-04`, `DEC-AUT-02`, `FL-AUT-03`, `FL-AUT-04`, `RN-AUT-03`, `RN-AUT-04`, `CA-AUT-03`, `CA-AUT-04`, `CP-AUT-21`.
- **Función y coordenadas (`d9a01537`):** `validatePassword`, `forgotPassword`, `resetPassword` en `server/controllers/auth.controller.js:151-294`; `ResetPasswordPage.jsx:28-96,168`.
- **Entradas y frontera:**
  - `validatePassword`: `""`, `null`, `undefined`, `1234567`, `{}`, `"Ab1*56"` (6 chars, frontera inferior), `"Ab1*567"` (7 chars válida), sin mayúscula, sin minúscula, sin número, sin símbolo.
  - `forgotPassword`: correo existente activo (doble SMTP exitoso vs doble SMTP que falla), correo inexistente.
  - UI paso 2: botón «Reenviar código» y texto de instrucción tras enviar correo inexistente.
- **Dobles / mocks:** Doble de `mail.service.js`, mock de `Usuario` y `LogAcceso`.
- **Salida o error esperado:** Entradas no-string devuelven error de validación `400` (nunca `TypeError` `500`); `forgotPassword` persiste código hasheado (entropía CSPRNG ≥6 dígitos) **antes** de enviar correo (o revierte si SMTP falla según `DEC-AUT-02`), mantiene respuesta genérica anti-enumeración; paso 2 de UI redacta mensaje **condicional** («Si el correo está registrado...») y «Reenviar código» dispara un nuevo envío real.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** impedir envío de correo con código no guardado en BD. **NO DEBE** revelar si un correo existe por código HTTP ni dejar botón inerte.

#### <a id="pu-aut-04"></a>`PU-AUT-04` · Aviso de turno abierto al cerrar sesión para los tres roles con caja (incluyendo `SuperAdmin`)
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-AUT-23` — causa canónica única que absorbe `H-CAJ-22`/`H-MSG-21` y `MAP-AUT-03`).
- **IDs vinculados:** `H-AUT-23`, `MAP-AUT-03`, `FL-AUT-02`, `FL-CAJ-02`, `RN-AUT-02`, `CA-AUT-02`.
- **Función y coordenadas (`d9a01537`):** `handleLogout` en `client/src/components/MainLayout.jsx:95-115` y `rolSatisface` en `client/src/utils/roles.js:8-11`.
- **Entradas y frontera:** Ejecutar cierre de sesión con los 5 roles: `SuperAdmin`, `Administrador`, `Vendedor` (con turno abierto y sin turno abierto) y `Almacenero`, `Gerente`.
- **Dobles / mocks:** Mock de `AuthContext`, `axios` (`GET /api/caja/activo`, `POST /api/auth/logout`) y `useNavigate`.
- **Salida o error esperado:** `Vendedor`, `Administrador` **y** `SuperAdmin` consultan `/api/caja/activo` vía `rolSatisface(usuario?.rol, ['Vendedor', 'Administrador'])` y muestran diálogo de advertencia si existe turno abierto; `Almacenero` y `Gerente` cierran sesión directo sin consultar `/caja/activo`.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** advertir a `SuperAdmin` antes de abandonar un turno abierto. **NO DEBE** cerrar el turno automáticamente al confirmar salir (el turno permanece abierto para cierre posterior).

#### <a id="pu-usu-01"></a>`PU-USU-01` · `presentarUsuario`, protección de último `SuperAdmin` y edición/filtro en Usuarios
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-USU-21`, `MAP-USU-01`, `MAP-USU-02`).
- **IDs vinculados:** `H-USU-01`, `H-USU-21`, `MAP-USU-01`, `MAP-USU-02`, `DEC-USU-01`, `FL-USU-01..04`, `RN-USU-01..04`.
- **Función y coordenadas (`d9a01537`):** `presentarUsuario` en `server/presenters/usuario.presenter.js:11-17`; `actualizar` y `cambiarPassword` en `server/controllers/usuario.controller.js:84-163`; `ModalUsuario` y filtros en `client/src/modules/usuarios/UsuariosPage.jsx:129-138,283-293,353-389`.
- **Entradas y frontera:**
  1. Objeto `Usuario` con `password_hash`, `reset_code`, `session_version`, `intentos_fallidos`.
  2. Edición de un `SuperAdmin` en `ModalUsuario` (propio vs ajeno) y filtro por rol `SuperAdmin`.
  3. `PUT /usuarios/:id` con `nombre: "   "` o degradando al único `SuperAdmin` activo.
  4. `PATCH /usuarios/me/password` con `nuevaPassword: ""`, `"123456"` (débil) o igual a la contraseña actual.
- **Dobles / mocks:** Mocks de `Usuario`, `bcrypt`, `AuthContext` (`SuperAdmin` y `Administrador`).
- **Salida o error esperado:** `presentarUsuario` jamás filtra `password_hash` ni `reset_code`; `ModalUsuario` no degrada silenciosamente a un `SuperAdmin` por falta de `<option value="SuperAdmin">` e impide autodegradación; filtro incluye `SuperAdmin`; `Administrador` no renderiza botones de alta/edición/baja; `PUT` rechaza `nombre` en blanco (`400`) y `cambiarPassword` aplica `validatePassword` (`400`).
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** impedir quedarse sin `SuperAdmin` activo. **NO DEBE** aceptar contraseñas débiles ni limpiar/dejar pegado el estado `error` tras recargar.

#### <a id="pu-cli-01"></a>`PU-CLI-01` · Los 4 estados mutuamente excluyentes y concordancia gramatical en `ClientesPage`
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-QA-02`, `DEC-QA-02`).
- **IDs vinculados:** `H-QA-02`, `H-CLI-01`, `DEC-QA-02`, `DEC-CLI-01`, `FL-CLI-01`, `RN-CLI-01`, `CA-CLI-01`, `CA-MSG-17`, `CP-CLI-21`.
- **Función y coordenadas (`d9a01537`):** `cargarClientes`, cabecera de conteo y cuerpo de tabla en `client/src/modules/clientes/ClientesPage.jsx:13-30,79-145`.
- **Entradas y frontera:** (1) carga inicial pendiente, (2) fallo HTTP `500`/red en carga inicial, (3) recuperación exitosa con `[]` (0 clientes reales), (4) recuperación con 1 cliente, (5) recuperación con 2 clientes, (6) búsqueda/filtro sin coincidencias, (7) edición de email cancelada (`Escape`/`Cancelar`) y vaciado a `null`.
- **Dobles / mocks:** Mock de `axios` y `AuthContext` (`Administrador`, `Gerente`).
- **Salida o error esperado:**
  - En fallo inicial: muestra alerta de error + botón **«Reintentar»** y **NUNCA** muestra `"0 clientes registrados"` ni `"No hay clientes registrados aún"`.
  - Con `[]` tras `200`: muestra `"0 clientes registrados"` y estado vacío real.
  - Con `1` cliente: muestra `"1 cliente registrado"` (singular, NUNCA `"1 cliente registrados"`).
  - Con filtro sin coincidencias: mensaje distinto al catálogo vacío real.
  - Tras recuperar: desaparece el banner de error y aparecen los datos.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** separar los 4 estados y limpiar el error al reintentar. **NO DEBE** mutar el registro al cancelar la edición de correo.

#### <a id="pu-cfg-01"></a>`PU-CFG-01` · Resiliencia de `useConfiguracion`, cancelación limpia de cambio de RUC y validación estricta de `Configuracion`
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Mixta:** bloqueo de fallback `EMPRESA DE PRUEBA`, restauración de RUC al cancelar y validación de `igv` entero son **inmediatas** (`H-CFG-01`); admisión de RUC `10` y reinicio de correlativo al cambiar serie son **condicionadas a `DEC-CFG-01`**.
- **IDs vinculados:** `H-CFG-01`, `MAP-CFG-01`, `DEC-CFG-01`, `FL-CFG-01`, `RN-CFG-01`, `CA-CFG-01`, `CP-CFG-21`.
- **Función y coordenadas (`d9a01537`):** `useConfiguracion` en `client/src/hooks/useConfiguracion.js:5-53`; `ConfiguracionPage.jsx:34-136,241-249,316-339`; `actualizar` en `server/controllers/configuracion.controller.js:3-73`.
- **Entradas y frontera:**
  1. `GET /api/configuracion` falla con `500`/red en `useConfiguracion`.
  2. Usuario consulta RUC B en `ConfiguracionPage`, ve diálogo de confirmación y pulsa **Cancelar** (y prueba respuesta tardía RUC A tras RUC B).
  3. `PUT /api/configuracion` con `igv: ""`, `igv: 18.5`, `igv: -1`, `igv: 101`, `igv: 18`; `ruc` de 10 dígitos, prefijo `10` vs `20`; `serie_boleta: "F001"` / `"1234"`; `telefono: ""`.
- **Dobles / mocks:** Mock de `axios`, modelo `Configuracion` y doble de consulta RUC.
- **Salida o error esperado:**
  1. Ante error de `GET`, `useConfiguracion` expone `error` y **NO** permite emitir comprobantes silenciosamente con `EMPRESA DE PRUEBA` / `99999999999`.
  2. Cancelar cambio de RUC restaura RUC, razón social y dirección originales completos (sin conservar datos del RUC B).
  3. `PUT` rechaza con `400` `igv` vacío, decimal `18.5`, negativo o `> 100` (nunca `500` de columna `INTEGER` ni `0` silencioso) y mantiene coherencia de obligatoriedad de `telefono` entre UI y API.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** proteger la emisión de comprobantes contra datos ficticios. **NO DEBE** persistir configuración corrupta ni enviar `PUT` al cancelar.

---

### 2.4 Bloque D · Dashboard, Reportes, Logs y Mensajes Transversales (`PU-REP-01..02`, `PU-DAS-01`, `PU-LOG-01`, `PU-MSG-01..03`)

#### <a id="pu-rep-01"></a>`PU-REP-01` · Helpers de fecha Perú (`fechas.js`), validadores de Reportes y `presentarMargenProducto`
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Mixta:** fechas UTC-5, validación `400` de fechas/límites y `umbral='0' → 0` son **inmediatas** (`H-REP-04`, `H-REP-20`); fórmula `Margen %` es **condicionada a `DEC-REP-01`**.
- **IDs vinculados:** `H-REP-04`, `H-REP-20`, `H-REP-21`, `DEC-REP-01`, `DEC-REP-02`, `FL-REP-01`, `FL-REP-02`, `RN-REP-01`, `RN-REP-02`.
- **Función y coordenadas (`d9a01537`):** `inicioDiaPeru`, `finDiaPeruExclusivo`, `hoyPeru` en `server/utils/fechas.js:15-33`; `validarRangoFecha`, `parseo umbral/limite` en `server/controllers/reporte.controller.js:16-35,67,154`; `presentarMargenProducto` en `server/presenters/reporte.presenter.js:31-50`.
- **Entradas y frontera:**
  - Fechas bajo `TZ=UTC` y `TZ=America/Lima`: `'2026-05-01'` → `2026-05-01T05:00:00.000Z` y fin exclusivo `2026-05-02T05:00:00.000Z`.
  - Validación de rango: `'2026-05-10' > '2026-05-01'` (invertido), `'abc'`, `'2026-02-30'`, `'2026-99-99'`, vacío.
  - `umbral`: `'0'`, `'-1'`, `'abc'`, `undefined`, `'5'`; `limite`: `'-5'`, `'0'`, `'10'`, `'1000'`.
  - `presentarMargenProducto`: `(ingreso=10, costo=5)`, `(ingreso=7, costo=4)`, `(ingreso=10, costo=0)`, `(ingreso=0, costo=0)`.
- **Dobles / mocks:** Reloj falso en UTC (`TZ=UTC`).
- **Salida o error esperado:** Fechas malformadas o invertidas y `limite <= 0` devuelven error de validación `400` (nunca `Invalid Date` ni `LIMIT -5` → `500`); `umbral='0'` produce `0` (nunca `5`); `presentarMargenProducto` nunca devuelve `NaN` ni `Infinity` y aplica la fórmula/etiqueta definida en `DEC-REP-01`.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** ser 100 % determinista en servidores UTC. **NO DEBE** propagar `Invalid Date` hacia Sequelize/PostgreSQL.

#### <a id="pu-rep-02"></a>`PU-REP-02` · `ReportesPage`: stale closure de `Limpiar`, error en Stock Crítico y snapshot inmutable de `generarPDF`
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-REP-03`, `H-REP-23`, `MAP-REP-02`).
- **IDs vinculados:** `H-REP-03`, `H-REP-23`, `MAP-REP-02`, `DEC-REP-03`, `FL-REP-01`, `FL-REP-03`, `RN-REP-01`, `RN-REP-03`, `CA-REP-01`, `CA-REP-03`, `CP-REP-21`.
- **Función y coordenadas (`d9a01537`):** `cargarDatos`, `cargarStockCritico`, `generarPDF`, botón `Limpiar` y botón `Exportar PDF` en `client/src/modules/reportes/ReportesPage.jsx:46-121,140-310,332-377,661-665`.
- **Entradas y frontera:**
  1. Aplicar `2026-05-01..2026-05-05` y pulsar **«Limpiar»**.
  2. Simular rechazo `500` en `GET /api/reportes/inventario/stock-critico`.
  3. Cargar rango A (`2026-05-01..2026-05-05`), editar los inputs a rango B (`2026-06-01..2026-06-05`) **sin** pulsar «Filtrar» y pulsar «Exportar PDF».
  4. Estado `error` activo o `refreshing === true` al intentar exportar PDF; y excepción lanzada por `jsPDF.save()`.
- **Dobles / mocks:** Mock de `axios`, `useConfiguracion` (`nombre_empresa: 'Minimarket Ensayo SAC'`), y spy de `jsPDF` / `autoTable`.
- **Salida o error esperado:**
  1. Pulsar «Limpiar» dispara peticiones **sin** `fecha_inicio`/`fecha_hasta` (sin stale closure).
  2. Fallo en `stock-critico` muestra alerta de error visible y **NUNCA** `"✓ Todo el stock está en orden"`.
  3. El PDF exportado usa el **rango efectivamente consultado** (rango A) y el nombre real de `useConfiguracion` (nunca `'MiniMarket'` fijo); con `error` o `refreshing`, el botón «Exportar PDF» queda deshabilitado; si `jsPDF` falla, muestra error visible al usuario.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** garantizar correspondencia exacta entre tabla en pantalla y PDF descargado. **NO DEBE** silenciar errores solo en `console.error`.

#### <a id="pu-das-01"></a>`PU-DAS-01` · `DashboardPage` y `Breadcrumb`: enteros sin `.00`, caché de modales y navegación segura por rol
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Mixta:** enteros sin `.00` (`H-DAS-20`), etiquetas de período y limpieza de caché (`H-DAS-21`) y `Breadcrumb` dinámico para `Almacenero` (`H-DAS-23`) son **inmediatas**; destino de `/productos` para `Gerente` (`H-DAS-01`) es **condicionado a `DEC-DAS-01`**.
- **IDs vinculados:** `H-DAS-01`, `H-DAS-20`, `H-DAS-21`, `H-DAS-23`, `DEC-DAS-01`, `FL-DAS-01`, `RN-DAS-01`, `CA-DAS-01`.
- **Función y coordenadas (`d9a01537`):** `KpiCard`, `cargarDashboard`, `cargarDetalle`, `irAProductos` y etiquetas en `client/src/modules/dashboard/DashboardPage.jsx:41,110,155,349-465,521,588,723-816`; `Breadcrumb` en `client/src/components/Breadcrumb.jsx:3-23`.
- **Entradas y frontera:**
  1. KPIs `{ total_ventas: 5, productos_activos: 12, sin_stock: 0, solicitudes_pendientes: 2, total_ingresos: 35.5 }`.
  2. Filtro personalizado `2026-05-01..2026-05-07` y filtro con un solo extremo (`fechaInicio = '2026-05-01'`, `fechaHasta = ''`).
  3. Abrir modal `ventas` (carga caché) → pulsar **«Actualizar»** → reabrir modal `ventas`.
  4. Render como `Gerente` en tarjetas de Stock Crítico / Sin Stock; render de `Breadcrumb` como `Almacenero` en `/productos`, `/inventario`, `/solicitudes`.
- **Dobles / mocks:** Mock de `axios`, `AuthContext` por rol y `MemoryRouter`.
- **Salida o error esperado:** Enteros se muestran `5`, `12`, `0`, `2` (sin `.00`); modales con filtro personalizado reflejan el período aplicado (nunca `"este mes"`); etiqueta con fecha parcial bien formada; pulsar «Actualizar» invalida los 4 cachés y dispara nuevo `GET` al reabrir; `Almacenero` en `Breadcrumb` navega a su ruta inicio (`/productos`), no a `/dashboard`; `Gerente` nunca sufre rebote silencioso.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** mostrar cifras frescas tras «Actualizar». **NO DEBE** renderizar enlaces rotos para el rol activo.

#### <a id="pu-log-01"></a>`PU-LOG-01` · Paginación al cambiar filtros y error único de fechas invertidas en `LogsAccesoPage`
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-LOG-20`).
- **IDs vinculados:** `H-LOG-20`, `DEC-LOG-01`, `FL-LOG-01`, `RN-LOG-01`, `CA-LOG-01`, `CP-LOG-01`.
- **Función y coordenadas (`d9a01537`):** filtros y paginación en `client/src/modules/logs/LogsAccesoPage.jsx:29-71`.
- **Entradas y frontera:** Estado inicial en `paginaActual = 2` (26+ eventos simulados) → cambiar filtro `Tipo` a `'Logout'` o modificar `Desde`/`Hasta`; luego introducir rango invertido `Desde = '2026-05-10'`, `Hasta = '2026-05-01'`.
- **Dobles / mocks:** Mock de `axios` y `AuthContext` (`Administrador`).
- **Salida o error esperado:** Al cambiar cualquier filtro desde página 2, la petición `GET /api/logs-acceso` solicita `pagina=1` (nunca `pagina=2` devolviendo tabla vacía engañosa); con rango invertido muestra exactamente **1** mensaje de error (no duplicado) y **no** llama a la API.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** resetear paginación al filtrar. **NO DEBE** disparar petición con rango inválido.

#### <a id="pu-msg-01"></a>`PU-MSG-01` · **Primer cambio elegible `CHG-01` (`H-QA-03`/`DEC-QA-03`)**: participios de activación/desactivación en Productos, Usuarios y Proveedores
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata (`DEC-QA-03` aceptada; primer cambio demostrable `CHG-01`).**
- **IDs vinculados:** `CHG-01`, `H-QA-03`, `DEC-QA-03`, `FL-PRO-02`, `FL-USU-03`, `FL-PRV-02`, `CA-PRO-02`, `CA-USU-03`, `CA-PRV-02`, `CP-EVI-05`.
- **Función y coordenadas (`d9a01537`):** manejadores de alternar estado en `client/src/modules/productos/ProductosPage.jsx:827-834`, `client/src/modules/usuarios/UsuariosPage.jsx:224-231` y `client/src/modules/proveedores/ProveedoresPage.jsx:399-406`.
- **Entradas y frontera:** Los **6 casos** (3 pantallas × 2 acciones: desactivar registro activo y reactivar registro inactivo) + **caso negativo** por cada pantalla (API devuelve `403` o `500`) + **fallo de recarga** (`PATCH` `200` seguido de `GET` `500`).
- **Dobles / mocks:** Mock de `axios` y `AuthContext` (`SuperAdmin` / `Administrador`).
- **Salida o error esperado:**
  - Éxito desactivar: `"Producto desactivado correctamente"`, `"Usuario desactivado correctamente"`, `"Proveedor desactivado correctamente"`.
  - Éxito reactivar: `"Producto reactivado correctamente"`, `"Usuario reactivado correctamente"`, `"Proveedor reactivado correctamente"`.
  - Aserción negativa estricta: `0` ocurrencias de `"desactivardo"` o `"reactivardo"`.
  - Ante rechazo `403`/`500`: muestra alerta de error y **NO** muestra ningún toast de éxito.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** corregir simultáneamente los 3 módulos. **NO DEBE** emitir confirmación de éxito ante rechazo de la API.

#### <a id="pu-msg-02"></a>`PU-MSG-02` · Unificación del símbolo oficial `S/` (Ley N.° 30381) y corrección de textos defectuosos transversales
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Condicionada a `DEC-MSG-01`** para saneamiento global (corrección tipográfica `"carrar"` y preservación de tabla en `HistorialVentasPage` son **inmediatas**).
- **IDs vinculados:** `H-MSG-20`, `H-VEN-24`, `MAP-VEN-03`, `DEC-MSG-01`, `FL-DAS-01`, `FL-VEN-06`, `FL-CAJ-02`.
- **Función y coordenadas (`d9a01537`):** `formatMoneda` en `client/src/utils/format.js:1-3`; `DashboardPage.jsx:282,613,621`; `HistorialVentasPage.jsx:83,99,221-222`; `CajaPage.jsx:301`; `HistorialCajaPage.jsx:88`.
- **Entradas y frontera:** `formatMoneda(0)`, `formatMoneda(3.5)`, `formatMoneda(107)`, `formatMoneda("7.00")`; simulación de fallo `500` en `GET /api/ventas/:id` (detalle) con tabla ya cargada de 3 ventas en `HistorialVentasPage`.
- **Dobles / mocks:** Mock de `axios` y `AuthContext`.
- **Salida o error esperado:** `formatMoneda(3.5)` → `"S/ 3.50"` (nunca `"S./"` ni `"S/."`); cero ocurrencias de `"Error al carrar..."` ni `"Yape físico"`; cuando falla `verDetalle` en `HistorialVentasPage`, muestra aviso de error en alerta/toast **conservando intacta la tabla de ventas ya cargada**.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** unificar formato monetario peruano legal `S/`. **NO DEBE** destruir la lista del historial por un fallo puntual al abrir un detalle.

#### <a id="pu-msg-03"></a>`PU-MSG-03` · Garantía transversal de cero mutación al cancelar diálogos y modales
- **Objetivo / exigibilidad:** `proteger correcto` · **Inmediata** (`revision-qa-mensajes-y-excepciones.md` · ensayo «Lo cancelé. ¿Seguro que no cambió?»).
- **IDs vinculados:** `FL-CAT-01..02`, `FL-PRV-01..02`, `FL-PRO-02`, `FL-SOL-01..03`, `FL-USU-02..03`, `FL-VEN-07`, `FL-CAJ-04`.
- **Función y coordenadas (`d9a01537`):** `ConfirmDialog` (`client/src/components/ConfirmDialog.jsx`) y modales de escritura (`ModalCategoria`, `ModalProveedor`, `ModalProducto`, `ModalBaja`, `ModalUsuario`, `ModalAnular`, `ModalCerrarForzado`, `ModalAprobar`, `ModalRechazar`, `ModalCompletar`).
- **Entradas y frontera:** Abrir cada modal con datos iniciales sintéticos → modificar todos los campos editables → pulsar «Cancelar» o «X» → volver a abrir el modal.
- **Dobles / mocks:** Spy de `axios` (`post`, `put`, `patch`, `delete`) y `Toast`.
- **Salida o error esperado:** El spy registra exactamente **0 llamadas** de escritura (`post`/`put`/`patch`/`delete`), **0 toasts de éxito**, y al reabrir el modal los campos reflejan los valores originales (sin residuos del borrador cancelado).
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** descartar cambios de forma limpia. **NO DEBE** mutar el estado padre ni confirmar guardado alguno.

---

## 3. Catálogo de Pruebas de Integración con PostgreSQL Real y API (`PI-*` — 19 especificaciones)

> **Garantía de capa:** Todas las `PI-*` se ejecutan mediante Supertest contra la app Express conectada a una instancia **PostgreSQL desechable real** (Docker/CI), **nunca** contra SQLite en memoria ni contra una BD compartida, porque verifican comportamiento nativo de PostgreSQL (`SELECT ... FOR UPDATE`, error `0A000` en outer join, índices `UNIQUE` parciales, `AT TIME ZONE 'America/Lima'`, transacciones ACID y rollback). Antes de cada caso la BD se inicializa con datos sintéticos aislados y al final se verifica la conciliación directa sobre las tablas.

### 3.1 Ventas y Caja (`PI-VEN-01..06`, `PI-CAJ-01..02`)

#### <a id="pi-ven-01"></a>`PI-VEN-01` · Recorrido comercial conciliado completo en API + PostgreSQL (`S/ 3,50`)
- **Objetivo / exigibilidad:** `proteger correcto` (variante apertura `S/ 500`, **inmediata**) + `exigir nueva conducta` (variante apertura `S/ 100` del guion del empresario, **condicionada a `DEC-CAJ-01`**).
- **IDs vinculados:** `H-CAJ-01`, `DEC-CAJ-01`, `FL-INV-01`, `FL-CAJ-01`, `FL-VEN-01`, `FL-CAJ-02`, `RN-VEN-02`, `CA-VEN-02`, `CP-VEN-02`, `E2E-COM-01`.
- **Rutas y coordenadas (`d9a01537`):** `POST /api/inventario/entradas`, `POST /api/caja/abrir`, `POST /api/ventas`, `GET /api/ventas/:id`, `POST /api/caja/cerrar`, `GET /api/caja/:id` (`inventario.controller.js`, `caja.controller.js`, `venta.controller.js`).
- **Estado inicial sintético:** Cuentas sintéticas `Almacenero`, `Vendedor`, `Administrador`; 1 producto unitario sintético precio `3.50`, `stock = 0`, `maneja_vencimiento = true`; `Configuracion(id=1)` sintética (`serie_boleta = 'B001'`, `correlativo_boleta = 0`, `igv = 18`).
- **Secuencia de acciones:**
  1. `Almacenero`: `POST /api/inventario/entradas` por `10` unidades con vencimiento futuro (`+60 días`) → `201`.
  2. `Vendedor`: `POST /api/caja/abrir` con `monto_inicial = 100.00` (variante objetivo tras `DEC-CAJ-01`; o `500.00` en caracterización actual) → `201`.
  3. `Vendedor`: `POST /api/ventas` por `2` unidades (`7.00`), `Efectivo`, `monto_recibido = 10.00` → `201`.
  4. `Vendedor`: `POST /api/ventas` intentando `9` unidades (solo quedan `8`) → `400`.
  5. `Vendedor`: `POST /api/caja/cerrar` declarando `monto_contado_efectivo = 107.00` (o `507.00`) y `monto_contado_yape = 0` → `200`.
  6. `Administrador`: `GET /api/caja/:turnoId` y `GET /api/ventas/:ventaId` → `200`.
- **Aserciones y efectos que DEBEN / NO DEBEN ocurrir:**
  - **DEBE:** paso 3 devuelve `monto_total = 7.00`, `vuelto = 3.00`, `numero_comprobante = 'B001-00000001'`, `Producto.stock = 8`, `EntradaMercaderia.cantidad_restante = 8`, exactamente 1 `Venta`, 1 `DetalleVenta`, 1 `ConsumoLote (cantidad=2)` y 1 `MovimientoCaja (tipo='Venta', monto=7.00)`. Paso 5 devuelve `monto_esperado_efectivo = 107.00` (apertura contada 1 vez) y `diferencia_efectivo = 0.00`.
  - **NO DEBE:** paso 4 (rechazo de `9` unidades) modificar `Producto.stock` (sigue en `8`), `correlativo_boleta` (sigue en `1`), ni crear `Venta` ni `MovimientoCaja`.

#### <a id="pi-ven-02"></a>`PI-VEN-02` · Regla inviolable de turno abierto en `POST /api/ventas` *(independiente de `DEC-CAJ-02`)*
- **Objetivo / exigibilidad:** `proteger correcto` · **Inmediata e independiente de `DEC-CAJ-02`** (requisito explícito de `02-revision-negocio-y-plan.md`).
- **IDs vinculados:** `H-CAJ-02`, `FL-VEN-01`, `RN-VEN-02`, `CA-VEN-02`, `CP-VEN-21`, `CP-VEN-28`.
- **Rutas y coordenadas (`d9a01537`):** `POST /api/ventas` (`server/controllers/venta.controller.js:74-79,179-186`).
- **Estado inicial sintético:** Producto sintético con `10` unidades vigentes a `3.50`, `correlativo_boleta = 5`. Dos escenarios: (a) `Vendedor` sin ningún turno abierto; (b) `Vendedor` cuyo turno fue cerrado justo antes del `POST`.
- **Aserciones y efectos que DEBEN / NO DEBEN ocurrir:**
  - **DEBE:** ambos escenarios responden **`400`** con mensaje indicando turno de caja no abierto (`MSG_SIN_TURNO`).
  - **NO DEBE:** existir ninguna fila nueva en `ventas`, `detalle_ventas`, `consumos_lote`, `movimientos_caja` ni `clientes`; `Producto.stock` sigue en `10`, `EntradaMercaderia.cantidad_restante` sigue en `10` y `Configuracion.correlativo_boleta` sigue exactamente en `5`.

#### <a id="pi-ven-03"></a>`PI-VEN-03` · Idempotencia ante doble envío y respuesta perdida tras commit en `POST /api/ventas`
- **Objetivo / exigibilidad:** `caracterizar actual` (inmediata) / `exigir nueva conducta` (**condicionada a `DEC-VEN-02`**).
- **IDs vinculados:** `H-VEN-01`, `DEC-VEN-02`, `FL-VEN-01`, `RN-VEN-02`, `CA-VEN-02`, `CP-VEN-26`, `CP-VEN-29`.
- **Rutas y coordenadas (`d9a01537`):** `POST /api/ventas` (`server/controllers/venta.controller.js:240-325`).
- **Estado inicial sintético:** `Vendedor` con turno abierto (`S/ 500`), producto con `10` unidades vigentes a `3.50`.
- **Secuencia de acciones:**
  1. Enviar dos solicitudes `POST /api/ventas` con el **mismo** `Idempotency-Key` (primero secuencial simulando reintento tras pérdida de respuesta, luego concurrente `Promise.all`) para `2` unidades en efectivo con `S/ 10.00`.
  2. Enviar una tercera solicitud con un **nuevo** `Idempotency-Key` (venta legítima distinta).
  3. Verificar también que la relectura final de la venta ocurre dentro de la transacción (sin ventana `500` post-commit).
- **Aserciones y efectos que DEBEN / NO DEBEN ocurrir:**
  - **DEBE:** los dos envíos con la misma clave devuelven el **mismo `venta.id` y `numero_comprobante`**; tras el paso 1 hay exactamente `1` venta, `stock = 8`, `correlativo = 1` y `1` movimiento de caja por `7.00`. El paso 2 crea la segunda venta (`stock = 6`, `correlativo = 2`).
  - **NO DEBE:** duplicar venta, descuento FEFO ni movimiento de caja ante reintentos de la misma operación.

#### <a id="pi-ven-04"></a>`PI-VEN-04` · Concurrencia de última unidad entre dos vendedores y bloqueo de stock vencido
- **Objetivo / exigibilidad:** `proteger correcto` · **Inmediata** (`H-VEN-06`, `CP-VEN-27`).
- **IDs vinculados:** `H-VEN-06`, `MAP-PRO-20`, `FL-VEN-03`, `RN-VEN-02`, `CA-VEN-02`, `CP-VEN-27`.
- **Rutas y coordenadas (`d9a01537`):** `POST /api/ventas` (`server/controllers/venta.controller.js:191-208,293-301`, `server/services/inventario.service.js:63-134`).
- **Estado inicial sintético:** Dos cuentas sintéticas `Vendedor A` y `Vendedor B`, cada una con su propio turno abierto (`S/ 500`). Producto 1 con exactamente **1 unidad vigente** (lote `+30 días`) y **5 unidades vencidas** (lote `-2 días`, `Producto.stock = 6`, `stock_vigente = 1`).
- **Secuencia de acciones:**
  1. Disparar `Promise.all([POST /api/ventas (Vendedor A, 1 ud), POST /api/ventas (Vendedor B, 1 ud)])`.
  2. Luego intentar una nueva venta de `1` unidad sobre el mismo producto (quedan `5` físicas pero `0` vigentes).
- **Aserciones y efectos que DEBEN / NO DEBEN ocurrir:**
  - **DEBE:** en el paso 1, exactamente **1** responde `201` y el otro **`400`** (stock insuficiente); el lote vigente queda con `cantidad_restante = 0`; solo el turno del vendedor ganador tiene movimiento `Venta`; paso 2 devuelve `400` rechazando vender stock vencido.
  - **NO DEBE:** quedar `cantidad_restante < 0`, ni tocar el lote vencido (`cantidad_restante` sigue en `5`), ni crear movimiento de caja en el turno rechazado.

#### <a id="pi-ven-05"></a>`PI-VEN-05` · Anulación de venta: restauración FEFO multilote vs pérdida, caja/Yape, concurrencia y motivo largo
- **Objetivo / exigibilidad:** `proteger correcto` (restauración/merma y doble anulación) + `exigir nueva conducta` (motivo 250 chars `H-VEN-24` **inmediata**; devolución Yape y unicidad parcial `referencia_pago` **condicionadas a `DEC-VEN-03`**).
- **IDs vinculados:** `H-VEN-22`, `H-VEN-24`, `H-CAJ-04`, `DEC-VEN-03`, `FL-VEN-07`, `RN-VEN-07`, `CA-VEN-07`, `CP-VEN-31`.
- **Rutas y coordenadas (`d9a01537`):** `PATCH /api/ventas/:id/anular` (`server/controllers/venta.controller.js:449-553`, `server/services/inventario.service.js:142-182`).
- **Estado inicial sintético:** Turno abierto de `Vendedor`, cuenta `Administrador`. Dos productos: P1 con 2 lotes (`1 ud` vence en 5 días + `2 uds` vencen en 20 días), P2 con `5 uds`. Venta 1 (Efectivo) consume `2 uds` de P1 (cruzando ambos lotes) y `1 ud` de P2. Venta 2 (Yape, `referencia_pago = '001234'`).
- **Secuencia de acciones:**
  1. `Administrador` anula Venta 1 con motivo de **250 caracteres**: línea P1 → `reponer_stock: true`; línea P2 → `reponer_stock: false, motivo_perdida: 'Dañado'`.
  2. Disparar `Promise.all` de 2 anulaciones simultáneas sobre Venta 2 (Yape `'001234'`), y tras anular intentar crear nueva venta Yape reutilizando `'001234'` (según `DEC-VEN-03`) y comprobar método de `MovimientoCaja` (`Efectivo` vs `Yape` según `DEC-VEN-03`).
  3. Cerrar el turno e intentar anular una Venta 3 perteneciente a ese turno cerrado (`400`).
- **Aserciones y efectos que DEBEN / NO DEBEN ocurrir:**
  - **DEBE:** Venta 1 pasa a `'Anulada'` (`200`, sin overflow `VARCHAR(255)` en `MovimientoCaja.descripcion`); P1 recupera exactamente `1 ud` en lote 1 y `1 ud` en lote 2; P2 genera `BajaInventario` con `venta_id` y reclasifica `ConsumoLote` a `tipo='Baja'`; en doble anulación concurrente exactamente 1 devuelve `200` y 1 devuelve `400`; turno cerrado devuelve `400`.
  - **NO DEBE:** duplicar movimientos de `Anulacion` en caja, ni permitir a `Vendedor` anular (`403`).

#### <a id="pi-ven-06"></a>`PI-VEN-06` · Paginación `GET /api/ventas`, aritmética en centavos, verificación Yape y validación de comprobantes
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-VEN-20`, `H-VEN-21`, `H-VEN-05`, `H-VEN-23` enum/mezcla, `MAP-VEN-02`), con umbral SUNAT `> S/ 700` **condicionado a `DEC-VEN-02`**.
- **IDs vinculados:** `H-VEN-20`, `H-VEN-21`, `H-VEN-05`, `H-VEN-23`, `MAP-VEN-02`, `DEC-VEN-01`, `DEC-VEN-02`, `FL-VEN-01`, `FL-VEN-04`, `FL-VEN-06`.
- **Rutas y coordenadas (`d9a01537`):** `POST /api/ventas`, `GET /api/ventas`, `PATCH /api/ventas/:id/verificar-yape` (`server/controllers/venta.controller.js:40-130,239,339-447`).
- **Secuencia de acciones y aserciones:**
  1. **Paginación (`H-VEN-21`):** crear 6 ventas con 3 líneas de detalle cada una (18 filas en `detalle_ventas`) → `GET /api/ventas?limite=4&pagina=1` debe devolver `pagination.total === 6` (NUNCA `18`) y `totalPaginas === 2`; `Vendedor B` solo ve sus propias ventas (`0` de `Vendedor A`).
  2. **Centavos IEEE-754 (`H-VEN-20`):** `POST /api/ventas` con `3 × S/ 1.10` recibido `3.30` y `7 × S/ 1.10` recibido `7.70` → ambos **`201`** con `vuelto = 0.00`.
  3. **Verificación Yape (`H-VEN-05`):** `Vendedor B` llamando `PATCH /api/ventas/:ventaVendedorA/verificar-yape` → **`403`**; llamar sobre venta `'Anulada'` → **`400`**.
  4. **Comprobantes estrictos (`H-VEN-23`/`MAP-VEN-02`):** `POST /api/ventas` con `tipo_comprobante: 'BoletaSimple'` → **`400`** (NUNCA `500`); `Factura` con `cliente_dni` o `Boleta` con `cliente_ruc` → **`400`**; RUC con doble SUNAT devolviendo `estado: ''` o `'BAJA'` → **`400`**; Boleta `S/ 700.01` sin DNI → **`400`** cuando `DEC-VEN-02` esté aceptada (`700.00` aceptada).
- **Efectos que DEBEN / NO DEBEN ocurrir:** **NO DEBE** devolver `500` ante enums inválidos ni crear `Cliente` huérfano si la venta es rechazada.

#### <a id="pi-caj-01"></a>`PI-CAJ-01` · `cerrarForzado` en PostgreSQL real (`H-CAJ-20`) y concurrencia cierre normal vs venta/anulación (`H-CAJ-04`)
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (defectos críticos de integridad SQL/PostgreSQL `H-CAJ-20` y `H-CAJ-04`).
- **IDs vinculados:** `H-CAJ-20`, `H-CAJ-04`, `FL-CAJ-02`, `FL-CAJ-04`, `RN-CAJ-04`, `RN-CAJ-05`, `CA-CAJ-04`, `CA-CAJ-05`, `CP-CAJ-22`.
- **Rutas y coordenadas (`d9a01537`):** `PATCH /api/caja/:id/forzar-cierre` (`server/controllers/caja.controller.js:146-194`), `POST /api/caja/cerrar` (`L61-138`), `POST /api/ventas` (`venta.controller.js:179`), `PATCH /api/ventas/:id/anular` (`L491-538`).
- **Secuencia de acciones:**
  1. **`H-CAJ-20` (PostgreSQL `0A000`):** abrir Turno 1 sin ventas adicionales (solo `Apertura`) y Turno 2 con 2 ventas; como `Administrador`, ejecutar `PATCH /api/caja/:id/forzar-cierre` con motivo válido y conteo → además probar `Promise.all` de dos cierres forzados simultáneos sobre el mismo turno.
  2. **`H-CAJ-04` (race cierre vs venta/anulación):** sobre Turno 3 abierto, ejecutar en paralelo `Promise.all([POST /api/caja/cerrar, POST /api/ventas])`, y en Turno 4 ejecutar en paralelo `Promise.all([POST /api/caja/cerrar, PATCH /api/ventas/:id/anular])`.
- **Aserciones y efectos que DEBEN / NO DEBEN ocurrir:**
  - **DEBE:** paso 1 devuelve `200` (nunca `500` PostgreSQL `0A000`), y en cierre forzado concurrente exactamente 1 devuelve `200` y 1 devuelve `400`. En paso 2, los totales congelados del turno (`monto_esperado_efectivo`, `monto_esperado_yape`) **coinciden exactamente** con `calcularResumenTurno(movimientos_en_BD)` tras finalizar ambas peticiones (o la venta/anulación entró antes del cierre y quedó contada, o fue rechazada con `400` por turno cerrado).
  - **NO DEBE:** quedar ningún movimiento de caja insertado en un turno cerrado que no figure en sus montos esperados guardados.

#### <a id="pi-caj-02"></a>`PI-CAJ-02` · Apertura de caja (`S/ 100` vs `S/ 500`), índice único parcial, movimientos manuales, segregación y orden de historial
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Mixta:** índice único parcial, `Egreso <= efectivoDisponible`, `order` ascendente son **inmediatas** (`H-CAJ-22`); mínimo `S/ 100` es **condicionado a `DEC-CAJ-01`** y segregación en `aprobar`/`forzar-cierre` a **`DEC-CAJ-03`**.
- **IDs vinculados:** `H-CAJ-01`, `H-CAJ-03`, `H-CAJ-22`, `MAP-CAJ-01`, `DEC-CAJ-01`, `DEC-CAJ-03`, `FL-CAJ-01`, `FL-CAJ-03`, `FL-CAJ-05`, `CP-CAJ-03`, `CP-CAJ-21`.
- **Rutas y coordenadas (`d9a01537`):** `POST /api/caja/abrir`, `POST /api/caja/movimientos`, `GET /api/caja/:id`, `PATCH /api/caja/:id/aprobar` (`server/controllers/caja.controller.js:24-79,216-261,288-334`, `server/models/Turno.js:24-29`).
- **Secuencia de acciones y aserciones:**
  1. `POST /api/caja/abrir`: probar `99.99`, `100.00`, `499.99`, `500.00` (según `DEC-CAJ-01`) + `Promise.all` de 2 aperturas simultáneas del mismo usuario → exactamente 1 `201` y 1 `400`/`409` respaldado por el índice único parcial real en PostgreSQL.
  2. `POST /api/caja/movimientos`: `Ingreso` `50.00` (`201`, `metodo === 'Efectivo'`), `monto: 0` (`400`), `monto: 5000.01` (`400`), `Egreso` por monto superior a `efectivoDisponible` (`400`, sin saldo negativo), sin turno abierto (`400`).
  3. `GET /api/caja/:id`: verificar que `movimientos` llegan ordenados estrictamente `createdAt ASC` (`H-CAJ-22`).
  4. `PATCH /api/caja/:id/aprobar`: `Administrador` intentando aprobar su propio turno cerrado (según `DEC-CAJ-03`), aprobar turno `Abierto` (`400`) y aprobar dos veces (`400`).
- **Efectos que DEBEN / NO DEBEN ocurrir:** **NO DEBE** existir más de un turno `Abierto` por usuario ni saldo esperado de efectivo negativo por egreso excesivo.

---

### 3.2 Inventario, Solicitudes y Catálogo (`PI-INV-01..02`, `PI-SOL-01`, `PI-CAT-01`)

#### <a id="pi-inv-01"></a>`PI-INV-01` · Primera entrada concurrente, bajas por lote/motivo con rollback y frontera «vence hoy»
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Mixta:** lock de primera entrada (`H-INV-04`) y bajas con rollback (`H-INV-02`/`MAP-INV-20`) son **inmediatas**; regla «vence hoy» es **condicionada a `DEC-INV-01`** y política de reposición directa por Almacenero a **`DEC-INV-20`**.
- **IDs vinculados:** `H-INV-01`, `H-INV-02`, `H-INV-04`, `MAP-INV-20`, `DEC-INV-01`, `DEC-INV-20`, `FL-INV-01`, `FL-INV-02`, `CP-INV-21`, `CP-INV-22`, `CP-INV-23`.
- **Rutas y coordenadas (`d9a01537`):** `POST /api/inventario/entradas`, `POST /api/inventario/bajas`, `GET /api/productos/vencer` (`server/controllers/inventario.controller.js:34-133,167-273`, `producto.controller.js:383-433`).
- **Secuencia de acciones y aserciones:**
  1. **Primera carga concurrente (`CP-INV-21`):** `Almacenero` dispara `Promise.all` de 2 `POST /api/inventario/entradas` de `10` uds sobre producto con `0` entradas → exactamente **1** `201` y **1** `403`, quedando `1` solo lote y `Producto.stock === 10` (mientras rija `DEC-INV-20` Opción A).
  2. **Bajas por motivo y rollback:** producto con Lote Vigente (`3` uds) + Lote Vencido (`2` uds):
     - `Dañado` sin `entrada_id` → `400`; `Dañado` apuntando al lote vencido o a un lote de otro producto → `400`/`404`; `Dañado` con `entrada_id` vigente (`1` ud) → `201`.
     - `Vencido` por `5` uds (solo hay `2` vencidas) → `400` con rollback íntegro (`Producto.stock` y ambos lotes intactos); `Vencido` por `2` uds → `201` tocando **solo** el lote vencido.
  3. **Frontera «vence hoy»:** insertar 3 lotes sintéticos (`ayer`, `hoyPeru()`, `mañana`) y verificar coherencia entre `POST /entradas`, `GET /productos/vencer`, `GET /productos/activos` (`stock_vigente`) y `POST /bajas` conforme a `DEC-INV-01`.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** mantener el invariante `Producto.stock === SUM(EntradaMercaderia.cantidad_restante)`. **NO DEBE** consumir lote vigente en baja `Vencido` ni crear dos primeras cargas simultáneas.

#### <a id="pi-inv-02"></a>`PI-INV-02` · Ajustes por conteo físico (rechazo de vacío/`null`/`false`) y orden anti-deadlock Ajuste vs Baja
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-INV-20`, `H-INV-22`, `DEC-CAT-20`).
- **IDs vinculados:** `H-INV-20`, `H-INV-22`, `DEC-CAT-20`, `FL-INV-03`, `FL-INV-02`, `RN-INV-03`, `CA-INV-03`, `CP-INV-03`.
- **Rutas y coordenadas (`d9a01537`):** `POST /api/inventario/ajustes` y `POST /api/inventario/bajas` (`server/controllers/inventario.controller.js:167-273,307-385`).
- **Secuencia de acciones y aserciones:**
  1. **Coerción peligrosa (`H-INV-20`):** sobre producto con `stock = 8`, enviar `POST /api/inventario/ajustes` con `cantidad_contada` igual a `""`, `"   "`, `null`, `undefined`, `false`, `true`, `8` (sin diferencia) → **todos `400`** y `Producto.stock` permanece intacto en `8` con `0` filas nuevas en `ajustes_inventario`.
  2. **Casos válidos:** `cantidad_contada = 10` (sobrante `+2`, exige fecha si perece → crea lote con `ajuste_id` y `stock = 10`), `cantidad_contada = 7` (faltante `-3` → consume FEFO con `ConsumoLote`, `stock = 7`), `cantidad_contada = 0` explícito (`stock = 0`, todos los lotes a `0`).
  3. **Concurrencia Ajuste vs Baja (`H-INV-22`):** lanzar en paralelo 5 rondas de `Promise.all([POST /ajustes, POST /bajas])` sobre el mismo producto → **0 errores de deadlock PostgreSQL `40P01`** (gracias al orden uniforme `Producto` → `EntradaMercaderia`) y preservación del invariante `Producto.stock === SUM(cantidad_restante)`.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** ser atómico y libre de deadlock. **NO DEBE** vaciar stock ante `""`/`null`/`false`.

#### <a id="pi-sol-01"></a>`PI-SOL-01` · Ciclo de Solicitudes: validación, concurrencia aprobar/rechazar/completar y recepción parcial/exceso
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Mixta:** locks de transición (`H-INV-04`), validación de producto/proveedor activo (`H-SOL-20`) y rechazo de `"abc"`/`0`/`6.5` (`MAP-SOL-20`) son **inmediatas**; política de recepción parcial vs exceso es **condicionada a `DEC-SOL-20`**.
- **IDs vinculados:** `H-SOL-01`, `H-SOL-20`, `H-INV-04`, `MAP-SOL-20`, `DEC-SOL-20`, `FL-SOL-01..03`, `CP-SOL-21`, `CP-SOL-22`.
- **Rutas y coordenadas (`d9a01537`):** `POST /api/inventario/solicitudes`, `PATCH /solicitudes/:id/aprobar`, `/rechazar`, `/completar` (`server/controllers/inventario.controller.js:429-645`).
- **Secuencia de acciones y aserciones:**
  1. `POST /solicitudes`: rechaza con `400`/`404` producto inactivo, proveedor inactivo/inexistente y cantidades `0`/`-1`/`1.5`/`true`.
  2. **Concurrencia aprobar vs rechazar:** `Promise.all([PATCH /aprobar (Gerente), PATCH /rechazar (Admin)])` sobre la misma solicitud `Pendiente` → exactamente **1** `200` y **1** `400`; `PATCH /rechazar` con motivo vacío/espacios → `400`; `Almacenero` intentando aprobar → `403`.
  3. **Concurrencia doble recepción (`CP-SOL-21`):** solicitud `Aprobada` por `10` uds → `Promise.all([PATCH /completar, PATCH /completar])` → exactamente **1** `200` y **1** `400`, creando **1** solo lote de `10` uds (NUNCA `20`). `Gerente` intentando completar → `403`.
  4. **Parcial, exceso y frontera (`CP-SOL-22`, `MAP-SOL-20`):** `cantidad_recibida` igual a `0` numérico, `"0"`, `"abc"`, `6.5` y `codigo_lote` de 101 chars → **`400`** (nunca `500` ni `10` silencioso); `6` sobre `10` crea lote de `6` + solicitud hija `Pendiente` por `4` con `solicitud_origen_id` (y `11` sobre `10` se rechaza `400` según `DEC-SOL-20` Opción A).
- **Efectos que DEBEN / NO DEBEN ocurrir:** **NO DEBE** duplicar lotes en recepciones simultáneas ni crear solicitudes sobre productos inactivos.

#### <a id="pi-cat-01"></a>`PI-CAT-01` · Integridad de Categorías, Proveedores y Productos en PostgreSQL
- **Objetivo / exigibilidad:** `proteger correcto` + `exigir nueva conducta` · **Inmediata** (`H-PRO-01`, `H-CAT-20`, `H-PRO-20`, `MAP-PRO-20`; prefijo RUC `10` en Proveedores condicionado a `DEC-PRV-20`).
- **IDs vinculados:** `H-PRO-01`, `H-PRO-20`, `H-CAT-20`, `H-PRV-20`, `MAP-PRO-20`, `DEC-CAT-20`, `DEC-PRV-20`, `FL-CAT-01..02`, `FL-PRV-01..02`, `FL-PRO-01..02`.
- **Rutas y coordenadas (`d9a01537`):** `categoria.routes.js`, `proveedor.routes.js`, `producto.routes.js` (`categoria.controller.js`, `proveedor.controller.js`, `producto.controller.js`).
- **Secuencia de acciones y aserciones:**
  1. `DELETE /api/categorias/:id`: con producto **inactivo** asociado → `400` (fila conservada); como `Almacenero` → `403`; categoría libre como `Administrador` → `200` (borrada). `POST /categorias` con `"100% Jugos"` no choca por comodín `%` contra `"1000 Jugos"` (`H-CAT-20`).
  2. `PUT /api/productos/:id` (`H-PRO-01`): crear 2 productos sin `codigo_barras` (`null`), editar precio/nombre del segundo → **`200`** (no `400` falso duplicado); `PUT` con `precio: 0`, `-1`, `"abc"` o `nombre: ""` → `400` (no `500`); `GET /api/productos/codigo/:codigo` con lote vencido devuelve `stock_vigente: 0` (`MAP-PRO-20`).
  3. `PATCH /api/proveedores/:id/desactivar`: `Almacenero` → `403`; `Administrador` → `200` y `GET /api/proveedores?soloActivos=true` lo excluye conservando entradas previas; `POST /proveedores` valida duplicado de RUC y política de prefijo `DEC-PRV-20`.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **NO DEBE** borrar categorías en uso ni fallar con `500` por colisión `UNIQUE` concurrente.

---

### 3.3 Reportes, Fechas Perú y Conciliación (`PI-REP-01..02`)

#### <a id="pi-rep-01"></a>`PI-REP-01` · Agregación multilote en PostgreSQL real (`margenProductos` y `mermasPorMotivo`)
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-REP-01` — crítica, reproducida en SQLite en Fase 01 `CP-EVI-06`, pendiente de validación nativa en PostgreSQL; fórmula `Margen %` y política de costo mixto alineadas con `DEC-REP-01`).
- **IDs vinculados:** `H-REP-01`, `H-REP-02`, `H-REP-21`, `DEC-REP-01`, `FL-REP-02`, `RN-REP-02`, `CA-REP-02`, `CP-REP-02`, `CP-EVI-06`.
- **Rutas y coordenadas (`d9a01537`):** `GET /api/reportes/margen/productos` y `GET /api/reportes/inventario/mermas-por-motivo` (`server/controllers/reporte.controller.js:218-320`).
- **Estado inicial sintético en PostgreSQL:**
  1. **Escenario 1 (multilote costeado):** Producto A con Lote 1 (`1 ud @ costo 2.00`) y Lote 2 (`1 ud @ costo 3.00`); 1 venta `Completada` de 1 detalle (`2 uds @ 4.00 = 8.00`) consumiendo ambos lotes.
  2. **Escenario 2 (costo mixto `NULL` + costeado):** Producto B con Lote 1 (`1 ud @ costo 3.00`) y Lote 2 (`1 ud @ costo NULL`); 1 venta `Completada` de `2 uds @ 5.00 = 10.00`.
  3. **Escenario 3 (venta anulada):** Venta anulada de Producto A (`estado = 'Anulada'`).
  4. **Escenario 4 (mermas multilote directas + por anulación):** Baja directa de `3 uds` cruzando 2 lotes (`2 uds @ 2.00` + `1 ud @ 3.00`) + baja derivada de anulación de venta (`reponer_stock: false`) de `2 uds` cruzando 2 lotes (`1 ud @ 2.00` + `1 ud @ 3.00`).
- **Aserciones y efectos que DEBEN / NO DEBEN ocurrir:**
  - **DEBE:** en Escenario 1 `unidades_vendidas === 2`, `ingreso_total === 8.00`, `costo_total === 5.00`, `margen_bruto === 3.00` (NUNCA `4` uds ni `16.00` de ingreso). Escenario 3 excluido de `margenProductos`. Escenario 2 no atribuye los `10.00` completos contra `3.00` (sigue la regla de `DEC-REP-01` con conteo transparente de unidades sin costo). Escenario 4 devuelve `num_bajas === 2` y `cantidad_total === 5` (NUNCA `4` bajas ni `10` uds) con `costo_valorizado === 12.00`.
  - **NO DEBE:** producir fan-out multiplicado por número de lotes consumidos ni ocultar bajas huérfanas con `INNER JOIN`.

#### <a id="pi-rep-02"></a>`PI-REP-02` · Frontera de medianoche Perú (`America/Lima`) en 5 controladores, validación de parámetros y stock vencido
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-REP-04`, `MAP-CAJ-02`, `H-REP-20`, `H-REP-22`; criterio `stock_vigente` en `stockCritico`/`resumenInventario` alineado con `DEC-DAS-02`).
- **IDs vinculados:** `H-REP-04`, `H-REP-20`, `H-REP-22`, `H-DAS-22`, `MAP-CAJ-02`, `DEC-REP-02`, `DEC-DAS-02`, `FL-REP-01`, `FL-DAS-01`, `FL-VEN-06`, `FL-CAJ-05`, `FL-INV-04`, `FL-LOG-01`.
- **Rutas y coordenadas (`d9a01537`):** las **10 consultas con rango de fechas** en `reporte.controller.js:30` (4), `venta.controller.js:349`, `caja.controller.js:274`, `inventario.controller.js:141,281,393` (3) y `logAcceso.controller.js:18`; además `reporte.controller.js:67,151-216`.
- **Estado inicial sintético en PostgreSQL:** Insertar registros (Venta, Turno, Entrada, Baja, Ajuste, LogAcceso) con `createdAt`/`fecha_apertura`/`fecha_hora` fijados exactamente en dos instantes contiguos:
  - Instante A: `2026-05-01T23:59:59.999-05:00` (`2026-05-02T04:59:59.999Z`).
  - Instante B: `2026-05-02T00:00:00.000-05:00` (`2026-05-02T05:00:00.000Z`).
  - Producto C con `stock = 10`, todos en lote vencido (`stock_vigente = 0`).
- **Aserciones y efectos que DEBEN / NO DEBEN ocurrir:**
  - **DEBE:** consultar `fecha_inicio=2026-05-01&fecha_hasta=2026-05-01` en los **10 endpoints** incluye Instante A y **EXCLUYE estrictamente** Instante B (partición disjunta frente a `2026-05-02..2026-05-02`). `GET /api/reportes/ventas/por-dia` para `2026-05-01..2026-05-01` jamás devuelve una fila con fecha `2026-05-02`.
  - **DEBE:** `fecha_inicio=2026-99-99`, `fecha_inicio=abc`, `limite=-5` y `usuario_id=abc` (en Logs) devuelven **`400`** (NUNCA `500`); `GET /stock-critico?umbral=0` filtra `<= 0` y no `<= 5`, devolviendo orden determinista; Producto C se reporta según `DEC-DAS-02`.
  - **NO DEBE:** duplicar registros de medianoche en dos días consecutivos.

---

### 3.4 Acceso, Permisos, Clientes, Configuración e Infraestructura (`PI-AUT-01..02`, `PI-CLI-01`, `PI-CFG-01`, `PI-TEC-01`)

#### <a id="pi-aut-01"></a>`PI-AUT-01` · Matriz completa de permisos RBAC en API por los 5 roles (ver vs operar)
- **Objetivo / exigibilidad:** `proteger correcto` · **Inmediata** (garantía transversal de `guion-aceptacion-minimarket.md` § 1).
- **IDs vinculados:** `RN-AUT-02`, `RN-USU-01..03`, `RN-VEN-02`, `RN-REP-01`, `RN-CLI-01..02`, `RN-CFG-01`, `CA-USU-01`, `E2E-ROL-01..05`.
- **Rutas y coordenadas (`d9a01537`):** `server/middlewares/auth.middleware.js:74-81` y todos los `server/routes/*.routes.js`.
- **Estado inicial sintético:** 5 usuarios activos sintéticos (`SuperAdmin`, `Administrador`, `Gerente`, `Vendedor`, `Almacenero`) con JWT válidos + petición anónima sin token.
- **Matriz de aserciones obligatorias (HTTP esperado):**
  - Sin token en cualquier ruta protegida → **`401`**.
  - **Usuarios (`/api/usuarios`):** `Administrador` → `GET` `200`, pero `POST`/`PUT`/`PATCH desactivar|reactivar|forzar-cierre-sesion` → **`403`**; `Gerente`/`Vendedor`/`Almacenero` → `403` en todo; `SuperAdmin` → `200`/`201`.
  - **Ventas (`/api/ventas`):** `Gerente` → `GET /ventas` `200`, pero **`POST /api/ventas` → `403`** (separación **ver vs operar**); `Almacenero` → `403`; `Vendedor` → `PATCH /anular` `403`.
  - **Reportes (`/api/reportes/*`, 8 rutas):** `SuperAdmin`/`Administrador`/`Gerente` → `200`; `Vendedor` y `Almacenero` → **`403`** en las 8 rutas.
  - **Inventario / Solicitudes / Catálogo:** `Almacenero` en `DELETE /categorias/:id`, `PATCH /proveedores/:id/desactivar`, `PATCH /solicitudes/:id/aprobar|rechazar` → **`403`**; `Gerente` en `POST /solicitudes`, `PATCH /solicitudes/:id/completar`, `POST /inventario/entradas|bajas|ajustes` → **`403`**.
  - **Caja:** `Almacenero` → `403`; `Vendedor` en `GET /caja/historial`, `PATCH /aprobar`, `PATCH /forzar-cierre` → **`403`**; `Gerente` en `POST /caja/abrir|cerrar|movimientos` → **`403`**.
  - **Clientes, Configuración y Logs:** `Gerente` en `PUT /clientes/:id` y `PUT /configuracion` → **`403`**; `Vendedor`/`Almacenero` en `GET /clientes`, `GET /logs-acceso`, `PUT /configuracion` → **`403`**.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **NO DEBE** persistirse ninguna escritura cuando el servidor devuelve `401` o `403`.

#### <a id="pi-aut-02"></a>`PI-AUT-02` · Revocación de JWT en logout/baja/reactivación, protección anti-DoS en reset, `iLike`, `SuperAdmin` y arranque seguro
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Mixta:** escape `iLike`, anti-DoS `/reset-password`, complejidad en `/me/password`, protección último `SuperAdmin` y eliminación de `'Admin123*'` son **inmediatas** (`H-AUT-22`, `H-USU-20`, `H-USU-21`); revocación en logout/baja/cambio de rol es **condicionada a `DEC-AUT-01`** y política de reset a **`DEC-AUT-02`**.
- **IDs vinculados:** `H-AUT-01`, `H-AUT-02`, `H-AUT-22`, `H-USU-01`, `H-USU-20`, `H-USU-21`, `MAP-AUT-01`, `DEC-AUT-01`, `DEC-AUT-02`, `DEC-USU-01`, `CP-AUT-21`, `CP-AUT-22`.
- **Rutas y coordenadas (`d9a01537`):** `server/routes/auth.routes.js`, `server/routes/usuario.routes.js`, `server/controllers/auth.controller.js`, `server/controllers/usuario.controller.js`.
- **Secuencia de acciones y aserciones:**
  1. **Logout y baja→reactivación (`H-AUT-01`/`MAP-AUT-01`):** Login cuenta sintética → Token A. Tras `POST /api/auth/logout`, reutilizar Token A en `GET /api/auth/me` → **`401`** (y tras nuevo login Token B, Token A sigue en `401`). En ciclo `desactivar` → `reactivar`, el Token A emitido antes de la baja debe seguir recibiendo **`401`** (exige re-login tras reactivación).
  2. **Comodines `iLike` (`H-AUT-22`):** Login con `email: "%"` o `"cajero_uno@ejemplo.test"` intentando emparejar `"cajero1uno@ejemplo.test"` → **`401`** (sin coincidencia por wildcard).
  3. **Bloqueo y anti-DoS en `/reset-password` (`H-AUT-22`):** 5 intentos fallidos de `POST /api/auth/login` activan bloqueo temporal (`401` con minutos restantes); pero 5 envíos a `POST /api/auth/reset-password` contra una cuenta activa con `reset_code IS NULL` **NO** incrementan `intentos_fallidos` ni bloquean la cuenta.
  4. **Reset exitoso y reuso (`H-AUT-02`):** `forgot-password` (doble SMTP) → `reset-password` válido invalida Token A previo y permite login con la nueva clave; reutilizar el mismo código falla con `400`.
  5. **Integridad de usuarios (`H-USU-21`):** intentar degradar o desactivar al único `SuperAdmin` activo → `400`; `PATCH /api/usuarios/me/password` rechaza clave débil `"123456"` (`400`) y clave igual a la actual (`400`).
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** registrar `Login`, `Logout` y cierre forzado en `LogAcceso` sin almacenar contraseñas ni códigos en texto plano. **NO DEBE** quedar reutilizable un JWT revocado.

#### <a id="pi-cli-01"></a>`PI-CLI-01` · Clientes en PostgreSQL: conteo de compras, privacidad de `email` para `Gerente` y edición de correo
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Condicionada a `DEC-CLI-01`** (ocultamiento de `email` en servidor para `Gerente` y validación de correo son **inmediatas** si la ruta permanece montada).
- **IDs vinculados:** `H-CLI-01`, `H-QA-02`, `DEC-CLI-01`, `FL-CLI-01`, `FL-CLI-02`, `RN-CLI-01`, `RN-CLI-02`, `CA-CLI-01`, `CA-CLI-02`.
- **Rutas y coordenadas (`d9a01537`):** `GET /api/clientes`, `PUT /api/clientes/:id` (`server/controllers/cliente.controller.js:29-75`).
- **Secuencia de acciones y aserciones:**
  1. Cliente sintético con 1 venta `Completada` y 1 venta `Anulada`: `GET /api/clientes` devuelve `total_compras === 1` (excluyendo anuladas según `DEC-CLI-01`, sin cargar todas las ventas en memoria).
  2. `GET /api/clientes` autenticado como `Gerente`: el JSON de respuesta **NO contiene la propiedad `email`** (cumplimiento Ley N.° 29733); autenticado como `Administrador` sí la incluye.
  3. `PUT /api/clientes/:id`: como `Administrador` actualiza correo válido sintético (`200`), rechaza formato inválido (`400`), convierte `""` en `null` (`200`); como `Gerente` devuelve `403`.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **NO DEBE** exponer PII (`email`) en la red a roles sin permiso de visualización.

#### <a id="pi-cfg-01"></a>`PI-CFG-01` · Configuración en PostgreSQL: validaciones estrictas de IGV, RUC y series
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Mixta:** rechazo `400` de `igv` vacío/decimal/fuera de rango es **inmediata** (`H-CFG-01`); admisión de RUC `10` y manejo de correlativo al cambiar serie son **condicionados a `DEC-CFG-01`**.
- **IDs vinculados:** `H-CFG-01`, `MAP-CFG-01`, `DEC-CFG-01`, `FL-CFG-01`, `RN-CFG-01`, `CA-CFG-01`.
- **Rutas y coordenadas (`d9a01537`):** `GET /api/configuracion`, `PUT /api/configuracion` (`server/controllers/configuracion.controller.js:3-73`).
- **Secuencia de acciones y aserciones:**
  1. `PUT /api/configuracion` con `igv: ""`, `igv: 18.5`, `igv: -1`, `igv: 101` → **`400`** (NUNCA `0` silencioso ni `500` de PostgreSQL `INTEGER`).
  2. `PUT` con `ruc` de 10 dígitos (`400`), `ruc` prefijo `10`/`20` según `DEC-CFG-01`, `serie_boleta: "1234"` o `"F001"` según regla de series (`400`).
  3. `PUT` válido normaliza series a mayúsculas (`"b001"` → `"B001"`), persiste y se relee idéntico en `GET /api/configuracion`.
  4. `Vendedor`/`Almacenero`/`Gerente` en `PUT` → **`403`**; en `GET` → `200`.
- **Efectos que DEBEN / NO DEBEN ocurrir:** **NO DEBE** persistir valores inválidos ni dejar a la tienda emitiendo comprobantes con `99999999999` / `EMPRESA DE PRUEBA`.

#### <a id="pi-tec-01"></a>`PI-TEC-01` · Arranque aislado sin `sync({ alter: true })` ni `'Admin123*'`, health check real BD y cero PII en logs
- **Objetivo / exigibilidad:** `exigir nueva conducta` · **Inmediata** (`H-TEC-01`, `H-USU-20`, `H-TEC-20`, `DEC-TEC-01` para base de Fase 03).
- **IDs vinculados:** `H-TEC-01`, `H-USU-20`, `H-TEC-20`, `H-TEC-21`, `MAP-SIS-01`, `DEC-TEC-01`, `FL-TEC-01`, `RN-TEC-01`, `CA-TEC-01`, `CP-TEC-01`.
- **Rutas y coordenadas (`d9a01537`):** `server/app.js:33-105`, `server/seeders/adminSeed.js:1-38`, `server/services/consulta.service.js:22-116`.
- **Secuencia de acciones y aserciones:**
  1. Importar `server/app.js` en proceso de prueba aislado contra BD vacía: comprobar que **NO ejecuta `sequelize.sync({ alter: true })`** automáticamente y **NO crea** ningún usuario con correo/contraseña hardcodeada `'Admin123*'`.
  2. `GET /api/health` con PostgreSQL arriba → **`200`** `{ ok: true, db: 'ok' }`; cerrando/simulando caída del pool de PostgreSQL → **`503`** (NUNCA `200` falso).
  3. Verificar presencia de cabeceras de seguridad (`helmet`, sin `X-Powered-By`) y CORS rechazando orígenes no autorizados cuando `CORS_ORIGIN` está configurado.
  4. Invocar `GET /api/consulta/dni/12345678` y `GET /api/consulta/ruc/20123456789` con doble HTTP capturando `stdout`/`stderr`: afirmar **cero ocurrencias** de nombres completos, DNI, RUC o payloads crudos de Decolecta en los logs del servidor (`H-TEC-20`).
- **Efectos que DEBEN / NO DEBEN ocurrir:** **DEBE** permitir importar `app` en pruebas de CI sin efectos colaterales. **NO DEBE** sembrar credenciales conocidas ni volcar PII a consola.

---

## 4. Resumen de entrada para Fase 03/04: pruebas inmediatas vs condicionadas a `DEC-*`

| Prioridad / grupo | Pruebas `PU-*` / `PI-*` aplicables | Estado de decisión |
|---|---|---|
| **1. Primer cambio elegible demostrable (`CHG-01`)** | `PU-MSG-01` (+ `UAT-QA-03`) | **`DEC-QA-03` aceptada** — listo para implementar y demostrar de inmediato en Fase 04. |
| **2. Garantías a proteger hoy (sin cambios comerciales)** | `PU-CAJ-01`, `PU-MSG-03`, `PI-VEN-02` *(regla API sin turno, independiente de `DEC-CAJ-02`)*, `PI-VEN-04`, `PI-AUT-01`, `PI-VEN-01` *(variante S/ 500)* | **Inmediata** — suite de regresión base desde el inicio de Fase 04. |
| **3. Defectos técnicos puros de integridad y seguridad** | `PU-VEN-01`, `PU-VEN-02`, `PU-VEN-03`, `PU-PRO-02`, `PU-INV-02`, `PU-INV-03`, `PU-AUT-01`, `PU-AUT-02`, `PU-AUT-04`, `PU-USU-01`, `PU-CLI-01`, `PU-REP-02`, `PU-LOG-01`, `PI-CAJ-01`, `PI-INV-02`, `PI-REP-01`, `PI-REP-02`, `PI-CAT-01`, `PI-TEC-01` | **Inmediata** (sin decisión comercial pendiente; `DEC-CAT-20`/`DEC-TEC-01` son paquetes técnicos). |
| **4. Conducta objetivo sujeta a decisión humana (`DEC-*`)** | `PU-CAJ-02` + `PI-VEN-01`/`PI-CAJ-02` (`DEC-CAJ-01`); `PU-VEN-05` (`DEC-CAJ-02`); `PI-CAJ-02` (`DEC-CAJ-03`); `PU-VEN-04` (`DEC-DOC-01`); `PU-PRO-01` (`DEC-QA-01`); `PU-INV-01` + `PI-INV-01` (`DEC-INV-01`/`DEC-INV-20`); `PU-PRV-01` + `PI-CAT-01` (`DEC-PRV-20`); `PU-SOL-01` + `PI-SOL-01` (`DEC-SOL-20`); `PU-AUT-03` + `PI-AUT-02` (`DEC-AUT-01`/`DEC-AUT-02`/`DEC-USU-01`); `PU-CFG-01` + `PI-CFG-01` (`DEC-CFG-01`); `PI-CLI-01` (`DEC-CLI-01`); `PU-REP-01` + `PI-REP-01` (`DEC-REP-01`); `PU-DAS-01` (`DEC-DAS-01`); `PI-REP-02` (`DEC-DAS-02`); `PU-MSG-02` (`DEC-MSG-01`); `PI-VEN-03`/`PI-VEN-06` (`DEC-VEN-02`); `PI-VEN-05` (`DEC-VEN-03`) | **`pendiente` / `propuesta`** — en Fase 04 se ejecutan en su parte técnica/caracterización de inmediato, y sus aserciones objetivo pasan a ser exigibles únicamente tras aceptación del responsable humano. |
