const { DataTypes, Op } = require('sequelize');
const sequelize = require('../config/db');

const Venta = sequelize.define('Venta', {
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
  cliente_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'clientes',
      key: 'id',
    },
  },
  // Turno de caja bajo el cual se registró la venta. Se permite NULL a nivel de
  // columna únicamente para que el ALTER TABLE no falle sobre ventas históricas
  // ya existentes; para ventas nuevas el controller siempre lo exige y lo
  // completa (ver venta.controller.js).
  turno_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'turnos',
      key: 'id',
    },
  },
  metodo_pago: {
    type: DataTypes.ENUM('Efectivo', 'Yape', 'Flow'),
    allowNull: false,
  },
  monto_total: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
  },
  monto_recibido: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
  },
  monto_yape: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
  },
  monto_efectivo: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
  },
  vuelto: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
  },
  tipo_comprobante: {
    type: DataTypes.ENUM('Boleta', 'Factura'),
    defaultValue: 'Boleta',
  },
  // Correlativo real asignado al crear la venta (ver venta.controller.js),
  // junto con la serie vigente en ese momento — se guarda la serie usada
  // (no se recalcula desde Configuracion al mostrarlo) para que un cambio
  // posterior de serie no altere el número ya emitido de una venta pasada.
  // Nulo en ventas anteriores a este cambio (no tienen numeración real);
  // client/src/utils/comprobante.js usa un fallback en ese caso.
  numero_comprobante: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  serie_comprobante: {
    type: DataTypes.STRING(4),
    allowNull: true,
  },
  cliente_dni: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  cliente_tipo_doc: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  cliente_doc: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  cliente_apellidos: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },
  cliente_nombres: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },
  identificacion_solicitada: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  cliente_ruc: {
    type: DataTypes.STRING(11),
    allowNull: true,
  },
  cliente_razon_social: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  cliente_direccion: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  yape_verificado: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
  },
  yape_verificado_por: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'usuarios',
      key: 'id',
    },
  },
  yape_verificado_en: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  // N° de autorización del pago Yape/Plin en IziPay: siempre 6 dígitos
  // numéricos (validado en el controller), null para ventas en Efectivo.
  // Unicidad parcial en PostgreSQL: solo una venta en estado 'Completada'
  // puede tener la misma referencia (permite reutilizar un abono vigente tras
  // anular una venta con metodo_devolucion = 'Reutilizar_Abono' — DEC-VEN-03).
  referencia_pago: {
    type: DataTypes.STRING(6),
    allowNull: true,
  },
  proveedor_pago: { type: DataTypes.STRING(20), allowNull: true },
  flow_order: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  flow_commerce_order: {
    type: DataTypes.STRING(64),
    allowNull: true,
  },
  flow_medio_pago: {
    type: DataTypes.STRING(80),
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
  estado_abono_yape: {
    type: DataTypes.STRING(30),
    allowNull: true,
  },
  metodo_devolucion: {
    type: DataTypes.STRING(30),
    allowNull: true,
  },
  venta_reemplazada_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'ventas',
      key: 'id',
    },
  },
  emisor_nombre_snapshot: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  emisor_ruc_snapshot: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  emisor_direccion_snapshot: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  emisor_telefono_snapshot: {
    type: DataTypes.STRING(50),
    allowNull: true,
  },
  igv_porcentaje_snapshot: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  estado: {
    type: DataTypes.ENUM('Completada', 'Anulada'),
    allowNull: false,
    defaultValue: 'Completada',
  },
  motivo_anulacion: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  anulado_por: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'usuarios',
      key: 'id',
    },
  },
  anulado_en: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  idempotency_key: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
}, {
  tableName: 'ventas',
  timestamps: true,
  indexes: [
    {
      unique: true,
      fields: ['idempotency_key'],
      where: { idempotency_key: { [Op.ne]: null } },
      name: 'ventas_idempotency_key_unique',
    },
    {
      unique: true,
      fields: ['referencia_pago'],
      where: {
        referencia_pago: { [Op.ne]: null },
        estado: 'Completada',
      },
      name: 'ventas_referencia_pago_completada_unique',
    },
    {
      unique: true,
      fields: ['flow_order'],
      where: {
        flow_order: { [Op.ne]: null },
        estado: 'Completada',
      },
      name: 'ventas_flow_order_completada_unique',
    },
  ],
});

module.exports = Venta;
