/**
 * producto.controller.js
 * Controlador CRUD para la gestión de productos.
 */

const { Op } = require('sequelize');
const { sequelize, Producto, Categoria, Proveedor, EntradaMercaderia } = require('../models');
const { presentarProducto } = require('../presenters/producto.presenter');
const { buscarEnApisExternas } = require('../services/barcodeService');
const { hoyPeru } = require('../utils/fechas');
const { parsearMontoEstricto, MAX_DECIMAL_10_2 } = require('../utils/dinero');
const { escaparLike } = require('../utils/ruc');

const INCLUDE = [
  { model: Categoria, as: 'categoria', attributes: ['id', 'nombre'] },
  { model: Proveedor, as: 'proveedor', attributes: ['id', 'nombre', 'ruc'] },
];

const formatearProducto = (producto) => {
  const base = presentarProducto(producto);
  const stockFisico = Number(producto.stock || 0);
  const stockVigente = producto.stock_vigente != null ? Number(producto.stock_vigente) : 0;
  const stockVencido = producto.stock_vencido != null
    ? Number(producto.stock_vencido)
    : Math.max(0, stockFisico - stockVigente);
  return {
    ...base,
    stock_vigente: stockVigente,
    stock_vencido: stockVencido,
    tiene_entradas: Boolean(producto.tiene_entradas),
  };
};

const formatearLista = (productos) => productos.map(formatearProducto);

const normalizarCodigoBarras = (valor) => {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  const limpio = String(valor).trim();
  return limpio === '' ? null : limpio;
};

const parsearStockMinimo = (valor) => {
  if (valor === undefined) return { ok: true, valor: undefined };
  if (valor === null || valor === '') return { ok: true, valor: null };
  if (typeof valor === 'boolean') {
    return { ok: false, error: 'El stock mínimo debe ser un número entero mayor o igual a 0' };
  }
  if (typeof valor === 'number') {
    if (!Number.isInteger(valor) || valor < 0) {
      return { ok: false, error: 'El stock mínimo debe ser un número entero mayor o igual a 0' };
    }
    return { ok: true, valor };
  }
  if (typeof valor === 'string') {
    const limpio = valor.trim();
    if (!/^\d+$/.test(limpio)) {
      return { ok: false, error: 'El stock mínimo debe ser un número entero mayor o igual a 0' };
    }
    const numero = Number(limpio);
    if (!Number.isSafeInteger(numero) || numero < 0) {
      return { ok: false, error: 'El stock mínimo debe ser un número entero mayor o igual a 0' };
    }
    return { ok: true, valor: numero };
  }
  return { ok: false, error: 'El stock mínimo debe ser un número entero mayor o igual a 0' };
};

const validarPrecioProducto = (precio) => {
  const res = parsearMontoEstricto(precio, {
    min: 0.1,
    max: MAX_DECIMAL_10_2,
    permitirCero: false,
    maxDecimales: 2,
    soloMultiplosDiezCentimos: true,
  });
  if (!res.ok) {
    const parsedSinMinimo = parsearMontoEstricto(precio, {
      min: 0,
      max: MAX_DECIMAL_10_2,
      permitirCero: false,
      maxDecimales: 2,
    });
    if (
      !parsedSinMinimo.ok &&
      (res.error === 'El monto debe ser mayor a 0' ||
        (typeof res.error === 'string' && res.error.includes('no puede ser menor a')))
    ) {
      return { ok: false, valor: null, error: 'El precio debe ser mayor a 0' };
    }
    return {
      ok: false,
      valor: null,
      error: `Precio inválido: ${res.error}`,
    };
  }
  return { ok: true, valor: res.valor, error: null };
};

