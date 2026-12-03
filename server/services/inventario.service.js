const { Op } = require('sequelize');
const { EntradaMercaderia, ConsumoLote, Producto } = require('../models');
const { hoyPeru } = require('../utils/fechas');

// Respaldo por si un lote llega sin código propio (el formulario de Entradas
// ya sugiere uno editable, pero esto cubre cualquier otro camino que cree un
// lote — solicitudes recibidas, ajustes positivos — para que ninguno quede sin
// forma de identificarlo).
const generarCodigoLote = () => {
  const fecha = hoyPeru().replace(/-/g, '');
  const sufijo = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `L-${fecha}-${sufijo}`;
};

// ─── Crear lote (entrada de mercadería) ───────────────────────────────────────
// Orden canónico anti-deadlock (H-INV-22): bloquear SIEMPRE Producto (FOR UPDATE)
// ANTES de insertar/modificar EntradaMercaderia.
const crearLote = async ({ producto_id, proveedor_id, cantidad, fecha_vencimiento, usuario_id, solicitud_id, costo_unitario, ajuste_id, codigo_lote }, t) => {
  const producto = await Producto.findByPk(producto_id, { transaction: t, lock: t.LOCK.UPDATE });
  if (!producto) {
    throw { status: 404, mensaje: 'Producto no encontrado' };
  }

  const lote = await EntradaMercaderia.create({
    producto_id,
    proveedor_id: proveedor_id || null,
    cantidad,
    cantidad_restante: cantidad,
    usuario_id,
    solicitud_id: solicitud_id || null,
    ajuste_id: ajuste_id || null,
    fecha_vencimiento: fecha_vencimiento || null,
    costo_unitario: costo_unitario ?? null,
    codigo_lote: codigo_lote?.trim() || generarCodigoLote(),
  }, { transaction: t });

  if (costo_unitario != null) {
    const stockActual = producto.stock;
    if (stockActual > 0 && producto.costo_promedio != null) {
      producto.costo_promedio = parseFloat(
        ((stockActual * parseFloat(producto.costo_promedio) + cantidad * parseFloat(costo_unitario)) / (stockActual + cantidad)).toFixed(4)
      );
    } else {
      producto.costo_promedio = parseFloat(costo_unitario);
    }
  }

  producto.stock += cantidad;
  await producto.save({ transaction: t });

  return lote;
};

// ─── Consumir stock de lotes en orden FEFO (primero vence, primero sale) ─────
// Regla unificada DEC-INV-01 (America/Lima): fecha_vencimiento <= hoyPeru() es
// VENCIDO (fuera de venta).
// Orden canónico anti-deadlock (H-INV-22): bloquear Producto (FOR UPDATE)
// PRIMERO y luego EntradaMercaderia (FOR UPDATE).
const consumirStockFIFO = async ({ producto_id, cantidad, tipo, referencia = {}, soloVigente = false, soloVencido = false, entrada_id = null }, t) => {
  const producto = await Producto.findByPk(producto_id, { transaction: t, lock: t.LOCK.UPDATE });
  if (!producto) {
    throw { status: 404, mensaje: 'Producto no encontrado' };
  }

  const hoy = hoyPeru();
  const where = { producto_id, cantidad_restante: { [Op.gt]: 0 } };
  if (entrada_id) {
    where.id = entrada_id;
  }
  if (soloVencido) {
    // Mismo corte unificado DEC-INV-01: vence HOY ya cuenta como vencido;
    // lotes sin fecha (no perecibles) nunca cuentan como vencidos.
    where.fecha_vencimiento = { [Op.ne]: null, [Op.lte]: hoy };
  } else if (soloVigente) {
    // Estrictamente después de hoy (hora Perú): vence hoy NO es vigente.
    where[Op.or] = [
      { fecha_vencimiento: null },
      { fecha_vencimiento: { [Op.gt]: hoy } },
    ];
  }

  const lotes = await EntradaMercaderia.findAll({
    where,
    // 'id' ASC como desempate final determinista.
    order: [['fecha_vencimiento', 'ASC NULLS LAST'], ['createdAt', 'ASC'], ['id', 'ASC']],
    lock: t.LOCK.UPDATE,
    transaction: t,
  });

  let restante = cantidad;
  const consumosData = [];

  for (const lote of lotes) {
    if (restante <= 0) break;
    const tomar = Math.min(lote.cantidad_restante, restante);
    lote.cantidad_restante -= tomar;
    await lote.save({ transaction: t });
    consumosData.push({
      entrada_id: lote.id,
      cantidad: tomar,
      tipo,
      detalle_venta_id: referencia.detalle_venta_id || null,
      baja_id: referencia.baja_id || null,
      ajuste_id: referencia.ajuste_id || null,
    });
    restante -= tomar;
  }

  if (restante > 0) {
    const disponible = cantidad - restante;
    const mensaje = entrada_id
      ? 'El lote seleccionado no tiene suficiente stock restante para esta cantidad'
      : soloVencido
      ? `Solo existen ${disponible} unidad(es) vencida(s) disponible(s) para dar de baja. Modifica la cantidad seleccionada.`
      : soloVigente
      ? (tipo === 'Venta'
        ? 'Stock insuficiente: parte o todo el stock de este producto está vencido. Da de baja el lote vencido antes de venderlo.'
        : `Solo existen ${disponible} unidad(es) vigente(s) disponible(s) para este motivo. Lo vencido se da de baja aparte con el motivo "Vencido".`)
      : 'Stock insuficiente en los lotes registrados (descuadre de inventario, contactar al administrador)';
    throw { status: 400, mensaje };
  }

  await ConsumoLote.bulkCreate(consumosData, { transaction: t });

  producto.stock -= cantidad;
  await producto.save({ transaction: t });

  return consumosData;
};

