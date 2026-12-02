const { Op } = require('sequelize');
const { LogAcceso } = require('../models');
const { construirFiltroFechaPeru, esFechaIsoValida } = require('../utils/fechas');
const { escaparLike } = require('../utils/ruc');
const {
  CATEGORIA_ART46_3,
  CATEGORIAS_RETENCION_VALIDAS,
  RESULTADOS_VALIDOS,
  ENTIDADES_VALIDAS,
  ACCIONES_VALIDAS,
  clasificarRetencion,
  registrarAuditoria,
  ejecutarDepuracionRetencion,
} = require('../services/auditoria.service');

const TIPOS_VALIDOS = ['Login', 'Logout', 'Otro'];
const FORMATOS_EXPORTACION_VALIDOS = ['PDF', 'CSV'];
const MODULO_A_ENTIDAD = Object.freeze({
  Reportes: 'Reporte',
  Clientes: 'Cliente',
  Ventas: 'Venta',
});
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

const validarParametroCatalogo = (valor, permitidos, nombreCampo) => {
  if (valor === undefined || valor === null || valor === '') {
    return { ok: true, valor: null };
  }
  if (typeof valor !== 'string') {
    return { ok: false, error: `El parámetro "${nombreCampo}" es inválido` };
  }
  const limpio = valor.trim();
  if (!permitidos.includes(limpio)) {
    return {
      ok: false,
      error: `El parámetro "${nombreCampo}" debe ser uno de: ${permitidos.join(', ')}`,
    };
  }
  return { ok: true, valor: limpio };
};

/**
 * Serializa un registro de auditoría minimizando PII del personal:
 * expone `usuario: { id, nombre, rol }` (NUNCA `email`).
 */
const serializarLogAuditoria = (log) => {
  const plano = typeof log?.get === 'function' ? log.get({ plain: true }) : log;
  const usuarioRel = plano.usuario
    ? {
        id: plano.usuario.id,
        nombre: plano.usuario.nombre,
        rol: plano.usuario.rol,
      }
    : null;

  const detalleSeguro = plano.detalle_tecnico ?? plano.detalle ?? null;

  return {
    id: plano.id,
    usuario_id: plano.usuario_id ?? null,
    nombre_usuario: usuarioRel?.nombre || plano.nombre_usuario || 'Sin identificar',
    rol: usuarioRel?.rol || plano.rol || 'Sin identificar',
    usuario: usuarioRel,
    tipo: plano.tipo || 'Otro',
    accion: plano.accion || String(plano.tipo || 'otro').toLowerCase(),
    ip: plano.ip ?? null,
    entidad: plano.entidad ?? null,
    registro_id: plano.registro_id ?? null,
    resultado: plano.resultado || 'exito',
    categoria_retencion: plano.categoria_retencion || CATEGORIA_ART46_3,
    retener_hasta: plano.retener_hasta ?? null,
    fecha_hora: plano.fecha_hora,
    detalle: detalleSeguro,
    detalle_tecnico: detalleSeguro,
  };
};

