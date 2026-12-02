const { Op } = require('sequelize');
const { isValidPhoneNumber } = require('libphonenumber-js');
const { Proveedor, Usuario } = require('../models');
const { presentarProveedor } = require('../presenters/proveedor.presenter');
const { validarRucPeru, escaparLike } = require('../utils/ruc');
const { consultarRucDetallado } = require('../services/consulta.service');
const { registrarAuditoria } = require('../services/auditoria.service');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const INCLUDE_PROVEEDOR = [
  { model: Usuario, as: 'autorizadorManual', attributes: ['id', 'nombre', 'rol'] },
];

const formatearProveedor = (proveedor) => ({
  ...presentarProveedor(proveedor),
  alta_manual: Boolean(proveedor.alta_manual),
  verificacion_sunat_estado: proveedor.verificacion_sunat_estado || 'verificado',
  motivo_alta_manual: proveedor.motivo_alta_manual || null,
  autorizado_manual_por: proveedor.autorizado_manual_por ?? null,
  autorizado_manual_en: proveedor.autorizado_manual_en || null,
  autorizadorManual: proveedor.autorizadorManual
    ? {
        id: proveedor.autorizadorManual.id,
        nombre: proveedor.autorizadorManual.nombre,
        rol: proveedor.autorizadorManual.rol,
      }
    : null,
});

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

/**
 * Ejecuta la verificación server-side contra SUNAT (DEC-PRV-20):
 * - encontrado + ACTIVO + HABIDO → alta verificada normal
 * - encontrado + estado/condición desfavorable o vacío → 400 (nunca bypass manual)
 * - no_encontrado → 400 (nunca bypass manual)
 * - no_disponible:
 *     - sin alta_manual=true → 503 SUNAT_NO_DISPONIBLE
 *     - con alta_manual=true → exige motivo (5..255 chars), guarda pendiente_verificacion
 */
async function verificarRucConSunat(rucValidado, { altaManual, motivoAltaManual, usuarioId, mockMode }) {
  const consulta = await consultarRucDetallado(rucValidado, { mockMode });

  if (consulta.resultado === 'encontrado') {
    const estadoRaw = consulta.datos?.estado;
    const condicionRaw = consulta.datos?.condicion;
    const estado = typeof estadoRaw === 'string' ? estadoRaw.trim().toUpperCase() : '';
    const condicion = typeof condicionRaw === 'string' ? condicionRaw.trim().toUpperCase() : '';

    if (estado !== 'ACTIVO') {
      throw {
        status: 400,
        mensaje: estadoRaw
          ? `RUC no habilitado en SUNAT (estado: ${estadoRaw})`
          : 'SUNAT no confirmó el estado ACTIVO del RUC; no se puede registrar el proveedor',
      };
    }

    if (condicion !== 'HABIDO') {
      throw {
        status: 400,
        mensaje: condicionRaw
          ? `RUC con domicilio no habilitado en SUNAT (condición: ${condicionRaw})`
          : 'SUNAT no confirmó la condición HABIDO del RUC; no se puede registrar el proveedor',
      };
    }

    return {
      alta_manual: false,
      verificacion_sunat_estado: 'verificado',
      motivo_alta_manual: null,
      autorizado_manual_por: null,
      autorizado_manual_en: null,
    };
  }

  if (consulta.resultado === 'no_encontrado') {
    throw {
      status: 400,
      mensaje: 'RUC no encontrado en SUNAT',
    };
  }

  // Servicio SUNAT no disponible (timeout, red, 5xx/429/401/403 o sin configuración)
  if (altaManual !== true) {
    throw {
      status: 503,
      codigo: 'SUNAT_NO_DISPONIBLE',
      mensaje: 'Servicio de verificación SUNAT no disponible temporalmente. Puede registrar un alta manual excepcional indicando motivo.',
    };
  }

  const motivoLimpio = typeof motivoAltaManual === 'string' ? motivoAltaManual.trim() : '';
  if (motivoLimpio.length < 5 || motivoLimpio.length > 255) {
    throw {
      status: 400,
      mensaje: 'Para el alta manual excepcional debe indicar un motivo de entre 5 y 255 caracteres',
    };
  }

  return {
    alta_manual: true,
    verificacion_sunat_estado: 'pendiente_verificacion',
    motivo_alta_manual: motivoLimpio,
    autorizado_manual_por: usuarioId ?? null,
    autorizado_manual_en: new Date(),
  };
}

