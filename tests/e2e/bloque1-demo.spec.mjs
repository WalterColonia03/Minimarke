/**
 * tests/e2e/bloque1-demo.spec.mjs
 *
 * Pruebas E2E Playwright contra frontend compilado (`client/dist`), Express `/api`
 * y PostgreSQL real efímero demostrando los 4 recorridos críticos del Bloque 1:
 *  - E2E-1 (Vendedor /ventas): 3 × S/ 1.10 con 3.29 bloqueado (stock 10, 0 ventas)
 *    y con 3.30 confirmado (1 venta, vuelto 0.00, stock 7).
 *  - E2E-2 (Gerente /reportes + /ventas/historial + /caja/historial): conciliación
 *    de venta 2 lotes (2 × S/ 5.00 = S/ 10.00, Lot A 3.00 + Lot B 3.50) en las 3 pantallas.
 *  - E2E-3 (Administrador /caja/historial): cierre forzado de turno abierto ajeno
 *    con movimientos, verificación en BD y desaparición inmediata del filtro "Abierto".
 *  - E2E-4 (Sesiones UI): 401 en /login sin recarga de página + Logout y botón Atrás
 *    protegido con token nulo.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';

const require = createRequire(import.meta.url);
const { Client } = require('pg');
const { resetTestDatabase } = require('../../scripts/db/reset-test-db.js');

const TEST_PASSWORD = process.env.TEST_ACTORS_PASSWORD || 'TestMinimarket2026*';
const ACTORS = {
  ADM: 'uat.admin@minimarket.test',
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

const futureIsoDate = (daysAhead = 60) => {
  const d = new Date(Date.now() + daysAhead * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
};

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

test.describe('[BLOQUE-1-E2E] Demostraciones críticas en navegador real + PostgreSQL', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await resetTestDatabase({ env: process.env });
  });

  test.afterAll(async () => {
    // Dejar la BD limpia para las demás suites E2E (ej. smoke-y-sin-turno)
    await resetTestDatabase({ env: process.env });
  });

  // ─── E2E-1: Vendedor /ventas 3 × S/ 1.10 ───────────────────────────────────
  test('[E2E-1][H-VEN-20][CHG-06] Vendedor /ventas 3×1.10: 3.29 bloqueado (stock 10) y 3.30 confirmado (vuelto 0.00, stock 7)', async ({
    page,
    request,
  }) => {
    // Seed vía API: producto S/ 1.10 con 10 uds + turno abierto S/ 500 para CTA-VEN1
    const adm = await apiLogin(request, ACTORS.ADM);
    const catRes = await request.post('/api/categorias', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { nombre: 'Bebidas E2E' },
    });
    expect(catRes.status()).toBe(201);
    const cat = await catRes.json();

    const prodRes = await request.post('/api/productos', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        nombre: 'Agua Exacta 1.10',
        marca: 'Demo',
        precio: 1.1,
        categoria_id: cat.id,
        maneja_vencimiento: false,
        stock_minimo: 2,
      },
    });
    expect(prodRes.status()).toBe(201);
    const prod = await prodRes.json();

    const entRes = await request.post('/api/inventario/entradas', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { producto_id: prod.id, cantidad: 10, costo_unitario: 0.7, fecha_vencimiento: null },
    });
    expect(entRes.status()).toBe(201);

    const ven = await apiLogin(request, ACTORS.VEN1);
    const openRes = await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 500 },
    });
    expect(openRes.status()).toBe(201);

    // Login UI como Vendedor CTA-VEN1
    await uiLogin(page, ACTORS.VEN1);
    await expect(page).toHaveURL(/\/ventas$/);

    // Mostrar lista de productos y agregar Agua Exacta 1.10 con cantidad 3
    await page.getByRole('button', { name: /mostrar lista de productos/i }).click();
    await page.getByText('Agua Exacta 1.10').first().click();

    const qtyInput = page.locator('table input[type="number"]').first();
    await qtyInput.fill('3');
    await expect(page.getByText('Total: S/ 3.30')).toBeVisible();

    const montoInput = page.getByPlaceholder('Monto recibido');
    const realizarBtn = page.getByRole('button', { name: /realizar venta/i });

    // (a) Intentar ingresar 3.29 (bloqueado en 3.2 por no aceptar centavos de 1/5 céntimos) -> muestra Faltan S/ 0.10, BD intacta
    await montoInput.fill('3.29');
    await expect(montoInput).toHaveValue('3.2');
    await expect(page.getByText('Faltan')).toBeVisible();
    await expect(page.getByText('S/ 0.10')).toBeVisible();
    await expect(realizarBtn).toBeDisabled();

    const [{ count: ventasAntes }] = await queryPg('SELECT COUNT(*)::int AS count FROM ventas');
    const [{ stock: stockAntes }] = await queryPg('SELECT stock FROM productos WHERE id = $1', [prod.id]);
    expect(ventasAntes).toBe(0);
    expect(stockAntes).toBe(10);

    await saveScreenshot(page, 'e2e-1a-venta-3x110-bloqueado-329.png');

    // (b) Ingresar 3.30 exacto -> Vuelto S/ 0.00, botón habilitado, confirmar venta
    await montoInput.fill('3.30');
    await expect(page.getByText('Faltan')).toHaveCount(0);
    await expect(page.getByText('Vuelto')).toBeVisible();
    await expect(page.getByText('S/ 0.00')).toBeVisible();
    await expect(realizarBtn).toBeEnabled();

    await realizarBtn.click();

    // Verificar modal de comprobante y estado real en PostgreSQL
    await expect(page.getByText('¡Venta realizada!')).toBeVisible();
    await expect(page.getByText(/Monto recibido: S\/ 3\.30 — Vuelto: S\/ 0\.00/)).toBeVisible();

    const [{ count: ventasDespues }] = await queryPg('SELECT COUNT(*)::int AS count FROM ventas');
    const [{ stock: stockDespues }] = await queryPg('SELECT stock FROM productos WHERE id = $1', [prod.id]);
    expect(ventasDespues).toBe(1);
    expect(stockDespues).toBe(7);

    await saveScreenshot(page, 'e2e-1b-venta-3x110-confirmado-330.png');
  });

  // ─── E2E-2: Gerente conciliación 3 pantallas (2-lot S/ 10.00) ──────────────
  test('[E2E-2][H-REP-01] Gerente concilia venta 2 lotes (S/ 10.00) en /reportes, /ventas/historial y /caja/historial', async ({
    page,
    request,
  }) => {
    const adm = await apiLogin(request, ACTORS.ADM);
    const catRes = await request.post('/api/categorias', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { nombre: 'Lácteos E2E' },
    });
    const cat = await catRes.json();

    const prodRes = await request.post('/api/productos', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        nombre: 'Yogurt Conciliado E2E',
        marca: 'Demo',
        precio: 5.0,
        categoria_id: cat.id,
        maneja_vencimiento: true,
        stock_minimo: 1,
      },
    });
    const prod = await prodRes.json();

    // Lote A: qty 1, costo 3.00; Lote B: qty 1, costo 3.50
    const lotA = await request.post('/api/inventario/entradas', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        producto_id: prod.id,
        cantidad: 1,
        costo_unitario: 3.0,
        fecha_vencimiento: futureIsoDate(30),
        codigo_lote: 'E2E-LOT-A',
      },
    });
    expect(lotA.status()).toBe(201);

    const lotB = await request.post('/api/inventario/entradas', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        producto_id: prod.id,
        cantidad: 1,
        costo_unitario: 3.5,
        fecha_vencimiento: futureIsoDate(60),
        codigo_lote: 'E2E-LOT-B',
      },
    });
    expect(lotB.status()).toBe(201);

    // CTA-VEN1 abre turno S/ 500, vende 2 uds = S/ 10.00, cierra con S/ 510.00 para reflejar esperado visible en Historial de Caja
    const ven = await apiLogin(request, ACTORS.VEN1);
    const openRes = await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 500 },
    });
    expect(openRes.status()).toBe(201);

    const ventaRes = await request.post('/api/ventas', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: {
        metodo_pago: 'Efectivo',
        monto_recibido: 10.0,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: prod.id, cantidad: 2 }],
      },
    });
    expect(ventaRes.status()).toBe(201);

    const closeRes = await request.post('/api/caja/cerrar', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_contado_efectivo: 510, monto_contado_yape: 0, observaciones: 'Cierre conciliado E2E' },
    });
    expect(closeRes.status()).toBe(200);

    // Login UI como Gerente CTA-GER
    await uiLogin(page, ACTORS.GER);
    await expect(page).toHaveURL(/\/dashboard$/);

    // Pantalla 1: /reportes -> Margen por Producto (2 uds, S/ 10.00, S/ 6.50, S/ 3.50)
    await page.goto('/reportes');
    const margenSection = page.locator('div.rounded-2xl', { hasText: 'Margen por Producto' }).first();
    await expect(margenSection).toBeVisible();
    const margenRow = margenSection.locator('tbody tr', { hasText: 'Yogurt Conciliado E2E' });
    await expect(margenRow).toBeVisible();
    const cells = await margenRow.locator('td').allTextContents();
    expect(cells[3].trim()).toBe('2');
    expect(cells[4].trim()).toBe('S/ 10.00');
    expect(cells[5].trim()).toBe('S/ 6.50');
    expect(cells[6].trim()).toBe('S/ 3.50');
    expect(cells[7].trim()).toBe('35.0%');
    await margenSection.scrollIntoViewIfNeeded();
    await saveScreenshot(page, 'e2e-2a-gerente-reportes-margen.png');

    // Pantalla 2: /ventas/historial -> ticket S/ 10.00 y detalle con 2 uds
    await page.goto('/ventas/historial');
    const ventaRow = page.locator('tbody tr', { hasText: 'UAT Vendedor Uno' }).first();
    await expect(ventaRow).toBeVisible();
    await expect(ventaRow).toContainText('S/ 10.00');
    await ventaRow.getByRole('button', { name: /detalle/i }).click();
    await expect(page.getByText('Yogurt Conciliado E2E')).toBeVisible();
    await expect(page.locator('div.fixed', { hasText: 'Yogurt Conciliado E2E' })).toContainText('10.00');
    await saveScreenshot(page, 'e2e-2b-gerente-historial-ventas.png');

    // Pantalla 3: /caja/historial -> turno muestra Efec. esperado S/ 510.00 y movimiento +S/ 10.00
    await page.goto('/caja/historial');
    const turnoRow = page.locator('tbody tr', { hasText: 'UAT Vendedor Uno' }).first();
    await expect(turnoRow).toBeVisible();
    await expect(turnoRow).toContainText('S/ 510.00');
    await turnoRow.click();
    await expect(page.getByText('Movimientos del turno')).toBeVisible();
    await expect(page.getByText('+S/ 10.00')).toBeVisible();
    await saveScreenshot(page, 'e2e-2c-gerente-historial-caja.png');
  });

  // ─── E2E-3: Administrador cierre forzado en /caja/historial ────────────────
  test('[E2E-3][H-CAJ-20] Administrador ejecuta cierre forzado en /caja/historial y el turno desaparece del filtro Abierto', async ({
    page,
    request,
  }) => {
    const ven = await apiLogin(request, ACTORS.VEN1);
    const openRes = await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 500 },
    });
    expect(openRes.status()).toBe(201);
    const turno = await openRes.json();

    const movRes = await request.post('/api/caja/movimientos', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { tipo: 'Ingreso', descripcion: 'Refuerzo cambio E2E', monto: 50 },
    });
    expect(movRes.status()).toBe(201);

    // Login UI como Administrador CTA-ADM
    await uiLogin(page, ACTORS.ADM);
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.goto('/caja/historial?estado=Abierto');
    await expect(page.locator('select')).toHaveValue('Abierto');
    const openRow = page.locator('tbody tr', { hasText: 'UAT Vendedor Uno' }).first();
    await expect(openRow).toBeVisible();
    await expect(openRow).toContainText('Abierto');

    // Abrir modal de cierre forzado y completar conteo + motivo
    await openRow.getByRole('button', { name: /cerrar turno/i }).click();
    const modal = page.locator('div.fixed', { hasText: /Cerrar turno de UAT Vendedor Uno/i });
    await expect(modal).toBeVisible();

    const numberInputs = modal.locator('input[placeholder="0.00"]');
    await numberInputs.nth(0).fill('550');
    await numberInputs.nth(1).fill('0');
    await modal.locator('input[type="text"]').last().fill('Cajero no cerró turno al finalizar jornada E2E');
    await modal.getByRole('button', { name: /forzar cierre/i }).click();

    // Modal cierra y turno desaparece del filtro "Abierto"
    await expect(modal).toHaveCount(0);
    await expect(page.getByText('No hay turnos para mostrar.')).toBeVisible();

    // Verificar en PostgreSQL real que el turno quedó cerrado con cerrado_por y motivo
    const [turnoDb] = await queryPg(
      'SELECT id, estado, monto_esperado_efectivo, monto_contado_efectivo, diferencia_efectivo, cerrado_por, motivo_cierre_forzado FROM turnos WHERE id = $1',
      [turno.id]
    );
    expect(turnoDb.estado).toBe('Cerrado');
    expect(turnoDb.monto_esperado_efectivo).toBe('550.00');
    expect(turnoDb.monto_contado_efectivo).toBe('550.00');
    expect(turnoDb.diferencia_efectivo).toBe('0.00');
    expect(turnoDb.cerrado_por).toBeTruthy();
    expect(turnoDb.motivo_cierre_forzado).toBe('Cajero no cerró turno al finalizar jornada E2E');

    await saveScreenshot(page, 'e2e-3-admin-cierre-forzado.png');
  });

  // ─── E2E-4: Sesiones UI (401 sin recarga + Logout + botón Atrás) ──────────
  test('[E2E-4][H-AUT-20][H-AUT-23] 401 en /login no recarga la página; Logout + botón Atrás mantiene bloqueo con token nulo', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.evaluate(() => {
      window.__noReloadMarker = 'INTACT_NO_RELOAD_B1';
    });

    // Intento con contraseña incorrecta -> 401 muestra error SIN recargar la página
    await page.locator('input[type="email"]').fill(ACTORS.VEN1);
    await page.locator('input[type="password"]').fill('ClaveIncorrecta999');
    await page.getByRole('button', { name: /iniciar sesión/i }).click();

    await expect(page.getByText(/credenciales incorrectas/i)).toBeVisible();
    const markerAfter401 = await page.evaluate(() => window.__noReloadMarker);
    expect(markerAfter401).toBe('INTACT_NO_RELOAD_B1');

    // Login válido -> /ventas
    await page.locator('input[type="password"]').fill(TEST_PASSWORD);
    await page.getByRole('button', { name: /iniciar sesión/i }).click();
    await expect(page).toHaveURL(/\/ventas$/);
    const tokenLoggedIn = await page.evaluate(() => localStorage.getItem('token'));
    expect(tokenLoggedIn).toBeTruthy();

    // Logout -> /login con token nulo
    await page.getByRole('button', { name: /cerrar sesión/i }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();

    // Botón Atrás del navegador permanece bloqueado en /login con token nulo
    await page.goBack();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: /iniciar sesión/i })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('token'))).toBeNull();

    await saveScreenshot(page, 'e2e-4-sesiones-login-logout-back.png');
  });
});
