const { DataTypes, Op } = require('sequelize');
const sequelize = require('../config/db');

const PagoFlow = sequelize.define('PagoFlow', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  usuario_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'usuarios',
      key: 'id',
    },
  },
  turno_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'turnos',
      key: 'id',
    },
  },
  venta_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'ventas',
      key: 'id',
    },
  },
  commerce_order: {
    type: DataTypes.STRING(64),
    allowNull: false,
    unique: true,
  },
  flow_token: {
    type: DataTypes.STRING(128),
    allowNull: false,
    unique: true,
  },
  flow_order: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  proveedor_pago: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'Flow' },
  en_espera_desde: DataTypes.DATE,
  venta_alternativa_id: DataTypes.INTEGER,
  mp_order_id: { type: DataTypes.STRING(64), allowNull: true, unique: true },
  checkout_url: {
    type: DataTypes.STRING(512),
    allowNull: false,
  },
  monto: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
  },
  moneda: {
    type: DataTypes.STRING(10),
    allowNull: false,
    defaultValue: 'PEN',
  },
  email_pagador: {
    type: DataTypes.STRING(255),
    allowNull: false,
  },
  email_pagador_explicito: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  flow_reembolso_clave: {
    type: DataTypes.UUID,
    unique: true,
  },
  estado: {
    type: DataTypes.STRING(30),
    allowNull: false,
    defaultValue: 'Pendiente',
  },
  flow_status: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  flow_medio_pago: {
    type: DataTypes.STRING(80),
    allowNull: true,
  },
  motivo_conflicto: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  flow_reembolso_id: {
    type: DataTypes.STRING(64),
    allowNull: true,
  },
  flow_reembolso_estado: {
    type: DataTypes.STRING(30),
    allowNull: true,
  },
  idempotency_key: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  payload_venta: {
    type: DataTypes.JSONB,
    allowNull: false,
  },
  confirmado_en: {
    type: DataTypes.DATE,
    allowNull: true,
  },
}, {
  tableName: 'pagos_flow',
  timestamps: true,
  indexes: [
    {
      unique: true,
      fields: ['idempotency_key'],
      where: { idempotency_key: { [Op.ne]: null } },
      name: 'pagos_flow_idempotency_key_unique',
    },
    {
      fields: ['turno_id', 'estado'],
      name: 'idx_pagos_flow_turno_estado',
    },
  ],
});

module.exports = PagoFlow;