const listar = async (req, res) => {
  try {
    const {
      desde,
      hasta,
      fecha_inicio,
      fecha_hasta,
      usuario_id,
      tipo,
      accion,
      entidad,
      resultado,
      categoria_retencion,
      nombre,
      pagina,
      limite,
    } = req.query || {};

    const rawDesde = desde !== undefined ? desde : fecha_inicio;
    const rawHasta = hasta !== undefined ? hasta : fecha_hasta;

    const where = {};

    const filtroFecha = construirFiltroFechaPeru(rawDesde, rawHasta, Op);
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

    const tipoValidado = validarParametroCatalogo(tipo, TIPOS_VALIDOS, 'tipo');
    if (!tipoValidado.ok) {
      return res.status(400).json({ mensaje: tipoValidado.error });
    }
    if (tipoValidado.valor) {
      where.tipo = tipoValidado.valor;
    }

    const accionValidada = validarParametroCatalogo(accion, ACCIONES_VALIDAS, 'accion');
    if (!accionValidada.ok) {
      return res.status(400).json({ mensaje: accionValidada.error });
    }
    if (accionValidada.valor) {
      where.accion = accionValidada.valor;
    }

    const entidadValidada = validarParametroCatalogo(entidad, ENTIDADES_VALIDAS, 'entidad');
    if (!entidadValidada.ok) {
      return res.status(400).json({ mensaje: entidadValidada.error });
    }
    if (entidadValidada.valor) {
      where.entidad = entidadValidada.valor;
    }

    const resultadoValidado = validarParametroCatalogo(resultado, RESULTADOS_VALIDOS, 'resultado');
    if (!resultadoValidado.ok) {
      return res.status(400).json({ mensaje: resultadoValidado.error });
    }
    if (resultadoValidado.valor) {
      where.resultado = resultadoValidado.valor;
    }

    const categoriaValidada = validarParametroCatalogo(
      categoria_retencion,
      CATEGORIAS_RETENCION_VALIDAS,
      'categoria_retencion'
    );
    if (!categoriaValidada.ok) {
      return res.status(400).json({ mensaje: categoriaValidada.error });
    }
    if (categoriaValidada.valor) {
      where.categoria_retencion = categoriaValidada.valor;
    }

    if (nombre !== undefined && nombre !== null && nombre !== '') {
      if (typeof nombre !== 'string') {
        return res.status(400).json({ mensaje: 'El parámetro "nombre" debe ser un texto válido' });
      }
      const nombreLimpio = nombre.trim();
      if (nombreLimpio) {
        where.nombre_usuario = { [Op.iLike]: `%${escaparLike(nombreLimpio)}%` };
      }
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
      include: [
        {
          association: 'usuario',
          attributes: ['id', 'nombre', 'rol'],
          required: false,
        },
      ],
      order: [['fecha_hora', 'DESC'], ['id', 'DESC']],
      limit,
      offset,
    });

    // Registrar consulta de auditoría únicamente en página 1 y evitando auto-ruido
    // al filtrar sobre la propia entidad Auditoria o sobre consultas de datos personales.
    if (
      page === 1 &&
      req.usuario?.id &&
      where.entidad !== 'Auditoria' &&
      where.accion !== 'datos_personales_consulta'
    ) {
      await registrarAuditoria({
        accion: 'datos_personales_consulta',
        entidad: 'Auditoria',
        resultado: 'exito',
        req,
        detalle: `registros=${rows.length}`,
      });
    }

    return res.status(200).json({
      data: rows.map(serializarLogAuditoria),
      pagination: {
        total: count,
        pagina: page,
        limite: limit,
        totalPaginas: Math.ceil(count / limit),
      },
    });
  } catch (err) {
    console.error('Error en listar logs de acceso:', err?.code || err?.name || 'INTERNAL_ERROR');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const depurarRetencion = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const { dry_run, ahora_simulado } = body;

    if (dry_run !== undefined && typeof dry_run !== 'boolean') {
      return res.status(400).json({ mensaje: 'El parámetro "dry_run" debe ser un valor booleano' });
    }

    let fechaCorte = new Date();
    if (ahora_simulado !== undefined && ahora_simulado !== null && ahora_simulado !== '') {
      if (process.env.NODE_ENV !== 'test') {
        return res.status(400).json({
          mensaje: 'El parámetro "ahora_simulado" solo está permitido en entorno de pruebas',
        });
      }
      if (typeof ahora_simulado !== 'string') {
        return res.status(400).json({
          mensaje: 'El parámetro "ahora_simulado" debe ser una fecha ISO válida',
        });
      }
      const parsed = new Date(ahora_simulado);
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({
          mensaje: 'El parámetro "ahora_simulado" debe ser una fecha ISO válida',
        });
      }
      fechaCorte = parsed;
    }

    const resumen = await ejecutarDepuracionRetencion({
      ahora: fechaCorte,
      dryRun: dry_run === true,
    });

    return res.status(200).json(resumen);
  } catch (err) {
    if (err?.status === 400 && err?.message) {
      return res.status(400).json({ mensaje: err.message });
    }
    console.error('Error en depurarRetencion:', err?.code || err?.name || 'INTERNAL_ERROR');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const registrarExportacion = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    const {
      formato,
      modulo,
      registro_id,
      incluye_datos_personales,
      filtro_desde,
      filtro_hasta,
    } = body;

    if (typeof formato !== 'string' || !FORMATOS_EXPORTACION_VALIDOS.includes(formato.trim())) {
      return res.status(400).json({
        mensaje: `El campo "formato" debe ser uno de: ${FORMATOS_EXPORTACION_VALIDOS.join(', ')}`,
      });
    }
    const formatoLimpio = formato.trim();

    if (typeof modulo !== 'string' || !Object.prototype.hasOwnProperty.call(MODULO_A_ENTIDAD, modulo.trim())) {
      return res.status(400).json({
        mensaje: `El campo "modulo" debe ser uno de: ${Object.keys(MODULO_A_ENTIDAD).join(', ')}`,
      });
    }
    const moduloLimpio = modulo.trim();
    const entidad = MODULO_A_ENTIDAD[moduloLimpio];

    const registroIdParsed = parsearEntero(registro_id, {
      porDefecto: null,
      min: 1,
      max: MAX_INT_PG,
      mensajeError: 'El campo "registro_id" debe ser un identificador numérico positivo',
    });
    if (!registroIdParsed.ok) {
      return res.status(400).json({ mensaje: registroIdParsed.error });
    }

    if (incluye_datos_personales !== undefined && typeof incluye_datos_personales !== 'boolean') {
      return res.status(400).json({
        mensaje: 'El campo "incluye_datos_personales" debe ser un valor booleano',
      });
    }
    const incluyeDatos = incluye_datos_personales === true;

    const tieneDesde = filtro_desde !== undefined && filtro_desde !== null && filtro_desde !== '';
    const tieneHasta = filtro_hasta !== undefined && filtro_hasta !== null && filtro_hasta !== '';

    if (tieneDesde && !esFechaIsoValida(filtro_desde)) {
      return res.status(400).json({
        mensaje: 'El campo "filtro_desde" debe tener formato YYYY-MM-DD válido',
      });
    }
    if (tieneHasta && !esFechaIsoValida(filtro_hasta)) {
      return res.status(400).json({
        mensaje: 'El campo "filtro_hasta" debe tener formato YYYY-MM-DD válido',
      });
    }
    if (tieneDesde && tieneHasta && filtro_desde > filtro_hasta) {
      return res.status(400).json({
        mensaje: 'La fecha "filtro_desde" no puede ser posterior a "filtro_hasta"',
      });
    }

    const accion = incluyeDatos ? 'datos_personales_exportacion' : 'reporte_exportado';
    let periodo = 'todo_historial';
    if (tieneDesde && tieneHasta) {
      periodo = `${filtro_desde}..${filtro_hasta}`;
    } else if (tieneDesde) {
      periodo = `${filtro_desde}..actual`;
    } else if (tieneHasta) {
      periodo = `inicio..${filtro_hasta}`;
    }

    const detalleObj = {
      formato: formatoLimpio,
      modulo: moduloLimpio,
      periodo,
      datos_personales: incluyeDatos ? 'si' : 'no',
    };

    let registro;
    try {
      registro = await registrarAuditoria({
        accion,
        entidad,
        registro_id: registroIdParsed.valor !== null ? String(registroIdParsed.valor) : null,
        resultado: 'exito',
        usuario_id: req.usuario?.id,
        req,
        detalle: detalleObj,
        lanzarEnError: true,
      });
    } catch (auditErr) {
      console.error(
        'Error persistiendo auditoría de exportación:',
        auditErr?.code || auditErr?.name || 'AUDIT_UNAVAILABLE'
      );
      return res.status(503).json({
        mensaje: 'Servicio de auditoría temporalmente no disponible.',
      });
    }

    if (!registro || registro.id === undefined || registro.id === null) {
      return res.status(503).json({
        mensaje: 'Servicio de auditoría temporalmente no disponible.',
      });
    }

    return res.status(201).json({
      mensaje: 'Exportación registrada en auditoría',
      id: registro.id,
      accion,
      entidad,
      categoria_retencion: clasificarRetencion(accion),
      retener_hasta: registro.retener_hasta ?? null,
      detalle_tecnico: registro.detalle_tecnico ?? null,
    });
  } catch (err) {
    console.error('Error en registrarExportacion:', err?.code || err?.name || 'INTERNAL_ERROR');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = {
  listar,
  depurarRetencion,
  registrarExportacion,
  serializarLogAuditoria,
};
