const presentarDetalle = (detalle) => ({
  id: detalle.id,
  producto: {
    id:            detalle.producto_id ?? detalle.producto.id,
    nombre:        (detalle.producto_original ?? detalle.producto).nombre,
    marca:         (detalle.producto_original ?? detalle.producto).marca,
    codigo_barras: (detalle.producto_original ?? detalle.producto).codigo_barras,
  },
  cantidad:        detalle.cantidad,
  tributo:         detalle.producto_original?.tributo ?? null,
  precio_unitario: detalle.precio_unitario,
  subtotal:        detalle.subtotal,
});

const presentarVenta = (venta) => ({
  id: venta.id,
  usuario: {
    id:     venta.usuario.id,
    nombre: venta.emision?.vendedor_nombre ?? venta.usuario.nombre,
  },
  lotes_disponibles: Object.fromEntries(venta.detalles.map(d => [d.id, (d.consumos || []).map(c => ({
    entrada_id: c.entrada_id, cantidad: c.cantidad, codigo_lote: c.lote?.codigo_lote,
    fecha_vencimiento: c.lote?.fecha_vencimiento, bloqueado: c.lote?.bloqueado,
    historico: !c.lote?.origen_registrado,
  }))])),
  devueltas: venta.emision?.devolucion?.unidades ?? {},
  reembolsos: venta.emision?.devolucion?.operaciones ?? [],
  monto_neto: venta.estado === 'Anulada' ? 0 :
    (Math.round(Number(venta.monto_total) * 100) - (venta.emision?.devolucion?.total ?? 0)) / 100,
  emision: venta.emision?.empresa ? {
    empresa: venta.emision.empresa,
    igv_porcentaje: venta.emision.igv_porcentaje,
    base_centimos: venta.emision.base_centimos,
    igv_centimos: venta.emision.igv_centimos,
  } : null,
  cliente: venta.cliente
    ? { id: venta.cliente.id, nombre: venta.cliente.nombre, dni: venta.cliente.dni }
    : null,
  turno_id:          venta.turno_id || null,
  metodo_pago:       venta.metodo_pago,
  monto_total:       venta.monto_total,
  monto_recibido:    venta.monto_recibido,
  depositos_yape:    venta.movimientos_caja?.map(({ monto }) => Number(monto)),
  monto_plin:        venta.monto_plin || null,
  devolucion_transferencia: venta.devolucion_transferencia || null,
  pago_digital_verificado: venta.yape_verificado || false,
  monto_yape:        venta.monto_yape || null,
  monto_efectivo:    venta.monto_efectivo || null,
  vuelto:            venta.vuelto,
  tipo_comprobante:  venta.tipo_comprobante,
  numero_comprobante: venta.numero_comprobante || null,
  serie_comprobante:  venta.serie_comprobante || null,
  cliente_dni:       venta.cliente_dni || null,
  cliente_tipo_documento:   venta.cliente_tipo_documento || (venta.cliente_dni ? 'DNI' : null),
  cliente_numero_documento: venta.cliente_numero_documento || venta.cliente_dni || null,
  cliente_nombre:    venta.cliente_nombre || venta.cliente?.nombre || null,
  referencias_pago:  venta.movimientos_caja?.map(({ referencia_pago }) => referencia_pago).filter(Boolean),
  cliente_ruc:       venta.cliente_ruc || null,
  cliente_razon_social: venta.cliente_razon_social || null,
  cliente_direccion: venta.cliente_direccion || null,
  yape_verificado:     venta.yape_verificado || false,
  yape_verificado_por: venta.yape_verificado_por || null,
  yape_verificado_en:  venta.yape_verificado_en || null,
  referencia_pago:     venta.referencia_pago || null,
  estado:              venta.estado || 'Completada',
  motivo_anulacion:    venta.motivo_anulacion || null,
  anulado_por:         venta.anulador
    ? { id: venta.anulador.id, nombre: venta.anulador.nombre }
    : null,
  anulado_en:          venta.anulado_en || null,
  createdAt:           venta.createdAt,
  detalles:            venta.detalles.map(presentarDetalle).sort((a, b) => a.id - b.id),
});

const presentarLista = (ventas) => ventas.map(presentarVenta);

module.exports = { presentarDetalle, presentarVenta, presentarLista };
