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

## Matriz de caja para ventas nacionales ordinarias

La etiqueta «simple» indica una boleta sin identificar al comprador. Si el cliente pide identificarla, elegir boleta con documento incluso hasta S/ 700 inclusive. Por encima de ese monto se inhabilita la opción simple. El cliente puede continuar con una boleta identificada o con factura cuando corresponda. El límite se calcula sobre la venta completa, independientemente del medio de pago o del efectivo entregado. La regla sigue el [artículo 8, numeral 3.10](https://www.sunat.gob.pe/legislacion/comprob/regla/capituloIII.pdf#page=13). Quedan fuera del modelo los regímenes territoriales especiales y los beneficios para turistas.

| Selección | Código de referencia | Formato que admite este proyecto |
| --- | --- | --- |
| DNI | 1 | 8 dígitos, conserva ceros iniciales y rechaza ocho ceros |
| Carné de extranjería | 4 | 9 a 12 caracteres alfanuméricos |
| Pasaporte | 7 | 6 a 12 caracteres alfanuméricos |
| PTP | F | 6 a 15 caracteres alfanuméricos |
| CPP | H | 6 a 15 caracteres alfanuméricos |
| Documento del país de residencia de un no domiciliado | B | 6 a 15 caracteres alfanuméricos |
| Factura con RUC | 6 | 11 dígitos, prefijo admitido y dígito de control |

Los mínimos de longitud de documentos extranjeros, la exclusión de números de relleno y la exigencia de dos palabras para nombres personales son decisiones del proyecto. Pueden excluir casos reales. En la factura para RUC 10 se piden apellidos y nombres. Para empresa se usa razón social. Según el [anexo de factura, campos 11 a 13](https://www.sunat.gob.pe/legislacion/superin/2022/anexo-123-2022.pdf#page=2), el domicilio del adquirente no es un requisito general en este supuesto. Si se desconoce, dejarlo vacío. Un guion no representa una dirección. La dirección del emisor se configura por separado.

## Evidencia de pruebas y límites

En Chrome con el rol Vendedor y PostgreSQL local se comprobó el mínimo configurado de apertura de S/ 500, el cambio de S/ 700 a S/ 700,10, el rechazo del DNI largo y del nombre con signos, y la habilitación del cobro con carné de extranjería. Se registraron una boleta con DNI por S/ 700,10 y una factura de empresa por S/ 14 sin dirección. Se verificaron las dos descargas, el historial y una unidad descontada por cada uno de los tres artículos. El título de PDF se ajustó después para indicar la simulación de forma explícita.

Las pruebas automatizadas cubren los seis formatos de boleta, sus códigos en el QR y la generación del PDF. La comparación de S/ 700,01 se prueba como regla aislada. La caja trabaja en décimos de sol. El mínimo de apertura y la precisión monetaria son políticas internas. No redondear cobros reales en perjuicio del consumidor.

Antes de usar datos personales reales habría que evaluar finalidad, información al titular, base legal, conservación y acceso al historial, PDF y QR según el [reglamento de protección de datos personales](https://www.gob.pe/institucion/anpd/normas-legales/6554453-n-016-2024-jus). Para un comercio real revisar también precios finales, [Libro de Reclamaciones](https://www.gob.pe/institucion/indecopi/campa%C3%B1as/65149-libro-de-reclamaciones-todo-lo-que-debe-saber-antes-de-solicitarlo), medios de pago y reglas tributarias específicas por operación. La prueba de vendedor no certifica todos los formularios de los demás roles ni habilita la emisión fiscal.

## Operación

Cada instalación representa un negocio. Para otro negocio utilizar un despliegue y una base independientes. Cambiar la configuración del emisor no separa datos. Antes de actualizar una instalación anterior ejecutar `node server/scripts/migrar_afectacion_igv.js` para revisar el estado. Para aplicar la migración agregar `--confirmar-esquema`. La prueba de recuperación de CI usa datos de prueba y PostgreSQL 18. No programa ni almacena respaldos de producción.
