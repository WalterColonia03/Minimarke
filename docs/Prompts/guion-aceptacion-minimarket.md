# ¿Puedo abrir mi minimarket con esta versión?

Guion para el profesor en el papel del empresario y para el equipo que entrega el sistema. El empresario observa y da instrucciones. Cada operación se realiza con la cuenta del puesto que realmente la ejecutaría. Este archivo se usa durante las cuatro fases. No constituye un quinto prompt.

**Estado inicial de la evaluación:** pendiente de demostración integral. Código de referencia: `d9a0153786dec603f433ae0b0ced213d9f472ecb`. Anotar en el acta el SHA y el despliegue que se prueben el día de la evaluación. Trabajar con una tienda de ensayo vacía o con datos sintéticos identificados. Reservar las operaciones de escritura para ese entorno.

## 1. Que cada puesto complete su trabajo

Preparar cinco cuentas distintas. Iniciar cada recorrido en una sesión limpia, comprobar la identidad visible, realizar el trabajo, verificar su resultado desde otra pantalla o cuenta autorizada y cerrar sesión. Comprobar que volver atrás después del cierre protege los datos. Estos recorridos son el mínimo de la demostración. La matriz del apartado 3 cubre también las demás funciones ofrecidas a cada rol.

| Cuenta | Pedido del empresario | Evidencia que debe poder mostrar el equipo |
|---|---|---|
| SuperAdmin | «Necesito dar acceso a una persona nueva y retirárselo cuando deje de trabajar». | Crear un usuario de ensayo, comprobar su acceso con el rol asignado, desactivarlo y comprobar el efecto según el criterio de sesión acordado. Dejar disponibles los otros usuarios de la demo. |
| Administrador | «Quiero revisar quién trabaja en la tienda y cómo cerró la caja». | Consultar usuarios y el historial de caja. Verificar que la gestión exclusiva de SuperAdmin está restringida también en la API. Mostrar el cierre del turno del vendedor de la prueba. |
| Almacenero | «Recibí mercadería. ¿Cuántas unidades están disponibles para vender?». | Registrar o identificar el producto, registrar el ingreso con lote vigente y verificar unidades vendibles. Tras la venta del apartado 2, volver a consultar el mismo producto y comprobar el saldo. |
| Vendedor | «Atiende a este cliente, cobra, dale su vuelto y cierra tu turno». | Apertura identificada, venta y detalle, importe recibido, vuelto, comprobante mostrado por la app, operación en historial y arqueo del mismo turno. Comprobar también un rechazo sin efectos contables. |
| Gerente | «Muéstrame cuánto vendimos y cómo sé que el dinero y el inventario cuadran». | Consultar ventas, reporte e historial del periodo. Conciliar importe y medio de pago con el turno. Verificar los permisos de consulta y operación de cada pantalla contra la matriz del rol. |

En el código de referencia, Usuarios permite lectura al Administrador y reserva el alta al SuperAdmin. La pantalla de Ventas admite al Gerente, mientras que la ruta para registrar ventas requiere Vendedor o Administrador, con la herencia definida para SuperAdmin. Son buenos casos para comprobar por separado **ver** y **operar**. [Permisos de usuarios](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/routes/usuario.routes.js) · [Rutas del cliente](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/client/src/App.jsx) · [Rutas de ventas](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/routes/venta.routes.js)

## 2. Una venta que el empresario pueda cuadrar a mano

Usar un producto de ensayo que se venda por unidad, a **S/ 3,50 por unidad**, sin otros movimientos en el periodo o con un filtro que aísle el turno. Verificar primero el precio final configurado. Anotar el identificador real del producto, lote, turno, venta y comprobante. Mantener estos identificadores entre las cuentas.

