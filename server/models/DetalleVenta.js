const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const DetalleVenta = sequelize.define('DetalleVenta', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  venta_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'ventas',
      key: 'id',
    },
  },
  producto_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'productos',
      key: 'id',
    },
  },
  // Siempre en unidades base del producto — es lo único que usan
  // consumirStockFIFO, revertirConsumo y los reportes.
  cantidad: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  precio_unitario: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
  },
  subtotal: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
  },
  producto_nombre_snapshot: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  producto_marca_snapshot: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },
}, {
  tableName: 'detalle_ventas',
  timestamps: true,
});

module.exports = DetalleVenta;
