const { QueryTypes } = require('sequelize');

// El catálogo anterior trataba todos los precios como gravados. No se tocan
// los importes ni se reconstruyen impuestos de ventas ya registradas.
async function migrar(sequelize, aplicar = false) {
  return sequelize.transaction(async (transaction) => {
    const leer = (sql) => sequelize.query(sql, { transaction, type: QueryTypes.SELECT });
    await sequelize.query("SET LOCAL lock_timeout = '5s'", { transaction });
    const [{ duplicados }] = await leer(`
      SELECT count(*)::int AS duplicados FROM (
        SELECT 1 FROM ventas
        WHERE serie_comprobante IS NOT NULL AND numero_comprobante IS NOT NULL
        GROUP BY serie_comprobante, numero_comprobante HAVING count(*) > 1
      ) repetidos
    `);
    if (aplicar && duplicados) throw new Error('Se encontraron números de comprobante repetidos');
    if (aplicar) {
      await sequelize.query(`
        ALTER TABLE productos ADD COLUMN IF NOT EXISTS afectacion_igv varchar(2) NOT NULL DEFAULT '10';
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conrelid = 'productos'::regclass AND conname = 'productos_afectacion_igv_valida'
          ) THEN
            ALTER TABLE productos ADD CONSTRAINT productos_afectacion_igv_valida
              CHECK (afectacion_igv IN ('10','20','30'));
          END IF;
        END $$;
        CREATE UNIQUE INDEX IF NOT EXISTS ventas_serie_numero_unico
          ON ventas (serie_comprobante, numero_comprobante);
      `, { transaction });
    }
    const [columna] = await leer(`
      SELECT data_type, character_maximum_length, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'productos' AND column_name = 'afectacion_igv'
    `);
    if ((aplicar && !columna) || (columna && (columna.data_type !== 'character varying' ||
        columna.character_maximum_length !== 2 || columna.is_nullable !== 'NO' ||
        !columna.column_default?.startsWith("'10'")))) {
      throw new Error('La columna afectacion_igv no coincide con la estructura esperada');
    }
    const [estado] = await leer(`
      SELECT count(*) AS productos, EXISTS (
        SELECT 1 FROM pg_constraint WHERE conrelid = 'productos'::regclass
          AND conname = 'productos_afectacion_igv_valida' AND contype = 'c' AND convalidated
      ) AS restriccion, EXISTS (
        SELECT 1 FROM pg_index
        WHERE indrelid = 'ventas'::regclass AND indexrelid = to_regclass('ventas_serie_numero_unico')
          AND indisvalid AND indisunique AND indpred IS NULL AND indnkeyatts = 2
          AND pg_get_indexdef(indexrelid, 1, true) = 'serie_comprobante'
          AND pg_get_indexdef(indexrelid, 2, true) = 'numero_comprobante'
      ) AS indice_unico FROM productos
    `);
    if (aplicar && !estado.restriccion) throw new Error('No se pudo validar la afectación del IGV');
    if (aplicar && !estado.indice_unico) throw new Error('El índice de comprobantes no coincide con el esperado');
    return { ...estado, columna: !!columna, duplicados };
  });
}

if (require.main === module) {
  const sequelize = require('../config/db');
  migrar(sequelize, process.argv.includes('--confirmar-esquema'))
    .then(estado => console.log('Afectación del IGV', estado))
    .catch(error => {
      console.error('No se pudo verificar la afectación del IGV', error.name, error.original?.code);
      process.exitCode = 1;
    })
    .finally(() => sequelize.close());
}

module.exports = { migrar };
