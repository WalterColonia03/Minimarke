const { Op } = require('sequelize');
const { EntradaMercaderia, ConsumoLote, Producto, SolicitudReposicion } = require('../models');
const { hoyPeru } = require('../utils/fechas');
const { planificarReversionConsumos } = require('../utils/reversionConsumos');

const grupoLote = (entrada) => entrada.codigo_lote && entrada.origen_registrado
  ? { producto_id: entrada.producto_id, codigo_lote: entrada.codigo_lote, origen_registrado: true }
  : { id: entrada.id };

// ─── Crear lote (entrada de mercadería) ───────────────────────────────────────
const insertarEntrada = async ({ producto, proveedor_id, cantidad, fecha_vencimiento, usuario_id, solicitud_id, costo_unitario, ajuste_id, codigo_lote, clave_recepcion }, t) => {
  if (producto.stock > 2147483647 - cantidad) {
    throw { status: 400, mensaje: 'La entrada supera el stock máximo permitido' };
  }

  if (codigo_lote) {
    const grupo = grupoLote({ producto_id: producto.id, codigo_lote, origen_registrado: true });
    const anteriores = await EntradaMercaderia.findAll({
      where: grupo, attributes: ['fecha_vencimiento', 'bloqueado'], transaction: t,
    });
    if (anteriores.some(e => e.bloqueado)) {
      throw { status: 409, mensaje: 'Este lote está inmovilizado. Separa la mercadería y consulta al administrador.' };
    }
    if (anteriores.some(e => e.fecha_vencimiento !== (fecha_vencimiento || null))) {
      throw { status: 409, mensaje: 'El lote ' + codigo_lote + ' ya figura con otro vencimiento. Verifica el envase antes de recibirlo.' };
    }
  }
  const lote = await EntradaMercaderia.create({
    producto_id: producto.id,
    proveedor_id: proveedor_id || null,
    cantidad,
    cantidad_restante: cantidad,
    usuario_id,
    solicitud_id: solicitud_id || null,
    ajuste_id: ajuste_id || null,
    fecha_vencimiento: fecha_vencimiento || null,
    costo_unitario: costo_unitario ?? null,
    codigo_lote: codigo_lote || null,
    origen_registrado: true,
    clave_recepcion,
  }, { transaction: t });

  return lote;
};

// Un solo promedio por recepción. Los lotes sin costo aportan stock físico,
// pero no alteran el peso de los importes conocidos dentro de esta operación.
async function crearLotes(producto, filas, t) {
  const cantidad = filas.reduce((s, f) => s + f.cantidad, 0);
  if (producto.stock > 2147483647 - cantidad) throw { status: 400, mensaje: 'La entrada supera el stock máximo permitido' };
  const entradas = [];
  let unidades = producto.costo_promedio == null ? 0 : producto.stock;
  const centimos = importe => BigInt(Math.round(Number(importe) * 100));
  let valor = BigInt(unidades) * centimos(producto.costo_promedio ?? 0);
  for (const fila of filas) {
    entradas.push(await insertarEntrada({ ...fila, producto }, t));
    if (fila.costo_unitario != null) {
      valor += BigInt(fila.cantidad) * centimos(fila.costo_unitario);
      unidades += fila.cantidad;
    }
  }
  if (unidades) {
    const promedio = (valor + BigInt(unidades) / 2n) / BigInt(unidades);
    producto.costo_promedio = (Number(promedio) / 100).toFixed(2);
  }
  producto.stock += cantidad;
  await producto.save({ transaction: t });
  return entradas;
}

const crearLote = async ({ producto, ...fila }, t) => (await crearLotes(producto, [fila], t))[0];

