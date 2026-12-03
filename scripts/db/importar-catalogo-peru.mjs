import { readFile } from 'node:fs/promises';
import pg from 'pg';

// Importación puntual del catálogo. El conteo de mercadería se registra por Inventario.
const catalogo = JSON.parse(await readFile(new URL('./datos/catalogo-peru-2026-12-03.json', import.meta.url)));
const destino = new URL(process.env.DATABASE_URL);
const baseEsperada = process.argv[2];
if (destino.hostname !== '127.0.0.1' || !baseEsperada || destino.pathname !== '/' + baseEsperada) {
  throw Error('Indica el nombre exacto de la base PostgreSQL local que recibirá el catálogo.');
}
const cliente = new pg.Client({ connectionString: destino.href, ssl: false });
await cliente.connect();
let creados = 0;
let existentes = 0;
try {
  await cliente.query('BEGIN');
  await cliente.query('LOCK TABLE categorias, productos IN SHARE ROW EXCLUSIVE MODE');
  for (const { categoria, articulos } of catalogo.grupos) {
    await cliente.query('INSERT INTO categorias (nombre,"createdAt","updatedAt") VALUES ($1,now(),now()) ON CONFLICT (nombre) DO NOTHING', [categoria]);
    const cat = await cliente.query('SELECT id FROM categorias WHERE nombre=$1', [categoria]);
    for (const articulo of articulos) {
      const { marca, nombre, presentacion, precio_soles, referencia_centavos } = articulo;
      if (precio_soles < 1 || precio_soles !== Math.floor((referencia_centavos + 50) / 100)) throw Error('Precio inconsistente para ' + nombre);
      const etiqueta = nombre + ' · ' + presentacion;
      const previo = await cliente.query('SELECT precio, categoria_id FROM productos WHERE lower(nombre)=lower($1) AND lower(marca)=lower($2)', [etiqueta, marca]);
      if (previo.rowCount) {
        if (previo.rowCount !== 1 || Number(previo.rows[0].precio) !== precio_soles || previo.rows[0].categoria_id !== cat.rows[0].id) {
          throw Error('Revisa el producto existente antes de importar: ' + etiqueta);
        }
        existentes++;
        continue;
      }
      await cliente.query(`INSERT INTO productos (nombre,marca,categoria_id,precio,stock,activo,maneja_vencimiento,"createdAt","updatedAt")
        VALUES ($1,$2,$3,$4,0,true,$5,now(),now())`, [etiqueta, marca, cat.rows[0].id, precio_soles, articulo.maneja_vencimiento ?? true]);
      creados++;
    }
  }
  await cliente.query('COMMIT');
  console.log({ base: baseEsperada, creados, existentes });
} catch (error) {
  await cliente.query('ROLLBACK');
  throw error;
} finally {
  await cliente.end();
}
