const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const Cliente = sequelize.define('Cliente', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  nombre: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  dni: {
    type: DataTypes.STRING(8),
    unique: true,
    allowNull: true,
    validate: {
      is: { args: /^\d{8}$/, msg: 'El DNI debe tener 8 dígitos numéricos' },
    },
  },
  // Clientes sin DNI (extranjeros): carné de extranjería, pasaporte, etc.
  // `dni` se mantiene solo para peruanos; estos dos campos cubren cualquier
  // documento y son los que identifican de forma única al cliente.
  tipo_documento: {
    type: DataTypes.STRING(12),
    allowNull: true,
  },
  numero_documento: {
    type: DataTypes.STRING(15),
    allowNull: true,
  },
  email: {
    type: DataTypes.STRING,
    allowNull: true,
  },
}, {
  tableName: 'clientes',
  timestamps: true,
  indexes: [
    { unique: true, fields: ['tipo_documento', 'numero_documento'] },
  ],
});

module.exports = Cliente;