// ─── Consumir stock de lotes en orden FEFO (primero vence, primero sale) ─────
// soloVigente=true excluye lotes ya vencidos de la selección (usado por
// ventas: es ilegal vender producto vencido). Se deja en false por defecto
// porque Bajas y Ajustes sí necesitan poder consumir lotes vencidos —de
// hecho, dar de baja stock vencido es precisamente para eso.
// entrada_id: si se especifica, restringe el consumo a ESE lote puntual en
// vez de dejar que el sistema elija automáticamente por FEFO (usado por
// Bajas cuando el usuario quiere dar de baja un lote específico, ej. uno
// dañado que no es necesariamente el que vence primero).
// soloVencido=true restringe el consumo SOLO a lotes ya vencidos (usado por
// Bajas con motivo "Vencido" en modo automático): así una baja "por
// vencimiento" nunca puede terminar descontando de stock todavía vigente,
// aunque la cantidad pedida sea mayor a lo realmente vencido — en ese caso
// esta función corta con "stock insuficiente" antes de tocar nada vigente.
const consumirStockFIFO = async ({ producto_id, cantidad, tipo, referencia = {}, soloVigente = false, soloVencido = false, entrada_id = null }, t) => {
  const producto = await Producto.findByPk(producto_id, { transaction: t, lock: t.LOCK.NO_KEY_UPDATE });
  const where = { producto_id, cantidad_restante: { [Op.gt]: 0 } };
  if (tipo === 'Venta') where.bloqueado = false;
  if (entrada_id) {
    where.id = entrada_id;
  } else if (soloVencido) {
    // Mismo corte que "vigente" (vence HOY ya cuenta como vencido), pero en
    // sentido inverso, y excluyendo lotes sin fecha (un lote sin vencimiento
    // nunca puede considerarse "vencido").
    where.fecha_vencimiento = { [Op.ne]: null, [Op.lte]: hoyPeru() };
  } else if (soloVigente) {
    // Estrictamente después de hoy (en hora de Perú): un lote que vence hoy
    // mismo ya NO se considera vigente (decisión de negocio: no se vende lo
    // que vence hoy). Comparación fecha-contra-fecha (string), no
    // fecha-contra-instante, para no arrastrar el desfase de zona horaria.
    where[Op.or] = [
      { fecha_vencimiento: null },
      { fecha_vencimiento: { [Op.gt]: hoyPeru() } },
    ];
  }

  const lotes = await EntradaMercaderia.findAll({
    where,
    // 'id' ASC como desempate final: sin esto, dos lotes con igual
    // fecha_vencimiento (o ambos null) Y el mismo createdAt (colisión de
    // milisegundo, posible en importaciones masivas) no tendrían un orden
    // garantizado por SQL.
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
        ? 'Stock insuficiente. Revisa las unidades vendidas, vencidas o inmovilizadas.'
        : `Solo existen ${disponible} unidad(es) vigente(s) disponible(s) para este motivo. Lo vencido se da de baja aparte con el motivo "Vencido".`)
      : 'Stock insuficiente en los lotes registrados (descuadre de inventario, contactar al administrador)';
    throw { status: 400, mensaje };
  }

  await ConsumoLote.bulkCreate(consumosData, { transaction: t });

  producto.stock -= cantidad;
  await producto.save({ transaction: t });

  return consumosData;
};

// Solo se puede inferir el reparto si hay una entrada o se devuelve todo con el mismo destino.
function planificarPorLote(consumos, baja, cantidad, lotes) {
  const invalido = { status: 400, mensaje: 'Indica las unidades devueltas y retiradas de cada lote vendido.' };
  if (lotes === undefined) {
    if (cantidad !== undefined && consumos.length > 1 &&
        (cantidad !== consumos.reduce((s, c) => s + c.cantidad, 0) || (baja && baja !== cantidad))) throw invalido;
    return planificarReversionConsumos(consumos, baja, cantidad);
  }
  if (!Array.isArray(lotes) || lotes.length > consumos.length) throw invalido;
  const porEntrada = new Map();
  let total = 0;
  let retirado = 0;
  for (const fila of lotes) {
    if (!Number.isSafeInteger(fila?.entrada_id) || porEntrada.has(fila.entrada_id) ||
        !Number.isSafeInteger(fila.cantidad) || fila.cantidad < 1 ||
        !Number.isSafeInteger(fila.baja) || fila.baja < 0 || fila.baja > fila.cantidad) throw invalido;
    porEntrada.set(fila.entrada_id, fila);
    total += fila.cantidad;
    retirado += fila.baja;
  }
  if (total !== cantidad || retirado !== baja) throw invalido;
  const plan = consumos.map(c => {
    const fila = porEntrada.get(c.entrada_id);
    if (fila?.cantidad > c.cantidad) throw invalido;
    porEntrada.delete(c.entrada_id);
    return planificarReversionConsumos([c], fila?.baja ?? 0, fila?.cantidad ?? 0)[0];
  });
  if (porEntrada.size) throw invalido;
  return plan;
}

