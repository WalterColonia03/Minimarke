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
const { inicioDiaPeru, finDiaPeruExclusivo } = require('../utils/fechas');

// Mismo chequeo que ya hace venta.controller.js (listar) — antes acá un
// rango invertido no explotaba pero devolvía silenciosamente un resultado
// vacío (Op.between con extremos cruzados) en vez de avisar al usuario.
const validarRangoFecha = (fecha_inicio, fecha_hasta) => {
  if (fecha_inicio && fecha_hasta && new Date(fecha_inicio) > new Date(fecha_hasta)) {
    return 'La fecha de inicio no puede ser posterior a la fecha final';
  }
  return null;
};

const armarWhereFecha = (req) => {
  const { fecha_inicio, fecha_hasta } = req.query;
  const errorRango = validarRangoFecha(fecha_inicio, fecha_hasta);
  if (errorRango) throw { status: 400, mensaje: errorRango };
  if (!fecha_inicio && !fecha_hasta) return {};

  if (fecha_inicio && fecha_hasta) {
    return { createdAt: { [Op.gte]: inicioDiaPeru(fecha_inicio), [Op.lt]: finDiaPeruExclusivo(fecha_hasta) } };
  }
  if (fecha_inicio) {
    return { createdAt: { [Op.gte]: inicioDiaPeru(fecha_inicio) } };
  }
  return { createdAt: { [Op.lt]: finDiaPeruExclusivo(fecha_hasta) } };
};

// Los reportes comerciales usan la fecha de venta y descuentan las
// devoluciones acumuladas. Caja conserva la fecha de cada movimiento.
const neto = sequelize.literal("monto_total - COALESCE((emision->'devolucion'->>'total')::numeric, 0) / 100");
const devueltas = `COALESCE(("venta"."emision"->'devolucion'->'unidades'->>("DetalleVenta"."id"::text))::integer, 0)`;
const unidadesNetas = sequelize.literal(`"DetalleVenta"."cantidad" - ${devueltas}`);
const ingresoNeto = sequelize.literal(`"DetalleVenta"."subtotal" - "DetalleVenta"."precio_unitario" * ${devueltas}`);