const responderErrorProducto = (res, err, contexto) => {
  if (err?.status && err?.mensaje) {
    return res.status(err.status).json({ mensaje: err.mensaje });
  }
  if (err?.name === 'SequelizeUniqueConstraintError') {
    const campos = Object.keys(err.fields || {});
    const esCodigo = campos.includes('codigo_barras') || err.errors?.some((e) => e.path === 'codigo_barras');
    return res.status(409).json({
      mensaje: esCodigo
        ? 'El código de barras ya está registrado en otro producto'
        : 'Ya existe un producto con esos datos',
    });
  }
  if (err?.name === 'SequelizeValidationError') {
    return res.status(400).json({
      mensaje: err.errors?.[0]?.message || 'Datos de producto inválidos',
    });
  }
  console.error(`Error en ${contexto}:`, err);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

// Calcula, para cada producto, la fecha de vencimiento más próxima entre sus
// lotes con stock restante (la columna Producto.fecha_vencimiento ya no existe:
// el vencimiento se deriva siempre de EntradaMercaderia).
const obtenerProximasFechasVencimiento = async (productoIds) => {
  if (!productoIds.length) return new Map();
  const filas = await EntradaMercaderia.findAll({
    attributes: [
      'producto_id',
      [sequelize.fn('MIN', sequelize.col('fecha_vencimiento')), 'proxima_fecha_vencimiento'],
    ],
    where: {
      producto_id: { [Op.in]: productoIds },
      cantidad_restante: { [Op.gt]: 0 },
      fecha_vencimiento: { [Op.ne]: null },
    },
    group: ['producto_id'],
    raw: true,
  });
  return new Map(filas.map((f) => [f.producto_id, f.proxima_fecha_vencimiento]));
};

// Suma, por producto, el stock de lotes NO vencidos (o sin fecha) con
// cantidad_restante > 0. Regla DEC-INV-01: un lote que vence HOY mismo
// (fecha_vencimiento <= hoyPeru()) ya cuenta como vencido y queda fuera de venta.
const obtenerStockVigente = async (productoIds, hoy) => {
  if (!productoIds.length) return new Map();
  const fechaCorte = hoy || hoyPeru();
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
        { fecha_vencimiento: { [Op.gt]: fechaCorte } },
      ],
    },
    group: ['producto_id'],
    raw: true,
  });
  return new Map(filas.map((f) => [f.producto_id, parseInt(f.stock_vigente, 10)]));
};

// Determina en una sola consulta agrupada (sin N+1) qué productos poseen al
// menos una EntradaMercaderia histórica (DEC-INV-20: desacopla la elegibilidad
// de primera carga del Almacenero respecto del historial filtrado en UI).
const obtenerProductosConEntradas = async (productoIds) => {
  if (!productoIds.length) return new Set();
  const filas = await EntradaMercaderia.findAll({
    attributes: ['producto_id'],
    where: { producto_id: { [Op.in]: productoIds } },
    group: ['producto_id'],
    raw: true,
  });
  return new Set(filas.map((f) => f.producto_id));
};

const adjuntarProximasFechas = async (productos) => {
  if (!productos.length) return productos;
  const ids = productos.map((p) => p.id);
  const hoy = hoyPeru();
  const [fechas, vigentes, conEntradas] = await Promise.all([
    obtenerProximasFechasVencimiento(ids),
    obtenerStockVigente(ids, hoy),
    obtenerProductosConEntradas(ids),
  ]);
  for (const p of productos) {
    const stockFisico = Number(p.stock || 0);
    const tieneEntradas = conEntradas.has(p.id);
    const stockVigenteLotes = vigentes.has(p.id) ? vigentes.get(p.id) : 0;
    p.proxima_fecha_vencimiento = fechas.get(p.id) || null;
    p.stock_vigente = p.maneja_vencimiento === false && !tieneEntradas
      ? stockFisico
      : stockVigenteLotes;
    p.stock_vencido = Math.max(0, stockFisico - p.stock_vigente);
    p.tiene_entradas = tieneEntradas;
  }
  return productos;
};

// ─── Listar todos los productos ───────────────────────────────────────────────
const listar = async (req, res) => {
  try {
    const where = {};
    if (typeof req.query?.buscar === 'string' && req.query.buscar.trim()) {
      const patron = `%${escaparLike(req.query.buscar.trim())}%`;
      where[Op.or] = [
        { nombre: { [Op.iLike]: patron } },
        { marca: { [Op.iLike]: patron } },
      ];
    }
    const productos = await Producto.findAll({ where, include: INCLUDE });
    await adjuntarProximasFechas(productos);
    return res.status(200).json(formatearLista(productos));
  } catch (err) {
    return responderErrorProducto(res, err, 'listar productos');
  }
};

