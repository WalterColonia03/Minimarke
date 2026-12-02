const { Op } = require('sequelize');
const { sequelize, Cliente, Venta } = require('../models');
const { validarRucPeru, escaparLike } = require('../utils/ruc');
const { parsearEnteroEstricto } = require('../utils/validacion');
const { registrarAuditoria } = require('../services/auditoria.service');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TIPOS_DOCUMENTO_VALIDOS = ['DNI', 'RUC', 'CE', 'Pasaporte'];

// Ley N.° 29733 (Protección de Datos Personales):
// Solo Administrador y SuperAdmin pueden ver o buscar el correo electrónico de clientes.
// Para Gerente se omite completamente del JSON serializado y de las consultas de búsqueda.
const puedeVerEmailCliente = (rol) => rol === 'Administrador' || rol === 'SuperAdmin';

const inferirTipoDocumento = (documento) => {
  if (typeof documento !== 'string') return 'DNI';
  const limpio = documento.trim().toUpperCase();
  if (/^\d{8}$/.test(limpio)) return 'DNI';
  if (/^(10|20)\d{9}$/.test(limpio)) return 'RUC';
  if (limpio.length > 0) return 'CE';
  return 'DNI';
};

const validarDocumentoCliente = (rawDoc, tipoDocumento = null) => {
  if (typeof rawDoc !== 'string' || !rawDoc.trim()) {
    return { ok: false, documento: null, tipo_documento: null, error: 'Número de documento inválido' };
  }

  const doc = rawDoc.trim().toUpperCase();

  if (tipoDocumento !== null && tipoDocumento !== undefined && tipoDocumento !== '') {
    if (typeof tipoDocumento !== 'string' || !TIPOS_DOCUMENTO_VALIDOS.includes(tipoDocumento)) {
      return {
        ok: false,
        documento: null,
        tipo_documento: null,
        error: `Tipo de documento inválido. Valores permitidos: ${TIPOS_DOCUMENTO_VALIDOS.join(', ')}`,
      };
    }

    if (tipoDocumento === 'DNI') {
      if (!/^\d{8}$/.test(doc)) {
        return { ok: false, documento: null, tipo_documento: null, error: 'El DNI debe tener 8 dígitos numéricos' };
      }
      return { ok: true, documento: doc, tipo_documento: 'DNI', error: null };
    }

    if (tipoDocumento === 'RUC') {
      const resRuc = validarRucPeru(doc);
      if (!resRuc.ok) {
        return { ok: false, documento: null, tipo_documento: null, error: resRuc.error };
      }
      return { ok: true, documento: resRuc.ruc, tipo_documento: 'RUC', error: null };
    }

    if (!/^[A-Z0-9-]{6,15}$/.test(doc)) {
      return {
        ok: false,
        documento: null,
        tipo_documento: null,
        error: `El ${tipoDocumento} debe tener entre 6 y 15 caracteres alfanuméricos`,
      };
    }
    return { ok: true, documento: doc, tipo_documento: tipoDocumento, error: null };
  }

  if (/^\d{8}$/.test(doc)) {
    return { ok: true, documento: doc, tipo_documento: 'DNI', error: null };
  }
  if (/^\d{11}$/.test(doc)) {
    const resRuc = validarRucPeru(doc);
    if (!resRuc.ok) {
      return { ok: false, documento: null, tipo_documento: null, error: resRuc.error };
    }
    return { ok: true, documento: resRuc.ruc, tipo_documento: 'RUC', error: null };
  }
  if (/^[A-Z0-9-]{6,15}$/.test(doc)) {
    return { ok: true, documento: doc, tipo_documento: 'CE', error: null };
  }

  return {
    ok: false,
    documento: null,
    tipo_documento: null,
    error: 'Documento inválido. Ingrese un DNI (8 dígitos), RUC (11 dígitos), CE o Pasaporte (6 a 15 caracteres)',
  };
};

const serializarCliente = (cliente, { rol } = {}) => {
  const plano = typeof cliente?.get === 'function' ? cliente.get({ plain: true }) : cliente;
  const salida = {
    id: plano.id,
    nombre: plano.nombre,
    dni: plano.dni ?? null,
    tipo_documento: plano.tipo_documento || inferirTipoDocumento(plano.dni),
    apellidos: plano.apellidos ?? null,
    nombres: plano.nombres ?? null,
    total_compras: Number(plano.total_compras ?? 0),
  };

  if (puedeVerEmailCliente(rol)) {
    salida.email = plano.email ?? null;
  }

  return salida;
};

const construirWhereBusquedaClientes = (rawTermino, { rol } = {}) => {
  if (typeof rawTermino !== 'string' || !rawTermino.trim()) {
    return {};
  }

  const patron = `%${escaparLike(rawTermino.trim())}%`;
  const condiciones = [
    { nombre: { [Op.iLike]: patron } },
    { dni: { [Op.iLike]: patron } },
    { apellidos: { [Op.iLike]: patron } },
    { nombres: { [Op.iLike]: patron } },
  ];

  if (puedeVerEmailCliente(rol)) {
    condiciones.push({ email: { [Op.iLike]: patron } });
  }

  return { [Op.or]: condiciones };
};