function responderErrorProveedor(res, err, contexto) {
  if (err?.status && err?.mensaje) {
    const payload = { mensaje: err.mensaje };
    if (err.codigo) payload.codigo = err.codigo;
    return res.status(err.status).json(payload);
  }
  if (err?.name === 'SequelizeUniqueConstraintError') {
    const campos = Object.keys(err.fields || {});
    const esRuc = campos.includes('ruc') || err.errors?.some((e) => e.path === 'ruc');
    return res.status(409).json({
      mensaje: esRuc ? 'El RUC ya está registrado' : 'Ya existe un proveedor con esos datos',
    });
  }
  if (err?.name === 'SequelizeValidationError') {
    return res.status(400).json({
      mensaje: err.errors?.[0]?.message || 'Datos de proveedor inválidos',
    });
  }
  console.error(`Error en ${contexto}:`, err);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
}

const listar = async (req, res) => {
  try {
    const { soloActivos, buscar } = req.query;
    const where = {};
    if (soloActivos === 'true') {
      where.activo = true;
    }
    if (typeof buscar === 'string' && buscar.trim()) {
      const patron = `%${escaparLike(buscar.trim())}%`;
      where[Op.or] = [
        { nombre: { [Op.iLike]: patron } },
        { ruc: { [Op.iLike]: patron } },
      ];
    }

    const proveedores = await Proveedor.findAll({
      where,
      include: INCLUDE_PROVEEDOR,
      order: [['nombre', 'ASC']],
    });
    return res.status(200).json(proveedores.map(formatearProveedor));
  } catch (err) {
    return responderErrorProveedor(res, err, 'listar proveedores');
  }
};

const obtener = async (req, res) => {
  try {
    const proveedor = await Proveedor.findByPk(req.params.id, {
      include: INCLUDE_PROVEEDOR,
    });
    if (!proveedor) {
      return res.status(404).json({ mensaje: 'Proveedor no encontrado' });
    }
    return res.status(200).json(formatearProveedor(proveedor));
  } catch (err) {
    return responderErrorProveedor(res, err, 'obtener proveedor');
  }
};

const crear = async (req, res) => {
  try {
    const { ruc, contacto, alta_manual, motivo_alta_manual } = req.body;
    const nombre = typeof req.body.nombre === 'string' ? req.body.nombre.trim() : '';

    if (!nombre) {
      return res.status(400).json({ mensaje: 'El nombre no puede estar vacío' });
    }

    const validacionRuc = validarRucPeru(ruc);
    if (!validacionRuc.ok) {
      return res.status(400).json({ mensaje: validacionRuc.error });
    }

    if (contactoInvalido(contacto)) {
      return res.status(400).json({ mensaje: 'El contacto debe ser un teléfono o correo electrónico válido' });
    }

    const porRuc = await Proveedor.findOne({ where: { ruc: validacionRuc.ruc } });
    if (porRuc) {
      return res.status(400).json({ mensaje: 'El RUC ya está registrado' });
    }

    const porNombre = await Proveedor.findOne({
      where: { nombre: { [Op.iLike]: escaparLike(nombre) } },
    });
    if (porNombre) {
      return res.status(400).json({ mensaje: 'Ya existe un proveedor con ese nombre' });
    }

    const mockMode = process.env.NODE_ENV === 'test' ? req.get('x-test-sunat-mode') : undefined;
    const auditoria = await verificarRucConSunat(validacionRuc.ruc, {
      altaManual: alta_manual === true,
      motivoAltaManual: motivo_alta_manual,
      usuarioId: req.usuario?.id,
      mockMode,
    });

    const contactoLimpio = contacto == null ? null : String(contacto).trim() || null;
    const nuevo = await Proveedor.create({
      nombre,
      ruc: validacionRuc.ruc,
      contacto: contactoLimpio,
      activo: true,
      ...auditoria,
    });

    const completo = await Proveedor.findByPk(nuevo.id, { include: INCLUDE_PROVEEDOR });

    if (auditoria.alta_manual === true) {
      await registrarAuditoria({
        accion: 'proveedor_alta_manual',
        entidad: 'Proveedor',
        registro_id: String(nuevo.id),
        resultado: 'exito',
        req,
        ip: null,
        detalle: 'estado=pendiente_verificacion',
      });
    }

    return res.status(201).json(formatearProveedor(completo || nuevo));
  } catch (err) {
    return responderErrorProveedor(res, err, 'crear proveedor');
  }
};

