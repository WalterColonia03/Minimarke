const { leerMonto, REGLA_MONTO, esEnteroNoNegativo } = require('../utils/numeros');
/**
 * producto.controller.js
 * Controlador CRUD para la gestión de productos.
 */

const { Op, literal, where } = require('sequelize');
const { sequelize, Producto, Categoria, Proveedor, EntradaMercaderia } = require('../models');
const { presentarProducto, presentarLista } = require('../presenters/producto.presenter');
const { buscarEnApisExternas } = require('../services/barcodeService');
const { hoyPeru } = require('../utils/fechas');
const { columnasIdentidadProducto } = require('../utils/identidadProducto');
const { buscarSolicitudAbierta } = require('../services/inventario.service');

const INCLUDE = [
  { model: Categoria, as: 'categoria', attributes: ['id', 'nombre'] },
  { model: Proveedor, as: 'proveedor', attributes: ['id', 'nombre', 'ruc'] },
];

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
// cantidad_restante > 0. Un lote que vence HOY mismo ya no cuenta como
// vigente (decisión de negocio: no se vende lo que vence hoy). A diferencia
// de Producto.stock (que cuenta todo, incluido lo vencido), esto es lo que
// realmente se puede vender — se usa en el POS para avisar/bloquear antes de
// llegar al backend de la venta.
const obtenerStockVigente = async (productoIds) => {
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
        { fecha_vencimiento: { [Op.gt]: hoyPeru() } },
      ],
    },
    group: ['producto_id'],
    raw: true,
  });
  return new Map(filas.map((f) => [f.producto_id, parseInt(f.stock_vigente, 10)]));
};

const adjuntarProximasFechas = async (productos) => {
  const [fechas, vigentes] = await Promise.all([
    obtenerProximasFechasVencimiento(productos.map((p) => p.id)),
    obtenerStockVigente(productos.map((p) => p.id)),
  ]);
  for (const p of productos) {
    p.proxima_fecha_vencimiento = fechas.get(p.id) || null;
    p.stock_vigente = vigentes.has(p.id) ? vigentes.get(p.id) : 0;
  }
  return productos;
};

