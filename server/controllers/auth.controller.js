const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt    = require('jsonwebtoken');
const { Op } = require('sequelize');

const { sequelize, Usuario } = require('../models');
const { presentarLogin, presentarUsuario } = require('../presenters/auth.presenter');
const mailService = require('../services/mail.service');
const { registrarAuditoria } = require('../services/auditoria.service');
const { getJwtSecret } = require('../middlewares/auth.middleware');

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '12h';

const INTENTOS_MAX     = 5;
const BLOQUEO_MINUTOS  = 15;

// Igualdad exacta insensible a mayúsculas sin comodines SQL (% o _) de Op.iLike.
const whereEmailExacto = (emailNormalizado) =>
  sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), emailNormalizado);

const login = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { email: rawEmail, password } = body;

    if (typeof rawEmail !== 'string' || !rawEmail.trim()) {
      return res.status(400).json({ mensaje: 'El correo electrónico es requerido' });
    }
    if (typeof password !== 'string' || password.length === 0) {
      return res.status(400).json({ mensaje: 'La contraseña es requerida' });
    }

    const email = rawEmail.trim().toLowerCase();

    // Búsqueda exacta insensible a mayúsculas/minúsculas sin comodines SQL:
    // "Marlon@Gmail.com" coincide con "marlon@gmail.com", pero "%" o "_" no hacen match.
    const usuario = await Usuario.findOne({
      where: {
        [Op.and]: [
          whereEmailExacto(email),
          { activo: true },
        ],
      },
    });
    if (!usuario) {
      await registrarAuditoria({
        accion: 'login_fallido',
        entidad: 'Sesion',
        resultado: 'fallo',
        usuario_id: null,
        req,
        detalle: 'motivo=credenciales_invalidas',
      });
      return res.status(401).json({ mensaje: 'Credenciales incorrectas' });
    }

    if (usuario.bloqueo_hasta && new Date() < new Date(usuario.bloqueo_hasta)) {
      await registrarAuditoria({
        accion: 'cuenta_bloqueada',
        entidad: 'Sesion',
        registro_id: String(usuario.id),
        resultado: 'denegado',
        usuario_id: usuario.id,
        nombre_usuario: usuario.nombre,
        rol: usuario.rol,
        req,
        detalle: 'motivo_bloqueo=cuenta_bloqueada_temporal',
      });
      const minutosRestantes = Math.ceil((new Date(usuario.bloqueo_hasta) - new Date()) / 60000);
      return res.status(401).json({
        mensaje: `Cuenta bloqueada temporalmente. Intente en ${minutosRestantes} minuto${minutosRestantes !== 1 ? 's' : ''}.`,
      });
    }

    const passwordValida = await bcrypt.compare(password, usuario.password_hash);
    if (!passwordValida) {
      usuario.intentos_fallidos = (usuario.intentos_fallidos || 0) + 1;
      const seBloqueo = usuario.intentos_fallidos >= INTENTOS_MAX;
      if (seBloqueo) {
        usuario.bloqueo_hasta = new Date(Date.now() + BLOQUEO_MINUTOS * 60 * 1000);
        usuario.intentos_fallidos = 0;
      }
      await usuario.save();
      await registrarAuditoria({
        accion: 'login_fallido',
        entidad: 'Sesion',
        registro_id: String(usuario.id),
        resultado: 'fallo',
        usuario_id: usuario.id,
        nombre_usuario: usuario.nombre,
        rol: usuario.rol,
        req,
        detalle: seBloqueo
          ? 'motivo=credenciales_invalidas estado=bloqueado'
          : 'motivo=credenciales_invalidas',
      });
      if (seBloqueo) {
        await registrarAuditoria({
          accion: 'cuenta_bloqueada',
          entidad: 'Sesion',
          registro_id: String(usuario.id),
          resultado: 'denegado',
          usuario_id: usuario.id,
          nombre_usuario: usuario.nombre,
          rol: usuario.rol,
          req,
          detalle: 'motivo_bloqueo=5_intentos',
        });
      }
      return res.status(401).json({ mensaje: 'Credenciales incorrectas' });
    }

    // Todo lo que toca sesion_activa/session_version va bajo lock de fila:
    // dos peticiones de login casi simultáneas (doble clic, doble Enter que
    // se coló antes de que el botón se deshabilite) podían leer
    // sesion_activa=false ambas antes de que la primera terminara de
    // guardarlo en true, y las dos creaban su propio LogAcceso "Login" sin
    // que ninguna registrara el cierre de la otra — mismo problema que
    // logout() tenía con clics repetidos, solo que del lado del login.
    let sesionPreviaCerrada = false;
    await sequelize.transaction(async (t) => {
      const usuarioLock = await Usuario.findByPk(usuario.id, { transaction: t, lock: t.LOCK.UPDATE });

      // Solo una sesión activa a la vez: si ya hay una, se cierra
      // automáticamente (sube session_version, invalidando el token
      // anterior) y se permite el nuevo login, en vez de rechazarlo.
      if (usuarioLock.sesion_activa) {
        usuarioLock.motivo_sesion_cerrada = 'Nuevo inicio de sesión en otro dispositivo';
        usuarioLock.session_version = (usuarioLock.session_version || 0) + 1;
        sesionPreviaCerrada = true;
      }

      usuarioLock.intentos_fallidos = 0;
      usuarioLock.bloqueo_hasta = null;
      usuarioLock.sesion_activa = true;
      await usuarioLock.save({ transaction: t });

      usuario.session_version = usuarioLock.session_version;
    });

    if (sesionPreviaCerrada) {
      await registrarAuditoria({
        accion: 'logout',
        entidad: 'Sesion',
        registro_id: String(usuario.id),
        resultado: 'exito',
        usuario_id: usuario.id,
        nombre_usuario: usuario.nombre,
        rol: usuario.rol,
        req,
        detalle: 'motivo=nuevo_inicio_sesion',
      });
    }

    await registrarAuditoria({
      accion: 'login',
      entidad: 'Sesion',
      registro_id: String(usuario.id),
      resultado: 'exito',
      usuario_id: usuario.id,
      nombre_usuario: usuario.nombre,
      rol: usuario.rol,
      req,
    });

    const token = jwt.sign(
      { id: usuario.id, rol: usuario.rol, sv: usuario.session_version },
      getJwtSecret(),
      { expiresIn: JWT_EXPIRES_IN }
    );

    return res.status(200).json(presentarLogin(token, usuario));
  } catch (err) {
    console.error('Error en login:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const logout = async (req, res) => {
  try {
    // Bajo lock + idempotente: si el cajero le da varios clics seguidos a
    // "Cerrar sesión" (o el request se reintenta por red lenta), solo el
    // primero que encuentra sesion_activa=true incrementa session_version
    // (invalidando inmediatamente cualquier copia del JWT previo, H-AUT-01),
    // marca sesion_activa=false y registra el evento "logout".
    let usuarioCerrado = null;
    await sequelize.transaction(async (t) => {
      const usuario = await Usuario.findByPk(req.usuario.id, { transaction: t, lock: t.LOCK.UPDATE });
      if (usuario && usuario.sesion_activa) {
        usuario.sesion_activa = false;
        usuario.session_version = (usuario.session_version || 0) + 1;
        usuario.motivo_sesion_cerrada = null;
        await usuario.save({ transaction: t });

        usuarioCerrado = {
          id: usuario.id,
          nombre: usuario.nombre,
          rol: usuario.rol,
        };
      }
    });

    if (usuarioCerrado) {
      await registrarAuditoria({
        accion: 'logout',
        entidad: 'Sesion',
        registro_id: String(usuarioCerrado.id),
        resultado: 'exito',
        usuario_id: usuarioCerrado.id,
        nombre_usuario: usuarioCerrado.nombre,
        rol: usuarioCerrado.rol,
        req,
      });
    }

    return res.status(200).json({ mensaje: 'Sesión cerrada correctamente' });
  } catch (err) {
    console.error('Error en logout:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// Endpoint liviano usado por el frontend (heartbeat) para detectar, sin esperar
// a la próxima acción del usuario, que la sesión fue invalidada (cuenta
// desactivada, cambio de contraseña, cierre forzado o login en otro lugar).
const me = async (req, res) => {
  try {
    const usuario = await Usuario.findByPk(req.usuario.id);
    if (!usuario) {
      return res.status(404).json({ mensaje: 'Usuario no encontrado' });
    }
    return res.status(200).json(presentarUsuario(usuario));
  } catch (err) {
    console.error('Error en me:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Reset de contraseña ─────────────────────────────────────────────────────

const validatePassword = (password) => {
  if (typeof password !== 'string') return 'Debe ser un texto válido';
  if (password.length < 7) return 'Debe tener al menos 7 caracteres';
  if (!/[A-Z]/.test(password)) return 'Debe contener una mayúscula';
  if (!/[a-z]/.test(password)) return 'Debe contener una minúscula';
  if (!/\d/.test(password)) return 'Debe contener un dígito';
  return null;
};

// Código CSPRNG de 6 dígitos (DEC-AUT-02): reemplaza Math.random() de 4 dígitos.
const generarCodigoRecuperacion = () => crypto.randomInt(100000, 1000000).toString();

// Mismo mensaje y status (200) exista o no la cuenta, e incluso ante fallo SMTP:
// revelar la diferencia (con 404 o 500) permite enumerar qué correos están
// registrados probando contra este endpoint sin contraseña (DEC-AUT-02).
const MSG_FORGOT_PASSWORD =
  'Si el correo está registrado en una cuenta activa, recibirás un código de 6 dígitos en los próximos minutos.';

const forgotPassword = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const rawEmail = body.email;

    if (typeof rawEmail !== 'string' || !rawEmail.trim()) {
      return res.status(400).json({ mensaje: 'El correo electrónico es requerido' });
    }

    const email = rawEmail.trim().toLowerCase();

    const usuario = await Usuario.findOne({
      where: {
        [Op.and]: [
          whereEmailExacto(email),
          { activo: true },
        ],
      },
    });
    if (!usuario) {
      await registrarAuditoria({
        accion: 'reset_solicitado',
        entidad: 'Sesion',
        resultado: 'exito',
        usuario_id: null,
        req,
        detalle: 'estado=solicitud_procesada',
      });
      return res.status(200).json({ mensaje: MSG_FORGOT_PASSWORD });
    }

    const codigo = generarCodigoRecuperacion();
    const codigoHash = await bcrypt.hash(codigo, 10);

    // Persistir SIEMPRE el hash y la expiración en PostgreSQL ANTES de invocar SMTP:
    // evita códigos fantasma enviados por correo que nunca quedaron guardados en BD (DEC-AUT-02).
    usuario.reset_code = codigoHash;
    usuario.reset_expiry = new Date(Date.now() + 15 * 60 * 1000);
    usuario.reset_used = false;
    await usuario.save();

    try {
      await mailService.enviarCorreo({
        para: email,
        asunto: 'Código de recuperación - Minimarket',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto;">
            <h2 style="color: #6366f1;">Recuperación de contraseña</h2>
            <p>Usa el siguiente código de 6 dígitos para restablecer tu contraseña:</p>
            <div style="font-size: 36px; font-family: monospace; letter-spacing: 8px; color: #6366f1; text-align: center; padding: 16px; background: #f5f3ff; border-radius: 8px; margin: 16px 0;">
              ${codigo}
            </div>
            <p style="color: #666;">Este código expirará en <strong>15 minutos</strong>.</p>
            <p style="color: #999; font-size: 12px;">Si no solicitaste este cambio, ignora este mensaje.</p>
          </div>
        `,
      });
    } catch (mailErr) {
      // Log técnico únicamente (sin correo ni código — Ley N.° 29733 / DEC-AUT-02).
      // Se responde igualmente 200 genérico para no crear un oráculo 500 de existencia de cuenta.
      console.error(
        'Error SMTP al enviar código de recuperación:',
        mailErr?.code || mailErr?.name || 'SMTP_ERROR'
      );
    }

    await registrarAuditoria({
      accion: 'reset_solicitado',
      entidad: 'Sesion',
      registro_id: String(usuario.id),
      resultado: 'exito',
      usuario_id: usuario.id,
      nombre_usuario: usuario.nombre,
      rol: usuario.rol,
      req,
      detalle: 'estado=codigo_generado',
    });

    return res.status(200).json({ mensaje: MSG_FORGOT_PASSWORD });
  } catch (err) {
    console.error('Error en forgotPassword:', err?.code || err?.name || 'INTERNAL_ERROR');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const resetPassword = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { email: rawEmail, codigo, password_nueva } = body;

    if (typeof rawEmail !== 'string' || !rawEmail.trim()) {
      return res.status(400).json({ mensaje: 'El correo electrónico es requerido' });
    }

    if (typeof codigo !== 'string' || !/^\d{6}$/.test(codigo)) {
      return res.status(400).json({ mensaje: 'El código debe tener exactamente 6 dígitos' });
    }

    if (typeof password_nueva !== 'string') {
      return res.status(400).json({ mensaje: 'La nueva contraseña es requerida' });
    }

    const passwordError = validatePassword(password_nueva);
    if (passwordError) {
      return res.status(400).json({ mensaje: `Contraseña inválida: ${passwordError}` });
    }

    const email = rawEmail.trim().toLowerCase();

    const usuario = await Usuario.findOne({
      where: {
        [Op.and]: [
          whereEmailExacto(email),
          { activo: true },
        ],
      },
    });
    if (!usuario) {
      await registrarAuditoria({
        accion: 'reset_completado',
        entidad: 'Sesion',
        resultado: 'fallo',
        usuario_id: null,
        req,
        detalle: 'motivo=codigo_invalido',
      });
      return res.status(400).json({ mensaje: 'Código inválido o expirado' });
    }

    // Sin código de recuperación activo no se incrementan intentos fallidos ni se
    // bloquea la cuenta: evita DoS no autenticado contra cuentas activas (H-AUT-22).
    if (!usuario.reset_code) {
      await registrarAuditoria({
        accion: 'reset_completado',
        entidad: 'Sesion',
        registro_id: String(usuario.id),
        resultado: 'fallo',
        usuario_id: usuario.id,
        nombre_usuario: usuario.nombre,
        rol: usuario.rol,
        req,
        detalle: 'motivo=sin_codigo_activo',
      });
      return res.status(400).json({ mensaje: 'Código inválido o expirado' });
    }

    // Mismo candado que login(): protege el código de 6 dígitos frente a fuerza
    // bruta distribuida dentro de la ventana de 15 minutos.
    if (usuario.bloqueo_hasta && new Date() < new Date(usuario.bloqueo_hasta)) {
      await registrarAuditoria({
        accion: 'cuenta_bloqueada',
        entidad: 'Sesion',
        registro_id: String(usuario.id),
        resultado: 'denegado',
        usuario_id: usuario.id,
        nombre_usuario: usuario.nombre,
        rol: usuario.rol,
        req,
        detalle: 'motivo_bloqueo=cuenta_bloqueada_temporal',
      });
      const minutosRestantes = Math.ceil((new Date(usuario.bloqueo_hasta) - new Date()) / 60000);
      return res.status(401).json({
        mensaje: `Cuenta bloqueada temporalmente. Intente en ${minutosRestantes} minuto${minutosRestantes !== 1 ? 's' : ''}.`,
      });
    }

    const codigoValido = await bcrypt.compare(codigo, usuario.reset_code);
    if (!codigoValido) {
      usuario.intentos_fallidos = (usuario.intentos_fallidos || 0) + 1;
      const seBloqueo = usuario.intentos_fallidos >= INTENTOS_MAX;
      if (seBloqueo) {
        usuario.bloqueo_hasta = new Date(Date.now() + BLOQUEO_MINUTOS * 60 * 1000);
        usuario.intentos_fallidos = 0;
      }
      await usuario.save();
      await registrarAuditoria({
        accion: 'reset_completado',
        entidad: 'Sesion',
        registro_id: String(usuario.id),
        resultado: 'fallo',
        usuario_id: usuario.id,
        nombre_usuario: usuario.nombre,
        rol: usuario.rol,
        req,
        detalle: 'motivo=codigo_invalido',
      });
      if (seBloqueo) {
        await registrarAuditoria({
          accion: 'cuenta_bloqueada',
          entidad: 'Sesion',
          registro_id: String(usuario.id),
          resultado: 'denegado',
          usuario_id: usuario.id,
          nombre_usuario: usuario.nombre,
          rol: usuario.rol,
          req,
          detalle: 'motivo_bloqueo=5_intentos',
        });
      }
      return res.status(400).json({ mensaje: 'Código inválido o expirado' });
    }

    if (usuario.reset_used) {
      await registrarAuditoria({
        accion: 'reset_completado',
        entidad: 'Sesion',
        registro_id: String(usuario.id),
        resultado: 'fallo',
        usuario_id: usuario.id,
        nombre_usuario: usuario.nombre,
        rol: usuario.rol,
        req,
        detalle: 'motivo=codigo_usado',
      });
      return res.status(400).json({ mensaje: 'Este código ya fue utilizado' });
    }

    if (!usuario.reset_expiry || new Date() > usuario.reset_expiry) {
      await registrarAuditoria({
        accion: 'reset_completado',
        entidad: 'Sesion',
        registro_id: String(usuario.id),
        resultado: 'fallo',
        usuario_id: usuario.id,
        nombre_usuario: usuario.nombre,
        rol: usuario.rol,
        req,
        detalle: 'motivo=codigo_expirado',
      });
      return res.status(400).json({ mensaje: 'El código ha expirado' });
    }

    const mismaPassword = await bcrypt.compare(password_nueva, usuario.password_hash);
    if (mismaPassword) {
      await registrarAuditoria({
        accion: 'reset_completado',
        entidad: 'Sesion',
        registro_id: String(usuario.id),
        resultado: 'fallo',
        usuario_id: usuario.id,
        nombre_usuario: usuario.nombre,
        rol: usuario.rol,
        req,
        detalle: 'motivo=misma_password',
      });
      return res.status(400).json({ mensaje: 'La nueva contraseña debe ser diferente a la actual' });
    }

    usuario.password_hash = await bcrypt.hash(password_nueva, 10);
    usuario.reset_code = null;
    usuario.reset_expiry = null;
    usuario.reset_used = false;
    usuario.intentos_fallidos = 0;
    usuario.bloqueo_hasta = null;
    usuario.motivo_sesion_cerrada = 'Cambio de contraseña';
    usuario.session_version = (usuario.session_version || 0) + 1;
    usuario.sesion_activa = false;
    await usuario.save();

    await registrarAuditoria({
      accion: 'reset_completado',
      entidad: 'Sesion',
      registro_id: String(usuario.id),
      resultado: 'exito',
      usuario_id: usuario.id,
      nombre_usuario: usuario.nombre,
      rol: usuario.rol,
      req,
      detalle: 'sesion_revocada=true',
    });

    return res.status(200).json({ success: true, mensaje: 'Contraseña actualizada correctamente' });
  } catch (err) {
    console.error('Error en resetPassword:', err?.code || err?.name || 'INTERNAL_ERROR');
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = {
  login,
  logout,
  me,
  forgotPassword,
  resetPassword,
  validatePassword,
  generarCodigoRecuperacion,
  JWT_EXPIRES_IN,
  MSG_FORGOT_PASSWORD,
};