// ─── Listar solo productos activos (para POS / Inventario) ────────────────────
const listarActivos = async (req, res) => {
  try {
    const where = { activo: true };
    if (typeof req.query?.buscar === 'string' && req.query.buscar.trim()) {
      const patron = `%${escaparLike(req.query.buscar.trim())}%`;
      where[Op.or] = [
        { nombre: { [Op.iLike]: patron } },
        { marca: { [Op.iLike]: patron } },
      ];
    }
    const productos = await Producto.findAll({
      where,
      include: INCLUDE,
    });
    await adjuntarProximasFechas(productos);
    return res.status(200).json(formatearLista(productos));
  } catch (err) {
    return responderErrorProducto(res, err, 'listar productos activos');
  }
};

// ─── Buscar producto por código de barras ─────────────────────────────────────
const buscarPorCodigo = async (req, res) => {
  try {
    const producto = await Producto.findOne({
      where: { codigo_barras: req.params.codigo },
      include: INCLUDE,
    });
    if (!producto) {
      return res.status(404).json({ mensaje: 'Producto no encontrado para ese código de barras' });
    }
    await adjuntarProximasFechas([producto]);
    return res.status(200).json(formatearProducto(producto));
  } catch (err) {
    return responderErrorProducto(res, err, 'buscarPorCodigo');
  }
};

// ─── Buscar info de producto en APIs externas (autocompletar registro) ────────
const buscarInfoExterna = async (req, res) => {
  try {
    const codigo = typeof req.params.codigo === 'string' ? req.params.codigo.trim() : '';
    if (!codigo || !/^\d{6,14}$/.test(codigo)) {
      return res.status(400).json({
        mensaje: 'Código de barras inválido. Debe tener entre 6 y 14 dígitos numéricos.',
      });
    }

    const existente = await Producto.findOne({ where: { codigo_barras: codigo }, include: INCLUDE });
    if (existente) {
      await adjuntarProximasFechas([existente]);
      return res.status(200).json({
        ya_existe: true,
        estado: 'ya_existe',
        encontrado: true,
        producto: formatearProducto(existente),
      });
    }

    const resultado = await buscarEnApisExternas(codigo);
    const estado = resultado.estado || (resultado.encontrado ? 'encontrado' : 'no_encontrado');
    const fuentesFallidas = Array.isArray(resultado.fuentesFallidas) ? resultado.fuentesFallidas : [];

    if (estado === 'servicio_no_disponible') {
      return res.status(200).json({
        ya_existe: false,
        encontrado: false,
        estado: 'servicio_no_disponible',
        fuentesFallidas,
        mensaje: 'El servicio externo de códigos de barras no está disponible en este momento. Puedes reintentar o completar los datos manualmente.',
        nombre: null,
        marca: null,
        categoria_id_sugerido: null,
        imagen_url: null,
      });
    }

    if (!resultado.encontrado) {
      return res.status(200).json({
        ya_existe: false,
        encontrado: false,
        estado: 'no_encontrado',
        fuentesFallidas,
        mensaje: 'No se encontró información para este código de barras en los catálogos externos.',
        nombre: null,
        marca: null,
        categoria_id_sugerido: null,
        imagen_url: null,
      });
    }

    const datos = resultado.datos || resultado.data || {};
    let categoria_id_sugerido = null;
    if (datos.categorias_texto) {
      const categorias = await Categoria.findAll();
      const texto = datos.categorias_texto.toLowerCase();
      const match = categorias.find((c) => texto.includes(c.nombre.toLowerCase()));
      if (match) categoria_id_sugerido = match.id;
    }

    return res.status(200).json({
      ya_existe: false,
      encontrado: true,
      estado: 'encontrado',
      datos,
      fuente: resultado.fuente || null,
      fuentesFallidas,
      nombre: datos.nombre,
      marca: datos.marca,
      categoria_id_sugerido,
      imagen_url: datos.imagen_url,
    });
  } catch (err) {
    return responderErrorProducto(res, err, 'buscarInfoExterna');
  }
};

