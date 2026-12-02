const { Op, QueryTypes } = require('sequelize');
const { sequelize, Venta, DetalleVenta, Producto, Categoria, Proveedor, SolicitudReposicion } = require('../models');
const {
  presentarResumenVentas,
  presentarProductoTop,
  presentarVentasPorDia,
  presentarMetodoPago,
  presentarMargenProducto,
  presentarMerma,
} = require('../presenters/reporte.presenter');
const { construirFiltroFechaPeru } = require('../utils/fechas');

const MAX_INT_PG = 2147483647;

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
  const { fecha_inicio, fecha_hasta } = req.query;
  const resultado = construirFiltroFechaPeru(fecha_inicio, fecha_hasta, Op);
  if (!resultado.ok) throw { status: 400, mensaje: resultado.error };
  if (!resultado.where) return {};
  return { createdAt: resultado.where };
};

const resumenVentas = async (req, res) => {
  try {
    const whereVenta = { ...armarWhereFecha(req), estado: 'Completada' };

    const data = await Venta.findAll({
      where: whereVenta,
      attributes: [
        [sequelize.fn('COUNT', sequelize.col('id')), 'total_ventas'],
        [sequelize.fn('SUM', sequelize.col('monto_total')), 'monto_total'],
        [sequelize.fn('AVG', sequelize.col('monto_total')), 'promedio_venta'],
      ],
      raw: true,
    });

    return res.status(200).json(presentarResumenVentas(data[0]));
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
    const whereVenta = { ...armarWhereFecha(req), estado: 'Completada' };

    const data = await Venta.findAll({
      where: whereVenta,
      attributes: [
        'metodo_pago',
        [sequelize.fn('COUNT', sequelize.col('id')), 'total_ventas'],
        [sequelize.fn('SUM', sequelize.col('monto_total')), 'monto_total'],
      ],
      group: ['metodo_pago'],
      raw: true,
    });

    return res.status(200).json(data.map(presentarMetodoPago));
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error en ventasPorMetodoPago:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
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
      where: {
        activo: true,
        [Op.and]: [
          sequelize.where(
            sequelize.col('Producto.stock'),
            Op.lte,
            sequelize.fn('COALESCE', sequelize.col('Producto.stock_minimo'), limite)
          ),
        ],
      },
      include: { association: 'categoria', attributes: ['id', 'nombre'] },
      order: [['stock', 'ASC'], ['nombre', 'ASC'], ['id', 'ASC']],
    });

    return res.status(200).json(
      productos.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        marca: p.marca,
        stock: p.stock,
        stock_minimo: p.stock_minimo ?? null,
        umbral_aplicado: p.stock_minimo ?? limite,
        categoria: p.categoria
          ? { id: p.categoria.id, nombre: p.categoria.nombre }
          : null,
      }))
    );
  } catch (err) {
    console.error('Error en stockCritico:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const resumenInventario = async (req, res) => {
  try {
    const [
      total_productos,
      total_categorias,
      total_proveedores,
      productos_sin_stock,
      solicitudes_pendientes,
    ] = await Promise.all([
      Producto.count({ where: { activo: true } }),
      Categoria.count(),
      Proveedor.count({ where: { activo: true } }),
      Producto.count({ where: { stock: 0, activo: true } }),
      SolicitudReposicion.count({ where: { estado: 'Pendiente' } }),
    ]);

    return res.status(200).json({
      total_productos,
      total_categorias,
      total_proveedores,
      productos_sin_stock,
      solicitudes_pendientes,
    });
  } catch (err) {
    console.error('Error en resumenInventario:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const margenProductos = async (req, res) => {
  try {
    const { fecha_inicio, fecha_hasta } = req.query;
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

    // Pre-agregación exacta por detalle_venta_id: evita fan-out k× cuando una
    // venta consume múltiples lotes y evita atribuir el subtotal completo de
    // una línea mixta contra solo el costo de los lotes costeados.
    const sql = `
      WITH costos_detalle AS (
        SELECT
          cl.detalle_venta_id,
          SUM(cl.cantidad) AS unidades_consumidas,
          SUM(CASE WHEN em.costo_unitario IS NOT NULL THEN cl.cantidad ELSE 0 END) AS unidades_con_costo,
          SUM(CASE WHEN em.costo_unitario IS NULL THEN cl.cantidad ELSE 0 END) AS unidades_sin_costo,
          SUM(CASE WHEN em.costo_unitario IS NOT NULL THEN cl.cantidad * em.costo_unitario ELSE 0 END) AS costo_total_detalle,
          BOOL_AND(em.costo_unitario IS NOT NULL) AS todo_con_costo
        FROM consumos_lote cl
        JOIN entradas_mercaderia em ON em.id = cl.entrada_id
        WHERE cl.tipo = 'Venta'
          AND cl.detalle_venta_id IS NOT NULL
        GROUP BY cl.detalle_venta_id
      ),
      detalles_costeados AS (
        SELECT
          dv.producto_id,
          CASE
            WHEN cd.todo_con_costo AND cd.unidades_con_costo = dv.cantidad THEN dv.cantidad
            ELSE cd.unidades_con_costo
          END AS unidades_vendidas,
          CASE
            WHEN cd.todo_con_costo AND cd.unidades_con_costo = dv.cantidad THEN dv.subtotal
            ELSE ROUND((CAST(dv.subtotal AS NUMERIC) * cd.unidades_con_costo) / NULLIF(dv.cantidad, 0), 2)
          END AS ingreso_detalle,
          cd.costo_total_detalle AS costo_detalle
        FROM detalle_ventas dv
        JOIN ventas v ON v.id = dv.venta_id
          AND v.estado = 'Completada'
          ${condicionFecha}
        LEFT JOIN costos_detalle cd ON cd.detalle_venta_id = dv.id
        WHERE COALESCE(cd.unidades_con_costo, 0) > 0
      )
      SELECT
        p.id,
        p.nombre,
        p.marca,
        cat.nombre AS categoria,
        CAST(SUM(dc.unidades_vendidas) AS INTEGER) AS total_vendido,
        SUM(dc.ingreso_detalle) AS ingreso_total,
        SUM(dc.costo_detalle) AS costo_total
      FROM detalles_costeados dc
      JOIN productos p ON p.id = dc.producto_id
      LEFT JOIN categorias cat ON cat.id = p.categoria_id
      GROUP BY p.id, p.nombre, p.marca, cat.nombre
      ORDER BY (SUM(dc.ingreso_detalle) - SUM(dc.costo_detalle)) DESC, p.nombre ASC, p.id ASC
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
    const { fecha_inicio, fecha_hasta } = req.query;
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
  stockCritico,
  resumenInventario,
  margenProductos,
  mermasPorMotivo,
};