// ─── Listar todos los productos ───────────────────────────────────────────────
const listar = async (req, res) => {
  try {
    const productos = await Producto.findAll({ include: INCLUDE });
    await adjuntarProximasFechas(productos);
    return res.status(200).json(presentarLista(productos));
  } catch (err) {
    console.error('Error en listar productos:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Listar solo productos activos (para POS) ─────────────────────────────────
const listarActivos = async (req, res) => {
  try {
    const productos = await Producto.findAll({
      where: { activo: true },
      include: INCLUDE,
    });
    await adjuntarProximasFechas(productos);
    return res.status(200).json(presentarLista(productos));
  } catch (err) {
    console.error('Error en listar productos activos:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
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
    return res.status(200).json(presentarProducto(producto));
  } catch (err) {
    console.error('Error en buscarPorCodigo:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Buscar info de producto en APIs externas (autocompletar registro) ────────
const buscarInfoExterna = async (req, res) => {
  try {
    const { codigo } = req.params;
    if (!codigo || !/^\d{6,14}$/.test(codigo)) {
      return res.status(400).json({ mensaje: 'Código de barras inválido' });
    }

    const existente = await Producto.findOne({ where: { codigo_barras: codigo }, include: INCLUDE });
    if (existente) {
      await adjuntarProximasFechas([existente]);
      return res.status(200).json({ ya_existe: true, producto: presentarProducto(existente) });
    }

    const resultado = await buscarEnApisExternas(codigo);

    if (!resultado.encontrado) {
      return res.status(200).json({
        ya_existe: false,
        encontrado: false,
        nombre: null,
        marca: null,
        categoria_id_sugerido: null,
        imagen_url: null,
      });
    }

    let categoria_id_sugerido = null;
    if (resultado.data.categorias_texto) {
      const categorias = await Categoria.findAll();
      const texto = resultado.data.categorias_texto.toLowerCase();
      const match = categorias.find((c) => texto.includes(c.nombre.toLowerCase()));
      if (match) categoria_id_sugerido = match.id;
    }

    return res.status(200).json({
      ya_existe: false,
      encontrado: true,
      nombre: resultado.data.nombre,
      marca: resultado.data.marca,
      categoria_id_sugerido,
      imagen_url: resultado.data.imagen_url,
    });
  } catch (err) {
    console.error('Error en buscarInfoExterna:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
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
    return res.status(200).json(presentarProducto(producto));
  } catch (err) {
    console.error('Error en obtener producto:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Crear un nuevo producto ──────────────────────────────────────────────────
const identidadProducto = (nombre, marca) => ({
  [Op.and]: [nombre, marca].map((valor, i) =>
    where(literal(columnasIdentidadProducto[i]), valor.normalize('NFC').toLowerCase())),
});

const responderErrorCatalogo = (operacion, err, res) => {
  if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
  if (err.name === 'SequelizeForeignKeyConstraintError') {
    return res.status(409).json({ mensaje: 'Cambió la categoría o el proveedor. Actualiza la ficha antes de guardar.' });
  }
  if (err.name === 'SequelizeUniqueConstraintError') {
    const mensaje = err.parent?.constraint === 'productos_identidad_activa'
      ? 'Ya existe un producto activo con ese nombre y marca'
      : 'El código de barras ya está registrado en otro producto';
    return res.status(409).json({ mensaje });
  }
  console.error(operacion, err);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

// Catálogo 07 de SUNAT, operaciones de venta onerosa incluidas en el POS.
function validarAfectacion(codigo) {
  if (!['10', '20', '30'].includes(codigo)) {
    throw { status: 400, mensaje: 'Elige una afectación del IGV válida para el producto' };
  }
}

const crear = async (req, res) => {
  try {
    const { nombre, marca, categoria_id, precio, codigo_barras, stock_minimo, maneja_vencimiento, afectacion_igv = '10' } = req.body;
    validarAfectacion(afectacion_igv);

    if (typeof nombre !== 'string' || !nombre.trim() || nombre.trim().length > 255) {
      return res.status(400).json({ mensaje: 'El nombre del producto es requerido' });
    }
    if (typeof marca !== 'string' || !marca.trim() || marca.trim().length > 255) {
      return res.status(400).json({ mensaje: 'La marca es requerida' });
    }
    const precioNum = leerMonto(precio);
    if (Number.isNaN(precioNum) || precioNum <= 0) {
      return res.status(400).json({ mensaje: `El precio debe ser mayor a 0. ${REGLA_MONTO}` });
    }
    if (stock_minimo !== undefined && stock_minimo !== null && stock_minimo !== '' && !esEnteroNoNegativo(stock_minimo)) {
      return res.status(400).json({ mensaje: 'El stock mínimo debe ser un número entero mayor o igual a 0' });
    }
    const duplicado = await Producto.findOne({ where: identidadProducto(nombre.trim(), marca.trim()) });
    if (duplicado) {
      return res.status(400).json({ mensaje: 'Ya existe un producto con ese nombre y marca' });
    }

    if (codigo_barras != null && (typeof codigo_barras !== 'string' || codigo_barras.length > 255)) {
      return res.status(400).json({ mensaje: 'Código de barras inválido' });
    }
    const codigo = codigo_barras?.trim() || null;
    if (codigo) {
      const existe = await Producto.findOne({ where: { codigo_barras: codigo } });
      if (existe) {
        return res.status(400).json({ mensaje: 'El código de barras ya está registrado en otro producto' });
      }
    }

    if (maneja_vencimiento !== undefined && typeof maneja_vencimiento !== 'boolean') {
      return res.status(400).json({ mensaje: 'Indica si el producto maneja vencimiento' });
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
    // Inventario → Entradas (registrarEntrada), igual que cualquier reposición
    // posterior — así todo movimiento de stock queda en el historial de
    // EntradaMercaderia desde el día uno, sin excepciones "mágicas" en la
    // creación del producto.
    const productoCreado = await Producto.create({
      nombre: nombre.trim(),
      marca: marca.trim(),
      categoria_id,
      precio: precioNum,
      afectacion_igv,
      stock: 0,
      codigo_barras: codigo,
      activo: true,
      stock_minimo: stock_minimo !== undefined && stock_minimo !== null && stock_minimo !== '' ? Number(stock_minimo) : null,
      maneja_vencimiento: maneja_vencimiento ?? true,
    });

    const productoCompleto = await Producto.findByPk(productoCreado.id, { include: INCLUDE });
    await adjuntarProximasFechas([productoCompleto]);
    return res.status(201).json(presentarProducto(productoCompleto));
  } catch (err) {
    return responderErrorCatalogo('Error en crear producto:', err, res);
  }
};

const actualizar = async (req, res) => {
  try {
    const { nombre, marca, categoria_id, proveedor_id, precio, codigo_barras, stock_minimo, maneja_vencimiento, afectacion_igv, version } = req.body;
    if (afectacion_igv !== undefined) {
      validarAfectacion(afectacion_igv);
      if (version == null) {
        throw { status: 409, mensaje: 'Actualiza la ficha antes de cambiar la afectación del IGV' };
      }
    }
    const precioNum = leerMonto(precio);
    if (precio !== undefined && (Number.isNaN(precioNum) || precioNum <= 0)) {
      throw { status: 400, mensaje: `El precio debe ser mayor a 0. ${REGLA_MONTO}` };
    }
    if (stock_minimo != null && stock_minimo !== '' && !esEnteroNoNegativo(stock_minimo)) {
      throw { status: 400, mensaje: 'El stock mínimo debe ser un número entero mayor o igual a 0' };
    }
    if (codigo_barras != null && (typeof codigo_barras !== 'string' || codigo_barras.length > 255)) {
      throw { status: 400, mensaje: 'Código de barras inválido' };
    }
    if (maneja_vencimiento !== undefined && typeof maneja_vencimiento !== 'boolean') {
      throw { status: 400, mensaje: 'Indica si el producto maneja vencimiento' };
    }

    const id = await sequelize.transaction(async (transaction) => {
      const producto = await Producto.findByPk(req.params.id, { transaction, lock: transaction.LOCK.NO_KEY_UPDATE });
      if (!producto) throw { status: 404, mensaje: 'Producto no encontrado' };
      if (version != null && version !== producto.updatedAt.getTime()) {
        throw { status: 409, mensaje: 'El producto cambió mientras lo editabas. Actualiza la ficha antes de guardar.' };
      }

      const nombreFinal = nombre === undefined ? producto.nombre : (typeof nombre === 'string' ? nombre.trim() : '');
      const marcaFinal = marca === undefined ? producto.marca : (typeof marca === 'string' ? marca.trim() : '');
      if (!nombreFinal || !marcaFinal || nombreFinal.length > 255 || marcaFinal.length > 255) {
        throw { status: 400, mensaje: 'Ingresa un nombre y una marca válidos' };
      }
      if (nombreFinal !== producto.nombre || marcaFinal !== producto.marca) {
        const duplicado = await Producto.findOne({
          where: { ...identidadProducto(nombreFinal, marcaFinal), id: { [Op.ne]: producto.id } },
          transaction,
        });
        if (duplicado) throw { status: 409, mensaje: 'Ya existe un producto con ese nombre y marca' };
      }

      const codigo = codigo_barras?.trim() || null;
      if (codigo && codigo !== producto.codigo_barras) {
        const existe = await Producto.findOne({ where: { codigo_barras: codigo, id: { [Op.ne]: producto.id } }, transaction });
        if (existe) throw { status: 409, mensaje: 'El código de barras ya está registrado en otro producto' };
      }
      if (categoria_id && !await Categoria.findByPk(categoria_id, { transaction })) {
        throw { status: 400, mensaje: 'Categoría no encontrada' };
      }
      if (proveedor_id && !(await Proveedor.findByPk(proveedor_id, { transaction }))?.activo) {
        throw { status: 400, mensaje: 'Proveedor no encontrado o inactivo' };
      }
      if (maneja_vencimiento !== undefined && maneja_vencimiento !== producto.maneja_vencimiento) {
        if (producto.stock > 0 || await buscarSolicitudAbierta(producto.id, transaction)) {
          throw { status: 409, mensaje: 'No se puede cambiar el control de vencimiento con stock o solicitudes abiertas' };
        }
        producto.maneja_vencimiento = maneja_vencimiento;
      }

      producto.nombre = nombreFinal;
      producto.marca = marcaFinal;
      if (categoria_id !== undefined) producto.categoria_id = categoria_id || null;
      if (proveedor_id !== undefined) producto.proveedor_id = proveedor_id || null;
      if (precio !== undefined) producto.precio = precioNum;
      if (afectacion_igv !== undefined) producto.afectacion_igv = afectacion_igv;
      if (codigo_barras !== undefined) producto.codigo_barras = codigo;
      if (stock_minimo !== undefined) producto.stock_minimo = stock_minimo == null || stock_minimo === '' ? null : Number(stock_minimo);
      await producto.save({ transaction });
      return producto.id;
    });

    const productoActualizado = await Producto.findByPk(id, { include: INCLUDE });
    await adjuntarProximasFechas([productoActualizado]);
    return res.status(200).json(presentarProducto(productoActualizado));
  } catch (err) {
    return responderErrorCatalogo('Error en actualizar producto:', err, res);
  }
};

const desactivar = async (req, res) => {
  try {
    await sequelize.transaction(async (transaction) => {
      const producto = await Producto.findByPk(req.params.id, { transaction, lock: transaction.LOCK.NO_KEY_UPDATE });
      if (!producto) throw { status: 404, mensaje: 'Producto no encontrado' };
      if (!producto.activo) return;
      if (producto.stock > 0) throw { status: 409, mensaje: 'El producto tiene stock. Regulariza sus lotes antes de desactivarlo.' };
      if (await buscarSolicitudAbierta(producto.id, transaction)) {
        throw { status: 409, mensaje: 'Resuelve las solicitudes pendientes o aprobadas antes de desactivar el producto.' };
      }
      await producto.update({ activo: false }, { transaction });
    });
    return res.status(200).json({ mensaje: 'Producto desactivado' });
  } catch (err) {
    return responderErrorCatalogo('Error en desactivar producto:', err, res);
  }
};

const reactivar = async (req, res) => {
  try {
    const producto = await Producto.findByPk(req.params.id);
    if (!producto) return res.status(404).json({ mensaje: 'Producto no encontrado' });
    await producto.update({ activo: true });
    return res.status(200).json({ mensaje: 'Producto reactivado' });
  } catch (err) {
    return responderErrorCatalogo('Error en reactivar producto:', err, res);
  }
};

// Suma días a una fecha 'YYYY-MM-DD' sin pasar por conversión UTC (construye
// y lee la fecha siempre en hora local del proceso, nunca via toISOString):
// así el resultado no depende de en qué zona horaria corre el servidor.
const sumarDias = (fechaStr, dias) => {
  const [anio, mes, dia] = fechaStr.split('-').map(Number);
  const d = new Date(anio, mes - 1, dia);
  d.setDate(d.getDate() + dias);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

// ─── Productos próximos a vencer ──────────────────────────────────────────────
const listarProximosVencer = async (req, res) => {
  try {
    const dias = parseInt(req.query.dias, 10) || 30;
    // Comparación fecha-contra-fecha (strings 'YYYY-MM-DD', hora Perú), no
    // fecha-contra-instante: usar `new Date()` del proceso aquí dependía de
    // la zona horaria del servidor, igual que el bug ya corregido en
    // inventario.controller.js → validarFechaVencimiento.
    const hoy = hoyPeru();
    const fechaLimite = sumarDias(hoy, dias);

    const entradas = await EntradaMercaderia.findAll({
      where: {
        fecha_vencimiento: { [Op.ne]: null },
        cantidad_restante: { [Op.gt]: 0 },
      },
      include: [
        { association: 'producto', attributes: ['id', 'nombre', 'marca'] },
      ],
    });

    const mapa = {};

    for (const e of entradas) {
      const fv = e.fecha_vencimiento; // DATEONLY: ya viene como 'YYYY-MM-DD'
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
    console.error('Error en listarProximosVencer:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = { listar, listarActivos, buscarPorCodigo, buscarInfoExterna, obtener, crear, actualizar, desactivar, reactivar, listarProximosVencer };