// ─── Obtener un producto por ID ───────────────────────────────────────────────
const obtener = async (req, res) => {
  try {
    const producto = await Producto.findByPk(req.params.id, {
      include: INCLUDE,
    });
    if (!producto) {
      return res.status(404).json({ mensaje: 'Producto no encontrado' });
    }
    await adjuntarProximasFechas([producto]);
    return res.status(200).json(formatearProducto(producto));
  } catch (err) {
    return responderErrorProducto(res, err, 'obtener producto');
  }
};

// ─── Crear un nuevo producto ──────────────────────────────────────────────────
const crear = async (req, res) => {
  try {
    const { nombre, marca, categoria_id, precio, codigo_barras, stock_minimo, maneja_vencimiento } = req.body;

    const nombreLimpio = typeof nombre === 'string' ? nombre.trim() : '';
    const marcaLimpia = typeof marca === 'string' ? marca.trim() : '';

    if (!nombreLimpio) {
      return res.status(400).json({ mensaje: 'El nombre del producto es requerido' });
    }
    if (!marcaLimpia) {
      return res.status(400).json({ mensaje: 'La marca es requerida' });
    }

    const precioValidado = validarPrecioProducto(precio);
    if (!precioValidado.ok) {
      return res.status(400).json({ mensaje: precioValidado.error });
    }

    const stockMinimoValidado = parsearStockMinimo(stock_minimo);
    if (!stockMinimoValidado.ok) {
      return res.status(400).json({ mensaje: stockMinimoValidado.error });
    }

    const duplicado = await Producto.findOne({
      where: {
        nombre: { [Op.iLike]: escaparLike(nombreLimpio) },
        marca: { [Op.iLike]: escaparLike(marcaLimpia) },
      },
    });
    if (duplicado) {
      return res.status(400).json({ mensaje: 'Ya existe un producto con ese nombre y marca' });
    }

    const codigoBarrasFinal = normalizarCodigoBarras(codigo_barras) ?? null;
    if (codigoBarrasFinal !== null) {
      const existe = await Producto.findOne({ where: { codigo_barras: codigoBarrasFinal } });
      if (existe) {
        return res.status(400).json({ mensaje: 'El código de barras ya está registrado en otro producto' });
      }
    }

    // Verificar que la categoría exista
    if (categoria_id) {
      const categoria = await Categoria.findByPk(categoria_id);
      if (!categoria) {
        return res.status(400).json({ mensaje: 'Categoría no encontrada' });
      }
    }

    // El producto siempre nace con stock 0: el primer lote (cantidad,
    // proveedor, fecha de vencimiento, costo) se registra aparte vía
    // Inventario → Entradas (registrarEntrada).
    const productoCreado = await Producto.create({
      nombre: nombreLimpio,
      marca: marcaLimpia,
      categoria_id,
      precio: precioValidado.valor,
      stock: 0,
      codigo_barras: codigoBarrasFinal,
      activo: true,
      stock_minimo: stockMinimoValidado.valor !== undefined ? stockMinimoValidado.valor : null,
      maneja_vencimiento: maneja_vencimiento === undefined || maneja_vencimiento === null ? true : !!maneja_vencimiento,
    });

    const productoCompleto = await Producto.findByPk(productoCreado.id, { include: INCLUDE });
    await adjuntarProximasFechas([productoCompleto]);
    return res.status(201).json(formatearProducto(productoCompleto));
  } catch (err) {
    return responderErrorProducto(res, err, 'crear producto');
  }
};

