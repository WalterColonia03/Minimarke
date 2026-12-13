# Recepción y control de lotes

## Operación

El código ENT identifica una entrada de mercadería. El sistema lo forma con el ID que asigna PostgreSQL. El código del fabricante se copia del envase, respetando las mayúsculas y los signos. El proveedor se elige por separado. Si falta el código, deja el campo vacío. La aplicación no consulta al proveedor.

En **Solicitudes → Completar** agrega una fila por cada lote del producto. Se admiten hasta 50 filas por operación. Agrupa las unidades del mismo código en una fila. Una recepción parcial genera una sola solicitud pendiente por la diferencia. Si una fila falla, se revierte la operación entera. Verifica el costo de cada fila. Los costos omitidos no participan en el cálculo del promedio de esa recepción.

En **Inventario → Entradas** se registra la primera carga de un producto. Para sobrantes del conteo físico usa **Ajustes**. Si el lote figura con otra fecha de vencimiento, revisa el envase y resuelve la discrepancia con el encargado antes de registrar.

## Ante un posible defecto

1. Separa físicamente la mercadería. Busca la entrada o el lote en **Inventario → Entradas** y abre **Revisar lote**.
2. Almacén o administración pueden inmovilizarlo indicando el motivo. El bloqueo afecta a las entradas nuevas del mismo producto con el mismo código exacto. Las entradas anteriores a la migración y las que no tienen código se revisan y bloquean individualmente.
3. Revisa las ventas vinculadas. El sistema conserva los saldos y excluye las unidades bloqueadas de la venta. El administrador o SuperAdmin puede liberar el lote justificando la decisión. Si corresponde retirarlo del inventario, registra la baja sobre la entrada correcta.
4. Para un [reembolso](devoluciones-caja.md), coteja el envase con el lote vendido. Indica por entrada cuántas unidades devuelve el cliente y cuántas se retiran por daño o vencimiento. Una unidad repuesta en un lote inmovilizado permanece fuera de venta.

La caja asigna primero las unidades que vencen antes. El código de barras del producto por sí solo no identifica la partida física. El personal debe respetar la rotación en estantería. Si el envase no coincide o la identificación es ambigua, consulta a almacén. Las devoluciones anteriores a este cambio pueden carecer del vínculo con la entrada.

## Verificación con datos ficticios

| Caso | Resultado que debe comprobarse |
| --- | --- |
| Dos usuarios reciben el mismo pedido de 10 unidades, repartidas en 4 y 6 | Solo una recepción se confirma y se crean dos entradas |
| La segunda fila supera el pedido o contradice un vencimiento | El pedido sigue aprobado y el inventario conserva su saldo anterior |
| Dos vendedores cobran 6 unidades cada uno sobre 10 disponibles | Solo una caja cobra y quedan 4 unidades |
| Se devuelve una unidad dañada del segundo lote a S/ 10 | La venta de S/ 60 queda vigente por S/ 50. La baja pertenece a la segunda entrada |
| Se inmoviliza el primer lote y se devuelve el saldo de la venta | La caja recupera la apertura. Quedan 9 unidades físicas y 5 disponibles |
| Se confirma dos veces la misma inmovilización | Solo queda una operación en el historial |
| Se intenta liberar como almacenero | El servidor rechaza la acción |
| Se registra un sobrante con un lote existente | Solo se acepta si coincide el vencimiento. Se conserva el código y se genera otra entrada |

## Instalación y pruebas

En una base existente, ejecutar `node server/scripts/migrar_lotes.js` con el entorno de destino antes de desplegar. La migración agrega tres columnas sin cambiar códigos ni saldos. Los registros anteriores mantienen el origen sin verificar.

Para repetir las pruebas en PostgreSQL local usar una base de auditoría nueva y vacía y un usuario local que pueda crear bases temporales. Los nombres y comandos de referencia están en la configuración de CI. Configurar `MINIMARKET_TEST_DATABASE_URL` e `INVENTARIO_TEST_DATABASE_URL` y ejecutar `node --test 'server/tests/*.test.js' 'client/tests/*.test.js'`. Sin estas dos variables se omiten pruebas de integración.
