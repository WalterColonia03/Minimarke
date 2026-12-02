const { Op } = require('sequelize');
const { Categoria, Producto } = require('../models');
const { presentarCategoria, presentarLista } = require('../presenters/categoria.presenter');
const { escaparLike } = require('../utils/ruc');

const responderErrorCategoria = (res, err, contexto, mensajeDuplicado = 'La categoría ya existe') => {
  if (err?.name === 'SequelizeUniqueConstraintError') {
    return res.status(409).json({ mensaje: mensajeDuplicado });
  }
  if (err?.name === 'SequelizeValidationError') {
    return res.status(400).json({ mensaje: err.errors?.[0]?.message || 'Datos de categoría inválidos' });
  }
  console.error(`Error en ${contexto}:`, err);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

// ─── Listar todas las categorías ──────────────────────────────────────────────
const listar = async (req, res) => {
  try {
    const where = {};
    if (typeof req.query?.buscar === 'string' && req.query.buscar.trim()) {
      where.nombre = { [Op.iLike]: `%${escaparLike(req.query.buscar.trim())}%` };
    }
    const categorias = await Categoria.findAll({ where });
    return res.status(200).json(presentarLista(categorias));
  } catch (err) {
    return responderErrorCategoria(res, err, 'listar categorías');
  }
};

// ─── Crear una nueva categoría ────────────────────────────────────────────────
const crear = async (req, res) => {
  try {
    const nombre = typeof req.body.nombre === 'string' ? req.body.nombre.trim() : '';
    if (!nombre) {
      return res.status(400).json({ mensaje: 'El nombre no puede estar vacío' });
    }

    const existe = await Categoria.findOne({
      where: { nombre: { [Op.iLike]: escaparLike(nombre) } },
    });
    if (existe) {
      return res.status(400).json({ mensaje: 'La categoría ya existe' });
    }

    const nueva = await Categoria.create({ nombre });
    return res.status(201).json(presentarCategoria(nueva));
  } catch (err) {
    return responderErrorCategoria(res, err, 'crear categoría', 'La categoría ya existe');
  }
};

// ─── Actualizar una categoría ─────────────────────────────────────────────────
const actualizar = async (req, res) => {
  try {
    const categoria = await Categoria.findByPk(req.params.id);
    if (!categoria) {
      return res.status(404).json({ mensaje: 'Categoría no encontrada' });
    }

    if (req.body.nombre !== undefined) {
      const nombre = typeof req.body.nombre === 'string' ? req.body.nombre.trim() : '';
      if (!nombre) {
        return res.status(400).json({ mensaje: 'El nombre no puede estar vacío' });
      }

      const existe = await Categoria.findOne({
        where: { nombre: { [Op.iLike]: escaparLike(nombre) }, id: { [Op.ne]: categoria.id } },
      });
      if (existe) {
        return res.status(400).json({ mensaje: 'Ya existe una categoría con ese nombre' });
      }

      await categoria.update({ nombre });
    }

    return res.status(200).json(presentarCategoria(categoria));
  } catch (err) {
    return responderErrorCategoria(res, err, 'actualizar categoría', 'Ya existe una categoría con ese nombre');
  }
};

// ─── Eliminar una categoría ───────────────────────────────────────────────────
const eliminar = async (req, res) => {
  try {
    const categoria = await Categoria.findByPk(req.params.id);
    if (!categoria) {
      return res.status(404).json({ mensaje: 'Categoría no encontrada' });
    }

    // Verificar que no tenga productos asociados
    const productoCount = await Producto.count({
      where: { categoria_id: req.params.id },
    });

    if (productoCount > 0) {
      return res.status(400).json({ mensaje: 'No se puede eliminar, tiene productos asociados' });
    }

    await categoria.destroy();
    return res.status(200).json({ mensaje: 'Categoría eliminada' });
  } catch (err) {
    return responderErrorCategoria(res, err, 'eliminar categoría');
  }
};

module.exports = { listar, crear, actualizar, eliminar };
