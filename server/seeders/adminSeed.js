/**
 * adminSeed.js
 * Bootstrap manual por CLI para crear la cuenta administrativa inicial sin
 * credenciales hardcodeadas en código (CHG-02 / H-USU-20).
 *
 * Nunca se invoca automáticamente al arrancar server/app.js ni api/index.js.
 * Requiere variables explícitas:
 *   BOOTSTRAP_ADMIN_EMAIL
 *   BOOTSTRAP_ADMIN_PASSWORD (mín. 7 caracteres, mayúscula, minúscula y dígito)
 * Opcionales:
 *   BOOTSTRAP_ADMIN_NAME (default: 'SuperAdmin Inicial')
 *   BOOTSTRAP_ADMIN_ROLE ('SuperAdmin' | 'Administrador', default: 'SuperAdmin')
 */

const path = require('path');

if (process.env.NODE_ENV !== 'test') {
  require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
}

const bcrypt = require('bcryptjs');
const { sequelize, Usuario } = require('../models');

const ROLES_PERMITIDOS = new Set(['SuperAdmin', 'Administrador']);

const validarComplejidad = (password) =>
  typeof password === 'string' &&
  password.length >= 7 &&
  /[A-Z]/.test(password) &&
  /[a-z]/.test(password) &&
  /\d/.test(password);

const seedAdmin = async (env = process.env) => {
  const email = (env.BOOTSTRAP_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = env.BOOTSTRAP_ADMIN_PASSWORD || '';
  const nombre = (env.BOOTSTRAP_ADMIN_NAME || 'SuperAdmin Inicial').trim();
  const rol = (env.BOOTSTRAP_ADMIN_ROLE || 'SuperAdmin').trim();

  if (!email || !password) {
    throw new Error(
      'Bootstrap rechazado: define BOOTSTRAP_ADMIN_EMAIL y BOOTSTRAP_ADMIN_PASSWORD (no existen credenciales por defecto en código).'
    );
  }

  if (!ROLES_PERMITIDOS.has(rol)) {
    throw new Error(`Rol no permitido para bootstrap: ${rol}. Usa 'SuperAdmin' o 'Administrador'.`);
  }

  if (!validarComplejidad(password)) {
    throw new Error(
      'BOOTSTRAP_ADMIN_PASSWORD debe tener al menos 7 caracteres, una mayúscula, una minúscula y un dígito.'
    );
  }

  const existente = await Usuario.findOne({ where: { email } });
  if (existente) {
    console.log(`ℹ️  Ya existe un usuario con correo ${email}; no se realizaron cambios.`);
    return { created: false, email, rol: existente.rol };
  }

  const password_hash = await bcrypt.hash(password, 10);
  await Usuario.create({
    nombre,
    email,
    password_hash,
    rol,
    activo: true,
  });

  console.log(`✅ Usuario inicial (${rol}) creado para ${email}`);
  return { created: true, email, rol };
};

if (require.main === module) {
  (async () => {
    try {
      await sequelize.authenticate();
      await seedAdmin(process.env);
      process.exitCode = 0;
    } catch (err) {
      console.error('❌ Error en bootstrap de administrador:', err.message);
      process.exitCode = 1;
    } finally {
      await sequelize.close();
    }
  })();
}

module.exports = seedAdmin;
