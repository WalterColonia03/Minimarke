const { Op, QueryTypes } = require('sequelize');
const {
  sequelize,
  Venta,
  DetalleVenta,
  Producto,
  Categoria,
  Proveedor,
  SolicitudReposicion,
  EntradaMercaderia,
} = require('../models');
const {
  presentarResumenVentas,
  presentarProductoTop,
  presentarVentasPorDia,
  presentarMetodoPago,
  presentarMargenProducto,
  presentarMerma,
} = require('../presenters/reporte.presenter');
const { construirFiltroFechaPeru, hoyPeru } = require('../utils/fechas');

const MAX_INT_PG = 2147483647;

const redondear2 = (valor) => {
  const num = Number(valor);
  if (!Number.isFinite(num)) return 0;
  const r = Number(num.toFixed(2));
  return r === 0 ? 0 : r;
};

const extraerFechasQuery = (query = {}) => ({
  fecha_inicio: query.fecha_inicio !== undefined ? query.fecha_inicio : query.desde,
  fecha_hasta: query.fecha_hasta !== undefined ? query.fecha_hasta : query.hasta,
});

const parsearEnteroRango = (valor, { porDefecto, min, max, nombre }) => {
  if (valor === undefined || valor === null || valor === '') {
    return { ok: true, valor: porDefecto };
  }
  if (typeof valor === 'boolean' || Array.isArray(valor) || typeof valor === 'object') {
    return { ok: false, error: `El parámetro "${nombre}" debe ser un número entero entre ${min} y ${max}` };
  }
  const texto = typeof valor === 'number' ? String(valor) : String(valor).trim();
  if (!/^-?\d+$/.test(texto)) {
    return { ok: false, error: `El parámetro "${nombre}" debe ser un número entero entre ${min} y ${max}` };
  }
  const num = Number(texto);
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    return { ok: false, error: `El parámetro "${nombre}" debe ser un número entero entre ${min} y ${max}` };
  }
  return { ok: true, valor: num };
};

// Valida fechas ISO reales y orden del rango (desde <= hasta) con zona Perú.
const validarRangoFecha = (fecha_inicio, fecha_hasta) => {
  const resultado = construirFiltroFechaPeru(fecha_inicio, fecha_hasta, Op);
  return resultado.ok ? null : resultado.error;
};

const armarWhereFecha = (req) => {
  const { fecha_inicio, fecha_hasta } = extraerFechasQuery(req.query);
  const resultado = construirFiltroFechaPeru(fecha_inicio, fecha_hasta, Op);
  if (!resultado.ok) throw { status: 400, mensaje: resultado.error };
  if (!resultado.where) return {};
  return { createdAt: resultado.where };
};

