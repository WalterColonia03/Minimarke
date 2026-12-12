/**
 * Apply the additive schema required by branch integration/produccion-segura.
 * This script does not seed data or alter existing business values.
 *
 * Run from the repository root only after checking DATABASE_URL:
 *   node server/scripts/migrar_integracion_segura.js --confirmar-esquema
 *
 * Enum extensions are intentionally applied before the transactional column
 * changes because PostgreSQL enum additions cannot be used until committed on
 * older server versions. Re-running the script is safe.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '..', '.env') });
const { DataTypes, QueryTypes } = require('sequelize');
const sequelize = require('../config/db');

const confirmar = process.argv.includes('--confirmar-esquema');
const COLUMNAS = {
  configuracion: {
    qr_pago: { type: DataTypes.TEXT, allowNull: true },
    monto_minimo_apertura: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 500 },
  },
  clientes: {
    tipo_documento: { type: DataTypes.STRING(12), allowNull: true },
    numero_documento: { type: DataTypes.STRING(15), allowNull: true },
  },
  ventas: {
    monto_plin: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    devolucion_transferencia: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    operacion_id: { type: DataTypes.UUID, allowNull: true },
    solicitud_hash: { type: DataTypes.STRING(64), allowNull: true },
    cliente_tipo_documento: { type: DataTypes.STRING(12), allowNull: true },
    cliente_numero_documento: { type: DataTypes.STRING(15), allowNull: true },
    cliente_nombre: { type: DataTypes.STRING, allowNull: true },
  },
  turnos: {
    monto_esperado_plin: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    monto_contado_plin: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
    diferencia_plin: { type: DataTypes.DECIMAL(10, 2), allowNull: true },
  },
  movimientos_caja: {
    operacion_id: { type: DataTypes.UUID, allowNull: true },
    solicitud_hash: { type: DataTypes.STRING(64), allowNull: true },
    referencia_pago: { type: DataTypes.STRING(30), allowNull: true },
  },
  entradas_mercaderia: {
    clave_recepcion: { type: DataTypes.UUID, allowNull: true },
  },
};

const agregarColumnas = async (queryInterface, transaction) => {
  for (const [tabla, columnas] of Object.entries(COLUMNAS)) {
    const existentes = await queryInterface.describeTable(tabla, { transaction });
    for (const [columna, definicion] of Object.entries(columnas)) {
      if (!existentes[columna]) {
        await queryInterface.addColumn(tabla, columna, definicion, { transaction });
        console.log(`+ ${tabla}.${columna}`);
      }
    }
  }
};

const agregarIndiceSiFalta = async (queryInterface, tabla, nombre, campos, transaction) => {
  const indices = await queryInterface.showIndex(tabla, { transaction });
  if (indices.some((indice) => indice.name === nombre)) return;
  await queryInterface.addIndex(tabla, campos, { name: nombre, unique: true, transaction });
};

async function main() {
  if (!confirmar) {
    throw new Error('Falta --confirmar-esquema. Revisa DATABASE_URL antes de ejecutar esta migración aditiva.');
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL no está configurado.');

  const destino = new URL(process.env.DATABASE_URL);
  await sequelize.authenticate();
  console.log(`Base conectada: ${destino.hostname}${destino.pathname} (sin mostrar credenciales).`);

  // Extender tipos sincrónicos del esquema actual, fuera de la transacción para
  // ser compatibles con servidores PostgreSQL anteriores a v12.
  const enums = [
    ['ventas', 'metodo_pago', 'Plin'],
    ['movimientos_caja', 'metodo', 'Plin'],
    ['movimientos_caja', 'tipo', 'DevolucionTransferencia'],
    ['movimientos_caja', 'tipo', 'ReembolsoVenta'],
  ];
  for (const [tabla, columna, valor] of enums) {
    const [tipo] = await sequelize.query(`
      SELECT t.typname
        FROM pg_type t
        JOIN pg_attribute a ON a.atttypid = t.oid
        JOIN pg_class c ON c.oid = a.attrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE c.relname = :tabla AND a.attname = :columna
         AND n.nspname = current_schema()
         AND a.attnum > 0 AND NOT a.attisdropped
       LIMIT 1
    `, { replacements: { tabla, columna }, type: QueryTypes.SELECT });
    if (!tipo || !/^enum_[a-z0-9_]+$/i.test(tipo.typname)) {
      throw new Error(`No existe el enum esperado para ${tabla}.${columna}; se detiene sin alterar columnas.`);
    }
    await sequelize.query(`ALTER TYPE "${tipo.typname}" ADD VALUE IF NOT EXISTS '${valor}'`);
  }

  await sequelize.transaction(async (transaction) => {
    const queryInterface = sequelize.getQueryInterface();
    await agregarColumnas(queryInterface, transaction);

    // Evitar aplicar índices únicos sobre datos ya duplicados. El mensaje solo
    // informa cuántos grupos chocan; no imprime referencias ni datos de clientes.
    const [colisiones] = await sequelize.query(`
      WITH refs AS (
        SELECT regexp_replace(upper(referencia_pago), '[[:space:]-]', '', 'g') AS ref
          FROM movimientos_caja
         WHERE tipo IN ('Venta', 'Ingreso') AND metodo IN ('Yape', 'Plin') AND referencia_pago IS NOT NULL
        UNION ALL
        SELECT regexp_replace(upper(referencia_pago), '[[:space:]-]', '', 'g') AS ref
          FROM ventas WHERE referencia_pago IS NOT NULL
      )
      SELECT count(*)::int AS grupos FROM (
        SELECT ref FROM refs GROUP BY ref HAVING count(*) > 1
      ) duplicados
    `, { transaction, type: QueryTypes.SELECT });
    if (colisiones.grupos > 0) {
      throw new Error(`Hay ${colisiones.grupos} grupo(s) de referencias de pago duplicadas en movimientos/ventas; corrígelas antes de indexar.`);
    }

    const [referenciasReembolsoDuplicadas] = await sequelize.query(`
      SELECT count(*)::int AS grupos FROM (
        SELECT regexp_replace(upper(referencia_pago), '[[:space:]-]', '', 'g') AS ref
          FROM movimientos_caja
         WHERE tipo = 'Anulacion' AND metodo IN ('Yape', 'Plin') AND referencia_pago IS NOT NULL
         GROUP BY ref HAVING count(*) > 1
      ) d
    `, { transaction, type: QueryTypes.SELECT });
    if (referenciasReembolsoDuplicadas.grupos > 0) {
      throw new Error(`Hay ${referenciasReembolsoDuplicadas.grupos} número(s) de operación repetidos en devoluciones de ventas; corrígelos antes de indexar.`);
    }

    const [duplicadosRecepcion] = await sequelize.query(`
      SELECT count(*)::int AS grupos FROM (
        SELECT usuario_id, clave_recepcion FROM entradas_mercaderia
         WHERE clave_recepcion IS NOT NULL GROUP BY usuario_id, clave_recepcion HAVING count(*) > 1
      ) d
    `, { transaction, type: QueryTypes.SELECT });
    if (duplicadosRecepcion.grupos > 0) {
      throw new Error(`Hay ${duplicadosRecepcion.grupos} clave(s) de recepción duplicadas; corrígelas antes de indexar.`);
    }

    const [duplicadosCliente] = await sequelize.query(`
      SELECT count(*)::int AS grupos FROM (
        SELECT tipo_documento, numero_documento FROM clientes
         WHERE tipo_documento IS NOT NULL AND numero_documento IS NOT NULL
         GROUP BY tipo_documento, numero_documento HAVING count(*) > 1
      ) d
    `, { transaction, type: QueryTypes.SELECT });
    if (duplicadosCliente.grupos > 0) {
      throw new Error(`Hay ${duplicadosCliente.grupos} documento(s) de cliente duplicados; corrígelos antes de indexar.`);
    }

    for (const [tabla, campo] of [['ventas', 'operacion_id'], ['movimientos_caja', 'operacion_id']]) {
      const [duplicadosOperacion] = await sequelize.query(`
        SELECT count(*)::int AS grupos FROM (
          SELECT ${campo} FROM ${tabla} WHERE ${campo} IS NOT NULL
           GROUP BY ${campo} HAVING count(*) > 1
        ) d
      `, { transaction, type: QueryTypes.SELECT });
      if (duplicadosOperacion.grupos > 0) {
        throw new Error(`Hay ${duplicadosOperacion.grupos} identificador(es) de operación duplicados en ${tabla}; corrígelos antes de indexar.`);
      }
    }

    await agregarIndiceSiFalta(queryInterface, 'ventas', 'ventas_operacion_id_unico', ['operacion_id'], transaction);
    await agregarIndiceSiFalta(queryInterface, 'movimientos_caja', 'movimientos_operacion_id_unico', ['operacion_id'], transaction);
    await agregarIndiceSiFalta(queryInterface, 'entradas_mercaderia', 'entradas_usuario_clave_recepcion', ['usuario_id', 'clave_recepcion'], transaction);
    await agregarIndiceSiFalta(queryInterface, 'clientes', 'clientes_tipo_numero_documento_unico', ['tipo_documento', 'numero_documento'], transaction);

    await sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS movimientos_referencia_operacion_unica
      ON movimientos_caja (regexp_replace(upper(referencia_pago), '[[:space:]-]', '', 'g'))
      WHERE tipo IN ('Venta', 'Ingreso') AND metodo IN ('Yape', 'Plin') AND referencia_pago IS NOT NULL
    `, { transaction });
    await sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS movimientos_reembolso_referencia_unica
      ON movimientos_caja (regexp_replace(upper(referencia_pago), '[[:space:]-]', '', 'g'))
      WHERE tipo = 'Anulacion' AND metodo IN ('Yape', 'Plin') AND referencia_pago IS NOT NULL
    `, { transaction });
  });

  console.log('Esquema integrado listo. No se insertaron ni modificaron registros de negocio.');
}

main().catch((error) => {
  console.error('Migración detenida:', error.message);
  process.exitCode = 1;
}).finally(async () => {
  await sequelize.close();
});
