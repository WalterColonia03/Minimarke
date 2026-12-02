const redondear2 = (valor) => {
  const num = Number(valor);
  if (!Number.isFinite(num)) return 0;
  const redondeado = Number(num.toFixed(2));
  return redondeado === 0 ? 0 : redondeado;
};

const presentarResumenVentas = (data) => ({
  total_ventas:  parseInt(data.total_ventas, 10) || 0,
  monto_total:   parseFloat(data.monto_total) || 0,
  promedio_venta: parseFloat(data.promedio_venta) || 0,
});

const presentarProductoTop = (data) => {
  const item = data.dataValues || data;
  const prod = item.producto || {};
  return {
    producto_id:   item.producto_id,
    nombre:        prod.nombre || '',
    marca:         prod.marca || '',
    total_vendido: parseInt(item.total_vendido, 10) || 0,
    ingreso_total: parseFloat(item.ingreso_total) || 0,
  };
};

const presentarVentasPorDia = (data) => ({
  fecha:         data.fecha,
  total_ventas:  parseInt(data.total_ventas, 10) || 0,
  monto_total:   parseFloat(data.monto_total) || 0,
});

const presentarMetodoPago = (data) => ({
  metodo_pago:   data.metodo_pago,
  total_ventas:  parseInt(data.total_ventas, 10) || 0,
  monto_total:   parseFloat(data.monto_total) || 0,
});

const presentarMargenProducto = (row) => {
  const totalVendido = parseInt(row.total_vendido, 10) || 0;
  const ingresoTotal = redondear2(parseFloat(row.ingreso_total) || 0);
  const costoTotal   = redondear2(parseFloat(row.costo_total)   || 0);

  const tieneUnidadesConCosto = row.unidades_con_costo !== undefined && row.unidades_con_costo !== null;
  const tieneUnidadesSinCosto = row.unidades_sin_costo !== undefined && row.unidades_sin_costo !== null;

  const unidadesConCosto = tieneUnidadesConCosto
    ? (parseInt(row.unidades_con_costo, 10) || 0)
    : (tieneUnidadesSinCosto
      ? Math.max(0, totalVendido - (parseInt(row.unidades_sin_costo, 10) || 0))
      : totalVendido);
  const unidadesSinCosto = tieneUnidadesSinCosto
    ? (parseInt(row.unidades_sin_costo, 10) || 0)
    : Math.max(0, totalVendido - unidadesConCosto);

  const tieneIngresoConCosto = row.ingreso_con_costo !== undefined && row.ingreso_con_costo !== null;
  const tieneIngresoSinCosto = row.ingreso_sin_costo !== undefined && row.ingreso_sin_costo !== null;

  const ingresoConCosto = tieneIngresoConCosto
    ? redondear2(parseFloat(row.ingreso_con_costo) || 0)
    : (tieneIngresoSinCosto
      ? redondear2(ingresoTotal - (parseFloat(row.ingreso_sin_costo) || 0))
      : (totalVendido > 0
        ? redondear2(ingresoTotal * (unidadesConCosto / totalVendido))
        : 0));
  const ingresoSinCosto = tieneIngresoSinCosto
    ? redondear2(parseFloat(row.ingreso_sin_costo) || 0)
    : redondear2(ingresoTotal - ingresoConCosto);

  // DEC-REP-01: margen bruto sobre venta ((margen / ingreso_con_costo) * 100)
  // calculado únicamente sobre la porción con costo unitario registrado.
  // Las unidades con costo NULL quedan excluidas y se reportan explícitamente.
  const margen = redondear2(ingresoConCosto - costoTotal);
  const margenPct = ingresoConCosto > 0
    ? redondear2((margen / ingresoConCosto) * 100)
    : null;

  return {
    producto_id:        row.id ?? row.producto_id,
    nombre:             row.nombre,
    marca:              row.marca,
    categoria:          row.categoria || null,
    total_vendido:      totalVendido,
    ingreso_total:      ingresoTotal,
    unidades_con_costo: unidadesConCosto,
    ingreso_con_costo:  ingresoConCosto,
    unidades_sin_costo: unidadesSinCosto,
    ingreso_sin_costo:  ingresoSinCosto,
    costo_total:        costoTotal,
    margen,
    margen_pct:         margenPct,
  };
};

const presentarMerma = (row) => ({
  motivo:           row.motivo,
  num_bajas:        parseInt(row.num_bajas, 10) || 0,
  cantidad_total:   parseInt(row.cantidad_total, 10) || 0,
  costo_valorizado: parseFloat(row.costo_valorizado) || 0,
});

module.exports = { presentarResumenVentas, presentarProductoTop, presentarVentasPorDia, presentarMetodoPago, presentarMargenProducto, presentarMerma };
