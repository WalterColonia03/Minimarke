const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const MovimientoCaja = sequelize.define('MovimientoCaja', {
  turno_id:    { type: DataTypes.INTEGER, allowNull: false },
  tipo:        { type: DataTypes.ENUM('Apertura', 'Venta', 'Ingreso', 'Egreso', 'Anulacion'), allowNull: false },
  descripcion: { type: DataTypes.STRING, allowNull: true },
  metodo:      { type: DataTypes.ENUM('Efectivo', 'Yape', 'Flow', 'NA'), allowNull: false, defaultValue: 'NA' },
  monto:       { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  venta_id:    { type: DataTypes.INTEGER, allowNull: true },
  usuario_id:  { type: DataTypes.INTEGER, allowNull: false },
  flow_sin_confirmar: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
}, {
  tableName: 'movimientos_caja',
  defaultScope: { where: { flow_sin_confirmar: false } },
  timestamps: true,
  updatedAt: false,
});

module.exports = MovimientoCaja;
