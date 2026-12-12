const { Op } = require('sequelize');
const { isValidPhoneNumber } = require('libphonenumber-js');
const { sequelize, Proveedor, SolicitudReposicion } = require('../models');
const { presentarProveedor, presentarLista } = require('../presenters/proveedor.presenter');
const { rucValido } = require('../utils/documentos');
const { consultarRucSunat } = require('../services/consulta.service');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Valida que el contacto, si se envía, sea un correo válido o un celular en
// formato internacional E.164 (+<código país><número>) real para ese país
// (mismas reglas de numeración que usan WhatsApp/Google, vía libphonenumber-js).
function contactoInvalido(contacto) {
  if (contacto == null) return false;
  const v = String(contacto).trim();
  if (!v) return false;
  if (v.includes('@')) return !EMAIL_REGEX.test(v);
  if (!v.startsWith('+')) return true;
  return !isValidPhoneNumber(v);
}

// La verificación en la interfaz solo mejora la experiencia: el cliente puede
// alterarse o llamarse directamente a la API. La identidad legal se consulta
// otra vez aquí y se toma del resultado del servicio, nunca del body recibido.
async function obtenerIdentidadProveedor(ruc) {
  if (!rucValido(ruc) || !ruc.startsWith('20')) {
    throw { status: 400, mensaje: 'El proveedor debe tener un RUC de empresa válido de 11 dígitos.' };
  }

  const identidad = await consultarRucSunat(ruc);
  const rucConsultado = String(identidad.ruc || '').replace(/\D/g, '');
  if (rucConsultado !== ruc || !identidad.razon_social?.trim()) {
    throw { status: 502, mensaje: 'La consulta no devolvió una identidad de empresa verificable. Intenta nuevamente.' };
  }

  const estado = String(identidad.estado || '').trim().toUpperCase();
  if (estado !== 'ACTIVO') {
    throw { status: 422, mensaje: `El RUC debe figurar ACTIVO en la consulta (estado recibido: ${estado || 'sin dato'}).` };
  }
  const condicion = String(identidad.condicion || '').trim().toUpperCase();
  if (condicion !== 'HABIDO') {
    throw { status: 422, mensaje: `El RUC debe figurar HABIDO en la consulta (condición recibida: ${condicion || 'sin dato'}).` };
  }

  return {
    ruc,
    nombre: identidad.razon_social.trim().replace(/\s+/g, ' '),
  };
}

function responderErrorProveedor(err, res, operacion) {
  if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
  if (err.name === 'SequelizeUniqueConstraintError') {
    return res.status(409).json({ mensaje: 'Ya existe un proveedor con ese RUC o razón social.' });
  }
  console.error(operacion, err);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
}

const listar = async (req, res) => {
  try {
    const { soloActivos } = req.query;
    const where = soloActivos === 'true' ? { activo: true } : {};
    const proveedores = await Proveedor.findAll({ where, order: [['nombre', 'ASC']] });
    return res.status(200).json(presentarLista(proveedores));
  } catch (err) {
    console.error('Error en listar proveedores:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const obtener = async (req, res) => {
  try {
    const proveedor = await Proveedor.findByPk(req.params.id);
    if (!proveedor) {
      return res.status(404).json({ mensaje: 'Proveedor no encontrado' });
    }
    return res.status(200).json(presentarProveedor(proveedor));
  } catch (err) {
    console.error('Error en obtener proveedor:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const crear = async (req, res) => {
  try {
    const { ruc, contacto } = req.body;
    if (typeof ruc !== 'string' || !/^\d{11}$/.test(ruc)) {
      return res.status(400).json({ mensaje: 'El RUC debe tener 11 dígitos' });
    }

    if (contactoInvalido(contacto)) {
      return res.status(400).json({ mensaje: 'El contacto debe ser un teléfono o correo electrónico válido' });
    }

    const porRuc = await Proveedor.findOne({ where: { ruc } });
    if (porRuc) {
      return res.status(400).json({ mensaje: 'El RUC ya está registrado' });
    }

    const identidad = await obtenerIdentidadProveedor(ruc);

    // iLike: comparación insensible a mayúsculas/minúsculas (antes "Bimbo" y
    // "bimbo" quedaban como proveedores distintos, ya que el chequeo sí
    // recortaba espacios pero comparaba el texto tal cual).
    const porNombre = await Proveedor.findOne({ where: { nombre: { [Op.iLike]: identidad.nombre } } });
    if (porNombre) {
      return res.status(409).json({ mensaje: 'Ya existe un proveedor con esa razón social oficial.' });
    }

    const nuevo = await Proveedor.create({ ...identidad, contacto, activo: true });
    return res.status(201).json(presentarProveedor(nuevo));
  } catch (err) {
    return responderErrorProveedor(err, res, 'Error en crear proveedor:');
  }
};

const actualizar = async (req, res) => {
  try {
    const proveedor = await Proveedor.findByPk(req.params.id);
    if (!proveedor) {
      return res.status(404).json({ mensaje: 'Proveedor no encontrado' });
    }

    const { nombre, ruc, contacto } = req.body;

    // RUC y razón social representan la identidad legal consultada. No se
    // cambian sobre el mismo ID porque solicitudes, productos y lotes pueden
    // referenciarlo; un proveedor distinto debe registrarse con otro ID.
    if (ruc !== undefined && ruc !== proveedor.ruc) {
      return res.status(409).json({ mensaje: 'El RUC oficial es inmutable. Registra un proveedor nuevo para reemplazarlo.' });
    }
    if (nombre !== undefined && nombre !== proveedor.nombre) {
      return res.status(409).json({ mensaje: 'La razón social oficial es inmutable. Registra un proveedor nuevo si la identidad es incorrecta.' });
    }

    if (contactoInvalido(contacto)) {
      return res.status(400).json({ mensaje: 'El contacto debe ser un teléfono o correo electrónico válido' });
    }
    if (contacto !== undefined) proveedor.contacto = contacto;

    await proveedor.save();
    return res.status(200).json(presentarProveedor(proveedor));
  } catch (err) {
    return responderErrorProveedor(err, res, 'Error en actualizar proveedor:');
  }
};

const desactivar = async (req, res) => {
  try {
    await sequelize.transaction(async (transaction) => {
      const proveedor = await Proveedor.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!proveedor) throw { status: 404, mensaje: 'Proveedor no encontrado' };
      if (!proveedor.activo) return;
      const abierta = await SolicitudReposicion.findOne({
        attributes: ['id'],
        where: { proveedor_id: proveedor.id, estado: ['Pendiente', 'Aprobada'] },
        transaction,
      });
      if (abierta) throw { status: 409, mensaje: 'Resuelve las solicitudes abiertas de este proveedor antes de desactivarlo' };
      await proveedor.update({ activo: false }, { transaction });
    });
    return res.status(200).json({ mensaje: 'Proveedor desactivado correctamente' });
  } catch (err) {
    if (err.status && err.mensaje) return res.status(err.status).json({ mensaje: err.mensaje });
    console.error('Error en desactivar proveedor:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const reactivar = async (req, res) => {
  try {
    const proveedor = await Proveedor.findByPk(req.params.id);
    if (!proveedor) {
      return res.status(404).json({ mensaje: 'Proveedor no encontrado' });
    }
    proveedor.activo = true;
    await proveedor.save();
    return res.status(200).json({ mensaje: 'Proveedor reactivado' });
  } catch (err) {
    console.error('Error en reactivar proveedor:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = {
  listar,
  obtener,
  crear,
  actualizar,
  desactivar,
  reactivar,
};
