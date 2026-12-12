const { Op, literal, where } = require('sequelize');
const { sequelize, Categoria, Producto } = require('../models');
const { presentarCategoria, presentarLista } = require('../presenters/categoria.presenter');

// ─── Listar todas las categorías ──────────────────────────────────────────────
const listar = async (req, res) => {
  try {
    const categorias = await Categoria.findAll();
    return res.status(200).json(presentarLista(categorias));
  } catch (err) {
    console.error('Error en listar categorías:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// La clave existe aunque la categoría aún no exista. El bloqueo dura solo
// hasta terminar la transacción de alta o cambio de nombre.
async function guardar(req, res, editar) {
  try {
    const nombre = typeof req.body.nombre === 'string' ? req.body.nombre.trim().normalize('NFC') : '';
    if (!nombre || nombre.length > 255) {
      return res.status(400).json({ mensaje: 'Ingresa un nombre de categoría de hasta 255 caracteres' });
    }
    const guardada = await sequelize.transaction(async transaction => {
      const clave = nombre.toLowerCase();
      await sequelize.query('SELECT pg_advisory_xact_lock(7103, hashtext(:clave))', {
        replacements: { clave }, transaction,
      });
      const categoria = editar
        ? await Categoria.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE })
        : null;
      if (editar && !categoria) throw { status: 404, mensaje: 'Categoría no encontrada' };
      const existe = await Categoria.findOne({
        where: {
          [Op.and]: [where(literal('lower(normalize(btrim("nombre")) COLLATE "und-x-icu")'), clave)],
          ...(editar ? { id: { [Op.ne]: categoria.id } } : {}),
        },
        transaction,
      });
      if (existe) throw { status: 400, mensaje: 'Ya existe una categoría con ese nombre' };
      return editar
        ? categoria.update({ nombre }, { transaction })
        : Categoria.create({ nombre }, { transaction });
    });
    return res.status(editar ? 200 : 201).json(presentarCategoria(guardada));
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error al guardar categoría:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
}

const crear = (req, res) => guardar(req, res, false);
const actualizar = (req, res) => guardar(req, res, true);

const eliminar = async (req, res) => {
  try {
    await sequelize.transaction(async transaction => {
      const categoria = await Categoria.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!categoria) throw { status: 404, mensaje: 'Categoría no encontrada' };
      const asociado = await Producto.findOne({ attributes: ['id'], where: { categoria_id: categoria.id }, transaction });
      if (asociado) throw { status: 400, mensaje: 'No se puede eliminar, tiene productos asociados' };
      await categoria.destroy({ transaction });
    });
    return res.status(200).json({ mensaje: 'Categoría eliminada' });
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error en eliminar categoría:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = { listar, crear, actualizar, eliminar };
