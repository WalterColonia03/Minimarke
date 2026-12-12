# Devoluciones y caja en la demostración

En Historial de ventas, elige Reembolsar y escribe en Devolver cuántas unidades devuelve el cliente de cada producto. Deja los demás productos en cero. En Retirar, indica cuántas de las devueltas deben darse de baja. Si todas pueden volver al inventario, escribe cero. El sistema calcula el reembolso con el precio original. Devolver todo selecciona las unidades restantes.

La venta permanece vigente hasta devolver la última unidad. El historial conserva el detalle original y cada devolución. Los reportes descuentan las devoluciones de la venta original y caja registra la salida en el turno que la procesó. Para pagos mixtos, se devuelve primero el efectivo aportado y luego el importe digital. El excedente se recupera al devolver la última unidad.

La aplicación no ordena pagos ni acredita que el cliente recibió dinero.

## Decisiones en mostrador

| Situación | Qué hacer | Qué comprobar |
| --- | --- | --- |
| Cliente cancela antes del cobro | Vaciar el carrito si aún no pagó. | Total cero y sin movimiento. Si ya transfirió, conciliar primero el depósito con caja e historial. |
| Sesión interrumpida o respuesta perdida | Revisar venta, caja y operación bancaria con un responsable antes de repetir el cobro o reembolso. | La operación que se confirmó antes de la desactivación permanece registrada. Si la cuenta se desactivó primero, el servidor rechaza la escritura. |
| Cajero desactivado | El SuperAdmin desactiva. Administración o Gerencia revisa movimientos y cierra el turno con conteo físico y motivo. | La desactivación no inventa un arqueo. El responsable que maneja o cierra el turno no puede aprobarlo. |
| Devolución completa | Abrir Historial, identificar la venta, verificar turno, medios y saldo. Registrar motivo y unidades a retirar de cada línea. | Un solo reembolso. Las unidades aptas vuelven al lote y las dañadas generan baja. Si el lote venció, no se repone. |
| Excedente por transferencia | Si recibió S/ 12 por una venta de S/ 10 y entregó S/ 2 de excedente, recuperar esos S/ 2 al devolver los S/ 12. | Contrastar la referencia de la devolución y el reintegro de efectivo. |
| Falla de un solo artículo | Seleccionar una unidad en Devolver y una en Retirar. Indicar el motivo de baja. | Comprobar el saldo vigente y el reembolso parcial. Los cambios y las garantías se gestionan con el responsable. Si existe riesgo para otros clientes, separar el lote e investigar con almacén. |
| Sin saldo, turno cerrado o datos inconsistentes | Escalar al encargado y atender el reclamo por el canal del negocio. | Un bloqueo en caja no resuelve el reclamo. Evitar una segunda salida manual por el mismo importe. |

## Referencias para una operación real

- El [artículo 97 del Código de Protección y Defensa del Consumidor](https://www2.congreso.gob.pe/sicr/cendocbib/con4_uibd.nsf/3B6FB0687BC82D7405257C45005DEFB3/%24FILE/36_pdfsam_CodigoDProteccionyDefensaDelConsumidor%281%29.pdf#page=5) contempla reparación, reposición o devolución según los supuestos aplicables. Registrar una baja no determina por sí solo el remedio que corresponde.
- [Indecopi](https://consumidor.gob.pe/libro-de-reclamaciones/) señala 15 días hábiles improrrogables para atender quejas y reclamos. Este plazo no equivale a un período general de devolución. La aplicación no gestiona el Libro de Reclamaciones.
- Para comprobantes electrónicos reales, revisar la [nota de crédito electrónica de SUNAT](https://cpe.sunat.gob.pe/tipos_de_comprobantes/nota_de_credito) con el emisor. La anulación local únicamente cambia los registros del proyecto.

## Evidencia

En una compra de diez unidades de S/ 14, devolver una dañada dejó nueve vendidas, una baja y S/ 126 de venta neta. La caja con apertura de S/ 500 mostró S/ 626.

Con datos ficticios, el vendedor anuló dos ventas por S/ 14 y S/ 700,10. El producto dañado quedó en 49 unidades y los otros dos recuperaron las 50 originales. El turno cerró con S/ 500 y sin diferencias. En otro turno, cancelar el diálogo mantuvo vigente una nueva boleta de S/ 14. Al confirmar después se registró un solo reembolso de S/ 14. Las pruebas de concurrencia y pagos digitales están en server/tests/ventasSimultaneas.integration.test.js. La conciliación bancaria, las garantías y el seguimiento de reclamos quedan fuera del simulador.