// ─── Revertir un consumo (anulación de venta o baja) ──────────────────────────
// Si parte de la devolución se pierde, solo esas unidades se convierten en
// ConsumoLote de tipo Baja; las restantes vuelven al lote del que salieron.
const revertirConsumo = async ({ tipo, referencia_id, reponerStock = true, bajaId = null, cantidadPerdida = 0, cantidadVendida, cantidadDevuelta, lotes, productoVenta }, t) => {
  const where = tipo === 'Venta'
    ? { tipo: 'Venta', detalle_venta_id: referencia_id }
    : { tipo: 'Baja', baja_id: referencia_id };

  // Lock de fila: si dos reversiones concurrentes apuntaran a los mismos
  // ConsumoLote, la segunda espera a que la primera termine (commit) y los
  // haya destruido/reconvertido — al reconsultar ya no los encuentra en su
  // forma original, en vez de revertir el mismo consumo dos veces.
  const consumos = await ConsumoLote.findAll({ where, order: [['id', 'ASC']], transaction: t, lock: t.LOCK.UPDATE });
  if (tipo === 'Venta' && cantidadVendida != null &&
      consumos.reduce((suma, c) => suma + c.cantidad, 0) !== cantidadVendida) {
    throw { status: 409, mensaje: 'Los lotes no coinciden con la cantidad vendida. Revisa la venta con almacén.' };
  }
  if (!consumos.length) return;

  const baja = reponerStock ? 0 : cantidadPerdida;
  const plan = planificarPorLote(consumos, baja, cantidadDevuelta, lotes);
  const movimientos = [];
  let totalDevuelto = 0;
  let producto_id = null;

  for (const fila of plan) {
    const { consumo, cantidadPerdida: perdida, cantidadRepuesta: devuelta } = fila;

    if (!perdida && !devuelta) continue;
    const lote = await EntradaMercaderia.findByPk(consumo.entrada_id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!lote || (productoVenta && lote.producto_id !== productoVenta.id)) {
      throw { status: 409, mensaje: 'No se pudo verificar la entrada de este producto. Consulta a almacén.' };
    }
    movimientos.push({
      entrada_id: consumo.entrada_id, codigo_lote: lote.codigo_lote ?? null,
      cantidad: devuelta + perdida, baja: perdida, bloqueado: lote.bloqueado,
    });
    if (devuelta > 0) {
      // La ficha puede haber cambiado después de vender la última unidad.
      // Nunca inventar una fecha ni devolver como vigente un lote sin fecha obligatoria.
      if (productoVenta && productoVenta.maneja_vencimiento !== Boolean(lote.fecha_vencimiento)) {
        throw { status: 409, mensaje: `El control de vencimiento de "${productoVenta.nombre}" no coincide con el lote original. Revisa la ficha antes de reponerlo.` };
      }
      if (productoVenta && lote.cantidad_restante + devuelta > lote.cantidad) {
        throw { status: 409, mensaje: 'El lote original no coincide con la devolución. Consulta a almacén.' };
      }
      if (productoVenta && lote.fecha_vencimiento && lote.fecha_vencimiento <= hoyPeru()) {
        throw { status: 409, mensaje: 'El lote ya venció. Registra las unidades vencidas como baja.' };
      }
      lote.cantidad_restante += devuelta;
      await lote.save({ transaction: t });
      producto_id = lote.producto_id;
      totalDevuelto += devuelta;
    }

    // Mantener el vínculo con la venta para las unidades que conserva el cliente.
    if (fila.cantidadConservada > 0) {
      consumo.cantidad = fila.cantidadConservada;
      await consumo.save({ transaction: t });
      if (perdida) {
        await ConsumoLote.create({
          entrada_id: consumo.entrada_id, tipo: 'Baja', baja_id: bajaId, cantidad: perdida,
        }, { transaction: t });
      }
    } else if (perdida > 0) {
      if (!bajaId) throw new Error('La pérdida requiere una baja de inventario asociada');
      consumo.cantidad = perdida;
      consumo.tipo = 'Baja';
      consumo.baja_id = bajaId;
      consumo.detalle_venta_id = null;
      await consumo.save({ transaction: t });
    } else {
      await consumo.destroy({ transaction: t });
    }
  }

  if (producto_id) {
    const producto = await Producto.findByPk(producto_id, { transaction: t, lock: t.LOCK.NO_KEY_UPDATE });
    if (producto.stock > 2147483647 - totalDevuelto) {
      throw { status: 409, mensaje: 'La devolución supera el stock máximo permitido.' };
    }
    producto.stock += totalDevuelto;
    await producto.save({ transaction: t });
  }
  return movimientos;
};

// ─── Stock realmente vigente (no vencido) de un producto ──────────────────────
// Suma cantidad_restante solo de lotes sin vencer (o sin fecha) — un lote que
// vence HOY mismo ya no cuenta como vigente —, para poder avisar de una vez
// si el stock disponible está vencido, sin esperar a la transacción de la venta.
const calcularStockVigente = async (producto_id) => {
  const lotes = await EntradaMercaderia.findAll({
    where: {
      producto_id,
      bloqueado: false,
      cantidad_restante: { [Op.gt]: 0 },
      [Op.or]: [
        { fecha_vencimiento: null },
        { fecha_vencimiento: { [Op.gt]: hoyPeru() } },
      ],
    },
    attributes: ['cantidad_restante'],
  });
  return lotes.reduce((suma, l) => suma + l.cantidad_restante, 0);
};

// El llamador debe mantener el bloqueo del producto durante la consulta y la escritura.
const buscarSolicitudAbierta = (productoId, transaction) => SolicitudReposicion.findOne({
  attributes: ['id'],
  where: { producto_id: productoId, estado: ['Pendiente', 'Aprobada'] },
  transaction,
});

module.exports = { crearLotes, grupoLote, buscarSolicitudAbierta, crearLote, consumirStockFIFO, revertirConsumo, calcularStockVigente };
