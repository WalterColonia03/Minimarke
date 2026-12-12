const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const MovimientoCaja = sequelize.define('MovimientoCaja', {
  turno_id:    { type: DataTypes.INTEGER, allowNull: false },
  tipo:        { type: DataTypes.ENUM('Apertura', 'Venta', 'Ingreso', 'Egreso', 'Anulacion', 'DevolucionTransferencia', 'ReembolsoVenta'), allowNull: false },
  descripcion: { type: DataTypes.STRING, allowNull: true },
  metodo:      { type: DataTypes.ENUM('Efectivo', 'Yape', 'NA', 'Plin'), allowNull: false, defaultValue: 'NA' },
  monto:       { type: DataTypes.DECIMAL(10, 2), allowNull: false },
  operacion_id: { type: DataTypes.UUID, unique: true },
  solicitud_hash: { type: DataTypes.STRING(64), allowNull: true },
  // Número de operación Yape/Plin (depósito recibido o reembolso enviado).
  referencia_pago: { type: DataTypes.STRING(30), allowNull: true },
  venta_id:    { type: DataTypes.INTEGER, allowNull: true },
  usuario_id:  { type: DataTypes.INTEGER, allowNull: false },
}, {
  tableName: 'movimientos_caja',
  timestamps: true,
  updatedAt: false,
});

module.exports = MovimientoCaja;
