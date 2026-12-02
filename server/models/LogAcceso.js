const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const LogAcceso = sequelize.define('LogAcceso', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  usuario_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'usuarios',
      key: 'id',
    },
  },
  nombre_usuario: {
    type: DataTypes.STRING(255),
    allowNull: true,
    defaultValue: 'Sin identificar',
  },
  rol: {
    type: DataTypes.STRING(255),
    allowNull: true,
    defaultValue: 'Sin identificar',
  },
  tipo: {
    type: DataTypes.STRING(60),
    allowNull: false,
    defaultValue: 'Otro',
  },
  accion: {
    type: DataTypes.STRING(60),
    allowNull: false,
    defaultValue: 'otro',
  },
  ip: {
    type: DataTypes.STRING(45),
    allowNull: true,
  },
  entidad: {
    type: DataTypes.STRING(40),
    allowNull: true,
  },
  registro_id: {
    type: DataTypes.STRING(64),
    allowNull: true,
  },
  resultado: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: 'exito',
  },
  categoria_retencion: {
    type: DataTypes.STRING(30),
    allowNull: false,
    defaultValue: 'datos_personales_art46_3',
  },
  retener_hasta: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  fecha_hora: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
  },
  detalle: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  detalle_tecnico: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
}, {
  tableName: 'logs_acceso',
  timestamps: false,
});

module.exports = LogAcceso;