// ─── Revertir un consumo (anulación de venta o baja) ──────────────────────────
// Orden canónico anti-deadlock (H-INV-22): al reponer stock se bloquean
// primero los Producto (orden ascendente de id) y luego EntradaMercaderia
// (orden ascendente de id).
const revertirConsumo = async ({ tipo, referencia_id, reponerStock = true, bajaId = null, rechazarSiLoteVencido = false }, t) => {
  const where = tipo === 'Venta'
    ? { tipo: 'Venta', detalle_venta_id: referencia_id }
    : { tipo: 'Baja', baja_id: referencia_id };

  const consumos = await ConsumoLote.findAll({
    where,
    order: [['id', 'ASC']],
    transaction: t,
    lock: t.LOCK.UPDATE,
  });
  if (!consumos.length) return;

  if (!reponerStock) {
    for (const consumo of consumos) {
      consumo.tipo = 'Baja';
      consumo.baja_id = bajaId;
      consumo.detalle_venta_id = null;
      await consumo.save({ transaction: t });
    }
    return;
  }

  const entradaIds = [...new Set(consumos.map((c) => c.entrada_id))].sort((a, b) => a - b);

  // Lectura liviana de producto_id (columna inmutable) para adquirir locks
  // de Producto ANTES de bloquear EntradaMercaderia (H-INV-22).
  const lotesMeta = await EntradaMercaderia.findAll({
    where: { id: entradaIds },
    attributes: ['id', 'producto_id'],
    transaction: t,
  });
  const productoIds = [...new Set(lotesMeta.map((l) => l.producto_id))].sort((a, b) => a - b);

  const productosLock = new Map();
  for (const pid of productoIds) {
    const prod = await Producto.findByPk(pid, { transaction: t, lock: t.LOCK.UPDATE });
    if (prod) productosLock.set(pid, prod);
  }

  const lotesLockRows = await EntradaMercaderia.findAll({
    where: { id: entradaIds },
    order: [['id', 'ASC']],
    transaction: t,
    lock: t.LOCK.UPDATE,
  });
  const lotesLock = new Map(lotesLockRows.map((l) => [l.id, l]));

  if (rechazarSiLoteVencido) {
    const hoy = hoyPeru();
    for (const consumo of consumos) {
      const lote = lotesLock.get(consumo.entrada_id);
      if (lote && lote.fecha_vencimiento && lote.fecha_vencimiento <= hoy) {
        throw {
          status: 400,
          mensaje: `No se puede reponer a stock porque el lote ${lote.codigo_lote || `#${lote.id}`} ya venció (${lote.fecha_vencimiento}). Registra la anulación sin reposición usando el motivo "Vencido".`,
        };
      }
    }
  }

  const devueltoPorProducto = new Map();
  for (const consumo of consumos) {
    const lote = lotesLock.get(consumo.entrada_id);
    if (lote) {
      lote.cantidad_restante += consumo.cantidad;
      await lote.save({ transaction: t });
      devueltoPorProducto.set(
        lote.producto_id,
        (devueltoPorProducto.get(lote.producto_id) || 0) + consumo.cantidad
      );
    }
    await consumo.destroy({ transaction: t });
  }

  for (const [pid, totalDevuelto] of devueltoPorProducto.entries()) {
    const producto = productosLock.get(pid);
    if (producto && totalDevuelto > 0) {
      producto.stock += totalDevuelto;
      await producto.save({ transaction: t });
    }
  }
};

// ─── Stock realmente vigente (no vencido) de un producto (DEC-INV-01) ────────
// Suma cantidad_restante solo de lotes con fecha_vencimiento IS NULL o
// estrictamente > hoyPeru() (un lote que vence HOY ya cuenta como VENCIDO).
const calcularStockVigente = async (producto_id, transaction = null) => {
  const hoy = hoyPeru();
  const lotes = await EntradaMercaderia.findAll({
    where: {
      producto_id,
      cantidad_restante: { [Op.gt]: 0 },
      [Op.or]: [
        { fecha_vencimiento: null },
        { fecha_vencimiento: { [Op.gt]: hoy } },
      ],
    },
    attributes: ['cantidad_restante'],
    ...(transaction ? { transaction } : {}),
  });
  return lotes.reduce((suma, l) => suma + l.cantidad_restante, 0);
};

// Variante por lote de productos (DEC-INV-01), retorna Map<producto_id, number>.
const obtenerStockVigente = async (productoIds, transaction = null) => {
  const mapa = new Map();
  if (!Array.isArray(productoIds) || productoIds.length === 0) return mapa;
  for (const id of productoIds) mapa.set(id, 0);

  const hoy = hoyPeru();
  const lotes = await EntradaMercaderia.findAll({
    where: {
      producto_id: { [Op.in]: productoIds },
      cantidad_restante: { [Op.gt]: 0 },
      [Op.or]: [
        { fecha_vencimiento: null },
        { fecha_vencimiento: { [Op.gt]: hoy } },
      ],
    },
    attributes: ['producto_id', 'cantidad_restante'],
    ...(transaction ? { transaction } : {}),
  });

  for (const lote of lotes) {
    mapa.set(lote.producto_id, (mapa.get(lote.producto_id) || 0) + lote.cantidad_restante);
  }
  return mapa;
};

module.exports = {
  crearLote,
  consumirStockFIFO,
  revertirConsumo,
  calcularStockVigente,
  obtenerStockVigente,
};