const resumenVentas = async (req, res) => {
  try {
    const whereFecha = armarWhereFecha(req);

    // DEC-REP-02: mantiene el corte calendario estricto America/Lima por Venta.createdAt
    // y desglosa Efectivo, Flow Perú (verificado por pasarela), Yape conciliado vs pendiente
    // y devoluciones (efectivo vs extorno/abono Yape vs reembolso Flow).
    const data = await Venta.findAll({
      where: whereFecha,
      attributes: [
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Completada')`), 'total_ventas'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Completada' THEN "monto_total" ELSE 0 END), 0)`), 'monto_total'],
        [sequelize.literal(`COALESCE(AVG(CASE WHEN "estado" = 'Completada' THEN "monto_total" END), 0)`), 'promedio_venta'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Completada' AND "metodo_pago" = 'Efectivo' THEN "monto_total" ELSE 0 END), 0)`), 'efectivo_total'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Completada' AND "metodo_pago" = 'Efectivo')`), 'cantidad_efectivo'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Completada' AND "metodo_pago" = 'Flow' THEN "monto_total" ELSE 0 END), 0)`), 'flow_total'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Completada' AND "metodo_pago" = 'Flow')`), 'cantidad_flow'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "metodo_pago" = 'Flow')`), 'operaciones_flow'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Completada' AND "metodo_pago" = 'Yape' THEN "monto_total" ELSE 0 END), 0)`), 'yape_total'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Completada' AND "metodo_pago" = 'Yape')`), 'cantidad_yape'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Completada' AND "metodo_pago" = 'Yape' AND "yape_verificado" = true THEN "monto_total" ELSE 0 END), 0)`), 'yape_conciliado'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Completada' AND "metodo_pago" = 'Yape' AND "yape_verificado" = true)`), 'cantidad_yape_conciliado'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Completada' AND "metodo_pago" = 'Yape' AND COALESCE("yape_verificado", false) = false THEN "monto_total" ELSE 0 END), 0)`), 'yape_pendiente'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Completada' AND "metodo_pago" = 'Yape' AND COALESCE("yape_verificado", false) = false)`), 'cantidad_yape_pendiente'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Anulada' AND ("metodo_pago" = 'Efectivo' OR "metodo_devolucion" = 'Efectivo') THEN "monto_total" ELSE 0 END), 0)`), 'devuelto_efectivo'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Anulada' AND ("metodo_pago" = 'Efectivo' OR "metodo_devolucion" = 'Efectivo'))`), 'cantidad_devuelto_efectivo'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Anulada' AND "metodo_pago" = 'Yape' AND "metodo_devolucion" = 'Extorno_Yape' THEN "monto_total" ELSE 0 END), 0)`), 'devuelto_yape_extorno'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Anulada' AND "metodo_pago" = 'Yape' AND "metodo_devolucion" = 'Extorno_Yape')`), 'cantidad_devuelto_yape_extorno'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Anulada' AND "metodo_pago" = 'Flow' AND "metodo_devolucion" = 'Reembolso_Flow' AND "flow_reembolso_estado" = 'refunded' THEN "monto_total" ELSE 0 END), 0)`), 'devuelto_flow'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Anulada' AND "metodo_pago" = 'Flow' AND "metodo_devolucion" = 'Reembolso_Flow' AND "flow_reembolso_estado" = 'refunded')`), 'cantidad_devuelto_flow'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Anulada' AND "metodo_pago" = 'Yape' AND "estado_abono_yape" = 'vigente' THEN "monto_total" ELSE 0 END), 0)`), 'abono_yape_reutilizable'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Anulada' AND "metodo_pago" = 'Yape' AND "estado_abono_yape" = 'vigente')`), 'cantidad_abono_yape_reutilizable'],
      ],
      raw: true,
    });

    const row = data[0] || {};
    const base = presentarResumenVentas(row);
    const flowTotal = redondear2(row.flow_total);
    const cantidadFlow = parseInt(row.cantidad_flow, 10) || 0;
    const devueltoFlow = redondear2(row.devuelto_flow);
    const cantidadDevueltoFlow = parseInt(row.cantidad_devuelto_flow, 10) || 0;

    const respuesta = {
      ...base,
      efectivo_total: redondear2(row.efectivo_total),
      cantidad_efectivo: parseInt(row.cantidad_efectivo, 10) || 0,
      yape_total: redondear2(row.yape_total),
      cantidad_yape: parseInt(row.cantidad_yape, 10) || 0,
      yape_conciliado: redondear2(row.yape_conciliado),
      cantidad_yape_conciliado: parseInt(row.cantidad_yape_conciliado, 10) || 0,
      yape_pendiente: redondear2(row.yape_pendiente),
      cantidad_yape_pendiente: parseInt(row.cantidad_yape_pendiente, 10) || 0,
      devuelto_efectivo: redondear2(row.devuelto_efectivo),
      cantidad_devuelto_efectivo: parseInt(row.cantidad_devuelto_efectivo, 10) || 0,
      devuelto_yape_extorno: redondear2(row.devuelto_yape_extorno),
      cantidad_devuelto_yape_extorno: parseInt(row.cantidad_devuelto_yape_extorno, 10) || 0,
      abono_yape_reutilizable: redondear2(row.abono_yape_reutilizable),
      cantidad_abono_yape_reutilizable: parseInt(row.cantidad_abono_yape_reutilizable, 10) || 0,
    };

    if (Number(row.operaciones_flow) > 0) {
      respuesta.flow_total = flowTotal;
      respuesta.cantidad_flow = cantidadFlow;
      respuesta.devuelto_flow = devueltoFlow;
      respuesta.cantidad_devuelto_flow = cantidadDevueltoFlow;
    }

    return res.status(200).json(respuesta);
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error en resumenVentas:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const productosTop = async (req, res) => {
  try {
    const { limite } = req.query;
    const limiteParsed = parsearEnteroRango(limite, {
      porDefecto: 10,
      min: 1,
      max: 100,
      nombre: 'limite',
    });
    if (!limiteParsed.ok) {
      return res.status(400).json({ mensaje: limiteParsed.error });
    }

    const whereVenta = { ...armarWhereFecha(req), estado: 'Completada' };

    const ventaInclude = {
      model: Venta,
      as: 'venta',
      attributes: [],
      required: true,
      where: whereVenta,
    };

    const data = await DetalleVenta.findAll({
      attributes: [
        'producto_id',
        [sequelize.fn('COALESCE', sequelize.fn('SUM', sequelize.col('cantidad')), 0), 'total_vendido'],
        [sequelize.fn('COALESCE', sequelize.fn('SUM', sequelize.col('subtotal')), 0), 'ingreso_total'],
      ],
      include: [
        { model: Producto, as: 'producto', attributes: ['nombre', 'marca'], required: true },
        ventaInclude,
      ],
      group: ['DetalleVenta.producto_id', 'producto.id', 'producto.nombre', 'producto.marca'],
      order: [[sequelize.literal('total_vendido'), 'DESC']],
      limit: limiteParsed.valor,
    });

    return res.status(200).json(data.map(presentarProductoTop));
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error en productosTop:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const ventasPorDia = async (req, res) => {
  try {
    const whereVenta = { ...armarWhereFecha(req), estado: 'Completada' };

    // "createdAt" es timestamptz — truncar con DATE()/::date a secas trunca
    // en la zona horaria de la sesión de Postgres (típicamente UTC), no en
    // Perú. Una venta a las 20:00 hora Perú (01:00 UTC del día siguiente)
    // caía en el bucket del día siguiente. armarWhereFecha() ya filtra el
    // rango correctamente en hora Perú (inicioDiaPeru/finDiaPeruExclusivo);
    // acá se agrupa con el mismo criterio de zona horaria.
    const FECHA_PERU = sequelize.literal(`("createdAt" AT TIME ZONE 'America/Lima')::date`);

    const data = await Venta.findAll({
      where: whereVenta,
      attributes: [
        [FECHA_PERU, 'fecha'],
        [sequelize.fn('COUNT', sequelize.col('id')), 'total_ventas'],
        [sequelize.fn('SUM', sequelize.col('monto_total')), 'monto_total'],
      ],
      group: [FECHA_PERU],
      order: [[FECHA_PERU, 'ASC']],
      raw: true,
    });

    return res.status(200).json(data.map(presentarVentasPorDia));
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error en ventasPorDia:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const ventasPorMetodoPago = async (req, res) => {
  try {
    const whereFecha = armarWhereFecha(req);

    // DEC-REP-02: conserva las claves base (metodo_pago, total_ventas, monto_total)
    // y añade desglose explícito de Yape conciliado vs pendiente y devoluciones.
    const data = await Venta.findAll({
      where: whereFecha,
      attributes: [
        'metodo_pago',
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Completada')`), 'total_ventas'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Completada' THEN "monto_total" ELSE 0 END), 0)`), 'monto_total'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Completada' AND "metodo_pago" = 'Yape' AND "yape_verificado" = true THEN "monto_total" ELSE 0 END), 0)`), 'yape_conciliado'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Completada' AND "metodo_pago" = 'Yape' AND "yape_verificado" = true)`), 'cantidad_yape_conciliado'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Completada' AND "metodo_pago" = 'Yape' AND COALESCE("yape_verificado", false) = false THEN "monto_total" ELSE 0 END), 0)`), 'yape_pendiente'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Completada' AND "metodo_pago" = 'Yape' AND COALESCE("yape_verificado", false) = false)`), 'cantidad_yape_pendiente'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Anulada' AND ("metodo_pago" = 'Efectivo' OR "metodo_devolucion" = 'Efectivo') THEN "monto_total" ELSE 0 END), 0)`), 'devuelto_efectivo'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Anulada' AND ("metodo_pago" = 'Efectivo' OR "metodo_devolucion" = 'Efectivo'))`), 'cantidad_devuelto_efectivo'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Anulada' AND "metodo_pago" = 'Yape' AND "metodo_devolucion" = 'Extorno_Yape' THEN "monto_total" ELSE 0 END), 0)`), 'devuelto_yape_extorno'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Anulada' AND "metodo_pago" = 'Yape' AND "metodo_devolucion" = 'Extorno_Yape')`), 'cantidad_devuelto_yape_extorno'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Anulada' AND "metodo_pago" = 'Flow' AND "metodo_devolucion" = 'Reembolso_Flow' AND "flow_reembolso_estado" = 'refunded' THEN "monto_total" ELSE 0 END), 0)`), 'devuelto_flow'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Anulada' AND "metodo_pago" = 'Flow' AND "metodo_devolucion" = 'Reembolso_Flow' AND "flow_reembolso_estado" = 'refunded')`), 'cantidad_devuelto_flow'],
        [sequelize.literal(`COALESCE(SUM(CASE WHEN "estado" = 'Anulada' AND "metodo_pago" = 'Yape' AND "estado_abono_yape" = 'vigente' THEN "monto_total" ELSE 0 END), 0)`), 'abono_yape_reutilizable'],
        [sequelize.literal(`COUNT(*) FILTER (WHERE "estado" = 'Anulada' AND "metodo_pago" = 'Yape' AND "estado_abono_yape" = 'vigente')`), 'cantidad_abono_yape_reutilizable'],
      ],
      group: ['metodo_pago'],
      order: [['metodo_pago', 'ASC']],
      raw: true,
    });

    const resultado = data.map((row) => {
      const devueltoFlow = redondear2(row.devuelto_flow);
      const cantidadDevueltoFlow = parseInt(row.cantidad_devuelto_flow, 10) || 0;
      const item = {
        ...presentarMetodoPago(row),
        yape_conciliado: redondear2(row.yape_conciliado),
        cantidad_yape_conciliado: parseInt(row.cantidad_yape_conciliado, 10) || 0,
        yape_pendiente: redondear2(row.yape_pendiente),
        cantidad_yape_pendiente: parseInt(row.cantidad_yape_pendiente, 10) || 0,
        devuelto_efectivo: redondear2(row.devuelto_efectivo),
        cantidad_devuelto_efectivo: parseInt(row.cantidad_devuelto_efectivo, 10) || 0,
        devuelto_yape_extorno: redondear2(row.devuelto_yape_extorno),
        cantidad_devuelto_yape_extorno: parseInt(row.cantidad_devuelto_yape_extorno, 10) || 0,
        abono_yape_reutilizable: redondear2(row.abono_yape_reutilizable),
        cantidad_abono_yape_reutilizable: parseInt(row.cantidad_abono_yape_reutilizable, 10) || 0,
      };
      if (row.metodo_pago === 'Flow' || devueltoFlow > 0 || cantidadDevueltoFlow > 0) {
        item.devuelto_flow = devueltoFlow;
        item.cantidad_devuelto_flow = cantidadDevueltoFlow;
      }
      return item;
    });

    return res.status(200).json(resultado);
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error en ventasPorMetodoPago:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// DEC-REP-02: Conciliación por turno (incluye turnos nocturnos que cruzan medianoche Lima).
// Filtra turnos cuya fecha_apertura o alguna venta Completada cae en [desde, hasta) (o por turno_id)
// y devuelve el total del turno con desglose por día calendario America/Lima.
const conciliacionTurnos = async (req, res) => {
  try {
    const { fecha_inicio, fecha_hasta } = extraerFechasQuery(req.query);
    const filtroFecha = construirFiltroFechaPeru(fecha_inicio, fecha_hasta, Op);
    if (!filtroFecha.ok) {
      return res.status(400).json({ mensaje: filtroFecha.error });
    }

    const turnoIdParsed = parsearEnteroRango(req.query?.turno_id, {
      porDefecto: null,
      min: 1,
      max: MAX_INT_PG,
      nombre: 'turno_id',
    });
    if (!turnoIdParsed.ok) {
      return res.status(400).json({ mensaje: turnoIdParsed.error });
    }
    const turnoId = turnoIdParsed.valor;

    const condiciones = [];
    const reemplazos = {};

    if (turnoId !== null) {
      condiciones.push('t.id = :turnoId');
      reemplazos.turnoId = turnoId;
    }

    if (filtroFecha.inicio || filtroFecha.finExclusivo) {
      const condApertura = [];
      const condVenta = [];
      if (filtroFecha.inicio) {
        condApertura.push('t.fecha_apertura >= :desde');
        condVenta.push('v."createdAt" >= :desde');
        reemplazos.desde = filtroFecha.inicio;
      }
      if (filtroFecha.finExclusivo) {
        condApertura.push('t.fecha_apertura < :hasta');
        condVenta.push('v."createdAt" < :hasta');
        reemplazos.hasta = filtroFecha.finExclusivo;
      }
      condiciones.push(
        `((${condApertura.join(' AND ')}) OR EXISTS (SELECT 1 FROM ventas v WHERE v.turno_id = t.id AND v.estado = 'Completada' AND ${condVenta.join(' AND ')}))`
      );
    }

    const whereSql = condiciones.length > 0 ? `WHERE ${condiciones.join(' AND ')}` : '';

    const sqlTurnos = `
      SELECT
        t.id,
        t.usuario_id,
        t.estado,
        t.fecha_apertura,
        t.fecha_cierre,
        t.monto_apertura,
        TO_CHAR((t.fecha_apertura AT TIME ZONE 'America/Lima')::date, 'YYYY-MM-DD') AS fecha_apertura_lima,
        CASE
          WHEN t.fecha_cierre IS NOT NULL
            THEN TO_CHAR((t.fecha_cierre AT TIME ZONE 'America/Lima')::date, 'YYYY-MM-DD')
          ELSE NULL
        END AS fecha_cierre_lima,
        u.id AS cajero_id,
        u.nombre AS cajero_nombre,
        u.rol AS cajero_rol
      FROM turnos t
      JOIN usuarios u ON u.id = t.usuario_id
      ${whereSql}
      ORDER BY t.fecha_apertura DESC, t.id DESC
    `;

    const turnos = await sequelize.query(sqlTurnos, {
      replacements: reemplazos,
      type: QueryTypes.SELECT,
    });

    if (!turnos.length) {
      return res.status(200).json([]);
    }

    const turnoIds = turnos.map((t) => t.id);

    const sqlDesgloseDia = `
      SELECT
        v.turno_id,
        TO_CHAR((v."createdAt" AT TIME ZONE 'America/Lima')::date, 'YYYY-MM-DD') AS fecha_lima,
        CAST(COUNT(v.id) AS INTEGER) AS cantidad_ventas,
        ROUND(COALESCE(SUM(v.monto_total), 0), 2) AS total
      FROM ventas v
      WHERE v.turno_id IN (:turnoIds)
        AND v.estado = 'Completada'
      GROUP BY v.turno_id, (v."createdAt" AT TIME ZONE 'America/Lima')::date
      ORDER BY v.turno_id ASC, fecha_lima ASC
    `;

    const sqlVentasTurno = `
      SELECT
        v.turno_id,
        CAST(COUNT(*) FILTER (WHERE v.estado = 'Completada') AS INTEGER) AS cantidad_ventas_turno,
        ROUND(COALESCE(SUM(CASE WHEN v.estado = 'Completada' THEN v.monto_total ELSE 0 END), 0), 2) AS total_ventas_turno,
        ROUND(COALESCE(SUM(CASE WHEN v.estado = 'Completada' AND v.metodo_pago = 'Efectivo' THEN v.monto_total ELSE 0 END), 0), 2) AS efectivo_ventas,
        ROUND(COALESCE(SUM(CASE WHEN v.estado = 'Completada' AND v.metodo_pago = 'Flow' THEN v.monto_total ELSE 0 END), 0), 2) AS flow_ventas,
        ROUND(COALESCE(SUM(CASE WHEN v.estado = 'Completada' AND v.metodo_pago = 'Yape' AND v.yape_verificado = true THEN v.monto_total ELSE 0 END), 0), 2) AS yape_conciliado,
        CAST(COUNT(*) FILTER (WHERE v.estado = 'Completada' AND v.metodo_pago = 'Yape' AND v.yape_verificado = true) AS INTEGER) AS cantidad_yape_conciliado,
        ROUND(COALESCE(SUM(CASE WHEN v.estado = 'Completada' AND v.metodo_pago = 'Yape' AND COALESCE(v.yape_verificado, false) = false THEN v.monto_total ELSE 0 END), 0), 2) AS yape_pendiente,
        CAST(COUNT(*) FILTER (WHERE v.estado = 'Completada' AND v.metodo_pago = 'Yape' AND COALESCE(v.yape_verificado, false) = false) AS INTEGER) AS cantidad_yape_pendiente,
        ROUND(COALESCE(SUM(CASE WHEN v.estado = 'Anulada' AND (v.metodo_pago = 'Efectivo' OR v.metodo_devolucion = 'Efectivo') THEN v.monto_total ELSE 0 END), 0), 2) AS devuelto_efectivo,
        ROUND(COALESCE(SUM(CASE WHEN v.estado = 'Anulada' AND v.metodo_pago = 'Yape' AND v.metodo_devolucion = 'Extorno_Yape' THEN v.monto_total ELSE 0 END), 0), 2) AS devuelto_yape_extorno,
        ROUND(COALESCE(SUM(CASE WHEN v.estado = 'Anulada' AND v.metodo_pago = 'Flow' AND v.metodo_devolucion = 'Reembolso_Flow' AND v.flow_reembolso_estado = 'refunded' THEN v.monto_total ELSE 0 END), 0), 2) AS devuelto_flow,
        ROUND(COALESCE(SUM(CASE WHEN v.estado = 'Anulada' AND v.metodo_pago = 'Yape' AND v.estado_abono_yape = 'vigente' THEN v.monto_total ELSE 0 END), 0), 2) AS abono_yape_reutilizable
      FROM ventas v
      WHERE v.turno_id IN (:turnoIds)
      GROUP BY v.turno_id
    `;

    const sqlMovimientosTurno = `
      SELECT
        m.turno_id,
        ROUND(COALESCE(SUM(CASE WHEN m.tipo = 'Ingreso' THEN m.monto ELSE 0 END), 0), 2) AS ingresos_manuales,
        ROUND(COALESCE(SUM(CASE WHEN m.tipo = 'Egreso' THEN m.monto ELSE 0 END), 0), 2) AS egresos_manuales,
        ROUND(COALESCE(SUM(CASE
          WHEN m.metodo = 'Efectivo' AND m.tipo IN ('Apertura', 'Venta', 'Ingreso') THEN m.monto
          WHEN m.metodo = 'Efectivo' AND m.tipo IN ('Egreso', 'Anulacion') THEN -m.monto
          ELSE 0
        END), 0), 2) AS esperado_efectivo_mov,
        ROUND(COALESCE(SUM(CASE
          WHEN m.metodo = 'Yape' AND m.tipo IN ('Apertura', 'Venta', 'Ingreso') THEN m.monto
          WHEN m.metodo = 'Yape' AND m.tipo IN ('Egreso', 'Anulacion') THEN -m.monto
          ELSE 0
        END), 0), 2) AS esperado_yape_mov,
        ROUND(COALESCE(SUM(CASE
          WHEN m.metodo = 'Flow' AND m.tipo IN ('Apertura', 'Venta', 'Ingreso') THEN m.monto
          WHEN m.metodo = 'Flow' AND m.tipo IN ('Egreso', 'Anulacion') THEN -m.monto
          ELSE 0
        END), 0), 2) AS esperado_flow_mov,
        CAST(COUNT(m.id) AS INTEGER) AS cantidad_movimientos
      FROM movimientos_caja m
      WHERE m.turno_id IN (:turnoIds) AND NOT m.flow_sin_confirmar
      GROUP BY m.turno_id
    `;

    const [desgloseRows, ventasRows, movRows] = await Promise.all([
      sequelize.query(sqlDesgloseDia, { replacements: { turnoIds }, type: QueryTypes.SELECT }),
      sequelize.query(sqlVentasTurno, { replacements: { turnoIds }, type: QueryTypes.SELECT }),
      sequelize.query(sqlMovimientosTurno, { replacements: { turnoIds }, type: QueryTypes.SELECT }),
    ]);

    const mapaDesglose = new Map();
    for (const row of desgloseRows) {
      const lista = mapaDesglose.get(row.turno_id) || [];
      lista.push({
        fecha_lima: row.fecha_lima,
        cantidad_ventas: parseInt(row.cantidad_ventas, 10) || 0,
        total: redondear2(row.total),
      });
      mapaDesglose.set(row.turno_id, lista);
    }

    const mapaVentas = new Map(ventasRows.map((r) => [r.turno_id, r]));
    const mapaMovs = new Map(movRows.map((r) => [r.turno_id, r]));

    const resultado = turnos.map((t) => {
      const desglose = mapaDesglose.get(t.id) || [];
      const vRow = mapaVentas.get(t.id) || {};
      const mRow = mapaMovs.get(t.id) || {};

      const fechasSet = new Set();
      if (t.fecha_apertura_lima) fechasSet.add(t.fecha_apertura_lima);
      if (t.fecha_cierre_lima) fechasSet.add(t.fecha_cierre_lima);
      for (const d of desglose) {
        if (d.fecha_lima) fechasSet.add(d.fecha_lima);
      }
      const cruzaMedianoche = desglose.length > 1 || fechasSet.size > 1;

      const montoApertura = redondear2(t.monto_apertura);
      const efectivoVentas = redondear2(vRow.efectivo_ventas);
      const flowVentas = redondear2(vRow.flow_ventas);
      const yapeConciliado = redondear2(vRow.yape_conciliado);
      const yapePendiente = redondear2(vRow.yape_pendiente);
      const ingresosManuales = redondear2(mRow.ingresos_manuales);
      const egresosManuales = redondear2(mRow.egresos_manuales);
      const devueltoEfectivo = redondear2(vRow.devuelto_efectivo);
      const devueltoYapeExtorno = redondear2(vRow.devuelto_yape_extorno);
      const devueltoFlow = redondear2(vRow.devuelto_flow);
      const abonoYapeReutilizable = redondear2(vRow.abono_yape_reutilizable);
      const cantidadMovimientos = parseInt(mRow.cantidad_movimientos, 10) || 0;

      const esperadoEfectivo = cantidadMovimientos > 0
        ? redondear2(mRow.esperado_efectivo_mov)
        : redondear2(montoApertura + efectivoVentas + ingresosManuales - egresosManuales - devueltoEfectivo);
      const esperadoYape = cantidadMovimientos > 0
        ? redondear2(mRow.esperado_yape_mov)
        : redondear2(yapeConciliado + yapePendiente);
      const esperadoFlow = cantidadMovimientos > 0 && mRow.esperado_flow_mov !== undefined
        ? redondear2(mRow.esperado_flow_mov)
        : redondear2(flowVentas - devueltoFlow);

      return {
        turno_id: t.id,
        cajero: {
          id: t.cajero_id ?? t.usuario_id,
          nombre: t.cajero_nombre || '',
          rol: t.cajero_rol || '',
        },
        estado: t.estado,
        fecha_apertura: t.fecha_apertura,
        fecha_cierre: t.fecha_cierre || null,
        fecha_apertura_lima: t.fecha_apertura_lima || null,
        fecha_cierre_lima: t.fecha_cierre_lima || null,
        monto_apertura: montoApertura,
        cantidad_ventas_turno: parseInt(vRow.cantidad_ventas_turno, 10) || 0,
        total_ventas_turno: redondear2(vRow.total_ventas_turno),
        desglose_por_dia: desglose,
        cruza_medianoche: cruzaMedianoche,
        efectivo_ventas: efectivoVentas,
        flow_ventas: flowVentas,
        yape_conciliado: yapeConciliado,
        cantidad_yape_conciliado: parseInt(vRow.cantidad_yape_conciliado, 10) || 0,
        yape_pendiente: yapePendiente,
        cantidad_yape_pendiente: parseInt(vRow.cantidad_yape_pendiente, 10) || 0,
        ingresos_manuales: ingresosManuales,
        egresos_manuales: egresosManuales,
        devuelto_efectivo: devueltoEfectivo,
        devuelto_yape_extorno: devueltoYapeExtorno,
        devuelto_flow: devueltoFlow,
        abono_yape_reutilizable: abonoYapeReutilizable,
        esperado_efectivo: esperadoEfectivo,
        esperado_yape: esperadoYape,
        esperado_flow: esperadoFlow,
      };
    });

    return res.status(200).json(resultado);
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error en conciliacionTurnos:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// Suma cantidad_restante de lotes vigentes (sin fecha o fecha_vencimiento > hoyPeru())
// en una sola consulta agrupada (sin N+1), alineado 1:1 con POS (DEC-INV-01 / DEC-DAS-02).
const obtenerStockVigentePorProducto = async (productoIds, fechaHoy = hoyPeru()) => {
  if (!productoIds.length) return new Map();
  const filas = await EntradaMercaderia.findAll({
    attributes: [
      'producto_id',
      [sequelize.fn('SUM', sequelize.col('cantidad_restante')), 'stock_vigente'],
    ],
    where: {
      producto_id: { [Op.in]: productoIds },
      cantidad_restante: { [Op.gt]: 0 },
      [Op.or]: [
        { fecha_vencimiento: null },
        { fecha_vencimiento: { [Op.gt]: fechaHoy } },
      ],
    },
    group: ['producto_id'],
    raw: true,
  });
  return new Map(filas.map((f) => [f.producto_id, parseInt(f.stock_vigente, 10) || 0]));
};

const calcularStockProducto = (producto, mapaVigentes) => {
  const stock = Number(producto.stock) || 0;
  const stock_vigente = producto.maneja_vencimiento === false
    ? stock
    : (mapaVigentes.get(producto.id) || 0);
  const stock_vencido = Math.max(0, stock - stock_vigente);
  return { stock, stock_vigente, stock_vencido };
};

const stockCritico = async (req, res) => {
  try {
    const { umbral } = req.query;
    const umbralParsed = parsearEnteroRango(umbral, {
      porDefecto: 5,
      min: 0,
      max: MAX_INT_PG,
      nombre: 'umbral',
    });
    if (!umbralParsed.ok) {
      return res.status(400).json({ mensaje: umbralParsed.error });
    }
    const limite = umbralParsed.valor;

    const productos = await Producto.findAll({
      where: { activo: true },
      include: { association: 'categoria', attributes: ['id', 'nombre'] },
      order: [['nombre', 'ASC'], ['id', 'ASC']],
    });

    const idsPerecibles = productos
      .filter((p) => p.maneja_vencimiento !== false)
      .map((p) => p.id);
    const mapaVigentes = await obtenerStockVigentePorProducto(idsPerecibles, hoyPeru());

    const resultado = productos
      .map((p) => {
        const { stock, stock_vigente, stock_vencido } = calcularStockProducto(p, mapaVigentes);
        const umbral_aplicado = p.stock_minimo ?? limite;
        return {
          id: p.id,
          nombre: p.nombre,
          marca: p.marca,
          stock,
          stock_vigente,
          stock_vencido,
          stock_minimo: p.stock_minimo ?? null,
          umbral_aplicado,
          maneja_vencimiento: p.maneja_vencimiento !== false,
          categoria: p.categoria
            ? { id: p.categoria.id, nombre: p.categoria.nombre }
            : null,
        };
      })
      .filter((item) => item.stock_vigente <= item.umbral_aplicado)
      .sort((a, b) =>
        a.stock_vigente - b.stock_vigente
        || a.nombre.localeCompare(b.nombre)
        || a.id - b.id
      );

    return res.status(200).json(resultado);
  } catch (err) {
    console.error('Error en stockCritico:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const resumenInventario = async (req, res) => {
  try {
    const [
      productosActivos,
      total_categorias,
      total_proveedores,
      solicitudes_pendientes,
    ] = await Promise.all([
      Producto.findAll({
        where: { activo: true },
        attributes: ['id', 'stock', 'stock_minimo', 'maneja_vencimiento'],
        raw: true,
      }),
      Categoria.count(),
      Proveedor.count({ where: { activo: true } }),
      SolicitudReposicion.count({ where: { estado: 'Pendiente' } }),
    ]);

    const idsPerecibles = productosActivos
      .filter((p) => p.maneja_vencimiento !== false)
      .map((p) => p.id);
    const mapaVigentes = await obtenerStockVigentePorProducto(idsPerecibles, hoyPeru());

    let sin_stock = 0;
    let stock_bajo = 0;
    let unidades_vencidas = 0;
    let productos_con_vencidos = 0;

    for (const p of productosActivos) {
      const { stock_vigente, stock_vencido } = calcularStockProducto(p, mapaVigentes);
      const stockMinimo = p.stock_minimo ?? 5;

      if (stock_vigente === 0) {
        sin_stock += 1;
      } else if (stock_vigente <= stockMinimo) {
        stock_bajo += 1;
      }

      if (stock_vencido > 0) {
        productos_con_vencidos += 1;
        unidades_vencidas += stock_vencido;
      }
    }

    return res.status(200).json({
      total_productos: productosActivos.length,
      total_categorias,
      total_proveedores,
      productos_sin_stock: sin_stock,
      sin_stock,
      stock_bajo,
      unidades_vencidas,
      productos_con_vencidos,
      solicitudes_pendientes,
    });
  } catch (err) {
    console.error('Error en resumenInventario:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const margenProductos = async (req, res) => {
  try {
    const { fecha_inicio, fecha_hasta } = extraerFechasQuery(req.query);
    const filtroFecha = construirFiltroFechaPeru(fecha_inicio, fecha_hasta, Op);
    if (!filtroFecha.ok) return res.status(400).json({ mensaje: filtroFecha.error });

    let condicionFecha = '';
    const reemplazos = {};

    if (filtroFecha.inicio) {
      condicionFecha += ' AND v."createdAt" >= :desde';
      reemplazos.desde = filtroFecha.inicio;
    }
    if (filtroFecha.finExclusivo) {
      condicionFecha += ' AND v."createdAt" < :hasta';
      reemplazos.hasta = filtroFecha.finExclusivo;
    }

    // DEC-REP-01: pre-agregación exacta por detalle_venta_id (evita fan-out k×
    // multilote) separando unidades/ingresos CON costo unitario conocido vs
    // unidades/ingresos SIN costo (costo_unitario IS NULL o detalle sin consumo).
    // Se conservan TODOS los productos vendidos (incluidos los 100% sin costo)
    // para reportar explícitamente las unidades e ingresos fuera del margen.
    const sql = `
      WITH costos_detalle AS (
        SELECT
          cl.detalle_venta_id,
          SUM(CASE WHEN em.costo_unitario IS NOT NULL THEN cl.cantidad ELSE 0 END) AS unidades_con_costo,
          SUM(CASE WHEN em.costo_unitario IS NULL THEN cl.cantidad ELSE 0 END) AS unidades_sin_costo_lote,
          SUM(cl.cantidad) AS unidades_lote_total,
          SUM(CASE WHEN em.costo_unitario IS NOT NULL THEN cl.cantidad * em.costo_unitario ELSE 0 END) AS costo_total_conocido
        FROM consumos_lote cl
        JOIN entradas_mercaderia em ON em.id = cl.entrada_id
        WHERE cl.tipo = 'Venta'
          AND cl.detalle_venta_id IS NOT NULL
        GROUP BY cl.detalle_venta_id
      ),
      detalles_calculados AS (
        SELECT
          dv.producto_id,
          dv.cantidad AS total_vendido,
          CAST(dv.subtotal AS NUMERIC) AS ingreso_total,
          LEAST(dv.cantidad, COALESCE(cd.unidades_con_costo, 0)) AS u_con,
          CASE
            WHEN dv.cantidad > 0 THEN
              ROUND(
                CAST(dv.subtotal AS NUMERIC) * (LEAST(dv.cantidad, COALESCE(cd.unidades_con_costo, 0))::numeric / dv.cantidad),
                2
              )
            ELSE 0
          END AS ing_con,
          COALESCE(cd.costo_total_conocido, 0) AS costo_conocido
        FROM detalle_ventas dv
        JOIN ventas v ON v.id = dv.venta_id
          AND v.estado = 'Completada'
          ${condicionFecha}
        LEFT JOIN costos_detalle cd ON cd.detalle_venta_id = dv.id
        WHERE dv.cantidad > 0
      )
      SELECT
        p.id,
        p.nombre,
        p.marca,
        cat.nombre AS categoria,
        CAST(SUM(dc.total_vendido) AS INTEGER) AS total_vendido,
        ROUND(SUM(dc.ingreso_total), 2) AS ingreso_total,
        CAST(SUM(dc.u_con) AS INTEGER) AS unidades_con_costo,
        ROUND(SUM(dc.ing_con), 2) AS ingreso_con_costo,
        CAST(SUM(dc.total_vendido - dc.u_con) AS INTEGER) AS unidades_sin_costo,
        ROUND(SUM(dc.ingreso_total - dc.ing_con), 2) AS ingreso_sin_costo,
        ROUND(SUM(dc.costo_conocido), 2) AS costo_total
      FROM detalles_calculados dc
      JOIN productos p ON p.id = dc.producto_id
      LEFT JOIN categorias cat ON cat.id = p.categoria_id
      GROUP BY p.id, p.nombre, p.marca, cat.nombre
      ORDER BY
        CASE WHEN SUM(dc.ing_con) > 0 THEN 0 ELSE 1 END ASC,
        (SUM(dc.ing_con) - SUM(dc.costo_conocido)) DESC,
        p.nombre ASC,
        p.id ASC
    `;

    const rows = await sequelize.query(sql, {
      replacements: reemplazos,
      type: QueryTypes.SELECT,
    });

    return res.status(200).json(rows.map(presentarMargenProducto));
  } catch (err) {
    console.error('Error en margenProductos:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const mermasPorMotivo = async (req, res) => {
  try {
    const { fecha_inicio, fecha_hasta } = extraerFechasQuery(req.query);
    const filtroFecha = construirFiltroFechaPeru(fecha_inicio, fecha_hasta, Op);
    if (!filtroFecha.ok) return res.status(400).json({ mensaje: filtroFecha.error });

    let condicionFecha = '';
    const reemplazos = {};

    if (filtroFecha.inicio) {
      condicionFecha += ' AND b."createdAt" >= :desde';
      reemplazos.desde = filtroFecha.inicio;
    }
    if (filtroFecha.finExclusivo) {
      condicionFecha += ' AND b."createdAt" < :hasta';
      reemplazos.hasta = filtroFecha.finExclusivo;
    }

    // Pre-agregación exacta por baja_id con LEFT JOIN: evita multiplicar
    // num_bajas y cantidad_total por k lotes y conserva bajas sin consumos_lote.
    const sql = `
      WITH consumos_baja AS (
        SELECT
          cl.baja_id,
          SUM(CASE WHEN em.costo_unitario IS NOT NULL THEN cl.cantidad * em.costo_unitario ELSE 0 END) AS costo_lotes,
          SUM(CASE WHEN em.costo_unitario IS NULL THEN cl.cantidad ELSE 0 END) AS unidades_sin_costo_lote
        FROM consumos_lote cl
        JOIN entradas_mercaderia em ON em.id = cl.entrada_id
        WHERE cl.tipo = 'Baja'
          AND cl.baja_id IS NOT NULL
        GROUP BY cl.baja_id
      )
      SELECT
        b.motivo,
        CAST(COUNT(b.id) AS INTEGER) AS num_bajas,
        CAST(SUM(b.cantidad) AS INTEGER) AS cantidad_total,
        SUM(
          CASE
            WHEN cb.baja_id IS NOT NULL THEN
              cb.costo_lotes + (cb.unidades_sin_costo_lote * COALESCE(p.costo_promedio, 0))
            ELSE
              b.cantidad * COALESCE(p.costo_promedio, 0)
          END
        ) AS costo_valorizado
      FROM bajas_inventario b
      LEFT JOIN consumos_baja cb ON cb.baja_id = b.id
      JOIN productos p ON p.id = b.producto_id
      WHERE 1=1
        ${condicionFecha}
      GROUP BY b.motivo
      ORDER BY cantidad_total DESC, b.motivo ASC
    `;

    const rows = await sequelize.query(sql, {
      replacements: reemplazos,
      type: QueryTypes.SELECT,
    });

    return res.status(200).json(rows.map(presentarMerma));
  } catch (err) {
    console.error('Error en mermasPorMotivo:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = {
  resumenVentas,
  productosTop,
  ventasPorDia,
  ventasPorMetodoPago,
  recaudacionMetodoPago: ventasPorMetodoPago,
  conciliacionTurnos,
  stockCritico,
  resumenInventario,
  margenProductos,
  mermasPorMotivo,
};
