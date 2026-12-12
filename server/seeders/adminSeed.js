/**
 * adminSeed.js
 * Inserta el usuario administrador inicial si no existe ninguno con rol Administrador.
 * Se ejecuta automáticamente desde app.js tras la sincronización de tablas.
 */

const bcrypt  = require('bcryptjs');
const { Op } = require('sequelize');
const { Usuario } = require('../models');

const seedAdmin = async () => {
  const nombre = process.env.BOOTSTRAP_ADMIN_NAME?.trim();
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  const rol = process.env.BOOTSTRAP_ADMIN_ROLE || 'Administrador';
  const rolesAdministrativos = ['Administrador', 'SuperAdmin'];

  if (!nombre && !email && !password) return;
  if (!nombre || !email || !password || !rolesAdministrativos.includes(rol)) {
    throw new Error('La configuración del administrador inicial está incompleta o tiene un rol inválido.');
  }

  const adminExistente = await Usuario.findOne({
    where: { rol: { [Op.in]: rolesAdministrativos } },
  });
  if (adminExistente) return;

  const password_hash = await bcrypt.hash(password, 10);
  const [usuario, creado] = await Usuario.findOrCreate({
    where: { email },
    defaults: { nombre, password_hash, rol, activo: true },
  });

  if (!creado && !rolesAdministrativos.includes(usuario.rol)) {
    throw new Error('El correo del administrador inicial ya pertenece a un usuario sin rol administrativo.');
  }
  if (creado) console.log('✅ Usuario administrador creado');
};

module.exports = seedAdmin;
