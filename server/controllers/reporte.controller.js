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
