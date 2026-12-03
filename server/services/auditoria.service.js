/**
 * auditoria.service.js
 * Servicio centralizado de auditoría, privacidad y retención diferenciada
 * (DEC-LOG-01 · Opción D · Art. 46.3 Reglamento Ley N.° 29733 — D.S. N.° 016-2024-JUS).
 *
 * Principios obligatorios:
 * - Minimización y privacidad: jamás almacenar contraseñas, códigos de reset, tokens JWT/Bearer,
 *   correos electrónicos, DNIs (8 dígitos), RUCs (11 dígitos) ni cuerpos JSON crudos.
 * - Política estricta de IP justificada: persistir IP sanitizada SOLO en eventos de seguridad,
 *   sesión, gestión de usuarios/roles, protección de datos personales y configuración legal;
 *   forzar ip = null en eventos puramente operativos de back-office.
 * - Retención diferenciada:
 *     * datos_personales_art46_3 -> mínimo exacto 2 años calendario (>= 730 días).
 *     * operativo_comercial      -> exacto 180 días.
 * - Tolerancia a fallos: los errores de registro de auditoría nunca deben romper ni abortar
 *   el flujo transaccional de negocio.
 */

const { Op } = require('sequelize');

const CATEGORIA_ART46_3 = 'datos_personales_art46_3';
const CATEGORIA_OPERATIVO = 'operativo_comercial';

const CATEGORIAS_RETENCION_VALIDAS = Object.freeze([
  CATEGORIA_ART46_3,
  CATEGORIA_OPERATIVO,
]);

const RESULTADOS_VALIDOS = Object.freeze(['exito', 'fallo', 'denegado']);

const ENTIDADES_VALIDAS = Object.freeze([
  'Sesion',
  'Usuario',
  'Cliente',
  'Configuracion',
  'Turno',
  'Venta',
  'PagoFlow',
  'Proveedor',
  'Reporte',
  'Auditoria',
]);

const ANIOS_RETENCION_ART46_3 = 2;
const DIAS_RETENCION_OPERATIVO = 180;
const MS_POR_DIA = 24 * 60 * 60 * 1000;
const MAX_DETALLE_LEN = 255;
const MAX_INT_PG = 2147483647;

const EVENTOS_ART46_3 = Object.freeze([
  // Seguridad de acceso / sesión
  'login',
  'login_fallido',
  'cuenta_bloqueada',
  'logout',
  'cierre_forzado',
  'reset_solicitado',
  'reset_completado',
  'cambio_password',
  // Gestión de usuarios y roles (datos personales del personal)
  'usuario_creado',
  'usuario_editado',
  'usuario_rol_cambiado',
  'usuario_desactivado',
  'usuario_reactivado',
  // Operaciones sobre datos personales (clientes, personal, auditoría)
  'datos_personales_consulta',
  'datos_personales_modificacion',
  'datos_personales_exportacion',
  // Configuración legal/tributaria del negocio
  'configuracion_actualizada',
]);

const EVENTOS_OPERATIVO = Object.freeze([
  'caja_cierre_forzado',
  'caja_egreso_manual',
  'venta_anulada',
  'yape_conciliado',
  'flow_pago_iniciado',
  'flow_pago_confirmado',
  'flow_pago_conflicto',
  'flow_reembolso_solicitado',
  'proveedor_alta_manual',
  'reporte_exportado',
]);

const ACCIONES_VALIDAS = Object.freeze([
  ...EVENTOS_ART46_3,
  ...EVENTOS_OPERATIVO,
]);

const SET_EVENTOS_ART46_3 = new Set(EVENTOS_ART46_3);
const SET_EVENTOS_OPERATIVO = new Set(EVENTOS_OPERATIVO);
const SET_ACCIONES_VALIDAS = new Set(ACCIONES_VALIDAS);

const CATALOGO_EVENTOS = Object.freeze(
  Object.fromEntries([
    ...EVENTOS_ART46_3.map((accion) => [
      accion,
      Object.freeze({
        categoria_retencion: CATEGORIA_ART46_3,
        requiere_ip: true,
        tipo_legacy: accion === 'login' ? 'Login' : (accion === 'logout' || accion === 'cierre_forzado' ? 'Logout' : 'Otro'),
      }),
    ]),
    ...EVENTOS_OPERATIVO.map((accion) => [
      accion,
      Object.freeze({
        categoria_retencion: CATEGORIA_OPERATIVO,
        requiere_ip: false,
        tipo_legacy: 'Otro',
      }),
    ]),
  ])
);

