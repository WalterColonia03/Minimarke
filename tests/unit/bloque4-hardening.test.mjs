/**
 * tests/unit/bloque4-hardening.test.mjs
 *
 * Bloque 4 · Hardening HTTP contra payloads hostiles de QA:
 *  - JSON malformado (`{bad`) → 400 sin fuga de stack
 *  - Cuerpo raíz inválido (`[]`, `"hola"`, `null`, `123`, `true`) → 400
 *  - Payload excedido (> 1 MB) → 413
 *  - Prototype pollution (`__proto__`, `constructor`, `prototype`) limpiado en body y query
 *  - `:id` no entero / `0` / negativo / overflow INT4 → 400
 *  - `:dni`, `:ruc`, `:codigo` y rutas literales (`/activos`, `/vencer`, `/me/password`, `/activo`, `/historial`) permitidos
 *  - Query params enteros comunes (HPP arrays, no enteros, `<= 0`, overflow INT4 → 400; `umbral=0` permitido)
 *  - Errores Sequelize/PostgreSQL (`22P02`, `22003`, `22001`, validación, unicidad, FK) y fallback 500 sin fugas
 *  - Integración real sobre `server/app.js` (`createApp`) y ausencia de `X-Powered-By`
 */

import { describe, it, expect, afterEach } from 'vitest';
import { createRequire } from 'node:module';

process.env.NODE_ENV = 'test';

const require = createRequire(import.meta.url);
const express = require('express');
const request = require('supertest');

const {
  MAX_INT_PG,
  esEnteroPositivoPg,
  esEnteroNoNegativoPg,
  validarBodyJsonObjeto,
  validarParametrosNumericos,
  validarQueryEnterosComunes,
  manejarErroresHttp,
} = require('../../server/middlewares/validacionHttp.middleware.js');
const { createApp } = require('../../server/app.js');