// Solo lectura: consulta si ya existe un cliente con ese documento (DNI, RUC, CE o Pasaporte),
// sin crearlo. El cliente se persiste recién al concretar la venta (venta.controller.js).
const buscarPorDni = async (req, res) => {
  try {
    const validacion = validarDocumentoCliente(req.params.dni, req.query?.tipo_documento);
    if (!validacion.ok) {
      return res.status(400).json({ mensaje: validacion.error });
    }

    const cliente = await Cliente.findOne({
      where: { dni: validacion.documento },
      attributes: ['id', 'nombre', 'dni', 'tipo_documento', 'apellidos', 'nombres'],
    });

    await registrarAuditoria({
      accion: 'datos_personales_consulta',
      entidad: 'Cliente',
      registro_id: cliente ? String(cliente.id) : null,
      resultado: 'exito',
      req,
      detalle: `registros=${cliente ? 1 : 0}`,
    });

    if (!cliente) {
      return res.status(200).json({ existe: false });
    }

    return res.status(200).json({
      existe: true,
      id: cliente.id,
      nombre: cliente.nombre,
      dni: cliente.dni,
      tipo_documento: cliente.tipo_documento || inferirTipoDocumento(cliente.dni),
      apellidos: cliente.apellidos ?? null,
      nombres: cliente.nombres ?? null,
    });
  } catch (err) {
    console.error('Error en buscarPorDni cliente:', err?.name || 'Error');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const listar = async (req, res) => {
  try {
    const rol = req.usuario?.rol;
    const puedeVerEmail = puedeVerEmailCliente(rol);

    const attributes = ['id', 'nombre', 'dni', 'tipo_documento', 'apellidos', 'nombres'];
    if (puedeVerEmail) {
      attributes.push('email');
    }
    attributes.push([
      sequelize.literal(
        `(SELECT COUNT(*)::int FROM "ventas" AS "v" WHERE "v"."cliente_id" = "Cliente"."id" AND "v"."estado" = 'Completada')`
      ),
      'total_compras',
    ]);

    const termino = req.query?.q ?? req.query?.busqueda ?? '';
    const where = construirWhereBusquedaClientes(termino, { rol });

    const clientes = await Cliente.findAll({
      attributes,
      where,
      order: [['nombre', 'ASC'], ['id', 'ASC']],
    });

    await registrarAuditoria({
      accion: 'datos_personales_consulta',
      entidad: 'Cliente',
      registro_id: null,
      resultado: 'exito',
      req,
      detalle: `registros=${clientes.length}`,
    });

    return res.status(200).json(clientes.map((c) => serializarCliente(c, { rol })));
  } catch (err) {
    console.error('Error en listar clientes:', err?.name || 'Error');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const actualizar = async (req, res) => {
  try {
    const idParsed = parsearEnteroEstricto(req.params.id, { min: 1 });
    if (!idParsed.ok) {
      return res.status(400).json({ mensaje: 'ID de cliente inválido' });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const rawEmail = body.email;

    if (rawEmail !== undefined && rawEmail !== null && typeof rawEmail !== 'string') {
      return res.status(400).json({ mensaje: 'Formato de email inválido' });
    }

    const emailNormalizado =
      typeof rawEmail === 'string' && rawEmail.trim()
        ? rawEmail.trim().toLowerCase()
        : null;

    if (emailNormalizado && !EMAIL_REGEX.test(emailNormalizado)) {
      return res.status(400).json({ mensaje: 'Formato de email inválido' });
    }

    const cliente = await Cliente.findByPk(idParsed.valor);
    if (!cliente) {
      return res.status(404).json({ mensaje: 'Cliente no encontrado' });
    }

    await cliente.update({ email: emailNormalizado });

    await registrarAuditoria({
      accion: 'datos_personales_modificacion',
      entidad: 'Cliente',
      registro_id: String(cliente.id),
      resultado: 'exito',
      req,
      detalle: emailNormalizado ? 'campo=email accion=actualizar' : 'campo=email accion=eliminar',
    });

    const totalCompras = await Venta.count({
      where: { cliente_id: cliente.id, estado: 'Completada' },
    });

    const plano = typeof cliente.get === 'function' ? cliente.get({ plain: true }) : cliente;
    const clienteSerializado = serializarCliente(
      { ...plano, total_compras: totalCompras },
      { rol: req.usuario?.rol }
    );

    return res.status(200).json({
      mensaje: emailNormalizado
        ? 'Correo electrónico actualizado correctamente'
        : 'Correo electrónico eliminado correctamente',
      cliente: clienteSerializado,
    });
  } catch (err) {
    console.error('Error en actualizar cliente:', err?.name || 'Error');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = {
  TIPOS_DOCUMENTO_VALIDOS,
  puedeVerEmailCliente,
  inferirTipoDocumento,
  validarDocumentoCliente,
  serializarCliente,
  construirWhereBusquedaClientes,
  buscarPorDni,
  listar,
  actualizar,
};
