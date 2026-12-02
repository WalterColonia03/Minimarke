/**
 * tests/e2e/bloque2-demo.spec.mjs
 *
 * Pruebas E2E Playwright contra frontend compilado (`client/dist`), Express `/api`
 * y PostgreSQL real efímero demostrando los 4 recorridos críticos del Bloque 2:
 *  - E2E-B2-1 (Vendedor /ventas + Almacenero /productos): 10 uds vencidas hoy ->
 *    POS bloquea venta (0 vendibles), Almacenero ve "10 físico (10 venc.)" y
 *    registra baja Vencido(10) desde ModalBaja -> stock físico 0.
 *  - E2E-B2-2 (Almacenero /solicitudes): recepción parcial de 6 sobre 10 aprobadas
 *    con lote editable, costo opcional vacío y doble clic -> +6 exactos en BD y
 *    solicitud hija trazable "Saldo de #ID" de 4 uds Pendiente.
 *  - E2E-B2-3 (Gerente /reportes): 2×S/10 (1@S/6 + 1@NULL) -> Ingresos S/ 20.00,
 *    Margen S/ 4.00 sobre S/ 10.00 (40.0%) y banner excluyendo 1 unidad · S/ 10.00.
 *  - E2E-B2-4 (Administrador /proveedores): x-test-sunat-mode vía page.route ->
 *    (a) baja desfavorable bloquea sin bypass; (b) caída no_disponible habilita
 *    alta manual con motivo y la tabla muestra Verificación pendiente + Motivo + Autorizado por.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const { resetTestDatabase } = require('../../scripts/db/reset-test-db.js');
const { hoyPeru } = require('../../server/utils/fechas.js');
const { calcularDigitoVerificadorRuc } = require('../../server/utils/ruc.js');

const TEST_PASSWORD = process.env.TEST_ACTORS_PASSWORD || 'TestMinimarket2026*';
const ACTORS = {
  ADM: 'uat.admin@minimarket.test',
  ALM: 'uat.almacenero@minimarket.test',
  VEN1: 'uat.vendedor1@minimarket.test',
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

const apiLogin = async (request, email) => {
  const res = await request.post('/api/auth/login', {
    data: { email, password: TEST_PASSWORD },
  });
  expect(res.status()).toBe(200);
  return res.json();
};

const uiLogin = async (page, email, password = TEST_PASSWORD) => {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: /iniciar sesión/i }).click();
};

test.describe('[BLOQUE-2-E2E] Demostraciones críticas en navegador real + PostgreSQL', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await resetTestDatabase({ env: process.env });
  });

  test.afterAll(async () => {
    await resetTestDatabase({ env: process.env });
  });

  // ─── E2E-B2-1: Vendedor /ventas (0 vendibles) + Almacenero /productos (baja 10)
  test('[E2E-B2-1][DEC-INV-01][DEC-PRO-20] 10 uds vencidas hoy: POS bloquea venta y Almacenero da baja Vencido(10) desde /productos', async ({
    page,
    request,
  }) => {
    const hoy = hoyPeru();
    const manana = addDaysIso(hoy, 1);

    const adm = await apiLogin(request, ACTORS.ADM);
    const cat = await (
      await request.post('/api/categorias', {
        headers: { Authorization: `Bearer ${adm.token}` },
        data: { nombre: 'Lácteos B2 E2E' },
      })
    ).json();

    const prod = await (
      await request.post('/api/productos', {
        headers: { Authorization: `Bearer ${adm.token}` },
        data: {
          nombre: 'Leche Vencida Hoy E2E',
          marca: 'Demo',
          precio: 4.5,
          categoria_id: cat.id,
          maneja_vencimiento: true,
          stock_minimo: 5,
        },
      })
    ).json();

    const ent = await (
      await request.post('/api/inventario/entradas', {
        headers: { Authorization: `Bearer ${adm.token}` },
        data: {
          producto_id: prod.id,
          cantidad: 10,
          fecha_vencimiento: manana,
          costo_unitario: 3.0,
          codigo_lote: 'LOTE-VENC-HOY',
        },
      })
    ).json();

    // Hacer vencer el lote hoy (America/Lima)
    await queryPg('UPDATE entradas_mercaderia SET fecha_vencimiento = $1 WHERE id = $2', [hoy, ent.id]);

    // Abrir turno para CTA-VEN1
    const ven = await apiLogin(request, ACTORS.VEN1);
    const openRes = await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 500 },
    });
    expect(openRes.status()).toBe(201);

    // 1. Vendedor en /ventas ve el producto marcado "Vencido" y no puede agregarlo al carrito
    await uiLogin(page, ACTORS.VEN1);
    await expect(page).toHaveURL(/\/ventas$/);
    await page.getByRole('button', { name: /mostrar lista de productos/i }).click();
    const prodCard = page.locator('div.rounded-xl', { hasText: 'Leche Vencida Hoy E2E' }).first();
    await expect(prodCard).toBeVisible();
    await expect(prodCard).toContainText('Vencido');
    await prodCard.click();
    await expect(page.getByText('Escanea un producto para agregarlo al carrito')).toBeVisible();
    await expect(page.getByRole('button', { name: /realizar venta/i })).toBeDisabled();
    await saveScreenshot(page, 'e2e-b2-1a-pos-vencido-bloqueado.png');

    // Salir como Vendedor (con turno abierto aparece diálogo de confirmación tras consultar /caja/activo)
    await page.getByRole('button', { name: /cerrar sesión/i }).click();
    const confirmSalir = page.getByRole('button', { name: /confirmar/i }).first();
    await expect(confirmSalir).toBeVisible();
    await confirmSalir.click();
    await expect(page).toHaveURL(/\/login$/);

    // 2. Almacenero en /productos ubica las 10 uds vencidas y da de baja Vencido(10)
    await uiLogin(page, ACTORS.ALM);
    await expect(page).toHaveURL(/\/inventario$/);
    await page.goto('/productos');

    const row = page.locator('tbody tr', { hasText: 'Leche Vencida Hoy E2E' }).first();
    await expect(row).toBeVisible();
    await expect(row).toContainText('10 físico (10 venc.)');

    await row.locator('button[title="Dar de baja"]').click();
    const modal = page.locator('div.fixed', { hasText: 'Dar de Baja' });
    await expect(modal).toBeVisible();
    await expect(modal.locator('select').first()).toHaveValue('Vencido');
    await modal.getByRole('button', { name: /Todo \(10\)/i }).click();
    await modal.getByRole('button', { name: /Registrar Baja/i }).click();

    await expect(modal).toHaveCount(0);
    await expect(row).not.toContainText('10 físico (10 venc.)');

    const [{ stock }] = await queryPg('SELECT stock FROM productos WHERE id = $1', [prod.id]);
    expect(stock).toBe(0);

    await saveScreenshot(page, 'e2e-b2-1b-almacenero-baja-vencido.png');
  });

  // ─── E2E-B2-2: Almacenero /solicitudes recepción parcial 6 de 10 + saldo 4 ──
  test('[E2E-B2-2][DEC-SOL-20][DEC-INV-22] Recepción parcial 6/10 con doble clic, lote editable y solicitud hija Saldo de #ID (4 uds)', async ({
    page,
    request,
  }) => {
    const fechaFutura = addDaysIso(hoyPeru(), 30);

    const adm = await apiLogin(request, ACTORS.ADM);
    const alm = await apiLogin(request, ACTORS.ALM);
    const ger = await apiLogin(request, ACTORS.GER);

    const cat = await (
      await request.post('/api/categorias', {
        headers: { Authorization: `Bearer ${adm.token}` },
        data: { nombre: 'Conservas B2 E2E' },
      })
    ).json();

    const prod = await (
      await request.post('/api/productos', {
        headers: { Authorization: `Bearer ${adm.token}` },
        data: {
          nombre: 'Atún Parcial E2E',
          marca: 'Demo',
          precio: 6.5,
          categoria_id: cat.id,
          maneja_vencimiento: true,
          stock_minimo: 3,
        },
      })
    ).json();

    const sol = await (
      await request.post('/api/inventario/solicitudes', {
        headers: { Authorization: `Bearer ${alm.token}` },
        data: { producto_id: prod.id, cantidad: 10 },
      })
    ).json();

    const apr = await request.patch(`/api/inventario/solicitudes/${sol.id}/aprobar`, {
      headers: { Authorization: `Bearer ${ger.token}` },
      data: {},
    });
    expect(apr.status()).toBe(200);

    // Login UI como Almacenero
    await uiLogin(page, ACTORS.ALM);
    await expect(page).toHaveURL(/\/inventario$/);
    await page.goto('/solicitudes');

    const solRow = page.locator('tbody tr', { hasText: 'Atún Parcial E2E' }).first();
    await expect(solRow).toBeVisible();
    await solRow.locator('button[title="Completar"]').click();

    const modal = page.locator('div.fixed', { hasText: `Registrar Entrada — Solicitud #${sol.id}` });
    await expect(modal).toBeVisible();

    // Ingresar cantidad recibida 6, dejar costo vacío, editar código de lote y poner fecha válida
    await modal.locator('input[type="number"]').fill('6');
    await expect(modal).toContainText('Se registrarán 6 unidad(es) y se creará una solicitud pendiente por 4 unidad(es).');
    await modal.locator('input[placeholder="Ej: L-20260515-01"]').fill('LOTE-PARCIAL-E2E');
    await modal.locator('input[type="date"]').fill(fechaFutura);

    // Doble clic en Registrar Entrada -> guardia useRef + lock servidor garantizan +6 exactos
    await modal.getByRole('button', { name: /Registrar Entrada/i }).dblclick();
    await expect(modal).toHaveCount(0);

    // Verificar en tabla la solicitud hija trazable "Saldo de #<id>" con 4 und(s) Pendiente
    const childRow = page.locator('tbody tr', { hasText: `Saldo de #${sol.id}` }).first();
    await expect(childRow).toBeVisible();
    await expect(childRow).toContainText('4 und(s)');
    await expect(childRow).toContainText('Pendiente');

    // Verificar BD PostgreSQL exacta
    const [{ stock }] = await queryPg('SELECT stock FROM productos WHERE id = $1', [prod.id]);
    expect(stock).toBe(6);
    const entradasDb = await queryPg(
      'SELECT cantidad, codigo_lote, costo_unitario FROM entradas_mercaderia WHERE producto_id = $1',
      [prod.id]
    );
    expect(entradasDb).toHaveLength(1);
    expect(entradasDb[0]).toEqual({ cantidad: 6, codigo_lote: 'LOTE-PARCIAL-E2E', costo_unitario: null });
    const hijasDb = await queryPg(
      'SELECT cantidad, estado, solicitud_origen_id FROM solicitudes_reposicion WHERE solicitud_origen_id = $1',
      [sol.id]
    );
    expect(hijasDb).toHaveLength(1);
    expect(hijasDb[0]).toEqual({ cantidad: 4, estado: 'Pendiente', solicitud_origen_id: sol.id });

    await saveScreenshot(page, 'e2e-b2-2-solicitudes-parcial-6-4.png');
  });

  // ─── E2E-B2-3: Gerente /reportes margen parcial 40.0% + banner 1 ud sin costo
  test('[E2E-B2-3][DEC-REP-01][DEC-INV-21] Gerente /reportes muestra S/ 20.00 ventas, 40.0% (S/ 4 sobre S/ 10) y banner excluyendo 1 unidad · S/ 10.00', async ({
    page,
    request,
  }) => {
    const adm = await apiLogin(request, ACTORS.ADM);
    const ven = await apiLogin(request, ACTORS.VEN1);

    const cat = await (
      await request.post('/api/categorias', {
        headers: { Authorization: `Bearer ${adm.token}` },
        data: { nombre: 'Cafés B2 E2E' },
      })
    ).json();

    const prod = await (
      await request.post('/api/productos', {
        headers: { Authorization: `Bearer ${adm.token}` },
        data: {
          nombre: 'Café Mixto E2E',
          marca: 'Demo',
          precio: 10.0,
          categoria_id: cat.id,
          maneja_vencimiento: true,
          stock_minimo: 1,
        },
      })
    ).json();

    await request.post('/api/inventario/entradas', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        producto_id: prod.id,
        cantidad: 1,
        costo_unitario: 6.0,
        fecha_vencimiento: addDaysIso(hoyPeru(), 20),
        codigo_lote: 'CAFE-A',
      },
    });
    await request.post('/api/inventario/entradas', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        producto_id: prod.id,
        cantidad: 1,
        costo_unitario: null,
        fecha_vencimiento: addDaysIso(hoyPeru(), 40),
        codigo_lote: 'CAFE-B',
      },
    });

    await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 500 },
    });
    const ventaRes = await request.post('/api/ventas', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: {
        metodo_pago: 'Efectivo',
        monto_recibido: 20,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: prod.id, cantidad: 2 }],
      },
    });
    expect(ventaRes.status()).toBe(201);

    // Login UI como Gerente
    await uiLogin(page, ACTORS.GER);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/reportes');

    // KPI Ingresos Totales = S/ 20.00
    await expect(page.getByText('S/ 20.00').first()).toBeVisible();

    const margenSection = page.locator('div.rounded-2xl', { hasText: 'Margen por Producto' }).first();
    await expect(margenSection).toBeVisible();
    await expect(margenSection).toContainText('Fuera del cálculo de margen (sin costo registrado): 1 unidad · S/ 10.00 de ingreso');

    const row = margenSection.locator('tbody tr', { hasText: 'Café Mixto E2E' });
    await expect(row).toBeVisible();
    await expect(row).toContainText('1 con costo / 1 sin costo');
    await expect(row).toContainText('S/ 10.00');
    await expect(row).toContainText('S/ 6.00');
    await expect(row).toContainText('S/ 4.00');
    await expect(row).toContainText('40.0%');
    await expect(row).toContainText('1 ud · S/ 10.00');

    await margenSection.scrollIntoViewIfNeeded();
    await saveScreenshot(page, 'e2e-b2-3-gerente-margen-parcial-40.png');
  });

  // ─── E2E-B2-4: Administrador /proveedores SUNAT bloqueo vs fallback auditado ─
  test('[E2E-B2-4][DEC-PRV-20] Proveedores bloquea baja desfavorable sin bypass y permite alta manual auditada solo ante caída SUNAT', async ({
    page,
  }) => {
    let sunatMode = 'baja';
    await page.route('**/api/consulta/ruc/**', async (route) => {
      await route.continue({
        headers: { ...route.request().headers(), 'x-test-sunat-mode': sunatMode },
      });
    });
    await page.route('**/api/proveedores', async (route) => {
      if (route.request().method() === 'POST') {
        await route.continue({
          headers: { ...route.request().headers(), 'x-test-sunat-mode': sunatMode },
        });
      } else {
        await route.continue();
      }
    });

    await uiLogin(page, ACTORS.ADM);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/proveedores');

    await page.getByRole('button', { name: /Nuevo Proveedor/i }).click();
    const modal = page.locator('div.fixed', { hasText: 'Nuevo Proveedor' });
    await expect(modal).toBeVisible();

    // (a) RUC 10 con SUNAT BAJA DE OFICIO -> alerta roja bloqueante, sin checkbox de alta manual
    const ruc10Baja = buildValidRuc('1045678901');
    await modal.locator('input[placeholder="10XXXXXXXXX o 20XXXXXXXXX"]').fill(ruc10Baja);
    await modal.locator('button[title="Verificar RUC en SUNAT"]').click();

    await expect(modal).toContainText(/RUC no habilitado en SUNAT/i);
    await expect(modal).toContainText(/BAJA DE OFICIO/i);
    await expect(modal.locator('input[type="checkbox"]')).toHaveCount(0);
    await expect(modal.locator('button[type="submit"]')).toBeDisabled();

    // (b) Simular caída SUNAT (no_disponible) con RUC 20 -> banner ámbar habilita alta manual + motivo
    sunatMode = 'no_disponible';
    const ruc20Outage = buildValidRuc('2098765432');
    await modal.locator('input[placeholder="10XXXXXXXXX o 20XXXXXXXXX"]').fill(ruc20Outage);
    await modal.locator('button[title="Verificar RUC en SUNAT"]').click();

    await expect(modal).toContainText('Servicio de verificación SUNAT no disponible temporalmente');
    await modal.locator('input[type="checkbox"]').check();
    await modal.locator('textarea').fill('Caída de API SUNAT durante recepción urgente de almacén');
    // Campo Nombre / Razón Social (segundo input[type="text"] después del RUC)
    const nombreInput = modal.locator('label', { hasText: 'Nombre / Razón Social' }).locator('..').locator('input');
    await nombreInput.fill('Distribuidora Contingencia E2E SAC');

    await expect(modal.locator('button[type="submit"]')).toBeEnabled();
    await modal.locator('button[type="submit"]').click();

    await expect(modal).toHaveCount(0);

    // Tabla muestra Verificación pendiente, Motivo y Autorizado por
    const provRow = page.locator('tbody tr', { hasText: 'Distribuidora Contingencia E2E SAC' }).first();
    await expect(provRow).toBeVisible();
    await expect(provRow).toContainText('Verificación pendiente');
    await expect(provRow).toContainText('Caída de API SUNAT durante recepción urgente de almacén');
    await expect(provRow).toContainText('Autorizado por: UAT Administrador');

    // Confirmar en PostgreSQL
    const [provDb] = await queryPg(
      'SELECT ruc, alta_manual, verificacion_sunat_estado, motivo_alta_manual, autorizado_manual_por FROM proveedores WHERE ruc = $1',
      [ruc20Outage]
    );
    expect(provDb).toMatchObject({
      ruc: ruc20Outage,
      alta_manual: true,
      verificacion_sunat_estado: 'pendiente_verificacion',
      motivo_alta_manual: 'Caída de API SUNAT durante recepción urgente de almacén',
    });
    expect(provDb.autorizado_manual_por).toBeTruthy();

    await saveScreenshot(page, 'e2e-b2-4-admin-proveedores-sunat-fallback.png');
  });
});