| Paso | Operación | Resultado esperado del caso diseñado |
|---|---|---|
| 1 | Almacén recibe 10 unidades vendibles. Vendedor abre el turno con S/ 100,00. | Stock vendible 10. Efectivo de apertura S/ 100,00. Ventas del turno S/ 0,00. |
| 2 | Vendedor añade 2 unidades y cobra en efectivo. El cliente entrega S/ 10,00. | Total S/ 7,00, vuelto S/ 3,00. Una sola venta, un detalle por el producto y un solo movimiento de venta por S/ 7,00. |
| 3 | Abrir el comprobante y el historial. Almacén vuelve a consultar el producto. | Coinciden identificador o serie/número, fecha, artículo, cantidad, precio y total en las vistas aplicables. Stock vendible 8. La venta sigue visible al recargar. |
| 4 | Intentar vender 9 unidades del mismo producto. | El sistema explica el rechazo por disponibilidad. Siguen existiendo 8 unidades y una sola venta. Caja y numeración de la venta aceptada conservan sus valores. |
| 5 | Contar S/ 107,00 en el cajón y cerrar. El administrador o gerente revisa el resultado. | Efectivo esperado y declarado S/ 107,00, diferencia S/ 0,00. Ingreso por ventas S/ 7,00. La apertura se cuenta una sola vez. |

En ejecuciones independientes, cubrir también venta sin turno, dinero recibido insuficiente, pago con Yape, anulación y destino de la mercadería, según los criterios acordados y las funciones expuestas. Para Yape contrastar el registro, el estado de verificación y la conciliación con el procedimiento real del comercio. Identificar quién verifica el abono. Para comprobantes, distinguir generación del documento, consulta de datos del cliente y emisión fiscal según las prestaciones que se vayan a ofrecer. Una verificación externa pendiente queda visible en el acta.