// Lista blanca estricta de claves técnicas permitidas en detalle_tecnico.
// NUNCA incluye email/correo/password/clave/token/jwt/codigo/reset_code/dni/ruc/telefono/direccion/body.
const CLAVES_DETALLE_PERMITIDAS = new Set([
  'campos',
  'campo',
  'accion',
  'metodo_devolucion',
  'motivo_bloqueo',
  'motivo',
  'formato',
  'modulo',
  'registros',
  'movimiento_id',
  'origen',
  'estado',
  'filtro_desde',
  'filtro_hasta',
  'periodo',
  'datos_personales',
  'sesion_revocada',
  'incluye_datos_personales',
  'rol_nuevo',
  'rol_anterior',
  'tipo',
]);

const CLAVES_NUMERICAS_ID = new Set(['registros', 'movimiento_id']);
const REGEX_EMAIL_CUALQUIERA = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/i;
const REGEX_JWT = /\beyJ[A-Za-z0-9_-]{6,}/;
const REGEX_BEARER = /\bbearer\b/i;
const REGEX_DNI_8 = /(^|[^0-9])\d{8}([^0-9]|$)/;
const REGEX_RUC_11 = /(^|[^0-9])\d{11}([^0-9]|$)/;
const REGEX_CODIGO_6 = /^\d{6}$/;
const REGEX_VALOR_TECNICO = /^[A-Za-z0-9_,.:/-]{1,200}$/;
const REGEX_IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
const REGEX_IPV6 = /^[0-9a-fA-F:]{2,45}$/;

/**
 * Clasifica una acción auditable según la política de retención Opción D.
 * Ante una acción desconocida, aplica la categoría más conservadora (Art. 46.3).
 * @param {string} accion
 * @returns {'datos_personales_art46_3' | 'operativo_comercial'}
 */
const clasificarRetencion = (accion) => {
  const normalizada = typeof accion === 'string' ? accion.trim().toLowerCase() : '';
  if (SET_EVENTOS_OPERATIVO.has(normalizada)) {
    return CATEGORIA_OPERATIVO;
  }
  return CATEGORIA_ART46_3;
};

/**
 * Determina si la acción justifica almacenar la dirección IP del cliente.
 * Política estricta: solo seguridad/acceso, usuarios/roles, datos personales y config legal.
 * Eventos puramente operativos de back-office SIEMPRE devuelven false (ip = null).
 * @param {string} accion
 * @returns {boolean}
 */
const requiereIp = (accion) => {
  const normalizada = typeof accion === 'string' ? accion.trim().toLowerCase() : '';
  return SET_EVENTOS_ART46_3.has(normalizada);
};

/**
 * Mapea una acción canónica a la columna legada `tipo` ('Login' | 'Logout' | 'Otro').
 * @param {string} accion
 * @returns {'Login' | 'Logout' | 'Otro'}
 */
const mapearTipoLegacy = (accion) => {
  const normalizada = typeof accion === 'string' ? accion.trim().toLowerCase() : '';
  return CATALOGO_EVENTOS[normalizada]?.tipo_legacy || 'Otro';
};

/**
 * Calcula la fecha límite mínima de conservación (`retener_hasta`) para una acción:
 * - datos_personales_art46_3: +2 años calendario exactos en UTC (garantiza >= 730 días incluso en bisiestos).
 * - operativo_comercial: +180 días exactos (180 * 86400000 ms).
 * @param {string} accion
 * @param {Date|string|number} [fechaBase=new Date()]
 * @returns {Date}
 */
const calcularRetenerHasta = (accion, fechaBase = new Date()) => {
  const base = fechaBase instanceof Date ? new Date(fechaBase.getTime()) : new Date(fechaBase);
  const referencia = Number.isNaN(base.getTime()) ? new Date() : base;
  const categoria = clasificarRetencion(accion);

  if (categoria === CATEGORIA_OPERATIVO) {
    return new Date(referencia.getTime() + DIAS_RETENCION_OPERATIVO * MS_POR_DIA);
  }

  return new Date(
    Date.UTC(
      referencia.getUTCFullYear() + ANIOS_RETENCION_ART46_3,
      referencia.getUTCMonth(),
      referencia.getUTCDate(),
      referencia.getUTCHours(),
      referencia.getUTCMinutes(),
      referencia.getUTCSeconds(),
      referencia.getUTCMilliseconds()
    )
  );
};