const resumenVentas = async (req, res) => {
  try {
    const whereVenta = { ...armarWhereFecha(req), estado: 'Completada' };

    const data = await Venta.findAll({
      where: whereVenta,
      attributes: [
        [sequelize.fn('COUNT', sequelize.col('id')), 'total_ventas'],
        [sequelize.fn('SUM', neto), 'monto_total'],
        [sequelize.fn('AVG', neto), 'promedio_venta'],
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
        [sequelize.fn('COALESCE', sequelize.fn('SUM', unidadesNetas), 0), 'total_vendido'],
        [sequelize.fn('COALESCE', sequelize.fn('SUM', ingresoNeto), 0), 'ingreso_total'],
      ],
      include: [
        { model: Producto, as: 'producto', attributes: ['nombre', 'marca'], required: true },
        ventaInclude,
      ],
      group: ['DetalleVenta.producto_id', 'producto.id', 'producto.nombre', 'producto.marca'],
      having: sequelize.where(sequelize.fn('SUM', unidadesNetas), { [Op.gt]: 0 }),
      order: [[sequelize.literal('total_vendido'), 'DESC']],
      limit: parseInt(limite) || 10,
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
        [sequelize.fn('SUM', neto), 'monto_total'],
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
    const { fecha_inicio, fecha_hasta } = req.query;
    const errorRango = validarRangoFecha(fecha_inicio, fecha_hasta);
    if (errorRango) return res.status(400).json({ mensaje: errorRango });
    let condicionFecha = '';
    const reemplazos = {};
    if (fecha_inicio && fecha_hasta) {
      condicionFecha = 'AND v."createdAt" >= :desde AND v."createdAt" < :hasta';
      reemplazos.desde = inicioDiaPeru(fecha_inicio);
      reemplazos.hasta = finDiaPeruExclusivo(fecha_hasta);
    } else if (fecha_inicio) {
      condicionFecha = 'AND v."createdAt" >= :desde';
      reemplazos.desde = inicioDiaPeru(fecha_inicio);
    } else if (fecha_hasta) {
      condicionFecha = 'AND v."createdAt" < :hasta';
      reemplazos.hasta = finDiaPeruExclusivo(fecha_hasta);
    }

    // El método principal de una venta no describe cobros mixtos. Agrupar por
    // los importes efectivamente aplicados evita atribuir todo el total a Yape
    // cuando una parte se pagó en efectivo, y conserva fallback histórico.
    const data = await sequelize.query(`
      WITH ventas_filtradas AS (
        SELECT v.*,
          COALESCE((emision->'devolucion'->>'efectivo')::numeric, 0) / 100 AS retiro_efectivo,
          COALESCE((emision->'devolucion'->>'digital')::numeric, 0) / 100 AS retiro_digital
        FROM ventas v WHERE v.estado = 'Completada' ${condicionFecha}
      )
      SELECT pago.medio AS metodo_pago, COUNT(*) AS total_ventas, SUM(pago.importe) AS monto_total
      FROM ventas_filtradas
      CROSS JOIN LATERAL (VALUES
        ('Efectivo', COALESCE(monto_efectivo, CASE WHEN metodo_pago = 'Efectivo' THEN monto_total ELSE 0 END)
          - retiro_efectivo),
        ('Yape', COALESCE(monto_yape, CASE WHEN metodo_pago = 'Yape' THEN monto_total ELSE 0 END)
          - CASE WHEN metodo_pago = 'Yape' THEN retiro_digital ELSE 0 END),
        ('Plin', COALESCE(monto_plin, CASE WHEN metodo_pago = 'Plin' THEN monto_total ELSE 0 END)
          - CASE WHEN metodo_pago = 'Plin' THEN retiro_digital ELSE 0 END)
      ) pago(medio, importe)
      WHERE pago.importe > 0
      GROUP BY pago.medio
      ORDER BY pago.medio
    `, { replacements: reemplazos, type: QueryTypes.SELECT });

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
    const limite = Number(umbral ?? 5);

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
    const errorRango = validarRangoFecha(fecha_inicio, fecha_hasta);
    if (errorRango) return res.status(400).json({ mensaje: errorRango });

    let condicionFecha = '';
    const reemplazos = {};

    if (fecha_inicio && fecha_hasta) {
      condicionFecha = 'AND v."createdAt" >= :desde AND v."createdAt" < :hasta';
      reemplazos.desde = inicioDiaPeru(fecha_inicio);
      reemplazos.hasta = finDiaPeruExclusivo(fecha_hasta);
    } else if (fecha_inicio) {
      condicionFecha = 'AND v."createdAt" >= :desde';
      reemplazos.desde = inicioDiaPeru(fecha_inicio);
    } else if (fecha_hasta) {
      condicionFecha = 'AND v."createdAt" < :hasta';
      reemplazos.hasta = finDiaPeruExclusivo(fecha_hasta);
    }

    const sql = `
      WITH costo_por_detalle AS (
        -- Una línea de venta puede consumirse desde varios lotes. Agrupar
        -- primero evita repetir su cantidad y subtotal por cada lote FIFO.
        SELECT
          cl.detalle_venta_id,
          SUM(cl.cantidad * em.costo_unitario)
            FILTER (WHERE em.costo_unitario IS NOT NULL) AS costo_total,
          SUM(cl.cantidad)
            FILTER (WHERE em.costo_unitario IS NOT NULL) AS unidades_con_costo
        FROM consumos_lote cl
        LEFT JOIN entradas_mercaderia em ON em.id = cl.entrada_id
        WHERE cl.tipo = 'Venta'
        GROUP BY cl.detalle_venta_id
      )
      SELECT
        p.id,
        p.nombre,
        p.marca,
        cat.nombre AS categoria,
        CAST(SUM(dv.cantidad - dev.unidades) AS INTEGER) AS total_vendido,
        SUM(dv.subtotal - dv.precio_unitario * dev.unidades) AS ingreso_total,
        SUM(COALESCE(cpd.costo_total, 0)) AS costo_total,
        CAST(SUM(GREATEST(
          dv.cantidad - dev.unidades - COALESCE(cpd.unidades_con_costo, 0),
          0
        )) AS INTEGER) AS unidades_sin_costo
      FROM detalle_ventas dv
      JOIN ventas v ON v.id = dv.venta_id
        AND v.estado = 'Completada'
        ${condicionFecha}
      CROSS JOIN LATERAL (
        SELECT COALESCE((v.emision->'devolucion'->'unidades'->>(dv.id::text))::integer, 0) AS unidades
      ) dev
      LEFT JOIN costo_por_detalle cpd ON cpd.detalle_venta_id = dv.id
      JOIN productos p ON p.id = dv.producto_id
      LEFT JOIN categorias cat ON cat.id = p.categoria_id
      WHERE dv.cantidad > dev.unidades
      GROUP BY p.id, p.nombre, p.marca, cat.nombre
      ORDER BY (SUM(dv.subtotal - dv.precio_unitario * dev.unidades) - SUM(COALESCE(cpd.costo_total, 0))) DESC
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
    const errorRango = validarRangoFecha(fecha_inicio, fecha_hasta);
    if (errorRango) return res.status(400).json({ mensaje: errorRango });

    let condicionFecha = '';
    const reemplazos = {};

    if (fecha_inicio && fecha_hasta) {
      condicionFecha = 'AND b."createdAt" >= :desde AND b."createdAt" < :hasta';
      reemplazos.desde = inicioDiaPeru(fecha_inicio);
      reemplazos.hasta = finDiaPeruExclusivo(fecha_hasta);
    } else if (fecha_inicio) {
      condicionFecha = 'AND b."createdAt" >= :desde';
      reemplazos.desde = inicioDiaPeru(fecha_inicio);
    } else if (fecha_hasta) {
      condicionFecha = 'AND b."createdAt" < :hasta';
      reemplazos.hasta = finDiaPeruExclusivo(fecha_hasta);
    }

    const sql = `
      WITH bajas_valorizadas AS (
        SELECT
          b.id,
          b.motivo,
          b.cantidad,
          SUM(cl.cantidad * em.costo_unitario) AS costo_valorizado,
          GREATEST(b.cantidad - COALESCE(SUM(cl.cantidad)
            FILTER (WHERE em.costo_unitario IS NOT NULL), 0), 0) AS unidades_sin_costo
        FROM bajas_inventario b
        LEFT JOIN consumos_lote cl ON cl.baja_id = b.id AND cl.tipo = 'Baja'
        LEFT JOIN entradas_mercaderia em ON em.id = cl.entrada_id
        WHERE 1=1
          ${condicionFecha}
        GROUP BY b.id
      )
      SELECT
        motivo,
        COUNT(*) AS num_bajas,
        SUM(cantidad) AS cantidad_total,
        COALESCE(SUM(costo_valorizado), 0) AS costo_valorizado,
        SUM(unidades_sin_costo) AS unidades_sin_costo
      FROM bajas_valorizadas
      GROUP BY motivo
      ORDER BY cantidad_total DESC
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
