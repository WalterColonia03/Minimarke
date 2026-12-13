const assert = require('node:assert/strict');
const { afterEach, test } = require('node:test');

process.env.DECOLECTA_API_KEY = 'test-decolecta-token';
process.env.APIS_PERU_TOKEN = 'test-apis-peru-token';
process.env.VERIFIK_API_TOKEN = 'test-verifik-token';
delete process.env.CONSULTA_API_PROVIDER;

const { consultarCeVerifik, consultarDniReniec, consultarRucSunat } = require('../services/consulta.service');
const fetchOriginal = global.fetch;

afterEach(() => {
  global.fetch = fetchOriginal;
});

test('reintenta DNI con APIS Perú cuando Decolecta no responde', async () => {
  const solicitudes = [];
  global.fetch = async (url, options) => {
    const destino = new URL(url);
    solicitudes.push({ destino, headers: options.headers });
    if (destino.hostname === 'api.decolecta.com') {
      return new Response(JSON.stringify({ error: 'unavailable' }), { status: 503 });
    }
    return new Response(JSON.stringify({
      dni: '12345678',
      nombres: 'ANA MARIA',
      apellidoPaterno: 'PEREZ',
      apellidoMaterno: 'ROJAS',
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const identidad = await consultarDniReniec('12345678');

  assert.equal(identidad.nombre_completo, 'PEREZ ROJAS ANA MARIA');
  assert.equal(solicitudes.length, 2);
  assert.equal(solicitudes[0].headers.Authorization, 'Bearer test-decolecta-token');
  assert.equal(solicitudes[0].destino.searchParams.has('token'), false);
  assert.equal(solicitudes[1].destino.hostname, 'dniruc.apisperu.com');
  assert.equal(solicitudes[1].destino.searchParams.get('token'), 'test-apis-peru-token');
});

test('devuelve del RUC únicamente el nombre y dirección obtenidos de Decolecta', async () => {
  global.fetch = async (url) => {
    assert.equal(new URL(url).hostname, 'api.decolecta.com');
    return new Response(JSON.stringify({
      ruc: '20100047218',
      razon_social: 'EMPRESA DE PRUEBA S.A.',
      estado: 'ACTIVO',
      condicion: 'HABIDO',
      direccion: 'AV. DE PRUEBA 123',
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const identidad = await consultarRucSunat('20100047218');

  assert.equal(identidad.razon_social, 'EMPRESA DE PRUEBA S.A.');
  assert.equal(identidad.direccion, 'AV. DE PRUEBA 123');
  assert.equal(identidad.ruc, '20100047218');
});

test('consulta CE con fecha de nacimiento y confirma exactamente el documento retornado', async () => {
  global.fetch = async (url, options) => {
    const destino = new URL(url);
    assert.equal(destino.hostname, 'api.verifik.co');
    assert.equal(destino.searchParams.get('documentNumber'), 'CE005015372');
    assert.equal(destino.searchParams.get('dateOfBirth'), '16/08/1993');
    assert.equal(options.headers.Authorization, 'Bearer test-verifik-token');
    return new Response(JSON.stringify({ data: {
      documentNumber: 'CE005015372',
      dateOfBirth: '16/08/1993',
      fullName: 'ANA RENE CORDERO SANCHEZ',
      foreignerIdExpiration: '31/12/2099',
    } }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const identidad = await consultarCeVerifik('CE005015372', '1993-08-16');
  assert.equal(identidad.nombre_completo, 'ANA RENE CORDERO SANCHEZ');
  assert.equal(identidad.numero_documento, 'CE005015372');
});

test('rechaza una respuesta de CE asociada a otro número de documento', async () => {
  global.fetch = async () => new Response(JSON.stringify({ data: {
    documentNumber: 'CE005015373',
    dateOfBirth: '16/08/1993',
    fullName: 'ANA RENE CORDERO SANCHEZ',
  } }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  await assert.rejects(
    consultarCeVerifik('CE005015372', '1993-08-16'),
    (error) => error.status === 502 && /no confirmó el mismo carné/.test(error.mensaje),
  );
});

test('CE exige fecha coincidente y vigencia comprobable', async () => {
  for (const [dateOfBirth, foreignerIdExpiration, status] of [
    ['17/08/1993', '31/12/2099', 422], ['16/08/1993', '31/02/2099', 502], ['16/08/1993', '01/01/2000', 422],
  ]) {
    global.fetch = async () => Response.json({ data: { documentNumber: '001234567', fullName: 'Ana Pérez', dateOfBirth, foreignerIdExpiration } });
    await assert.rejects(consultarCeVerifik('001234567', '1993-08-16'), e => e.status === status);
  }
});

test('usa el respaldo cuando el HTTP 200 principal no confirma el DNI o el titular del RUC', async () => {
  for (const { consultar, numero, principal, respaldo, campo } of [
    { consultar: consultarDniReniec, numero: '12345678', principal: { dni: '12345679', full_name: 'OTRO NOMBRE' }, respaldo: { dni: '12345678', full_name: 'NOMBRE OFICIAL' }, campo: 'nombre_completo' },
    { consultar: consultarRucSunat, numero: '20100047218', principal: { ruc: '20100047218' }, respaldo: { ruc: '20100047218', razon_social: 'NOMBRE OFICIAL' }, campo: 'razon_social' },
  ]) {
    const visitas = [];
    global.fetch = async url => {
      const proveedor = new URL(url).hostname;
      visitas.push(proveedor);
      return Response.json(proveedor === 'api.decolecta.com' ? principal : respaldo);
    };
    assert.equal((await consultar(numero))[campo], 'NOMBRE OFICIAL');
    assert.deepEqual(visitas, ['api.decolecta.com', 'dniruc.apisperu.com']);
  }
});

test('reintenta con el respaldo si el cuerpo del HTTP 200 se corta', async () => {
  global.fetch = async url => new URL(url).hostname === 'api.decolecta.com'
    ? new Response(new ReadableStream({ start(controller) { controller.error(new TypeError('Conexión interrumpida')); } }))
    : Response.json({ dni: '12345678', full_name: 'NOMBRE OFICIAL' });
  assert.equal((await consultarDniReniec('12345678')).nombre_completo, 'NOMBRE OFICIAL');
});