// ─── Actualizar un producto ───────────────────────────────────────────────────
const actualizar = async (req, res) => {
  try {
    const { nombre, marca, categoria_id, proveedor_id, precio, codigo_barras, stock_minimo, maneja_vencimiento } = req.body;

    if (maneja_vencimiento !== undefined && typeof maneja_vencimiento !== 'boolean') {
      return res.status(400).json({ mensaje: 'El campo maneja_vencimiento debe ser booleano (true o false)' });
    }

    const productoPre = await Producto.findByPk(req.params.id);
    if (!productoPre) {
      return res.status(404).json({ mensaje: 'Producto no encontrado' });
    }

    let nombreFinal = productoPre.nombre;
    if (nombre !== undefined) {
      nombreFinal = typeof nombre === 'string' ? nombre.trim() : '';
      if (!nombreFinal) {
        return res.status(400).json({ mensaje: 'El nombre del producto es requerido' });
      }
    }

    let marcaFinal = productoPre.marca;
    if (marca !== undefined) {
      marcaFinal = typeof marca === 'string' ? marca.trim() : '';
      if (!marcaFinal) {
        return res.status(400).json({ mensaje: 'La marca es requerida' });
      }
    }

    let precioFinal;
    if (precio !== undefined) {
      const precioValidado = validarPrecioProducto(precio);
      if (!precioValidado.ok) {
        return res.status(400).json({ mensaje: precioValidado.error });
      }
      precioFinal = precioValidado.valor;
    }

    const stockMinimoValidado = parsearStockMinimo(stock_minimo);
    if (!stockMinimoValidado.ok) {
      return res.status(400).json({ mensaje: stockMinimoValidado.error });
    }

    if (nombre !== undefined || marca !== undefined) {
      const duplicado = await Producto.findOne({
        where: {
          nombre: { [Op.iLike]: escaparLike(nombreFinal) },
          marca: { [Op.iLike]: escaparLike(marcaFinal) },
          id: { [Op.ne]: productoPre.id },
        },
      });
      if (duplicado) {
        return res.status(400).json({ mensaje: 'Ya existe un producto con ese nombre y marca' });
      }
    }

    // H-PRO-01: solo verificar unicidad cuando el código normalizado NO es null
    const codigoBarrasFinal = normalizarCodigoBarras(codigo_barras);
    if (codigoBarrasFinal !== undefined && codigoBarrasFinal !== null) {
      const existe = await Producto.findOne({
        where: { codigo_barras: codigoBarrasFinal, id: { [Op.ne]: productoPre.id } },
      });
      if (existe) {
        return res.status(400).json({ mensaje: 'El código de barras ya está registrado en otro producto' });
      }
    }

    // Verificar que la categoría exista (si se proporciona)
    if (categoria_id) {
      const categoria = await Categoria.findByPk(categoria_id);
      if (!categoria) {
        return res.status(400).json({ mensaje: 'Categoría no encontrada' });
      }
    }

    // Verificar que el proveedor exista (si se proporciona)
    if (proveedor_id !== undefined && proveedor_id) {
      const proveedor = await Proveedor.findByPk(proveedor_id);
      if (!proveedor) {
        return res.status(400).json({ mensaje: 'Proveedor no encontrado' });
      }
    }

    const productoActualizado = await sequelize.transaction(async (t) => {
      const producto = await Producto.findByPk(req.params.id, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!producto) {
        throw { status: 404, mensaje: 'Producto no encontrado' };
      }

      if (maneja_vencimiento !== undefined && maneja_vencimiento !== Boolean(producto.maneja_vencimiento)) {
        const lotesActivos = await EntradaMercaderia.count({
          where: { producto_id: producto.id, cantidad_restante: { [Op.gt]: 0 } },
          transaction: t,
        });
        if (Number(producto.stock || 0) > 0 || lotesActivos > 0) {
          throw {
            status: 400,
            mensaje: 'No se puede cambiar el control de vencimiento mientras el producto tenga stock o lotes con saldo restante. Agota o da de baja los lotes primero.',
          };
        }
      }

      // Actualizar solo los campos permitidos recibidos (previene mass-assignment de stock/costo/activo)
      if (nombre !== undefined) producto.nombre = nombreFinal;
      if (marca !== undefined) producto.marca = marcaFinal;
      if (categoria_id !== undefined) producto.categoria_id = categoria_id;
      if (proveedor_id !== undefined) producto.proveedor_id = proveedor_id || null;
      if (precio !== undefined) producto.precio = precioFinal;
      if (codigoBarrasFinal !== undefined) producto.codigo_barras = codigoBarrasFinal;
      if (stock_minimo !== undefined) producto.stock_minimo = stockMinimoValidado.valor;
      if (maneja_vencimiento !== undefined) producto.maneja_vencimiento = maneja_vencimiento;

      await producto.save({ transaction: t });

      return Producto.findByPk(producto.id, { include: INCLUDE, transaction: t });
    });

    await adjuntarProximasFechas([productoActualizado]);
    return res.status(200).json(formatearProducto(productoActualizado));
  } catch (err) {
    return responderErrorProducto(res, err, 'actualizar producto');
  }
};