function crearAppHardeningMock() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb', strict: false }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use('/api', validarBodyJsonObjeto, validarQueryEnterosComunes, validarParametrosNumericos);

  app.post('/api/echo', (req, res) => {
    res.status(200).json({
      body: req.body,
      bodyKeys: Object.keys(req.body || {}),
      hasOwnProtoBody: Object.prototype.hasOwnProperty.call(req.body || {}, '__proto__'),
      hasOwnConstructorBody: Object.prototype.hasOwnProperty.call(req.body || {}, 'constructor'),
      hasOwnPrototypeBody: Object.prototype.hasOwnProperty.call(req.body || {}, 'prototype'),
      hasOwnNestedProto:
        Array.isArray(req.body?.items) && req.body.items[0]
          ? Object.prototype.hasOwnProperty.call(req.body.items[0], '__proto__')
          : false,
      queryKeys: Object.keys(req.query || {}),
      queryOk: req.query?.ok ?? null,
    });
  });

  app.put('/api/echo', (req, res) => res.status(200).json({ ok: true, body: req.body }));
  app.patch('/api/echo', (req, res) => res.status(200).json({ ok: true, body: req.body }));
  app.get('/api/echo', (req, res) =>
    res.status(200).json({
      queryKeys: Object.keys(req.query || {}),
      pagina: req.query.pagina ?? null,
      limite: req.query.limite ?? null,
      umbral: req.query.umbral ?? null,
      dias: req.query.dias ?? null,
    })
  );

  // Rutas con :id numérico y excepciones literales / no numéricas
  app.get('/api/productos/activos', (_req, res) => res.status(200).json({ ruta: 'activos' }));
  app.get('/api/productos/vencer', (_req, res) => res.status(200).json({ ruta: 'vencer' }));
  app.get('/api/productos/codigo/:codigo', (req, res) => res.status(200).json({ codigo: req.params.codigo }));
  app.get('/api/productos/buscar-codigo/:codigo', (req, res) =>
    res.status(200).json({ buscarCodigo: req.params.codigo })
  );
  app.get('/api/productos/:id', (req, res) => res.status(200).json({ id: req.params.id }));
  app.put('/api/productos/:id', (req, res) => res.status(200).json({ id: req.params.id }));
  app.patch('/api/productos/:id/desactivar', (req, res) => res.status(200).json({ id: req.params.id }));

  app.get('/api/clientes/dni/:dni', (req, res) => res.status(200).json({ dni: req.params.dni }));
  app.put('/api/clientes/:id', (req, res) => res.status(200).json({ id: req.params.id }));

  app.get('/api/consulta/dni/:dni', (req, res) => res.status(200).json({ dni: req.params.dni }));
  app.get('/api/consulta/ruc/:ruc', (req, res) => res.status(200).json({ ruc: req.params.ruc }));

  app.patch('/api/usuarios/me/password', (_req, res) => res.status(200).json({ ruta: 'me-password' }));
  app.get('/api/usuarios/:id', (req, res) => res.status(200).json({ id: req.params.id }));
  app.patch('/api/usuarios/:id/desactivar', (req, res) => res.status(200).json({ id: req.params.id }));

  app.get('/api/caja/activo', (_req, res) => res.status(200).json({ ruta: 'caja-activo' }));
  app.get('/api/caja/historial', (_req, res) => res.status(200).json({ ruta: 'caja-historial' }));
  app.post('/api/caja/abrir', (_req, res) => res.status(200).json({ ruta: 'caja-abrir' }));
  app.get('/api/caja/:id', (req, res) => res.status(200).json({ id: req.params.id }));
  app.patch('/api/caja/:id/aprobar', (req, res) => res.status(200).json({ id: req.params.id }));

  app.get('/api/ventas/:id', (req, res) => res.status(200).json({ id: req.params.id }));
  app.patch('/api/ventas/:id/anular', (req, res) => res.status(200).json({ id: req.params.id }));

  app.put('/api/categorias/:id', (req, res) => res.status(200).json({ id: req.params.id }));
  app.delete('/api/categorias/:id', (req, res) => res.status(200).json({ id: req.params.id }));

  app.get('/api/proveedores/:id', (req, res) => res.status(200).json({ id: req.params.id }));
  app.patch('/api/inventario/entradas/:id/costo', (req, res) => res.status(200).json({ id: req.params.id }));
  app.patch('/api/inventario/solicitudes/:id/aprobar', (req, res) => res.status(200).json({ id: req.params.id }));

  // Ruta con validarParametrosNumericos directo a nivel de ruta (`req.params.id`)
  app.get('/custom/:id', validarParametrosNumericos, (req, res) => res.status(200).json({ id: req.params.id }));

  // Rutas que disparan errores Sequelize / PG / desconocidos para probar manejarErroresHttp
  app.get('/api/boom/pg/:code', (req, _res, next) => {
    const err = new Error(`SELECT * FROM usuarios WHERE dni = '44556677' failed (${req.params.code})`);
    err.name = 'SequelizeDatabaseError';
    err.parent = { code: req.params.code };
    err.sql = "SELECT * FROM usuarios WHERE email = 'privado@tienda.pe'";
    next(err);
  });

  app.get('/api/boom/validation', (_req, _res, next) => {
    const err = new Error('Validation error');
    err.name = 'SequelizeValidationError';
    err.errors = [{ message: 'El nombre es obligatorio' }];
    next(err);
  });

  app.get('/api/boom/unique', (_req, _res, next) => {
    const err = new Error('Unique constraint');
    err.name = 'SequelizeUniqueConstraintError';
    next(err);
  });

  app.get('/api/boom/fk', (_req, _res, next) => {
    const err = new Error('Foreign key constraint');
    err.name = 'SequelizeForeignKeyConstraintError';
    next(err);
  });

  app.get('/api/boom/unknown', (_req, _res, next) => {
    const err = new Error('SECRET_DB_PASSWORD_LEAK SELECT * FROM clientes WHERE dni=12345678');
    next(err);
  });

  app.use(manejarErroresHttp);
  return app;
}

describe('[Bloque 4] Hardening HTTP — helpers puros de rango INT4 PostgreSQL', () => {
  it('valida enteros positivos y no negativos dentro del límite INT4 (2147483647)', () => {
    expect(esEnteroPositivoPg('1')).toBe(true);
    expect(esEnteroPositivoPg(String(MAX_INT_PG))).toBe(true);
    expect(esEnteroPositivoPg('0')).toBe(false);
    expect(esEnteroPositivoPg('-1')).toBe(false);
    expect(esEnteroPositivoPg('01')).toBe(false);
    expect(esEnteroPositivoPg('2147483648')).toBe(false);
    expect(esEnteroPositivoPg('99999999999999')).toBe(false);
    expect(esEnteroPositivoPg('abc')).toBe(false);
    expect(esEnteroPositivoPg('1.5')).toBe(false);

    expect(esEnteroNoNegativoPg('0')).toBe(true);
    expect(esEnteroNoNegativoPg('5')).toBe(true);
    expect(esEnteroNoNegativoPg('-1')).toBe(false);
    expect(esEnteroNoNegativoPg('00')).toBe(false);
    expect(esEnteroNoNegativoPg('2147483648')).toBe(false);
  });
});

