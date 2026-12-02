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
    type: DataTypes.STRING(20),
    unique: true,
    allowNull: true,
  },
  tipo_documento: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: 'DNI',
    validate: {
      isIn: {
        args: [['DNI', 'RUC', 'CE', 'Pasaporte']],
        msg: 'El tipo de documento debe ser DNI, RUC, CE o Pasaporte',
      },
    },
  },
  apellidos: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },
  nombres: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },
  email: {
    type: DataTypes.STRING,
    allowNull: true,
  },
}, {
  tableName: 'clientes',
  timestamps: true,
});

module.exports = Cliente;