// ─── Desactivar un producto (soft delete) ─────────────────────────────────────
const desactivar = async (req, res) => {
  try {
    const producto = await Producto.findByPk(req.params.id);
    if (!producto) {
      return res.status(404).json({ mensaje: 'Producto no encontrado' });
    }

    await producto.update({ activo: false });
    return res.status(200).json({ mensaje: 'Producto desactivado' });
  } catch (err) {
    return responderErrorProducto(res, err, 'desactivar producto');
  }
};

// ─── Reactivar un producto ────────────────────────────────────────────────────
const reactivar = async (req, res) => {
  try {
    const producto = await Producto.findByPk(req.params.id);
    if (!producto) {
      return res.status(404).json({ mensaje: 'Producto no encontrado' });
    }

    await producto.update({ activo: true });
    return res.status(200).json({ mensaje: 'Producto reactivado' });
  } catch (err) {
    return responderErrorProducto(res, err, 'reactivar producto');
  }
};

// Suma días a una fecha 'YYYY-MM-DD' sin pasar por conversión local/UTC ambigua.
const sumarDias = (fechaStr, dias) => {
  const [anio, mes, dia] = fechaStr.split('-').map(Number);
  const d = new Date(Date.UTC(anio, mes - 1, dia + dias));
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

// ─── Productos próximos a vencer (DEC-INV-01) ─────────────────────────────────
const listarProximosVencer = async (req, res) => {
  try {
    const diasParsed = parseInt(req.query.dias, 10);
    const dias = Number.isInteger(diasParsed) && diasParsed > 0 ? diasParsed : 30;
    const hoy = hoyPeru();
    const fechaLimite = sumarDias(hoy, dias);

    const entradas = await EntradaMercaderia.findAll({
      where: {
        fecha_vencimiento: { [Op.ne]: null, [Op.lte]: fechaLimite },
        cantidad_restante: { [Op.gt]: 0 },
      },
      include: [
        { association: 'producto', attributes: ['id', 'nombre', 'marca'] },
      ],
    });

    const mapa = {};

    for (const e of entradas) {
      if (!e.producto) continue;
      const fv = e.fecha_vencimiento; // DATEONLY: 'YYYY-MM-DD'
      if (!mapa[e.producto_id]) {
        mapa[e.producto_id] = {
          id: e.producto.id,
          nombre: e.producto.nombre,
          marca: e.producto.marca,
          stock_vencido: 0,
          stock_por_vencer: 0,
          proxima_fecha: null,
        };
      }
      // DEC-INV-01: un lote que vence HOY (fv <= hoy) ya está VENCIDO, nunca "Por vencer".
      if (fv <= hoy) {
        mapa[e.producto_id].stock_vencido += e.cantidad_restante;
      } else if (fv <= fechaLimite) {
        mapa[e.producto_id].stock_por_vencer += e.cantidad_restante;
        if (!mapa[e.producto_id].proxima_fecha || fv < mapa[e.producto_id].proxima_fecha) {
          mapa[e.producto_id].proxima_fecha = fv;
        }
      }
    }

    const resultado = Object.values(mapa);
    return res.status(200).json(resultado);
  } catch (err) {
    return responderErrorProducto(res, err, 'listarProximosVencer');
  }
};

module.exports = {
  listar,
  listarActivos,
  buscarPorCodigo,
  buscarInfoExterna,
  obtener,
  crear,
  actualizar,
  desactivar,
  reactivar,
  listarProximosVencer,
};