describe('[Bloque 4] Hardening HTTP — body JSON, tamaño, prototype pollution y cabeceras', () => {
  const app = crearAppHardeningMock();

  afterEach(() => {
    delete Object.prototype.polluted;
    delete Object.prototype.injected;
  });

  it('rechaza JSON malformado "{bad" con 400 sin filtrar stack trace', async () => {
    const res = await request(app)
      .post('/api/echo')
      .set('Content-Type', 'application/json')
      .send('{bad');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ mensaje: 'JSON malformado en el cuerpo de la petición.' });
    expect(JSON.stringify(res.body)).not.toMatch(/SyntaxError|at\s+|stack/i);
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('rechaza cuerpo raíz no objeto ([], "hola", null, 123, true) en POST, PUT y PATCH con 400', async () => {
    const payloadsHostiles = ['[]', '[{"id":1}]', '"hola"', 'null', '123', 'true'];

    for (const metodo of ['post', 'put', 'patch']) {
      for (const raw of payloadsHostiles) {
        const res = await request(app)[metodo]('/api/echo')
          .set('Content-Type', 'application/json')
          .send(raw);

        expect(res.status, `${metodo.toUpperCase()} ${raw} debe responder 400`).toBe(400);
        expect(res.body).toEqual({
          mensaje: 'El cuerpo de la petición debe ser un objeto JSON válido.',
        });
      }
    }
  });

  it('permite peticiones POST/PATCH sin cuerpo (logout, desactivar, aprobar) normalizando req.body a {}', async () => {
    const resPost = await request(app).post('/api/echo');
    expect(resPost.status).toBe(200);
    expect(resPost.body.body).toEqual({});

    const resPatch = await request(app).patch('/api/productos/15/desactivar');
    expect(resPatch.status).toBe(200);
    expect(resPatch.body).toEqual({ id: '15' });
  });

  it('rechaza payloads JSON mayores a 1 MB con 413', async () => {
    const payloadGrande = JSON.stringify({ texto: 'x'.repeat(1024 * 1024 + 512) });
    const res = await request(app)
      .post('/api/echo')
      .set('Content-Type', 'application/json')
      .send(payloadGrande);

    expect(res.status).toBe(413);
    expect(res.body).toEqual({ mensaje: 'El cuerpo de la petición excede el tamaño permitido.' });
  });

  it('elimina recursivamente __proto__, constructor y prototype de req.body y req.query sin contaminar Object.prototype', async () => {
    const payloadHostil =
      '{"__proto__":{"polluted":true},"constructor":{"prototype":{"injected":true}},"prototype":{"x":1},"nombre":"Leche","items":[{"__proto__":{"polluted":true},"producto_id":7}]}';

    const res = await request(app)
      .post('/api/echo?__proto__=evil&constructor=evil&prototype=evil&ok=1')
      .set('Content-Type', 'application/json')
      .send(payloadHostil);

    expect(res.status).toBe(200);
    expect(({}).polluted).toBeUndefined();
    expect(({}).injected).toBeUndefined();
    expect(Object.prototype.polluted).toBeUndefined();
    expect(Object.prototype.injected).toBeUndefined();

    expect(res.body.hasOwnProtoBody).toBe(false);
    expect(res.body.hasOwnConstructorBody).toBe(false);
    expect(res.body.hasOwnPrototypeBody).toBe(false);
    expect(res.body.hasOwnNestedProto).toBe(false);
    expect(res.body.bodyKeys).toEqual(['nombre', 'items']);
    expect(res.body.body).toEqual({ nombre: 'Leche', items: [{ producto_id: 7 }] });
    expect(res.body.queryKeys).toEqual(['ok']);
    expect(res.body.queryOk).toBe('1');
  });
});

