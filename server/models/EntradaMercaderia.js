const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const EntradaMercaderia = sequelize.define('EntradaMercaderia', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  producto_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'productos',
      key: 'id',
    },
  },
  proveedor_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'proveedores',
      key: 'id',
    },
  },
  cantidad: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  cantidad_restante: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  usuario_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'usuarios',
      key: 'id',
    },
  },
  solicitud_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'solicitudes_reposicion',
      key: 'id',
    },
  },
  ajuste_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'ajustes_inventario',
      key: 'id',
    },
  },
  fecha_vencimiento: {
    type: DataTypes.DATEONLY,
    allowNull: true,
  },
  // Las entradas anteriores mezclaban códigos generados y de fabricante.
  origen_registrado: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  bloqueado: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  historial_bloqueo: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
  codigo_lote: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  clave_recepcion: {
    type: DataTypes.UUID,
    allowNull: true,
  },
  costo_unitario: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
  },
}, {
  tableName: 'entradas_mercaderia',
  timestamps: true,
  indexes: [{ name: 'entradas_usuario_clave_recepcion', unique: true, fields: ['usuario_id', 'clave_recepcion'] }],
});

module.exports = EntradaMercaderia;
