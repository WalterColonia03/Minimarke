const centimos = valor => Math.round(Number(valor) * 100);

// El comprobante original permanece intacto. Su anexo JSONB contiene el
// historial y los acumulados en céntimos para conciliar caja e informes.
function acumulado(venta) {
  return venta.emision?.devolucion ?? {
    operaciones: [], unidades: {}, total: 0, efectivo: 0, digital: 0,
  };
}

function seleccionar(venta, decisiones, version, turno) {
  const previo = acumulado(venta);
  const explicita = decisiones.some(d => d.cantidad_devuelta !== undefined);
  if ((explicita || previo.operaciones.length || version !== undefined) &&
      (version !== previo.operaciones.length || !Number.isSafeInteger(turno))) {
    throw { status: 409, mensaje: 'La venta cambió. Actualiza el historial y revisa las devoluciones.' };
  }
  const porId = new Map(decisiones.map(d => [d.id, d]));
  const lineas = [];
  let importe = 0;
  let completa = true;
  for (const detalle of venta.detalles) {
    const d = porId.get(detalle.id);
    if (!d) throw { status: 400, mensaje: 'Revisa los productos de la venta.' };
    const disponible = detalle.cantidad - (previo.unidades[detalle.id] || 0);
    const cantidad = explicita ? d.cantidad_devuelta : disponible;
    if (!Number.isSafeInteger(cantidad) || cantidad < 0 || cantidad > disponible ||
        d.cantidad_perdida < 0 || d.cantidad_perdida > cantidad) {
      throw { status: 400, mensaje: 'Revisa cuántas unidades devuelves y cuántas retiras de la venta.' };
    }
    if (cantidad < disponible) completa = false;
    if (!cantidad) continue;
    const valor = centimos(detalle.precio_unitario) * cantidad;
    if (!Number.isSafeInteger(valor) || valor <= 0) throw { status: 409, mensaje: 'Revisa el precio original de la venta.' };
    importe += valor;
    lineas.push({ id: detalle.id, cantidad, disponible, importe: valor,
      baja: d.cantidad_perdida, motivo: d.motivo_perdida || null, detalle: d.motivo_perdida_detalle?.trim() || null });
  }
  if (!lineas.length) throw { status: 400, mensaje: 'Selecciona al menos una unidad para devolver.' };
  const saldo = centimos(venta.monto_total) - previo.total;
  if (importe > saldo || completa !== (importe === saldo)) {
    throw { status: 409, mensaje: 'El importe no coincide con el saldo de la venta.' };
  }
  return { lineas, importe, completa };
}

// En pagos mixtos se agota primero el efectivo. El excedente entregado
// al cobrar se recupera una sola vez, al devolver el último artículo.
function distribuir(venta, original, seleccion) {
  const previo = acumulado(venta);
  const saldo = centimos(venta.monto_total) - previo.total;
  const importe = seleccion?.importe ?? saldo;
  const efectivo = Math.min(importe, centimos(original.devoluciones.Efectivo) - previo.efectivo);
  const digital = importe - efectivo;
  const reintegro = importe === saldo ? centimos(original.reintegroEfectivo) : 0;
  const metodo = ['Yape', 'Plin'].find(m => original.devoluciones[m] > 0);
  const disponible = metodo ? centimos(original.devoluciones[metodo]) - previo.digital : 0;
  if (efectivo < 0 || digital + reintegro > disponible || saldo <= 0) {
    throw { status: 409, mensaje: 'Revisa los reembolsos anteriores de la venta.' };
  }
  const devoluciones = { Efectivo: efectivo / 100, Yape: 0, Plin: 0 };
  if (metodo) devoluciones[metodo] = (digital + reintegro) / 100;
  return { devoluciones, reintegroEfectivo: reintegro / 100, efectivoNeto: (efectivo - reintegro) / 100,
    version: previo.operaciones.length, saldo: saldo / 100 };
}

function registrarDevolucion(venta, seleccion, plan, turno, usuario, motivo, referencia) {
  const previo = acumulado(venta);
  const unidades = { ...previo.unidades };
  for (const l of seleccion.lineas) unidades[l.id] = (unidades[l.id] || 0) + l.cantidad;
  const efectivo = centimos(plan.devoluciones.Efectivo);
  const operacion = { fecha: new Date().toISOString(), usuario_id: usuario.id, responsable: usuario.nombre,
    turno_id: turno.id, motivo, referencia: referencia || null, importe: seleccion.importe,
    pagos: plan.devoluciones, reintegro: plan.reintegroEfectivo,
    lineas: seleccion.lineas.map(({ disponible, ...linea }) => linea) };
  venta.emision = { ...venta.emision, devolucion: {
    operaciones: [...previo.operaciones, operacion], unidades, total: previo.total + seleccion.importe,
    efectivo: previo.efectivo + efectivo, digital: previo.digital + seleccion.importe - efectivo,
  } };
}

module.exports = { acumulado, seleccionar, distribuir, registrarDevolucion };
