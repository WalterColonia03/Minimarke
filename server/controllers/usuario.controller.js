const bcrypt = require('bcryptjs');
const { Op }  = require('sequelize');

const { sequelize, Usuario, LogAcceso }    = require('../models');
const { presentarUsuario, presentarLista } = require('../presenters/usuario.presenter');
const { validatePassword }                 = require('./auth.controller');

const ROLES_VALIDOS = ['Administrador', 'Vendedor', 'Almacenero', 'Gerente'];

// Igualdad exacta insensible a mayúsculas sin comodines SQL (% o _) de Op.iLike.
const whereEmailExacto = (emailNormalizado) =>
  sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), emailNormalizado);

// ─── Listar todos los usuarios ────────────────────────────────────────────────
const listar = async (req, res) => {
  try {
    const usuarios = await Usuario.findAll();
    return res.status(200).json(presentarLista(usuarios));
  } catch (err) {
    console.error('Error en listar usuarios:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Obtener un usuario por ID ────────────────────────────────────────────────
const obtener = async (req, res) => {
  try {
    const usuario = await Usuario.findByPk(req.params.id);
    if (!usuario) {
      return res.status(404).json({ mensaje: 'Usuario no encontrado' });
    }
    return res.status(200).json(presentarUsuario(usuario));
  } catch (err) {
    console.error('Error en obtener usuario:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Crear usuario ────────────────────────────────────────────────────────────
const crear = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { password, rol } = body;
    const nombre = typeof body.nombre === 'string' ? body.nombre.trim() : '';
    // Normalizado a minúsculas: si no, "Marlon@Gmail.com" y "marlon@gmail.com"
    // quedarían como dos cuentas distintas y el login (que compara sin
    // distinguir mayúsculas) generaría resultados confusos.
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!nombre) {
      return res.status(400).json({ mensaje: 'El nombre es requerido' });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ mensaje: 'El email no es válido' });
    }
    if (typeof password !== 'string' || !password) {
      return res.status(400).json({ mensaje: 'La contraseña es requerida' });
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      return res.status(400).json({ mensaje: `Contraseña inválida: ${passwordError}` });
    }
    if (!ROLES_VALIDOS.includes(rol)) {
      return res.status(400).json({ mensaje: `El rol debe ser uno de: ${ROLES_VALIDOS.join(', ')}` });
    }

    // Verificar email duplicado (igualdad exacta insensible a mayúsculas)
    const existe = await Usuario.findOne({ where: { [Op.and]: [whereEmailExacto(email)] } });
    if (existe) {
      return res.status(400).json({ mensaje: 'El email ya está registrado' });
    }

    const password_hash = await bcrypt.hash(password, 10);

    const nuevo = await Usuario.create({
      nombre,
      email,
      password_hash,
      rol,
      activo: true,
    });

    return res.status(201).json(presentarUsuario(nuevo));
  } catch (err) {
    console.error('Error en crear usuario:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Actualizar usuario ───────────────────────────────────────────────────────
const actualizar = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { nombre: rawNombre, rol } = body;

    let nombreNormalizado;
    if (rawNombre !== undefined) {
      if (typeof rawNombre !== 'string' || !rawNombre.trim()) {
        return res.status(400).json({ mensaje: 'El nombre es requerido' });
      }
      nombreNormalizado = rawNombre.trim();
    }

    let email;
    if (body.email !== undefined) {
      if (typeof body.email !== 'string') {
        return res.status(400).json({ mensaje: 'El email no es válido' });
      }
      email = body.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).json({ mensaje: 'El email no es válido' });
      }
    }

    let rolNormalizado;
    if (rol !== undefined) {
      if (typeof rol !== 'string' || !rol.trim()) {
        return res.status(400).json({ mensaje: `El rol debe ser uno de: ${ROLES_VALIDOS.join(', ')}` });
      }
      rolNormalizado = rol.trim();
    }

    const resultado = await sequelize.transaction(async (t) => {
      const usuario = await Usuario.findByPk(req.params.id, { transaction: t, lock: t.LOCK.UPDATE });
      if (!usuario) {
        return { status: 404, body: { mensaje: 'Usuario no encontrado' } };
      }

      if (email !== undefined && email !== usuario.email.toLowerCase()) {
        const emailEnUso = await Usuario.findOne({
          where: {
            [Op.and]: [
              whereEmailExacto(email),
              { id: { [Op.ne]: usuario.id } },
            ],
          },
          transaction: t,
        });
        if (emailEnUso) {
          return { status: 400, body: { mensaje: 'El email ya está en uso por otro usuario' } };
        }
      }

      // Si rol no cambia (ej. se reenvía 'SuperAdmin' sin querer tocarlo), no se
      // valida contra ROLES_VALIDOS para permitir editar nombre/email del SuperAdmin.
      const rolCambio = rolNormalizado !== undefined && rolNormalizado !== usuario.rol;
      if (rolCambio) {
        if (!ROLES_VALIDOS.includes(rolNormalizado)) {
          return { status: 400, body: { mensaje: `El rol debe ser uno de: ${ROLES_VALIDOS.join(', ')}` } };
        }

        // Impedir degradar al último SuperAdmin activo (H-USU-21)
        if (usuario.rol === 'SuperAdmin' && usuario.activo) {
          const otrosSuperAdminsActivos = await Usuario.count({
            where: {
              rol: 'SuperAdmin',
              activo: true,
              id: { [Op.ne]: usuario.id },
            },
            transaction: t,
          });
          if (otrosSuperAdminsActivos === 0) {
            return {
              status: 400,
              body: { mensaje: 'No se puede cambiar el rol del último SuperAdmin activo' },
            };
          }
        }
      }

      // Actualizar solo los campos que vienen en el body
      if (nombreNormalizado !== undefined) usuario.nombre = nombreNormalizado;
      if (email !== undefined) usuario.email = email;
      if (rolNormalizado !== undefined) usuario.rol = rolNormalizado;

      // DEC-AUT-01: al cambiar el rol se revoca la sesión activa de inmediato para
      // que el usuario vuelva a iniciar sesión con los permisos y menú del nuevo rol.
      if (rolCambio) {
        usuario.session_version = (usuario.session_version || 0) + 1;
        usuario.sesion_activa = false;
        usuario.motivo_sesion_cerrada = 'Cambio de rol por SuperAdmin';
      }

      await usuario.save({ transaction: t });

      return { status: 200, body: presentarUsuario(usuario) };
    });

    return res.status(resultado.status).json(resultado.body);
  } catch (err) {
    console.error('Error en actualizar usuario:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Cambiar contraseña (usuario autenticado, solo la propia) ─────────────────
const cambiarPassword = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { password_actual, password_nueva } = body;

    if (typeof password_actual !== 'string' || !password_actual) {
      return res.status(400).json({ mensaje: 'La contraseña actual es requerida' });
    }
    if (typeof password_nueva !== 'string' || !password_nueva) {
      return res.status(400).json({ mensaje: 'La nueva contraseña es requerida' });
    }

    const passwordError = validatePassword(password_nueva);
    if (passwordError) {
      return res.status(400).json({ mensaje: `Contraseña inválida: ${passwordError}` });
    }

    // El usuario viene del token (req.usuario.id inyectado por verificarToken)
    const usuario = await Usuario.findByPk(req.usuario.id);
    if (!usuario) {
      return res.status(404).json({ mensaje: 'Usuario no encontrado' });
    }

    const passwordValida = await bcrypt.compare(password_actual, usuario.password_hash);
    if (!passwordValida) {
      return res.status(401).json({ mensaje: 'Contraseña actual incorrecta' });
    }

    const mismaPassword = await bcrypt.compare(password_nueva, usuario.password_hash);
    if (mismaPassword) {
      return res.status(400).json({ mensaje: 'La nueva contraseña debe ser diferente a la actual' });
    }

    usuario.password_hash = await bcrypt.hash(password_nueva, 10);
    usuario.motivo_sesion_cerrada = 'Cambio de contraseña';
    usuario.session_version = (usuario.session_version || 0) + 1;
    // Libera el cupo de sesión: si no, la propia cuenta quedaría bloqueada para
    // volver a iniciar sesión (login() rechaza si sesion_activa sigue en true).
    usuario.sesion_activa = false;
    await usuario.save();

    await LogAcceso.create({
      usuario_id:     usuario.id,
      nombre_usuario: usuario.nombre,
      rol:            usuario.rol,
      tipo:           'Logout',
      fecha_hora:     new Date(),
      detalle: 'Sesión cerrada: cambio de contraseña',
    });

    return res.status(200).json({ mensaje: 'Contraseña actualizada correctamente' });
  } catch (err) {
    console.error('Error en cambiarPassword:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Forzar cierre de sesión (invalida cualquier token ya emitido) ────────────
const forzarCierreSesion = async (req, res) => {
  try {
    const usuario = await Usuario.findByPk(req.params.id);
    if (!usuario) {
      return res.status(404).json({ mensaje: 'Usuario no encontrado' });
    }

    usuario.motivo_sesion_cerrada = 'Cierre forzado por SuperAdmin';
    usuario.session_version = (usuario.session_version || 0) + 1;
    // Libera el cupo para que la cuenta pueda volver a iniciar sesión de inmediato.
    usuario.sesion_activa = false;
    await usuario.save();

    await LogAcceso.create({
      usuario_id:     usuario.id,
      nombre_usuario: usuario.nombre,
      rol:            usuario.rol,
      tipo:           'Logout',
      fecha_hora:     new Date(),
      detalle: 'Cierre forzado por SuperAdmin',
    });

    return res.status(200).json({ mensaje: 'Sesiones cerradas correctamente' });
  } catch (err) {
    console.error('Error en forzarCierreSesion:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Desactivar usuario (soft delete) ────────────────────────────────────────
const desactivar = async (req, res) => {
  try {
    const resultado = await sequelize.transaction(async (t) => {
      const usuario = await Usuario.findByPk(req.params.id, { transaction: t, lock: t.LOCK.UPDATE });
      if (!usuario) {
        return { status: 404, body: { mensaje: 'Usuario no encontrado' } };
      }

      if (usuario.id === req.usuario.id) {
        return { status: 400, body: { mensaje: 'No puedes desactivar tu propia cuenta' } };
      }

      // Impedir desactivar al último SuperAdmin activo (H-USU-21)
      if (usuario.rol === 'SuperAdmin' && usuario.activo) {
        const otrosSuperAdminsActivos = await Usuario.count({
          where: {
            rol: 'SuperAdmin',
            activo: true,
            id: { [Op.ne]: usuario.id },
          },
          transaction: t,
        });
        if (otrosSuperAdminsActivos === 0) {
          return {
            status: 400,
            body: { mensaje: 'No se puede desactivar al último SuperAdmin activo' },
          };
        }
      }

      const teniaSesionActiva = usuario.sesion_activa;
      usuario.activo = false;
      usuario.sesion_activa = false;
      // Revoca de inmediato cualquier JWT emitido antes de la baja, incluso si
      // la cuenta se reactiva posteriormente (H-AUT-01).
      usuario.session_version = (usuario.session_version || 0) + 1;
      usuario.motivo_sesion_cerrada = null;
      await usuario.save({ transaction: t });

      if (teniaSesionActiva) {
        await LogAcceso.create({
          usuario_id:     usuario.id,
          nombre_usuario: usuario.nombre,
          rol:            usuario.rol,
          tipo:           'Logout',
          fecha_hora:     new Date(),
          detalle: 'Sesión cerrada: usuario desactivado',
        }, { transaction: t });
      }

      return { status: 200, body: { mensaje: 'Usuario desactivado' } };
    });

    return res.status(resultado.status).json(resultado.body);
  } catch (err) {
    console.error('Error en desactivar usuario:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// ─── Reactivar usuario ────────────────────────────────────────────────────────
const reactivar = async (req, res) => {
  try {
    const usuario = await Usuario.findByPk(req.params.id);
    if (!usuario) {
      return res.status(404).json({ mensaje: 'Usuario no encontrado' });
    }

    usuario.activo = true;
    // Si quedó desactivado mientras estaba bloqueado por intentos fallidos,
    // sin esto seguiría bloqueado hasta que bloqueo_hasta expirara solo.
    usuario.intentos_fallidos = 0;
    usuario.bloqueo_hasta = null;
    await usuario.save();

    return res.status(200).json({ mensaje: 'Usuario reactivado' });
  } catch (err) {
    console.error('Error en reactivar usuario:', err);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = {
  listar,
  obtener,
  crear,
  actualizar,
  cambiarPassword,
  forzarCierreSesion,
  desactivar,
  reactivar,
};
