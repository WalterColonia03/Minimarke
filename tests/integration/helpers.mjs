import { createRequire } from 'node:module';

// Fijar entorno sintético de test ANTES de cargar middlewares/app
process.env.NODE_ENV = 'test';
if (!process.env.JWT_SECRET) {
  process.env.JWT_SECRET = 'integration-synthetic-jwt-secret-not-for-prod';
}

const require = createRequire(import.meta.url);
const request = require('supertest');
const { assertSafeTestDatabase } = require('../../scripts/db/guard.js');
const { resetTestDatabase } = require('../../scripts/db/reset-test-db.js');
const { DEFAULT_TEST_PASSWORD, TEST_ACTORS } = require('../../scripts/db/bootstrap-test-actors.js');

let cachedAppModule = null;
let cachedModels = null;

export function getAppModule() {
  if (!cachedAppModule) {
    cachedAppModule = require('../../server/app.js');
  }
  return cachedAppModule;
}

export function getModels() {
  if (!cachedModels) {
    cachedModels = require('../../server/models');
  }
  return cachedModels;
}

export function createTestApp(options = {}) {
  const appModule = getAppModule();
  return appModule.createApp({ serveClientDist: false, cobrosHistoricos: true, ...options });
}

export function pruebaIdentidadSintetica(token, tipo, numero, nombres, apellidos, etapa) {
  const { emitirPruebaIdentidad } = require('../../server/services/identidadBoleta.service.js');
  const sesion = require('jsonwebtoken').decode(token);
  return emitirPruebaIdentidad({ usuario: sesion, get: () => 'Bearer ' + token }, tipo, numero, nombres, apellidos, etapa);
}

export async function prepareCleanDatabase() {
  await assertSafeTestDatabase({ env: process.env });
  return resetTestDatabase({ env: process.env });
}

export function getActorByAlias(alias) {
  const actor = TEST_ACTORS.find((a) => a.alias === alias);
  if (!actor) throw new Error(`Alias sintético desconocido: ${alias}`);
  return actor;
}

export async function loginAs(app, alias) {
  const actor = getActorByAlias(alias);
  const password = process.env.TEST_ACTORS_PASSWORD || DEFAULT_TEST_PASSWORD;
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: actor.email, password });
  if (res.status !== 200 || !res.body?.token) {
    throw new Error(`Fallo login sintético de ${alias} (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return {
    token: res.body.token,
    usuario: res.body.usuario,
    actor,
  };
}

export function futureIsoDate(daysAhead = 60) {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export async function createProductWithStock(app, almToken, opts = {}) {
  const {
    categoriaNombre = 'Abarrotes UAT',
    nombre = 'Galleta Ensayo UAT',
    marca = 'Marca UAT',
    precio = 3.5,
    cantidad = 10,
    manejaVencimiento = true,
    venceDias = 60,
  } = opts;

  const catRes = await request(app)
    .post('/api/categorias')
    .set('Authorization', `Bearer ${almToken}`)
    .send({ nombre: categoriaNombre });
  if (catRes.status !== 201) {
    throw new Error(`Error creando categoría sintética (${catRes.status}): ${JSON.stringify(catRes.body)}`);
  }

  const prodRes = await request(app)
    .post('/api/productos')
    .set('Authorization', `Bearer ${almToken}`)
    .send({
      nombre,
      marca,
      precio,
      categoria_id: catRes.body.id,
      maneja_vencimiento: manejaVencimiento,
      stock_minimo: 5,
    });
  if (prodRes.status !== 201) {
    throw new Error(`Error creando producto sintético (${prodRes.status}): ${JSON.stringify(prodRes.body)}`);
  }

  let entrada = null;
  if (cantidad > 0) {
    const entRes = await request(app)
      .post('/api/inventario/entradas')
      .set('Authorization', `Bearer ${almToken}`)
      .send({
        producto_id: prodRes.body.id,
        cantidad,
        fecha_vencimiento: manejaVencimiento ? futureIsoDate(venceDias) : null,
      });
    if (entRes.status !== 201) {
      throw new Error(`Error creando entrada sintética (${entRes.status}): ${JSON.stringify(entRes.body)}`);
    }
    entrada = entRes.body;
  }

  return {
    categoria: catRes.body,
    producto: prodRes.body,
    entrada,
  };
}

export { request, assertSafeTestDatabase };