/**
 * Valida y normaliza una dirección IP (IPv4 o IPv6, removiendo prefijo ::ffff: y puerto).
 * @param {string|null|undefined} rawIp
 * @returns {string|null}
 */
const normalizarIp = (rawIp) => {
  if (typeof rawIp !== 'string') return null;
  let candidata = rawIp.split(',')[0].trim();
  if (!candidata) return null;

  // Quitar corchetes IPv6 con puerto [::1]:12345
  if (candidata.startsWith('[')) {
    const finCorchete = candidata.indexOf(']');
    if (finCorchete > 1) {
      candidata = candidata.slice(1, finCorchete);
    }
  }

  // Quitar prefijo IPv4 mapeado en IPv6 (::ffff:127.0.0.1)
  if (/^::ffff:/i.test(candidata)) {
    candidata = candidata.slice(7);
  }

  // Quitar puerto en IPv4 (ej. 192.168.1.5:54321)
  const matchIpv4Puerto = /^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/.exec(candidata);
  if (matchIpv4Puerto) {
    candidata = matchIpv4Puerto[1];
  }

  if (candidata.length > 45) return null;
  if (REGEX_IPV4.test(candidata)) return candidata;
  if (candidata.includes(':') && REGEX_IPV6.test(candidata)) return candidata;
  return null;
};

/**
 * Extrae y sanitiza la IP de cliente desde un request Express o un valor explícito.
 * @param {object|null|undefined} req
 * @param {string|null|undefined} ipExplicita
 * @returns {string|null}
 */
const extraerIpSanitizada = (req = null, ipExplicita = undefined) => {
  if (ipExplicita !== undefined) {
    return normalizarIp(ipExplicita);
  }
  if (!req || typeof req !== 'object') return null;

  const headers = req.headers && typeof req.headers === 'object' ? req.headers : {};
  const xff = headers['x-forwarded-for'] || headers['X-Forwarded-For'];
  const rawXff = Array.isArray(xff) ? xff[0] : xff;

  const candidatas = [
    rawXff,
    req.ip,
    req.socket?.remoteAddress,
    req.connection?.remoteAddress,
  ];

  for (const candidata of candidatas) {
    const limpia = normalizarIp(candidata);
    if (limpia) return limpia;
  }
  return null;
};

/**
 * Valida que `registro_id` sea exclusivamente un ID interno positivo de 32 bits.
 * Nunca acepta DNIs arbitrarios con texto, RUCs de 11 dígitos, correos ni tokens.
 * @param {string|number|null|undefined} valor
 * @returns {string|null}
 */
const sanitizarRegistroId = (valor) => {
  if (valor === null || valor === undefined || valor === '') return null;
  if (typeof valor === 'boolean' || typeof valor === 'object') return null;
  const texto = String(valor).trim();
  if (!/^[1-9]\d{0,9}$/.test(texto)) return null;
  const num = Number(texto);
  if (!Number.isSafeInteger(num) || num < 1 || num > MAX_INT_PG) return null;
  return texto;
};

/**
 * Evalúa si un par (clave, valor) es metadata técnica segura sin PII ni secretos.
 */
const esParTecnicoSeguro = (clave, valorRaw) => {
  const key = typeof clave === 'string' ? clave.trim().toLowerCase() : '';
  if (!CLAVES_DETALLE_PERMITIDAS.has(key)) return false;

  if (valorRaw === null || valorRaw === undefined) return false;
  const val = Array.isArray(valorRaw)
    ? valorRaw.map((v) => String(v).trim()).filter(Boolean).join(',')
    : String(valorRaw).trim();

  if (!val) return false;
  if (!REGEX_VALOR_TECNICO.test(val)) return false;
  if (val.includes('@') || REGEX_EMAIL_CUALQUIERA.test(val)) return false;
  if (REGEX_JWT.test(val) || REGEX_BEARER.test(val)) return false;
  if (REGEX_RUC_11.test(val) || REGEX_DNI_8.test(val)) return false;

  // Evitar códigos de recuperación de 6 dígitos en claves no numéricas
  if (!CLAVES_NUMERICAS_ID.has(key) && REGEX_CODIGO_6.test(val)) return false;

  if (CLAVES_NUMERICAS_ID.has(key)) {
    if (!/^\d{1,7}$/.test(val)) return false;
  }

  return true;
};