describe('[Bloque 4] Hardening HTTP — validación estricta de :id y preservación de :dni, :ruc, :codigo y literales', () => {
  const app = crearAppHardeningMock();

  it('rechaza :id inválido ("abc", "-1", "0", "01", "1.5", "2147483648", "99999999999999", "%E0%A4%A", "%2D1", "1%20OR%201=1") con 400 en todas las rutas de entidad', async () => {
    const idsInvalidos = [
      'abc',
      '-1',
      '0',
      '01',
      '1.5',
      '2147483648',
      '99999999999999',
      '%E0%A4%A',
      '%2D1',
      '1%20OR%201=1',
    ];
    const rutasId = [
      ['get', '/api/productos/'],
      ['get', '/api/productos/', '/'],
      ['put', '/api/productos/'],
      ['patch', '/api/productos/', '/desactivar'],
      ['get', '/api/ventas/'],
      ['patch', '/api/ventas/', '/anular'],
      ['get', '/api/caja/'],
      ['patch', '/api/caja/', '/aprobar'],
      ['get', '/api/usuarios/'],
      ['patch', '/api/usuarios/', '/desactivar'],
      ['put', '/api/categorias/'],
      ['delete', '/api/categorias/'],
      ['get', '/api/proveedores/'],
      ['put', '/api/clientes/'],
      ['patch', '/api/inventario/entradas/', '/costo'],
      ['patch', '/api/inventario/solicitudes/', '/aprobar'],
      ['get', '/custom/'],
    ];

    for (const [metodo, prefijo, sufijo = ''] of rutasId) {
      for (const badId of idsInvalidos) {
        const url = `${prefijo}${badId}${sufijo}`;
        const res = await request(app)[metodo](url);
        expect(res.status, `${metodo.toUpperCase()} ${url} debe responder 400`).toBe(400);
        expect(res.body).toEqual({ mensaje: 'Identificador numérico inválido.' });
      }
    }
  });

  it('permite :id numérico válido (1 y 2147483647), :dni, :ruc, :codigo y rutas literales estáticas', async () => {
    expect((await request(app).get('/api/productos/1')).status).toBe(200);
    expect((await request(app).get(`/api/productos/${MAX_INT_PG}`)).status).toBe(200);
    expect((await request(app).patch('/api/inventario/entradas/42/costo').send({ costo_unitario: 2.5 })).status).toBe(200);
    expect((await request(app).patch('/api/inventario/solicitudes/9/aprobar').send({})).status).toBe(200);

    // Nunca restringir :dni, :ruc ni :codigo (incluyendo ceros a la izquierda y 11 dígitos > INT4)
    const resDniCliente = await request(app).get('/api/clientes/dni/12345678');
    expect(resDniCliente.status).toBe(200);
    expect(resDniCliente.body).toEqual({ dni: '12345678' });

    const resDniCero = await request(app).get('/api/consulta/dni/00123456');
    expect(resDniCero.status).toBe(200);
    expect(resDniCero.body).toEqual({ dni: '00123456' });

    const resRuc = await request(app).get('/api/consulta/ruc/20100047218');
    expect(resRuc.status).toBe(200);
    expect(resRuc.body).toEqual({ ruc: '20100047218' });

    const resCodigo = await request(app).get('/api/productos/codigo/000123');
    expect(resCodigo.status).toBe(200);
    expect(resCodigo.body).toEqual({ codigo: '000123' });

    const resBuscarCodigo = await request(app).get('/api/productos/buscar-codigo/7750182001234');
    expect(resBuscarCodigo.status).toBe(200);
    expect(resBuscarCodigo.body).toEqual({ buscarCodigo: '7750182001234' });

    // Rutas literales que comparten prefijo con /:id
    expect((await request(app).get('/api/productos/activos')).body).toEqual({ ruta: 'activos' });
    expect((await request(app).get('/api/productos/vencer')).body).toEqual({ ruta: 'vencer' });
    expect((await request(app).patch('/api/usuarios/me/password').send({})).body).toEqual({ ruta: 'me-password' });
    expect((await request(app).get('/api/caja/activo')).body).toEqual({ ruta: 'caja-activo' });
    expect((await request(app).get('/api/caja/historial')).body).toEqual({ ruta: 'caja-historial' });
    expect((await request(app).post('/api/caja/abrir').send({})).body).toEqual({ ruta: 'caja-abrir' });
  });
});

