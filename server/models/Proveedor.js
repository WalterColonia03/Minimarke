const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const Proveedor = sequelize.define('Proveedor', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  nombre: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  ruc: {
    type: DataTypes.STRING(11),
    unique: true,
    allowNull: false,
    validate: {
      is: { args: /^\d{11}$/, msg: 'El RUC debe tener 11 dígitos numéricos' },
    },
  },
  contacto: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  activo: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
  alta_manual: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  verificacion_sunat_estado: {
    type: DataTypes.STRING(30),
    allowNull: false,
    defaultValue: 'verificado',
    validate: {
      isIn: [['verificado', 'pendiente_verificacion']],
    },
  },
  motivo_alta_manual: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  autorizado_manual_por: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'usuarios',
      key: 'id',
    },
  },
  autorizado_manual_en: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  tableName: 'proveedores',
  timestamps: true,
});

module.exports = Proveedor;
