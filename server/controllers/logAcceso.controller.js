const { Op } = require('sequelize');
const { LogAcceso } = require('../models');
const { presentarLista } = require('../presenters/logAcceso.presenter');
const { construirFiltroFechaPeru } = require('../utils/fechas');

const TIPOS_VALIDOS = ['Login', 'Logout', 'Otro'];
const MAX_INT_PG = 2147483647;

const parsearEntero = (valor, { porDefecto = null, min, max, mensajeError }) => {
  if (valor === undefined || valor === null || valor === '') {
    return { ok: true, valor: porDefecto };
  }
  if (typeof valor === 'boolean' || Array.isArray(valor) || typeof valor === 'object') {
    return { ok: false, error: mensajeError };
  }
  const texto = typeof valor === 'number' ? String(valor) : String(valor).trim();
  if (!/^-?\d+$/.test(texto)) {
    return { ok: false, error: mensajeError };
  }
  const num = Number(texto);
  if (!Number.isSafeInteger(num) || num < min || num > max) {
    return { ok: false, error: mensajeError };
  }
  return { ok: true, valor: num };
};

const listar = async (req, res) => {
  try {
    const { fecha_inicio, fecha_hasta, usuario_id, tipo, nombre, pagina, limite } = req.query;
    const where = {};

    const filtroFecha = construirFiltroFechaPeru(fecha_inicio, fecha_hasta, Op);
    if (!filtroFecha.ok) {
      return res.status(400).json({ mensaje: filtroFecha.error });
    }
    if (filtroFecha.where) {
      where.fecha_hora = filtroFecha.where;
    }

    const usuarioParsed = parsearEntero(usuario_id, {
      porDefecto: null,
      min: 1,
      max: MAX_INT_PG,
      mensajeError: 'El parámetro "usuario_id" debe ser un número entero positivo',
    });
    if (!usuarioParsed.ok) {
      return res.status(400).json({ mensaje: usuarioParsed.error });
    }
    if (usuarioParsed.valor !== null) {
      where.usuario_id = usuarioParsed.valor;
    }

    if (tipo) {
      if (!TIPOS_VALIDOS.includes(tipo)) {
        return res.status(400).json({ mensaje: `El tipo debe ser uno de: ${TIPOS_VALIDOS.join(', ')}` });
      }
      where.tipo = tipo;
    }

    if (nombre) {
      where.nombre_usuario = { [Op.iLike]: `%${nombre}%` };
    }

    const paginaParsed = parsearEntero(pagina, {
      porDefecto: 1,
      min: 1,
      max: MAX_INT_PG,
      mensajeError: 'El parámetro "pagina" debe ser un número entero mayor o igual a 1',
    });
    if (!paginaParsed.ok) {
      return res.status(400).json({ mensaje: paginaParsed.error });
    }

    const limiteParsed = parsearEntero(limite, {
      porDefecto: 25,
      min: 1,
      max: 100,
      mensajeError: 'El parámetro "limite" debe ser un número entero entre 1 y 100',
    });
    if (!limiteParsed.ok) {
      return res.status(400).json({ mensaje: limiteParsed.error });
    }

    const page = paginaParsed.valor;
    const limit = limiteParsed.valor;
    const offset = (page - 1) * limit;

    const { count, rows } = await LogAcceso.findAndCountAll({
      where,
      order: [['fecha_hora', 'DESC'], ['id', 'DESC']],
      limit,
      offset,
    });

    return res.status(200).json({
      data: presentarLista(rows),
      pagination: {
        total: count,
        pagina: page,
        limite: limit,
        totalPaginas: Math.ceil(count / limit),
      },
    });
  } catch (err) {
    console.error('Error en listar logs de acceso:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = { listar };