describe('[Bloque 4] Hardening HTTP — query params enteros comunes y umbral=0', () => {
  const app = crearAppHardeningMock();

  it('rechaza HTTP Parameter Pollution (?pagina=1&pagina=2), no enteros, <= 0 y overflow INT4 con 400', async () => {
    const queriesInvalidas = [
      '?pagina=1&pagina=2',
      '?pagina=0',
      '?pagina=-1',
      '?pagina=abc',
      '?pagina=99999999999999',
      '?limite=10&limite=20',
      '?limite=0',
      '?limite=-5',
      '?limite=1.5',
      '?categoria_id=abc',
      '?proveedor_id=0',
      '?producto_id=-3',
      '?usuario_id=2147483648',
      '?turno_id=abc',
      '?entrada_id=99999999999999',
      '?umbral=-1',
      '?umbral=0&umbral=5',
      '?umbral=abc',
      '?dias=0',
      '?dias=-10',
      '?dias=3651',
      '?dias=999999999999',
      '?dias=abc',
      '?dias=1.5',
      '?dias=30&dias=60',
    ];

    for (const qs of queriesInvalidas) {
      const res = await request(app).get(`/api/echo${qs}`);
      expect(res.status, `GET /api/echo${qs} debe responder 400`).toBe(400);
      expect(res.body).toEqual({ mensaje: 'Parámetro numérico de consulta inválido.' });
    }
  });

  it('permite enteros positivos válidos, strings vacíos, umbral=0 y dias dentro de 1..3650', async () => {
    const resValido = await request(app).get(
      '/api/echo?pagina=1&limite=25&categoria_id=&producto_id=7&umbral=0&dias=3650'
    );
    expect(resValido.status).toBe(200);
    expect(resValido.body).toMatchObject({
      pagina: '1',
      limite: '25',
      umbral: '0',
      dias: '3650',
    });

    const resDiasMin = await request(app).get('/api/productos/vencer?dias=1');
    expect(resDiasMin.status).toBe(200);

    const resDiasVacio = await request(app).get('/api/productos/vencer?dias=');
    expect(resDiasVacio.status).toBe(200);
  });
});

describe('[Bloque 4] Hardening HTTP — manejarErroresHttp (PG 22P02/22003/22001, Sequelize y 500 sin fugas)', () => {
  const app = crearAppHardeningMock();

  it('traduce PG 22P02, 22003 y 22001 a 400 sin filtrar stack, SQL ni PII', async () => {
    for (const pgCode of ['22P02', '22003', '22001']) {
      const res = await request(app).get(`/api/boom/pg/${pgCode}`);
      expect(res.status, `PG ${pgCode} debe responder 400`).toBe(400);
      expect(res.body).toEqual({ mensaje: 'Datos con formato o longitud inválidos.' });
      const serializado = JSON.stringify(res.body);
      expect(serializado).not.toMatch(/SELECT|usuarios|44556677|privado@tienda\.pe|stack|22P02|22003|22001/i);
    }
  });

  it('traduce SequelizeValidationError (400), SequelizeUniqueConstraintError (409) y SequelizeForeignKeyConstraintError (400)', async () => {
    const resVal = await request(app).get('/api/boom/validation');
    expect(resVal.status).toBe(400);
    expect(resVal.body).toEqual({ mensaje: 'El nombre es obligatorio' });

    const resUniq = await request(app).get('/api/boom/unique');
    expect(resUniq.status).toBe(409);
    expect(resUniq.body).toEqual({ mensaje: 'Ya existe un registro con los mismos datos únicos.' });

    const resFk = await request(app).get('/api/boom/fk');
    expect(resFk.status).toBe(400);
    expect(resFk.body).toEqual({ mensaje: 'Referencia inválida o registro relacionado inexistente.' });
  });

  it('responde 500 genérico en errores no manejados sin filtrar stack ni credenciales/PII', async () => {
    const res = await request(app).get('/api/boom/unknown');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ mensaje: 'Error interno del servidor' });
    const serializado = JSON.stringify(res.body);
    expect(serializado).not.toMatch(/SECRET_DB_PASSWORD_LEAK|SELECT|12345678|stack/i);
  });
});