/**
 * Sanitiza estrictamente `detalle_tecnico` para auditoría:
 * - Rechaza JSON crudo, tokens JWT/Bearer, contraseñas, códigos de reset, correos, DNIs (8d) y RUCs (11d).
 * - Solo admite pares cortos `clave=valor` cuya clave pertenezca a la lista blanca técnica.
 * - Máximo 255 caracteres. Devuelve `null` si no queda ningún metadato seguro.
 * @param {string|Record<string, unknown>|null|undefined} detalle
 * @returns {string|null}
 */
const sanitizarDetalleAuditoria = (detalle) => {
  if (detalle === null || detalle === undefined || detalle === '') return null;

  const paresSeguros = [];

  if (typeof detalle === 'object' && !Array.isArray(detalle)) {
    for (const [k, v] of Object.entries(detalle)) {
      if (v === null || v === undefined || typeof v === 'object' && !Array.isArray(v)) {
        continue;
      }
      const valStr = Array.isArray(v)
        ? v.map((item) => String(item).trim()).filter(Boolean).join(',')
        : String(v).trim();
      if (esParTecnicoSeguro(k, valStr)) {
        paresSeguros.push(`${k.trim().toLowerCase()}=${valStr}`);
      }
    }
  } else if (typeof detalle === 'string') {
    const trimmed = detalle.trim();
    if (!trimmed) return null;

    // Rechazar cuerpos JSON crudos completos o incrustados
    if (
      trimmed.startsWith('{') ||
      trimmed.startsWith('[') ||
      trimmed.includes('{"') ||
      trimmed.includes('":')
    ) {
      return null;
    }

    const tokens = trimmed.split(/\s+/);
    for (const token of tokens) {
      const match = /^([a-zA-Z][a-zA-Z0-9_]{0,31})=([^\s]+)$/.exec(token);
      if (!match) continue;
      const [, rawKey, rawVal] = match;
      if (esParTecnicoSeguro(rawKey, rawVal)) {
        paresSeguros.push(`${rawKey.toLowerCase()}=${rawVal}`);
      }
    }
  } else {
    return null;
  }

  if (paresSeguros.length === 0) return null;

  const ensamblado = paresSeguros.join(' ');
  return ensamblado.length > MAX_DETALLE_LEN
    ? ensamblado.slice(0, MAX_DETALLE_LEN)
    : ensamblado;
};

/**
 * Resuelve los modelos Sequelize bajo demanda para mantener compatibilidad con
 * suites unitarias que inyectan mocks en require.cache.
 */
const obtenerModelos = () => {
  try {
    return require('../models');
  } catch {
    return {};
  }
};

/**
 * Registra un evento de auditoría aplicando clasificación Art. 46.3 vs Operativo,
 * política estricta de IP justificada, scrubbing de PII/secretos y captura no fatal.
 */
