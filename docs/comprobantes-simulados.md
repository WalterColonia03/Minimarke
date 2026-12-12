# Comprobantes de práctica

El sistema registra la venta en la base del despliegue y genera el PDF en el navegador. No transmite el comprobante a SUNAT. Cada página advierte que se trata de una simulación. El QR incluye datos legibles del comprador si está identificado. Usar solo datos ficticios. No hay XML firmado, valor resumen, constancia de recepción ni consulta de validez tributaria.

## Demostración

1. En Productos, revisar la afectación de cada artículo. La migración conserva el tratamiento gravado anterior. Solo se cambia a exonerado o inafecto en la ficha de cada producto. Una edición posterior se aplica a ventas futuras.
2. Abrir turno y añadir artículos con stock vigente. En caja, seleccionar boleta simple, boleta con documento o factura. Ingresar manualmente identidades ficticias. El sistema valida localmente el formato del documento, el dígito del RUC, el nombre y, si se proporciona, la dirección. No consulta RENIEC ni SUNAT ni comprueba inscripción, estado, domicilio o titularidad. La dirección del comprador en la factura es opcional.
3. Cobrar al contado. Comprobar que cantidades, precios finales e IGV de cada línea sumen el total. El registro guarda los céntimos calculados al cobrar. El desglose de cada línea se redondea al céntimo y el impuesto se obtiene por diferencia.
4. Buscar la venta en Historial. El PDF se puede volver a descargar mientras la venta esté vigente. Las anulaciones son internas. No reutilizan la numeración.
5. Para probar otra serie, configurarla con B o F y tres caracteres alfanuméricos. Volver a la anterior y verificar que continúe desde el último número usado.

## Referencias y alcance

- Se tomaron como referencia los campos y la numeración de los anexos de [factura](https://www.sunat.gob.pe/legislacion/superin/2019/anexoI-114-2019.pdf) y [boleta](https://www.sunat.gob.pe/legislacion/superin/2019/anexoII-114-2019.pdf). La [identificación en boleta](https://www.sunat.gob.pe/legislacion/comprob/regla/capituloIII.pdf#page=13) puede solicitarse a cualquier importe y es obligatoria por encima de S/ 700 en el supuesto general.
- Se usan [tipos de documento](https://www.sunat.gob.pe/legislacion/superin/2026/anexo-000049-2026.pdf#page=2), [afectaciones 10, 20 y 30](https://www.sunat.gob.pe/legislacion/superin/2014/anexo8-300-2014.pdf#page=4) y la [tasa general del 18 %](https://orientacion.sunat.gob.pe/3053-concepto-tasa-y-operaciones-gravadas-igv-empresas). El catálogo de demostración no determina la clasificación legal de productos reales.
- El [QR](https://www.sunat.gob.pe/legislacion/superin/2019/anexo-244-2019.pdf#page=6) usa corrección Q y conserva vacío el campo del valor resumen. No simula una firma digital.
- La caja cubre ventas nacionales por unidad, en soles y [al contado](https://www.sunat.gob.pe/mensajes/octubre/2021/aviso-ti-061021.html). No se modelan crédito, exportaciones, operaciones gratuitas, detracciones, percepciones, ISC, ICBPER ni notas fiscales. No usar para facturación real.

## Operación

Cada instalación representa un negocio. Para otro negocio utilizar un despliegue y una base independientes. Cambiar la configuración del emisor no separa datos. Antes de actualizar una instalación anterior ejecutar `node server/scripts/migrar_afectacion_igv.js` para revisar el estado. Para aplicar la migración agregar `--confirmar-esquema`. La prueba de recuperación de CI usa datos de prueba y PostgreSQL 18. No programa ni almacena respaldos de producción.