describe('[Bloque 4] Integración real en server/app.js (createApp)', () => {
  const realApp = createApp({
    checkDbHealth: async () => true,
  });

  it('desactiva X-Powered-By y conserva GET /api/health operativo (200 arriba y 503 caído)', async () => {
    const resHealth = await request(realApp).get('/api/health');
    expect(resHealth.status).toBe(200);
    expect(resHealth.body.status).toBe('ok');
    expect(resHealth.body.database).toBe('up');
    expect(resHealth.headers['x-powered-by']).toBeUndefined();

    const appDown = createApp({
      checkDbHealth: async () => {
        throw new Error('ECONNREFUSED');
      },
    });
    const resDown = await request(appDown).get('/api/health');
    expect(resDown.status).toBe(503);
    expect(resDown.body.status).toBe('error');
    expect(resDown.body.database).toBe('down');
    expect(resDown.headers['x-powered-by']).toBeUndefined();

    const resRoot = await request(realApp).get('/');
    expect(resRoot.status).toBe(200);
    expect(resRoot.headers['x-powered-by']).toBeUndefined();
  });

  it('protege endpoints reales contra JSON malformado, body array/string/null, :id inválido y query HPP', async () => {
    const resBadJson = await request(realApp)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{bad');
    expect(resBadJson.status).toBe(400);
    expect(resBadJson.body.mensaje).toBe('JSON malformado en el cuerpo de la petición.');
    expect(resBadJson.headers['x-powered-by']).toBeUndefined();

    const resArr = await request(realApp)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('[]');
    expect(resArr.status).toBe(400);
    expect(resArr.body.mensaje).toBe('El cuerpo de la petición debe ser un objeto JSON válido.');

    const resStr = await request(realApp)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('"hola"');
    expect(resStr.status).toBe(400);
    expect(resStr.body.mensaje).toBe('El cuerpo de la petición debe ser un objeto JSON válido.');

    // :id inválido bloqueado antes de golpear PostgreSQL con 22P02/22003
    for (const url of [
      '/api/productos/abc',
      '/api/productos/-1',
      '/api/productos/0',
      '/api/productos/99999999999999',
      '/api/ventas/abc',
      '/api/caja/abc',
      '/api/usuarios/abc',
    ]) {
      const resId = await request(realApp).get(url);
      expect(resId.status, `GET ${url} debe dar 400`).toBe(400);
      expect(resId.body.mensaje).toBe('Identificador numérico inválido.');
    }

    // HPP en query y dias fuera de rango [1..3650] bloqueados con 400
    const resHpp = await request(realApp).get('/api/ventas?pagina=1&pagina=2');
    expect(resHpp.status).toBe(400);
    expect(resHpp.body.mensaje).toBe('Parámetro numérico de consulta inválido.');

    for (const badDiasUrl of [
      '/api/productos/vencer?dias=999999999999',
      '/api/productos/vencer?dias=3651',
      '/api/productos/vencer?dias=0',
      '/api/productos/vencer?dias=-5',
      '/api/productos/vencer?dias=abc',
      '/api/productos/vencer?dias=30&dias=60',
    ]) {
      const resDias = await request(realApp).get(badDiasUrl);
      expect(resDias.status, `GET ${badDiasUrl} debe dar 400`).toBe(400);
      expect(resDias.body.mensaje).toBe('Parámetro numérico de consulta inválido.');
    }
  });

  it('no bloquea con 400 rutas reales con :dni, :ruc, :codigo, literales, dias válidos o umbral=0 (avanzan hasta auth 401)', async () => {
    const rutasValidas = [
      ['get', '/api/clientes/dni/12345678'],
      ['get', '/api/productos/codigo/000123'],
      ['get', '/api/productos/buscar-codigo/7750182001234'],
      ['get', '/api/productos/activos'],
      ['get', '/api/productos/vencer'],
      ['get', '/api/productos/vencer?dias=30'],
      ['get', '/api/productos/vencer?dias=3650'],
      ['get', '/api/consulta/dni/01234567'],
      ['get', '/api/consulta/ruc/20100047218'],
      ['get', '/api/caja/activo'],
      ['get', '/api/caja/historial'],
      ['get', '/api/reportes/inventario/stock-critico?umbral=0'],
      ['patch', '/api/usuarios/me/password'],
      ['post', '/api/auth/logout'],
    ];

    for (const [metodo, url] of rutasValidas) {
      const res = await request(realApp)[metodo](url);
      expect(res.status, `${metodo.toUpperCase()} ${url} no debe ser rechazado con 400`).toBe(401);
    }
  });
});