const registrarAuditoria = async ({
  accion,
  entidad = null,
  registro_id = null,
  resultado = 'exito',
  usuario_id = undefined,
  nombre_usuario = undefined,
  rol = undefined,
  req = null,
  ip = undefined,
  detalle = null,
  fecha_hora = null,
  transaction = null,
  LogAccesoModel = null,
  UsuarioModel = null,
  lanzarEnError = false,
} = {}) => {
  try {
    const modelos = obtenerModelos();
    const LogModel = LogAccesoModel || modelos.LogAcceso;
    const UserModel = UsuarioModel || modelos.Usuario;

    if (!LogModel || typeof LogModel.create !== 'function') {
      if (lanzarEnError) {
        const err = new Error('Modelo LogAcceso no disponible para registrar auditoría.');
        err.code = 'AUDIT_MODEL_UNAVAILABLE';
        throw err;
      }
      return null;
    }

    const accionNormalizada =
      typeof accion === 'string' && SET_ACCIONES_VALIDAS.has(accion.trim().toLowerCase())
        ? accion.trim().toLowerCase()
        : 'otro';

    const categoria_retencion = clasificarRetencion(accionNormalizada);
    const fecha = fecha_hora instanceof Date
      ? fecha_hora
      : fecha_hora
        ? new Date(fecha_hora)
        : new Date();
    const fechaValida = Number.isNaN(fecha.getTime()) ? new Date() : fecha;
    const retener_hasta = calcularRetenerHasta(accionNormalizada, fechaValida);

    const resultadoFinal = RESULTADOS_VALIDOS.includes(resultado) ? resultado : 'exito';
    const entidadFinal = ENTIDADES_VALIDAS.includes(entidad) ? entidad : null;
    const registroIdFinal = sanitizarRegistroId(registro_id);
    const ipFinal = requiereIp(accionNormalizada) ? extraerIpSanitizada(req, ip) : null;
    const detalleSanitizado = sanitizarDetalleAuditoria(detalle);

    // Resolución de actor: respeta usuario_id: null explícito (cuentas desconocidas sin PII)
    let actorId;
    if (usuario_id !== undefined) {
      actorId = usuario_id === null ? null : Number(usuario_id);
      if (actorId !== null && (!Number.isSafeInteger(actorId) || actorId < 1)) {
        actorId = null;
      }
    } else {
      const reqUid = req?.usuario?.id;
      actorId = Number.isSafeInteger(Number(reqUid)) && Number(reqUid) > 0 ? Number(reqUid) : null;
    }

    let nombreFinal = typeof nombre_usuario === 'string' && nombre_usuario.trim()
      ? nombre_usuario.trim().slice(0, 255)
      : null;
    let rolFinal = typeof rol === 'string' && rol.trim()
      ? rol.trim().slice(0, 255)
      : (actorId !== null && typeof req?.usuario?.rol === 'string' ? req.usuario.rol.trim() : null);

    if (actorId === null) {
      nombreFinal = 'Sin identificar';
      rolFinal = 'Sin identificar';
    } else {
      if (!nombreFinal && typeof req?.usuario?.nombre === 'string' && req.usuario.nombre.trim()) {
        nombreFinal = req.usuario.nombre.trim().slice(0, 255);
      }
      if (!nombreFinal && UserModel && typeof UserModel.findByPk === 'function') {
        try {
          const usuarioDb = await UserModel.findByPk(actorId, {
            attributes: ['id', 'nombre', 'rol'],
            ...(transaction ? { transaction } : {}),
          });
          if (usuarioDb?.nombre) {
            nombreFinal = String(usuarioDb.nombre).trim().slice(0, 255);
          }
          if (!rolFinal && usuarioDb?.rol) {
            rolFinal = String(usuarioDb.rol).trim().slice(0, 255);
          }
        } catch {
          // Non-fatal fallback si no se pudo resolver el nombre desde BD
        }
      }
      if (!nombreFinal) {
        nombreFinal = `Usuario #${actorId}`;
      }
      if (!rolFinal) {
        rolFinal = 'Sin identificar';
      }
    }

    const registro = {
      usuario_id: actorId,
      nombre_usuario: nombreFinal,
      rol: rolFinal,
      tipo: mapearTipoLegacy(accionNormalizada),
      accion: accionNormalizada,
      ip: ipFinal,
      entidad: entidadFinal,
      registro_id: registroIdFinal,
      resultado: resultadoFinal,
      categoria_retencion,
      retener_hasta,
      fecha_hora: fechaValida,
      detalle: detalleSanitizado,
      detalle_tecnico: detalleSanitizado,
    };

    const creado = await LogModel.create(registro, transaction ? { transaction } : undefined);
    if (lanzarEnError && (!creado || creado.id === undefined || creado.id === null)) {
      const err = new Error('No se confirmó la persistencia del registro de auditoría.');
      err.code = 'AUDIT_PERSIST_UNCONFIRMED';
      throw err;
    }
    return creado;
  } catch (err) {
    if (process.env.NODE_ENV !== 'test' || Boolean(process.env.DATABASE_URL)) {
      console.error('Error registrando evento de auditoría:', err?.code || err?.name || 'AUDIT_ERROR');
    }
    if (lanzarEnError) {
      throw err;
    }
    return null;
  }
};

