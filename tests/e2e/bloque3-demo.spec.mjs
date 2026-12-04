/**
 * tests/e2e/bloque3-demo.spec.mjs
 *
 * Pruebas E2E Playwright contra frontend compilado (`client/dist`), Express `/api`
 * y PostgreSQL real efímero demostrando los 4 recorridos críticos del Bloque 3:
 *  - E2E-B3-1 (Vendedor /caja + /ventas): 99.99 rechazado, 100.00 abre turno,
 *    Ingreso S/ 20 (sin botón Egreso para Vendedor); 503 en /api/caja/activo
 *    preserva carrito + Reintentar restaura cobro; S/ 700.01 bloqueado sin ID;
 *    S/ 50.00 con identificacion_solicitada (CE + apellidos + nombres) exitoso;
 *    503 en /api/configuracion bloquea emisión con Reintentar y cero "EMPRESA DE PRUEBA".
 *  - E2E-B3-2 (Vendedor + Administrador): Yape "00002501-A" S/ 25 (editar carrito
 *    obliga reconfirmar, nace Pendiente de verificar); Admin anula con Efectivo
 *    (baja gaveta S/ 25, devuelto), "002502" con Extorno_Yape (conserva gaveta),
 *    "002503" con Reutilizar_Abono vincula venta reemplazo; cambio de nombre en
 *    /configuracion mantiene snapshot emisor original + leyenda
 *    "Comprobante interno de venta — Sin validez tributaria SUNAT" + símbolo S/.
 *  - E2E-B3-3 (Gerente): /productos solo lectura (0 botones de mutación + Ver lotes
 *    200), /ventas solo lectura, /clientes (DNI + RUC, cero email en DOM y API JSON),
 *    /reportes medianoche S/ 80 (D1) + S/ 50 (D2) = S/ 130 (Cruza medianoche),
 *    Yape conciliado vs pendiente, devoluciones y exportación CSV real.
 *  - E2E-B3-4 (Administrador + SuperAdmin): Admin /usuarios solo lectura (0 mutación);
 *    SuperAdmin desactiva/reactiva ("desactivado"/"reactivado", cero "desactivardo"),
 *    cambia rol de Vendedor activo provocando 401 + re-login inmediato; modal
 *    "Cambiar mi contraseña" actualiza clave y permite re-ingresar.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import { pruebaIdentidadSintetica } from '../integration/helpers.mjs';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const { resetTestDatabase } = require('../../scripts/db/reset-test-db.js');
const { hoyPeru } = require('../../server/utils/fechas.js');
const { calcularDigitoVerificadorRuc } = require('../../server/utils/ruc.js');

const TEST_PASSWORD = process.env.TEST_ACTORS_PASSWORD || 'TestMinimarket2026*';
const ACTORS = {
  SA: 'uat.superadmin@minimarket.test',
  ADM: 'uat.admin@minimarket.test',
  VEN1: 'uat.vendedor1@minimarket.test',
  VEN2: 'uat.vendedor2@minimarket.test',
  GER: 'uat.gerente@minimarket.test',
};

const SCREENSHOT_DIR =
  process.env.E2E_SCREENSHOT_DIR || path.join(process.cwd(), 'reports', 'e2e', 'screenshots');

const saveScreenshot = async (page, filename) => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const fullPath = path.join(SCREENSHOT_DIR, filename);
  await page.screenshot({ path: fullPath, fullPage: true });
  return fullPath;
};

const queryPg = async (sql, params = []) => {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    const res = await client.query(sql, params);
    return res.rows;
  } finally {
    await client.end();
  }
};

const addDaysIso = (baseIso, days) => {
  const dt = new Date(`${baseIso}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
};

const buildValidRuc = (first10) => `${first10}${calcularDigitoVerificadorRuc(first10)}`;

const apiLogin = async (request, email, password = TEST_PASSWORD) => {
  const res = await request.post('/api/auth/login', {
    data: { email, password },
  });
  expect(res.status()).toBe(200);
  return res.json();
};

const uiLogin = async (page, email, password = TEST_PASSWORD) => {
  if (page.url().startsWith('http')) {
    await page
      .evaluate(() => {
        localStorage.removeItem('token');
        localStorage.removeItem('usuario');
        sessionStorage.removeItem('auth_logout_mensaje');
      })
      .catch(() => {});
  }
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: /iniciar sesión/i }).click();
};

const createProductWithStock = async (request, token, opts) => {
  const {
    categoriaNombre,
    nombre,
    marca = 'Demo B3',
    precio,
    cantidad = 20,
    manejaVencimiento = false,
    fechaVencimiento = null,
    codigoLote = null,
  } = opts;

  const catRes = await request.post('/api/categorias', {
    headers: { Authorization: `Bearer ${token}` },
    data: { nombre: categoriaNombre },
  });
  expect(catRes.status()).toBe(201);
  const cat = await catRes.json();

  const prodRes = await request.post('/api/productos', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      nombre,
      marca,
      precio,
      categoria_id: cat.id,
      maneja_vencimiento: manejaVencimiento,
      stock_minimo: 2,
    },
  });
  expect(prodRes.status()).toBe(201);
  const prod = await prodRes.json();

  const entRes = await request.post('/api/inventario/entradas', {
    headers: { Authorization: `Bearer ${token}` },
    data: {
      producto_id: prod.id,
      cantidad,
      costo_unitario: Number((precio * 0.6).toFixed(2)),
      ...(fechaVencimiento ? { fecha_vencimiento: fechaVencimiento } : {}),
      ...(codigoLote ? { codigo_lote: codigoLote } : {}),
    },
  });
  expect(entRes.status()).toBe(201);
  return { cat, prod };
};

test.describe('[BLOQUE-3-E2E] Demostraciones críticas en navegador real + PostgreSQL', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await resetTestDatabase({ env: process.env });
  });

  test.afterAll(async () => {
    await resetTestDatabase({ env: process.env });
  });

  // ─── E2E-B3-1: Vendedor /caja (99.99/100/Ingreso) + /ventas (503 turno, Art.8.3.10, 503 config)
  test('[E2E-B3-1][DEC-CAJ-01][DEC-CAJ-02][DEC-VEN-02][DEC-CFG-01] Vendedor /caja 99.99->400 / 100->201 / Ingreso S/20 y /ventas resiliente + Art. 8.3.10 + 503 config', async ({
    page,
    request,
  }) => {
    const adm = await apiLogin(request, ACTORS.ADM);
    const rucNegocio = buildValidRuc('2060111222');
    const cfgRes = await request.put('/api/configuracion', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        nombre_empresa: 'Minimarket B3 Demo SAC',
        ruc: rucNegocio,
        direccion: 'Av. Demo B3 100, Lima',
        telefono: '987654321',
        igv: 18,
        monto_minimo_apertura: 100,
        regimen_tributario: 'Régimen General',
        emite_factura: true,
        serie_boleta: 'B001',
        serie_factura: 'F001',
      },
    });
    expect(cfgRes.status()).toBe(200);

    await createProductWithStock(request, adm.token, {
      categoriaNombre: 'Cat700 B3',
      nombre: 'Canasta B3 700',
      precio: 700.0,
      cantidad: 5,
    });
    await createProductWithStock(request, adm.token, {
      categoriaNombre: 'CatCent B3',
      nombre: 'Bolsa B3 0.01',
      precio: 0.01,
      cantidad: 10,
    });
    await createProductWithStock(request, adm.token, {
      categoriaNombre: 'Cat50 B3',
      nombre: 'Pack B3 50',
      precio: 50.0,
      cantidad: 10,
    });

    // Login Vendedor -> /caja
    await uiLogin(page, ACTORS.VEN1);
    await expect(page).toHaveURL(/\/ventas$/);
    await page.goto('/caja');
    await expect(page.getByText('No tienes un turno abierto')).toBeVisible();
    await expect(page.getByText(/mínimo S\/ 100\.00/i)).toBeVisible();

    // 99.99 rechazado
    await page.getByRole('button', { name: /abrir turno/i }).click();
    const modalAbrir = page.locator('div.fixed', { hasText: 'Monto inicial en caja (S/)' });
    await modalAbrir.locator('input').fill('99.99');
    await modalAbrir.getByRole('button', { name: /abrir turno/i }).click();
    await expect(page.getByText(/El monto mínimo de apertura es S\/ 100\.00/i)).toBeVisible();

    // 100.00 abre turno
    await modalAbrir.locator('input').fill('100.00');
    await modalAbrir.getByRole('button', { name: /abrir turno/i }).click();
    await expect(page.getByText('Turno en curso')).toBeVisible();
    await expect(page.getByRole('button', { name: /^egreso$/i })).toHaveCount(0);

    // Ingreso S/ 20.00 -> efectivo acumulado S/ 120.00
    await page.getByRole('button', { name: /^ingreso$/i }).click();
    const modalIng = page.locator('div.fixed', { hasText: 'Registrar ingreso a caja' });
    await modalIng.locator('input').nth(0).fill('20.00');
    await modalIng.locator('input').nth(1).fill('Refuerzo de sencillo B3');
    await modalIng.getByRole('button', { name: /registrar ingreso/i }).click();
    await expect(page.getByText(/Ingreso de S\/ 20\.00 registrado correctamente/i)).toBeVisible();
    await expect(page.getByText('S/ 120.00')).toBeVisible();
    await saveScreenshot(page, 'e2e-b3-1a-vendedor-caja-apertura-ingreso.png');

    // Ir a /ventas y agregar Pack B3 50 al carrito (se persiste en localStorage)
    await page.goto('/ventas');
    await page.getByRole('button', { name: /mostrar lista de productos/i }).click();
    await page.getByText('Pack B3 50').first().click();
    await expect(page.getByText('Total: S/ 50.00')).toBeVisible();

    // Simular 503 en GET /api/caja/activo -> carrito preservado + Reintentar verificación restaura cobro
    await page.route('**/api/caja/activo', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ mensaje: 'Servicio de caja temporalmente no disponible' }),
      })
    );
    await page.reload();
    await expect(page.getByText(/Servicio de caja temporalmente no disponible/i)).toBeVisible();
    await expect(page.getByText('Total: S/ 50.00')).toBeVisible();
    await expect(page.getByRole('button', { name: /realizar venta/i })).toBeDisabled();
    await expect(page.getByText(/no tienes un turno de caja abierto/i)).toHaveCount(0);

    await page.unroute('**/api/caja/activo');
    await page.getByRole('button', { name: /reintentar verificación/i }).click();
    await expect(page.getByRole('button', { name: /reintentar verificación/i })).toHaveCount(0);

    // S/ 700.01 bloqueado sin identificación (Art. 8.3.10)
    await page.getByRole('button', { name: /vaciar carrito/i }).click();
    await page.getByRole('button', { name: /mostrar lista de productos/i }).click();
    await page.getByText('Canasta B3 700').first().click();
    await page.getByText('Bolsa B3 0.01').first().click();
    await expect(page.getByText('Total: S/ 700.01')).toBeVisible();
    await page.getByPlaceholder('Monto recibido').fill('700.01');
    await expect(page.getByText(/Importe mayor a/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /realizar venta/i })).toBeDisabled();
    await saveScreenshot(page, 'e2e-b3-1b-pos-art8-700-bloqueado.png');

    // S/ 50.00 con identificacion_solicitada + CE + apellidos + nombres -> venta exitosa
    await page.getByRole('button', { name: /vaciar carrito/i }).click();
    const btnMostrar = page.getByRole('button', { name: /mostrar lista de productos/i });
    if (await btnMostrar.isVisible()) {
      await btnMostrar.click();
    }
    await page.getByText('Pack B3 50').first().click();
    await expect(page.getByText('Total: S/ 50.00')).toBeVisible();

    await page.getByLabel(/El comprador solicita identificación/i).check();
    const idBox = page.locator('div.rounded-xl', { hasText: 'Tipo de documento' });
    await idBox.locator('select').selectOption('CE');
    const numeroCe = '000501234';
    const tokenCajero = await page.evaluate(() => localStorage.getItem('token'));
    await page.route('**/api/consulta/ce', route => route.fulfill({ json: {
      nombres: 'Elena Maria',
      apellidos: 'Quispe Torres',
      vigencia: 'vigente',
      prueba_identidad: pruebaIdentidadSintetica(tokenCajero, 'CE', numeroCe, 'Elena Maria', 'Quispe Torres', 'consultada'),
    } }));
    await idBox.getByPlaceholder('Ej. 001234567').fill(numeroCe);
    await idBox.getByText('Consultar carné de extranjería').click();
    await idBox.getByLabel('Fecha de nacimiento para la consulta').fill('1990-01-01');
    await idBox.getByRole('button', { name: 'Enviar consulta' }).click();
    await expect(idBox.getByPlaceholder('Nombres del adquirente')).toHaveValue('Elena Maria');
    await page.getByRole('button', { name: 'El cliente confirma sus datos' }).click();
    await page.getByPlaceholder('Monto recibido').fill('50.00');
    await expect(page.getByRole('button', { name: /realizar venta/i })).toBeEnabled();
    await page.getByRole('button', { name: /realizar venta/i }).click();

    const modalComp1 = page.locator('div.fixed', { hasText: '¡Venta realizada!' });
    await expect(modalComp1).toBeVisible();
    await expect(modalComp1).toContainText('Boleta con CE');
    await expect(modalComp1).toContainText('CE: 000501234');
    await expect(modalComp1).toContainText('Elena Maria Quispe Torres');
    await expect(modalComp1).toContainText('Comprobante interno de venta — Sin validez tributaria SUNAT');
    await modalComp1.getByRole('button', { name: /nueva venta/i }).click();

    // Simular 503 en GET /api/configuracion -> bloquea emisión con Reintentar, cero "EMPRESA DE PRUEBA"
    await page.route('**/api/configuracion', (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ mensaje: 'Configuración temporalmente no disponible' }),
      })
    );
    await page.reload();
    await expect(page.getByText(/Configuración temporalmente no disponible/i)).toBeVisible();
    await expect(page.locator('body')).not.toContainText('EMPRESA DE PRUEBA');
    await page.getByRole('button', { name: /mostrar lista de productos/i }).click();
    await page.getByText('Pack B3 50').first().click();
    await page.getByPlaceholder('Monto recibido').fill('50.00');
    await expect(page.getByRole('button', { name: /realizar venta/i })).toBeDisabled();
    await saveScreenshot(page, 'e2e-b3-1c-pos-config-503-bloqueado.png');

    await page.unroute('**/api/configuracion');
    await page.getByRole('button', { name: /^reintentar$/i }).click();
    await expect(page.getByRole('button', { name: /realizar venta/i })).toBeEnabled();
  });

  // ─── E2E-B3-2: Yape 00002501-A/002502/002503 + 3 devoluciones + snapshot emisor ─
  test('[E2E-B3-2][DEC-VEN-01][DEC-VEN-03][DEC-DOC-01] Yape 00002501-A/002502/002503 (reconfirmar carrito, 3 devoluciones S/ 25) y snapshot inmutable tras cambiar Configuración', async ({
    page,
    request,
  }) => {
    const adm = await apiLogin(request, ACTORS.ADM);
    const rucNegocio = buildValidRuc('2060222333');
    const cfgRes = await request.put('/api/configuracion', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        nombre_empresa: 'Bodega Emisor Original B3 SAC',
        ruc: rucNegocio,
        direccion: 'Jr. Emisor Original 200, Lima',
        telefono: '987654321',
        igv: 18,
        monto_minimo_apertura: 100,
        regimen_tributario: 'Régimen General',
        emite_factura: true,
        serie_boleta: 'B001',
        serie_factura: 'F001',
      },
    });
    expect(cfgRes.status()).toBe(200);

    const { prod } = await createProductWithStock(request, adm.token, {
      categoriaNombre: 'Yape E2E B3',
      nombre: 'Combo Yape B3',
      precio: 25.0,
      cantidad: 20,
    });

    const venApi = await apiLogin(request, ACTORS.VEN1);
    const openRes = await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${venApi.token}` },
      data: { monto_apertura: 100.0 },
    });
    expect(openRes.status()).toBe(201);
    const turnoVen = await openRes.json();

    // Vendedor UI: Yape "00002501-A" S/ 25 -> editar carrito invalida confirmación -> reconfirmar -> emitir
    await uiLogin(page, ACTORS.VEN1);
    await expect(page).toHaveURL(/\/ventas$/);
    await page.getByRole('button', { name: /mostrar lista de productos/i }).click();
    await page.getByText('Combo Yape B3').first().click();

    const metodoSelect = page.locator('select').filter({ has: page.locator('option[value="Yape"]') });
    await metodoSelect.selectOption('Yape');
    await expect(metodoSelect.locator('option')).toHaveText(['Efectivo', 'Yape / Plin (QR del comercio)']);
    await page.getByLabel('Referencia de la operación').fill('INVÁLIDA');
    await expect(page.getByRole('button', { name: /declarar referencia yape\/plin/i })).toBeDisabled();
    await page.getByLabel('Referencia de la operación').fill('0000002501-A');
    await page.getByRole('button', { name: /declarar referencia yape\/plin/i }).click();
    await expect(page.getByText(/Referencia Yape\/Plin declarada — pendiente de conciliación/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /realizar venta/i })).toBeEnabled();

    // Editar carrito (qty 1 -> 2 = S/ 50.00) obliga a reconfirmar
    const qtyInput = page.locator('table input[type="number"]').first();
    await qtyInput.fill('2');
    await expect(page.getByText(/El carrito cambió: vuelve a confirmar el monto S\/ 50\.00/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /realizar venta/i })).toBeDisabled();

    // Volver qty a 1 (S/ 25.00), reconfirmar y cobrar
    await qtyInput.fill('1');
    await page.getByRole('button', { name: /declarar referencia yape\/plin/i }).click();
    await page.getByRole('button', { name: /realizar venta/i }).click();
    const modalYape = page.locator('div.fixed', { hasText: '¡Venta realizada!' });
    await expect(modalYape).toBeVisible();
    await expect(modalYape).toContainText('Ref. 0000002501-A');
    await expect(modalYape).toContainText('Comprobante interno de venta — Sin validez tributaria SUNAT');
    await modalYape.getByRole('button', { name: /nueva venta/i }).click();

    // Crear ventas Yape "002502" y "002503" por API con token fresco de Vendedor
    const venApi2 = await apiLogin(request, ACTORS.VEN1);
    for (const ref of ['002502', '002503']) {
      const r = await request.post('/api/ventas', {
        headers: { Authorization: `Bearer ${venApi2.token}` },
        data: {
          metodo_pago: 'Yape',
          referencia_pago: ref,
          tipo_comprobante: 'Boleta',
          items: [{ producto_id: prod.id, cantidad: 1 }],
        },
      });
      expect(r.status()).toBe(201);
    }

    // Login Administrador -> /ventas/historial
    await uiLogin(page, ACTORS.ADM);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/ventas/historial');

    // (a) Anular "00002501-A" con Efectivo (gaveta baja S/ 25 -> 75.00)
    const row2501 = page.locator('tbody tr', { hasText: 'Ref. 0000002501-A' });
    await expect(row2501).toContainText('Pendiente de verificar');
    await row2501.getByRole('button', { name: /anular/i }).click();
    const modalAnular = page.locator('div.fixed', { hasText: 'Gestión del abono Yape/Plin' });
    await modalAnular.locator('input[type="radio"][value="Efectivo"]').check();
    await modalAnular.locator('textarea').fill('Devolución en efectivo E2E');
    await modalAnular.getByRole('button', { name: /confirmar anulación/i }).click();
    await expect(row2501).toContainText('Abono devuelto · Efectivo');

    const [{ esperado_efec: efecTrasA }] = await queryPg(
      `SELECT SUM(CASE WHEN tipo IN ('Apertura','Venta','Ingreso') THEN monto ELSE -monto END)::numeric(10,2) AS esperado_efec
       FROM movimientos_caja WHERE turno_id = $1 AND metodo = 'Efectivo'`,
      [turnoVen.id]
    );
    expect(efecTrasA).toBe('75.00');

    // (b) Anular "002502" con Extorno_Yape (conserva gaveta 75.00)
    const row2502 = page.locator('tbody tr', { hasText: 'Ref. 002502' });
    await row2502.getByRole('button', { name: /anular/i }).click();
    await modalAnular.locator('input[type="radio"][value="Extorno_Yape"]').check();
    await modalAnular.locator('textarea').fill('Extorno digital Yape E2E');
    await modalAnular.getByRole('button', { name: /confirmar anulación/i }).click();
    await expect(row2502).toContainText('Abono devuelto · Extorno Yape');

    const [{ esperado_efec: efecTrasB }] = await queryPg(
      `SELECT SUM(CASE WHEN tipo IN ('Apertura','Venta','Ingreso') THEN monto ELSE -monto END)::numeric(10,2) AS esperado_efec
       FROM movimientos_caja WHERE turno_id = $1 AND metodo = 'Efectivo'`,
      [turnoVen.id]
    );
    expect(efecTrasB).toBe('75.00');

    // (c) Anular "002503" con Reutilizar_Abono y crear venta reemplazo vinculada
    const row2503 = page.locator('tbody tr', { hasText: 'Ref. 002503' });
    await row2503.getByRole('button', { name: /anular/i }).click();
    await modalAnular.locator('input[type="radio"][value="Reutilizar_Abono"]').check();
    await modalAnular.locator('textarea').fill('Corrección sin devolución E2E');
    await modalAnular.getByRole('button', { name: /confirmar anulación/i }).click();
    await expect(row2503).toContainText('Abono vigente (reutilizable)');

    const reemplazoRes = await request.post('/api/ventas', {
      headers: { Authorization: `Bearer ${venApi2.token}` },
      data: {
        metodo_pago: 'Yape',
        referencia_pago: '002503',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: prod.id, cantidad: 1 }],
      },
    });
    expect(reemplazoRes.status()).toBe(201);
    const ventaReemplazo = await reemplazoRes.json();

    await page.reload();
    await expect(page.locator('tbody tr', { hasText: `Reemplaza a Venta #` })).toBeVisible();
    await expect(page.locator('tbody tr', { hasText: `Reemplazado por Venta #${ventaReemplazo.id}` })).toBeVisible();
    await saveScreenshot(page, 'e2e-b3-2a-admin-yape-3-devoluciones.png');

    // Cambiar nombre de empresa en /configuracion y verificar snapshot inmutable en historial
    await page.goto('/configuracion');
    const inputEmpresa = page.locator('input[name="nombre_empresa"]');
    await expect(inputEmpresa).toHaveValue('Bodega Emisor Original B3 SAC');
    await inputEmpresa.fill('Bodega Renombrada Despues SAC');
    await page.getByRole('button', { name: /guardar cambios/i }).click();
    await expect(page.getByText('Configuración guardada correctamente')).toBeVisible();

    await page.goto('/ventas/historial');
    const rowReemp = page.locator('tbody tr', { hasText: `#${String(ventaReemplazo.id).padStart(6, '0')}` });
    await rowReemp.getByRole('button', { name: /detalle/i }).click();
    const modalDetalle = page.locator('div.fixed', { hasText: `Venta #${String(ventaReemplazo.id).padStart(6, '0')}` });
    await expect(modalDetalle).toContainText('Bodega Emisor Original B3 SAC');
    await expect(modalDetalle).not.toContainText('Bodega Renombrada Despues SAC');
    await expect(modalDetalle).toContainText('Comprobante interno de venta — Sin validez tributaria SUNAT');
    await expect(modalDetalle).toContainText('S/ 25.00');
    await expect(modalDetalle).not.toContainText('S/.');
    await saveScreenshot(page, 'e2e-b3-2b-comprobante-snapshot-inmutable.png');
  });

  // ─── E2E-B3-3: Gerente /productos (+Ver lotes), /ventas, /clientes (Ley 29733), /reportes (medianoche + CSV)
  test('[E2E-B3-3][DEC-USU-01][DEC-CLI-01][DEC-REP-02][DEC-REP-03] Gerente solo lectura en Productos (+Ver lotes)/Ventas/Clientes (sin email) y Reportes medianoche 80+50=130 + CSV', async ({
    page,
    request,
  }) => {
    const adm = await apiLogin(request, ACTORS.ADM);
    const ger = await apiLogin(request, ACTORS.GER);
    const ven = await apiLogin(request, ACTORS.VEN1);

    const hoy = hoyPeru();
    const D1 = addDaysIso(hoy, -2);
    const D2 = addDaysIso(hoy, -1);
    const vencFuturo = addDaysIso(hoy, 60);

    const { prod: p10 } = await createProductWithStock(request, adm.token, {
      categoriaNombre: 'CatLotes Ger',
      nombre: 'Leche Lote Gerente',
      precio: 10.0,
      cantidad: 50,
      manejaVencimiento: true,
      fechaVencimiento: vencFuturo,
      codigoLote: 'LOTE-GER-B3',
    });
    const { prod: p25 } = await createProductWithStock(request, adm.token, {
      categoriaNombre: 'CatDev Ger',
      nombre: 'Pack 25 Gerente',
      precio: 25.0,
      cantidad: 10,
    });

    // Abrir turno S/ 100
    const openRes = await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 100 },
    });
    expect(openRes.status()).toBe(201);
    const turno = await openRes.json();

    // D1 (23:30-05:00): Efectivo S/ 30 con cliente DNI + Yape conciliado S/ 50 = S/ 80
    const vD1Cash = await (
      await request.post('/api/ventas', {
        headers: { Authorization: `Bearer ${ven.token}` },
        data: {
          metodo_pago: 'Efectivo',
          monto_recibido: 30,
          tipo_comprobante: 'Boleta',
          identificacion_solicitada: true,
          cliente_tipo_doc: 'DNI',
          cliente_doc: '42345678',
          cliente_apellidos: 'Perez Lopez',
          cliente_nombres: 'Carlos',
          prueba_identidad: pruebaIdentidadSintetica(ven.token, 'DNI', '42345678', 'Carlos', 'Perez Lopez'),
          items: [{ producto_id: p10.id, cantidad: 3 }],
        },
      })
    ).json();

    const vD1Yape = await (
      await request.post('/api/ventas', {
        headers: { Authorization: `Bearer ${ven.token}` },
        data: {
          metodo_pago: 'Yape',
          referencia_pago: '009001',
          tipo_comprobante: 'Boleta',
          items: [{ producto_id: p10.id, cantidad: 5 }],
        },
      })
    ).json();

    const verD1 = await request.patch(`/api/ventas/${vD1Yape.id}/verificar-yape`, {
      headers: { Authorization: `Bearer ${ger.token}` },
    });
    expect(verD1.status()).toBe(200);

    // D2 (00:30-05:00): Yape pendiente S/ 50 = S/ 50 -> total turno 80 + 50 = 130
    const vD2Yape = await (
      await request.post('/api/ventas', {
        headers: { Authorization: `Bearer ${ven.token}` },
        data: {
          metodo_pago: 'Yape',
          referencia_pago: '009002',
          tipo_comprobante: 'Boleta',
          items: [{ producto_id: p10.id, cantidad: 5 }],
        },
      })
    ).json();

    // D2 (00:40-05:00): Devoluciones S/ 25 Efectivo + S/ 25 Extorno_Yape
    const vRefEf = await (
      await request.post('/api/ventas', {
        headers: { Authorization: `Bearer ${ven.token}` },
        data: {
          metodo_pago: 'Yape',
          referencia_pago: '009003',
          tipo_comprobante: 'Boleta',
          items: [{ producto_id: p25.id, cantidad: 1 }],
        },
      })
    ).json();
    await request.patch(`/api/ventas/${vRefEf.id}/anular`, {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        motivo: 'Devolución efectivo nocturna E2E',
        metodo_devolucion: 'Efectivo',
        detalles: [{ id: vRefEf.detalles[0].id, reponer_stock: true }],
      },
    });

    const vRefExt = await (
      await request.post('/api/ventas', {
        headers: { Authorization: `Bearer ${ven.token}` },
        data: {
          metodo_pago: 'Yape',
          referencia_pago: '009004',
          tipo_comprobante: 'Boleta',
          items: [{ producto_id: p25.id, cantidad: 1 }],
        },
      })
    ).json();
    await request.patch(`/api/ventas/${vRefExt.id}/anular`, {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        motivo: 'Extorno Yape nocturno E2E',
        metodo_devolucion: 'Extorno_Yape',
        detalles: [{ id: vRefExt.detalles[0].id, reponer_stock: true }],
      },
    });

    // Asignar email al cliente DNI y sembrar cliente RUC sintético (con email) para validar Ley 29733
    const rucCli = buildValidRuc('2060555666');
    await queryPg(
      `UPDATE clientes SET email = 'carlos.privado@ejemplo.test' WHERE dni = '42345678'`
    );
    await queryPg(
      `INSERT INTO clientes (nombre, dni, tipo_documento, email, "createdAt", "updatedAt")
       VALUES ('COMERCIAL DEMO RUC SAC', $1, 'RUC', 'ruc.privado@ejemplo.test', NOW(), NOW())`,
      [rucCli]
    );

    // Fijar timestamps de cruce de medianoche en America/Lima (-05:00)
    await queryPg(`UPDATE turnos SET fecha_apertura = $1::timestamptz WHERE id = $2`, [
      `${D1} 23:00:00-05`,
      turno.id,
    ]);
    await queryPg(`UPDATE ventas SET "createdAt" = $1::timestamptz WHERE id = ANY($2::int[])`, [
      `${D1} 23:30:00-05`,
      [vD1Cash.id, vD1Yape.id],
    ]);
    await queryPg(`UPDATE ventas SET "createdAt" = $1::timestamptz WHERE id = $2`, [
      `${D2} 00:30:00-05`,
      vD2Yape.id,
    ]);
    await queryPg(`UPDATE ventas SET "createdAt" = $1::timestamptz WHERE id = ANY($2::int[])`, [
      `${D2} 00:40:00-05`,
      [vRefEf.id, vRefExt.id],
    ]);

    // Login UI como Gerente
    await uiLogin(page, ACTORS.GER);
    await expect(page).toHaveURL(/\/dashboard$/);

    // 1. /productos: solo lectura (0 botones de mutación) y Ver lotes abre con 200
    await page.goto('/productos');
    const rowProd = page.locator('tbody tr', { hasText: 'Leche Lote Gerente' });
    await expect(rowProd).toBeVisible();
    await expect(page.getByRole('button', { name: /nuevo producto/i })).toHaveCount(0);
    await expect(page.locator('button[title="Editar"]')).toHaveCount(0);
    await expect(page.locator('button[title="Desactivar"]')).toHaveCount(0);
    await expect(page.locator('button[title="Dar de baja"]')).toHaveCount(0);
    await expect(page.locator('button[title="Solicitar reposición"]')).toHaveCount(0);

    const lotesRespPromise = page.waitForResponse(
      (res) => res.url().includes('/api/inventario/entradas') && res.request().method() === 'GET'
    );
    await rowProd.locator('button[title="Ver lotes"]').click();
    const lotesResp = await lotesRespPromise;
    expect(lotesResp.status()).toBe(200);
    const modalLotes = page.locator('div.fixed', { hasText: 'LOTE-GER-B3' });
    await expect(modalLotes).toBeVisible();
    await saveScreenshot(page, 'e2e-b3-3a-gerente-productos-ver-lotes.png');
    await modalLotes.locator('button').first().click();

    // 2. /ventas: solo lectura (VistaConsultaGerente)
    await page.goto('/ventas');
    await expect(page.getByText('Consulta de Productos para Venta')).toBeVisible();
    await expect(page.getByText('Solo lectura · Gerente')).toBeVisible();
    await expect(page.getByRole('button', { name: /realizar venta/i })).toHaveCount(0);

    // 3. /clientes: DNI + RUC visibles, cero email en DOM y cero llave email en JSON API
    const clientesRespPromise = page.waitForResponse(
      (res) => res.url().endsWith('/api/clientes') && res.request().method() === 'GET'
    );
    await page.goto('/clientes');
    const clientesResp = await clientesRespPromise;
    expect(clientesResp.status()).toBe(200);
    const clientesJson = await clientesResp.json();
    expect(clientesJson.length).toBeGreaterThanOrEqual(2);
    for (const c of clientesJson) {
      expect('email' in c).toBe(false);
    }
    await expect(page.getByText('42345678')).toBeVisible();
    await expect(page.getByText(rucCli)).toBeVisible();
    await expect(page.locator('thead')).not.toContainText('Email');
    await expect(page.locator('body')).not.toContainText('carlos.privado@ejemplo.test');
    await expect(page.locator('body')).not.toContainText('ruc.privado@ejemplo.test');
    await saveScreenshot(page, 'e2e-b3-3b-gerente-clientes-ley29733.png');

    // 4. /reportes: medianoche 80 + 50 = 130, Yape conciliado vs pendiente, devoluciones y CSV
    await page.goto('/reportes');
    const dateInputs = page.locator('input[type="date"]');
    await dateInputs.nth(0).fill(D1);
    await dateInputs.nth(1).fill(D2);
    await page.getByRole('button', { name: /aplicar filtros/i }).click();

    const concCard = page.locator('div.rounded-2xl', { hasText: 'Conciliación por Turno (cruce de medianoche)' }).first();
    await expect(concCard).toBeVisible();
    await expect(concCard).toContainText('Cruza medianoche');
    await expect(concCard).toContainText('S/ 130.00');
    await expect(concCard).toContainText(`${D1}: S/ 80.00`);
    await expect(concCard).toContainText(`${D2}: S/ 50.00`);
    await expect(concCard).toContainText('Conciliado: S/ 50.00');
    await expect(concCard).toContainText('Pendiente de verificar: S/ 50.00');
    await expect(concCard).toContainText('Efectivo: S/ 25.00');
    await expect(concCard).toContainText('Extorno Yape/Plin: S/ 25.00');
    await concCard.scrollIntoViewIfNeeded();
    await saveScreenshot(page, 'e2e-b3-3c-gerente-reportes-medianoche.png');

    // Exportar CSV y verificar totales exactos en el archivo descargado
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /exportar csv/i }).click();
    const download = await downloadPromise;
    const csvPath = await download.path();
    const csvContent = fs.readFileSync(csvPath, 'utf8');
    expect(csvContent).toContain('CONCILIACIÓN POR TURNO (CRUCE DE MEDIANOCHE)');
    expect(csvContent).toContain('S/ 130.00');
    expect(csvContent).toContain(`${D1}: S/ 80.00`);
    expect(csvContent).toContain(`${D2}: S/ 50.00`);
    expect(csvContent).toContain('S/ 25.00');
    expect(csvContent).toContain('Sí');
  });

  // ─── E2E-B3-4: Admin /usuarios solo lectura + SuperAdmin toggle/rol 401 + Cambiar mi contraseña
  test('[E2E-B3-4][DEC-USU-01][DEC-AUT-01] Admin /usuarios solo lectura, SuperAdmin desactivado/reactivado y cambio de rol con 401 inmediato + Cambiar mi contraseña', async ({
    page,
    browser,
  }) => {
    // 1. Administrador /usuarios solo lectura (0 botones de mutación)
    await uiLogin(page, ACTORS.ADM);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/usuarios');
    await expect(page.getByText(/Modo solo lectura/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /nuevo usuario/i })).toHaveCount(0);
    await expect(page.locator('button[title="Editar"]')).toHaveCount(0);
    await expect(page.locator('button[title="Desactivar"]')).toHaveCount(0);
    await expect(page.locator('button[title="Reactivar"]')).toHaveCount(0);
    await expect(page.locator('button[title="Forzar cierre de sesión"]')).toHaveCount(0);
    await saveScreenshot(page, 'e2e-b3-4a-admin-usuarios-readonly.png');

    // 2. Abrir contexto paralelo con CTA-VEN1 logueado en /ventas
    const venContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const venPage = await venContext.newPage();
    try {
      await uiLogin(venPage, ACTORS.VEN1);
      await expect(venPage).toHaveURL(/\/ventas$/);

      // 3. SuperAdmin /usuarios: desactivar + reactivar CTA-VEN2 (cero "desactivardo") y cambiar rol a CTA-VEN1
      await uiLogin(page, ACTORS.SA);
      await expect(page).toHaveURL(/\/dashboard$/);
      await page.goto('/usuarios');

      const rowVen2 = page.locator('tbody tr', { hasText: ACTORS.VEN2 });
      await expect(rowVen2).toBeVisible();
      await rowVen2.locator('button[title="Desactivar"]').click();
      await page.locator('div.fixed').getByRole('button', { name: /confirmar/i }).click();
      await expect(page.getByText('Usuario desactivado correctamente')).toBeVisible();
      await expect(page.locator('body')).not.toContainText('desactivardo');

      await rowVen2.locator('button[title="Reactivar"]').click();
      await page.locator('div.fixed').getByRole('button', { name: /confirmar/i }).click();
      await expect(page.getByText('Usuario reactivado correctamente')).toBeVisible();

      // Cambiar rol de CTA-VEN1 -> Almacenero
      const rowVen1 = page.locator('tbody tr', { hasText: ACTORS.VEN1 });
      await rowVen1.locator('button[title="Editar"]').click();
      const modalEdit = page.locator('div.fixed', { hasText: 'Editar Usuario' });
      await modalEdit.locator('select').selectOption('Almacenero');
      await modalEdit.getByRole('button', { name: /^guardar$/i }).click();
      await expect(page.getByText(/Rol actualizado\. La sesión activa del usuario fue cerrada inmediatamente/i)).toBeVisible();

      // Verificar que CTA-VEN1 en el segundo contexto es expulsado con 401 hacia /login con el motivo exacto
      await venPage.reload();
      await expect(venPage).toHaveURL(/\/login$/);
      await expect(venPage.getByText(/Tu rol fue modificado por un SuperAdmin/i)).toBeVisible();
      await saveScreenshot(venPage, 'e2e-b3-4b-role-change-revoked-login.png');
    } finally {
      await venContext.close();
    }

    // 4. SuperAdmin abre modal "Cambiar mi contraseña", cambia clave y vuelve a iniciar sesión
    await page.locator('header').getByRole('button', { name: /cambiar mi contraseña/i }).click();
    const modalPw = page.locator('div.fixed', { hasText: 'Actualizar contraseña' });
    await expect(modalPw).toBeVisible();
    const pwInputs = modalPw.locator('input[type="password"]');
    await pwInputs.nth(0).fill(TEST_PASSWORD);
    await pwInputs.nth(1).fill('SuperPassB3!2026');
    await pwInputs.nth(2).fill('SuperPassB3!2026');
    await modalPw.getByRole('button', { name: /actualizar contraseña/i }).click();

    await expect(page).toHaveURL(/\/login$/, { timeout: 10000 });
    await expect(page.getByText(/Contraseña actualizada correctamente/i)).toBeVisible();

    await uiLogin(page, ACTORS.SA, 'SuperPassB3!2026');
    await expect(page).toHaveURL(/\/dashboard$/);
    await saveScreenshot(page, 'e2e-b3-4c-superadmin-password-changed.png');
  });
});
