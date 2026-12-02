/**
 * auth.middleware.js
 * Middlewares de autenticación y autorización por rol.
 */

const jwt = require('jsonwebtoken');
const { Usuario } = require('../models');

const MSG_SERVICIO_NO_DISPONIBLE = 'Servicio temporalmente no disponible. Intente nuevamente.';

const MENSAJES_MOTIVO = {
  'Cambio de contraseña': 'La contraseña de tu cuenta fue cambiada. Vuelve a iniciar sesión.',
  'Cierre forzado por SuperAdmin': 'Un SuperAdmin cerró tu sesión.',
  'Cambio de rol por SuperAdmin': 'Tu rol fue modificado por un SuperAdmin. Vuelve a iniciar sesión.',
  'Nuevo inicio de sesión en otro dispositivo': 'Se inició sesión con esta cuenta desde otro dispositivo.',
};

/**
 * Obtiene y valida que JWT_SECRET esté configurado en el entorno.
 * Falla rápido si falta o está vacío/solo espacios.
 * @param {NodeJS.ProcessEnv} [env=process.env]
 * @returns {string}
 */
const getJwtSecret = (env = process.env) => {
  const secret = typeof env?.JWT_SECRET === 'string' ? env.JWT_SECRET.trim() : '';
  if (!secret) {
    const err = new Error('JWT_SECRET no está configurado en el entorno.');
    err.code = 'JWT_SECRET_MISSING';
    throw err;
  }
  return secret;
};

// En entornos reales (fuera de pruebas unitarias aisladas), validar JWT_SECRET al arranque.
if (process.env.NODE_ENV !== 'test') {
  getJwtSecret();
}

/**
 * Verifica que la petición incluya un JWT válido en el header
 * Authorization: Bearer <token>. Además de la firma, valida contra la BD que
 * la cuenta siga activa, que la sesión siga activa (`sesion_activa`) y que
 * `session_version` coincida con la del token — así, logout, desactivación,
 * cambio de contraseña o cierre forzado invalidan el token de inmediato en vez
 * de esperar a que expire por sí solo.
 * Distingue errores de JWT (401) de fallos de conexión/consulta PostgreSQL (503)
 * para no expulsar usuarios ante indisponibilidad temporal de la BD.
 * Si es válido, guarda { id, rol } (rol siempre leído en vivo de la BD) en
 * req.usuario y llama a next().
 */
const verificarToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'];

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ mensaje: 'Token requerido' });
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ mensaje: 'Token requerido' });
  }

  let secret;
  try {
    secret = getJwtSecret();
  } catch (err) {
    console.error('Error de configuración JWT_SECRET en verificarToken:', err.message);
    return res.status(503).json({
      error: MSG_SERVICIO_NO_DISPONIBLE,
      mensaje: MSG_SERVICIO_NO_DISPONIBLE,
    });
  }

  let payload;
  try {
    payload = jwt.verify(token, secret);
  } catch (err) {
    if (err?.name === 'TokenExpiredError') {
      return res.status(401).json({
        mensaje: 'Tu sesión ha expirado. Vuelve a iniciar sesión.',
        motivo: 'token_expirado',
      });
    }
    return res.status(401).json({
      mensaje: 'Token inválido o expirado',
      motivo: 'token_invalido',
    });
  }

  if (!payload || payload.id == null) {
    return res.status(401).json({
      mensaje: 'Token inválido o expirado',
      motivo: 'token_invalido',
    });
  }

  let usuario;
  try {
    usuario = await Usuario.findByPk(payload.id, {
      attributes: ['id', 'rol', 'activo', 'session_version', 'sesion_activa', 'motivo_sesion_cerrada'],
    });
  } catch (err) {
    console.error('Error de base de datos en verificarToken:', err);
    return res.status(503).json({
      error: MSG_SERVICIO_NO_DISPONIBLE,
      mensaje: MSG_SERVICIO_NO_DISPONIBLE,
    });
  }

  if (!usuario) {
    return res.status(401).json({ mensaje: 'Token inválido o expirado', motivo: 'token_invalido' });
  }

  if (!usuario.activo) {
    return res.status(401).json({ mensaje: 'Tu cuenta ha sido desactivada.', motivo: 'cuenta_desactivada' });
  }

  if (usuario.session_version !== payload.sv || usuario.sesion_activa === false) {
    const mensaje = MENSAJES_MOTIVO[usuario.motivo_sesion_cerrada] || 'Tu sesión ha expirado. Vuelve a iniciar sesión.';
    return res.status(401).json({ mensaje, motivo: 'sesion_cerrada' });
  }

  req.usuario = { id: usuario.id, rol: usuario.rol };
  next();
};

/**
 * Fábrica de middleware de autorización por rol.
 * Uso: verificarRol('Administrador', 'Gerente')
 * 'SuperAdmin' siempre satisface cualquier lista que incluya 'Administrador'
 * (tiene todo el acceso de Administrador, más la gestión exclusiva de usuarios).
 * @param {...string} roles - Roles permitidos
 * @returns {Function} Middleware Express
 */
const verificarRol = (...roles) => (req, res, next) => {
  const rol = req.usuario?.rol;
  const autorizado = roles.includes(rol) || (rol === 'SuperAdmin' && roles.includes('Administrador'));
  if (!autorizado) {
    return res.status(403).json({ mensaje: 'Acceso no autorizado' });
  }
  next();
};

module.exports = { verificarToken, verificarRol, getJwtSecret };