const actualizar = async (req, res) => {
  try {
    const proveedor = await Proveedor.findByPk(req.params.id);
    if (!proveedor) {
      return res.status(404).json({ mensaje: 'Proveedor no encontrado' });
    }

    const { nombre, ruc, contacto, alta_manual, motivo_alta_manual, revalidar_sunat } = req.body;

    if (contactoInvalido(contacto)) {
      return res.status(400).json({ mensaje: 'El contacto debe ser un teléfono o correo electrónico válido' });
    }

    const rucRecibido = ruc !== undefined ? (typeof ruc === 'string' ? ruc.trim() : ruc) : undefined;
    const rucCambia = rucRecibido !== undefined && rucRecibido !== proveedor.ruc;

    if (rucCambia) {
      const validacionRuc = validarRucPeru(rucRecibido);
      if (!validacionRuc.ok) {
        return res.status(400).json({ mensaje: validacionRuc.error });
      }
      const existe = await Proveedor.findOne({
        where: { ruc: validacionRuc.ruc, id: { [Op.ne]: proveedor.id } },
      });
      if (existe) {
        return res.status(400).json({ mensaje: 'El RUC ya está registrado' });
      }

      const mockMode = process.env.NODE_ENV === 'test' ? req.get('x-test-sunat-mode') : undefined;
      const auditoria = await verificarRucConSunat(validacionRuc.ruc, {
        altaManual: alta_manual === true,
        motivoAltaManual: motivo_alta_manual,
        usuarioId: req.usuario?.id,
        mockMode,
      });

      proveedor.ruc = validacionRuc.ruc;
      Object.assign(proveedor, auditoria);
    } else if (revalidar_sunat === true) {
      const mockMode = process.env.NODE_ENV === 'test' ? req.get('x-test-sunat-mode') : undefined;
      const auditoria = await verificarRucConSunat(proveedor.ruc, {
        altaManual: alta_manual === true,
        motivoAltaManual: motivo_alta_manual,
        usuarioId: req.usuario?.id,
        mockMode,
      });
      Object.assign(proveedor, auditoria);
    }

    if (nombre !== undefined) {
      if (typeof nombre !== 'string') {
        return res.status(400).json({ mensaje: 'El nombre no puede estar vacío' });
      }
      const nombreLimpio = nombre.trim();
      if (!nombreLimpio) {
        return res.status(400).json({ mensaje: 'El nombre no puede estar vacío' });
      }
      if (nombreLimpio.toLowerCase() !== proveedor.nombre.toLowerCase()) {
        const porNombre = await Proveedor.findOne({
          where: {
            nombre: { [Op.iLike]: escaparLike(nombreLimpio) },
            id: { [Op.ne]: proveedor.id },
          },
        });
        if (porNombre) {
          return res.status(400).json({ mensaje: 'Ya existe un proveedor con ese nombre' });
        }
      }
      proveedor.nombre = nombreLimpio;
    }

    if (contacto !== undefined) {
      proveedor.contacto = contacto == null ? null : String(contacto).trim() || null;
    }

    await proveedor.save();
    const actualizado = await Proveedor.findByPk(proveedor.id, { include: INCLUDE_PROVEEDOR });
    return res.status(200).json(formatearProveedor(actualizado || proveedor));
  } catch (err) {
    return responderErrorProveedor(res, err, 'actualizar proveedor');
  }
};

const desactivar = async (req, res) => {
  try {
    const proveedor = await Proveedor.findByPk(req.params.id);
    if (!proveedor) {
      return res.status(404).json({ mensaje: 'Proveedor no encontrado' });
    }
    proveedor.activo = false;
    await proveedor.save();
    return res.status(200).json({ mensaje: 'Proveedor desactivado' });
  } catch (err) {
    return responderErrorProveedor(res, err, 'desactivar proveedor');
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
    return responderErrorProveedor(res, err, 'reactivar proveedor');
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