**Qué se comprobó al preparar el guion.** Se ejecutó la función de cálculo de caja del commit de referencia con movimientos sintéticos. Dio S/ 107,00 en efectivo tras apertura de 100 y venta de 7; en otro caso mantuvo S/ 100,00 en efectivo y registró S/ 7,00 en Yape; en un tercer caso devolvió el efectivo a S/ 100,00 al anular la venta. Los cinco pasos de la tabla requieren todavía ejecución integrada con navegador y PostgreSQL. [Función de cálculo](https://github.com/BeennSn/minimarket/blob/d9a0153786dec603f433ae0b0ced213d9f472ecb/server/services/caja.service.js)

## 3. Del botón a la planificación y de vuelta a la pantalla

Entregar al profesor un índice navegable por **rol → menú → pantalla → acción**, con los mismos nombres que ve en la versión evaluada. Incluir enlaces secundarios, modales, acciones por fila, filtros, exportaciones, totales, comprobantes y los estados de carga, vacío, error y éxito que correspondan. Los elementos repetidos pueden compartir una ficha si se enumeran sus ubicaciones. Registrar además cómo se llega a cada pantalla del enrutador desde la interfaz. Una ruta que solo abre pegando su URL es un hallazgo de navegación si debía ser accesible desde el menú.

Mantener dos tablas enlazadas por ID. Ejemplos iniciales de la venta:

| Elemento visible | Rol y alcance | Criterio y prueba que se deberán enlazar | Evidencia pendiente |
|---|---|---|---|
| Ventas · confirmar venta en efectivo | Vendedor con turno abierto | Total, vuelto, persistencia y saldos del apartado 2 | Ejecución Playwright, fila de historial y lectura de saldos |
| Ventas · rechazo por stock insuficiente | Vendedor con 8 unidades disponibles | Solicitar 9 produce un rechazo comprensible y conserva los saldos | Mensaje visible, respuesta API y estado antes/después |

| Campo | Qué decidir y documentar | Casos de prueba de ejemplo |
|---|---|---|
| Cantidad vendida por unidad | Unidad, obligatoriedad, entero mínimo y stock disponible | Con stock 8, probar vacío, 0, −1, 1, 8, 9, 1,5 y texto. Registrar aceptación o rechazo y mensaje en UI y API. |
| Importe recibido | Moneda, decimales, redondeo y formatos admitidos en pantalla y API | Para una compra de S/ 7,00, probar 6,99, 7,00 y 10,00. Probar separador local, exceso de decimales, texto mezclado y campo vacío. Verificar importe persistido y vuelto. |
| Nombre o descripción | Obligatoriedad por campo, longitud, espacios y caracteres permitidos según el uso | Probar vacío, solo espacios, nombre con tilde y apóstrofo, límite acordado y un carácter más. Confirmar que lo aceptado se conserva al consultar o editar. |
| Código, documento o referencia | Tratar los identificadores como texto cuando corresponda. Especificar longitud, caracteres y ceros iniciales | Usar datos sintéticos. Para la referencia Yape revisar la regla de seis dígitos de este SHA. Probar `001234`, longitud incorrecta y letras; comprobar almacenamiento y visualización. |

La matriz definitiva debe llevar ID de interfaz/campo, etiqueta exacta, ruta y rol, HU/CU, RN, CA, CP, prueba y ejecución del SHA. En cada campo registrar obligatorio/opcional/condicional, normalización, límites, validación en UI/API/BD y mensaje que ayude al usuario a corregirlo. Los separadores visibles y el formato de transporte pueden diferir; comprueba que representen el mismo valor. Si la experiencia actual acepta un valor incoherente, documenta el resultado actual y especifica por separado el cambio acordado.

**Prueba de la documentación.** Que el profesor escoja cualquier acción visible. El equipo debe localizar su ficha, explicar quién puede usarla y con qué datos, reproducir el ejemplo y abrir el reporte del mismo SHA. Después, que elija un criterio de la planificación y pida verlo en la aplicación. Contabilizar al cierre elementos visibles con ficha/elementos inventariados y prestaciones ofrecidas demostradas/prestaciones ofrecidas. Toda diferencia lleva un ID y una decisión.

## 4. Acta de apertura de la tienda

Antes del dictamen reserva una ronda para que un compañero escoja libremente un mensaje, una excepción y un reintento. Usa `revision-qa-mensajes-y-excepciones.md` para registrar lo que encontró, comprobar los efectos y enlazar el resultado a la planificación. Presenta al profesor el estado real de los hallazgos de esa versión.

Completar por versión y entorno. Adjuntar enlace a evidencias, resultado, fecha, responsable y bloqueo de cada fila. Una captura ayuda a identificar una pantalla; para dinero y stock añadir siempre la conciliación antes/después.

| Condición de apertura | Evidencia para decidir |
|---|---|
| Función y claridad | Recorridos de los cinco roles, acciones visibles documentadas, campos y excepciones aceptados, pruebas de permisos en UI y API, venta conciliada y guiones ejecutados con la versión candidata. |
| Seguridad y acceso | Alta/baja y cierre de sesión comprobados, cuentas por rol, configuración de producción revisada, secretos fuera de código y reportes, datos de prueba separados y revisión de dependencias con resolución de riesgos que afecten la apertura. |
| Integridad y continuidad | Doble clic, reintento y concurrencia probados con datos propios en entorno aislado. Una sola venta por operación, sin stock negativo ni cobros duplicados según el criterio acordado. Fallos de red, BD o servicio externo con resultado verificable y mensaje entendible. |
| Operación real | Alta inicial de tienda, catálogo, precios, inventario y fondo de caja conciliados. Dominio/HTTPS, hora local, servicios contratados, usuarios, dispositivos y medios de pago previstos comprobados en el destino aplicable. |
| Recuperación y soporte | Monitoreo que detecte indisponibilidad de API/BD, prueba de alerta, responsable de soporte y restauración de una copia en BD aislada. Registrar fecha de la copia, tiempo de recuperación y conciliación posterior contra los saldos de referencia. |
| Entrega del software | CI verde del SHA, smoke del despliegue, recuperación de una versión y procedimiento de vuelta al servicio. Medir venta y consulta de stock bajo la carga que el negocio acuerde; comparar con el tiempo de respuesta aceptado. |
| Prestaciones externas | Identificar configuración y evidencia del proveedor para cualquier servicio comercial, de pago o tributario ofrecido. Indicar qué se probó con dobles, en entorno de integración o en el destino habilitado y quién validó su aplicabilidad. |

Emitir **dos dictámenes independientes**: «demostración académica» y «apertura comercial». Para cada uno consignar apto, no apto o pendiente, versión, entorno, alcance ofrecido, evidencias faltantes, incidencias y responsable de decisión. Un control crítico fallido o sin verificar impide declarar apta la apertura. Una integración simulada sí puede ilustrar el recorrido en clase si se identifica como tal.