/**
 * Ejecuta (o simula con dryRun=true) la depuración controlada por retención.
 * Garantiza que jamás se eliminen registros cuya fecha `retener_hasta` sea posterior
 * a `ahora` ni registros sin `retener_hasta` (conservación obligatoria Art. 46.3 >= 2 años
 * y operativo = 180 días).
 *
 * @param {{ ahora?: Date|string, dryRun?: boolean, LogAccesoModel?: any }} [opciones]
 */
const ejecutarDepuracionRetencion = async ({
  ahora = new Date(),
  dryRun = false,
  LogAccesoModel = null,
} = {}) => {
  const fechaCorte = ahora instanceof Date ? new Date(ahora.getTime()) : new Date(ahora);
  if (Number.isNaN(fechaCorte.getTime())) {
    const err = new Error('La fecha de corte de depuración es inválida.');
    err.status = 400;
    throw err;
  }

  const modelos = obtenerModelos();
  const LogModel = LogAccesoModel || modelos.LogAcceso;
  if (!LogModel) {
    throw new Error('Modelo LogAcceso no disponible para depuración de retención.');
  }

  const whereExpiradoArt46 = {
    categoria_retencion: CATEGORIA_ART46_3,
    retener_hasta: { [Op.lte]: fechaCorte },
  };
  const whereExpiradoOperativo = {
    categoria_retencion: CATEGORIA_OPERATIVO,
    retener_hasta: { [Op.lte]: fechaCorte },
  };
  const whereConservadoArt46 = {
    categoria_retencion: CATEGORIA_ART46_3,
    [Op.or]: [
      { retener_hasta: { [Op.gt]: fechaCorte } },
      { retener_hasta: null },
    ],
  };
  const whereConservadoOperativo = {
    categoria_retencion: CATEGORIA_OPERATIVO,
    [Op.or]: [
      { retener_hasta: { [Op.gt]: fechaCorte } },
      { retener_hasta: null },
    ],
  };

  let eliminados_art46_3;
  let eliminados_operativo;
  let conservados_art46_3;
  let conservados_operativo;

  if (dryRun) {
    [eliminados_art46_3, eliminados_operativo, conservados_art46_3, conservados_operativo] =
      await Promise.all([
        LogModel.count({ where: whereExpiradoArt46 }),
        LogModel.count({ where: whereExpiradoOperativo }),
        LogModel.count({ where: whereConservadoArt46 }),
        LogModel.count({ where: whereConservadoOperativo }),
      ]);
  } else {
    eliminados_art46_3 = await LogModel.destroy({ where: whereExpiradoArt46 });
    eliminados_operativo = await LogModel.destroy({ where: whereExpiradoOperativo });
    [conservados_art46_3, conservados_operativo] = await Promise.all([
      LogModel.count({ where: whereConservadoArt46 }),
      LogModel.count({ where: whereConservadoOperativo }),
    ]);
  }

  return {
    fecha_corte: fechaCorte.toISOString(),
    dry_run: Boolean(dryRun),
    eliminados_art46_3: Number(eliminados_art46_3) || 0,
    eliminados_operativo: Number(eliminados_operativo) || 0,
    total_eliminados: (Number(eliminados_art46_3) || 0) + (Number(eliminados_operativo) || 0),
    conservados_art46_3: Number(conservados_art46_3) || 0,
    conservados_operativo: Number(conservados_operativo) || 0,
  };
};

module.exports = {
  CATEGORIA_ART46_3,
  CATEGORIA_OPERATIVO,
  CATEGORIAS_RETENCION_VALIDAS,
  RESULTADOS_VALIDOS,
  ENTIDADES_VALIDAS,
  ANIOS_RETENCION_ART46_3,
  DIAS_RETENCION_OPERATIVO,
  MAX_DETALLE_LEN,
  EVENTOS_ART46_3,
  EVENTOS_OPERATIVO,
  ACCIONES_VALIDAS,
  CATALOGO_EVENTOS,
  clasificarRetencion,
  requiereIp,
  mapearTipoLegacy,
  calcularRetenerHasta,
  normalizarIp,
  extraerIpSanitizada,
  sanitizarRegistroId,
  sanitizarDetalleAuditoria,
  registrarAuditoria,
  ejecutarDepuracionRetencion,
};
