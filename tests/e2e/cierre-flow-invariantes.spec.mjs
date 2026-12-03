/**
 * tests/e2e/cierre-flow-invariantes.spec.mjs
 *
 * E2E Playwright real contra frontend compilado (`client/dist`), Express `/api`
 * y PostgreSQL 18.4 demostrando la pasarela digital Flow Perú y copia Anulada:
 *  - E2E-C1: Vendedor abre turno S/ 100 -> selecciona Flow Perú -> genera QR/orden
 *    con estado inicial Pendiente -> re-verifica tras pago confirmado en Flow ->
 *    emite comprobante -> Gerente valida Reportes (Cobro confirmado S/ 40, Pendiente S/ 0,
 *    PDF binario real por fila) -> Admin filtra por Flow, anula con Reembolso_Flow y
 *    descarga copia ANULADA PDF -> Mi Caja mantiene gaveta física intacta en S/ 100.00.
 *  - E2E-C2: Retorno del navegador desde `/api/pagos/flow/retorno?token=...` redirige
 *    a `/ventas`, confirma automáticamente el pago en servidor y muestra comprobante.
 */

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import { extraerFilasTextoPdf, verificarFilasPdfDinero } from '../helpers/pdf-rows.mjs';

const require = createRequire(import.meta.url);
const { resetTestDatabase } = require('../../scripts/db/reset-test-db.js');
const { calcularDigitoVerificadorRuc } = require('../../server/utils/ruc.js');

const TEST_PASSWORD = process.env.TEST_ACTORS_PASSWORD || 'TestMinimarket2026*';
const ACTORS = {
  ADM: 'uat.admin@minimarket.test',
  VEN1: 'uat.vendedor1@minimarket.test',
  GER: 'uat.gerente@minimarket.test',
};

const SCREENSHOT_DIR =
  process.env.E2E_SCREENSHOT_DIR || path.join(process.cwd(), 'reports', 'e2e', 'screenshots');

const buildValidRuc = (first10) => `${first10}${calcularDigitoVerificadorRuc(first10)}`;

const saveScreenshot = async (page, filename) => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const fullPath = path.join(SCREENSHOT_DIR, filename);
  await page.screenshot({ path: fullPath, fullPage: true });
  return fullPath;
};

async function apiLogin(request, email) {
  const res = await request.post('/api/auth/login', {
    data: { email, password: TEST_PASSWORD },
  });
  expect(res.status()).toBe(200);
  return res.json();
}

async function uiLogin(page, email) {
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
  await page.locator('input[type="password"]').fill(TEST_PASSWORD);
  await page.locator('button[type="submit"]').click();
}

test.describe.serial('[Cierre Final] E2E Pasarela Flow Perú + Copia Anulada + Gaveta Intacta', () => {
  test.beforeEach(async () => {
    await resetTestDatabase({ env: process.env });
  });

  test.afterAll(async () => {
    await resetTestDatabase({ env: process.env });
  });

  test('[E2E-C1][Flow Perú] Cobro QR Flow (pendiente->pagado), Reportes PDF fila exacta, Anulación Reembolso_Flow + Copia ANULADA PDF y gaveta S/ 100', async ({
    page,
    request,
  }) => {
    const adm = await apiLogin(request, ACTORS.ADM);
    const ven = await apiLogin(request, ACTORS.VEN1);

    await request.put('/api/configuracion', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        nombre_empresa: 'Minimarket Flow E2E SAC',
        ruc: buildValidRuc('2060888999'),
        direccion: 'Av. Pasarela 456, Lima',
        telefono: '01-5554040',
        igv: 18,
        monto_minimo_apertura: 100,
        regimen_tributario: 'Régimen General',
        emite_factura: true,
        serie_boleta: 'B001',
        serie_factura: 'F001',
      },
    });

    const catRes = await request.post('/api/categorias', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { nombre: 'CatFlow E2E' },
    });
    expect(catRes.status()).toBe(201);
    const cat = await catRes.json();

    const prodRes = await request.post('/api/productos', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        nombre: 'Canasta Flow E2E',
        marca: 'PeruTest',
        precio: 40.0,
        categoria_id: cat.id,
        maneja_vencimiento: false,
      },
    });
    expect(prodRes.status()).toBe(201);
    const prod = await prodRes.json();

    const entRes = await request.post('/api/inventario/entradas', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { producto_id: prod.id, cantidad: 10 },
    });
    expect(entRes.status()).toBe(201);

    const openRes = await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 100 },
    });
    expect(openRes.status()).toBe(201);

    // Simular respuesta Flow Perú: 1.ª confirmación pendiente, 2.ª pagada
    let flowMode = 'pendiente_luego_pagado';
    await page.route('**/api/pagos/flow/**', async (route) => {
      await route.continue({
        headers: { ...route.request().headers(), 'x-test-flow-mode': flowMode },
      });
    });

    await uiLogin(page, ACTORS.VEN1);
    await expect(page).toHaveURL(/\/ventas$/);

    await page.getByRole('button', { name: /mostrar lista de productos/i }).click();
    await page.getByText('Canasta Flow E2E').first().click();

    const metodoSelect = page.locator('select').filter({ has: page.locator('option[value="Flow"]') });
    await metodoSelect.selectOption('Flow');

    await page.getByRole('button', { name: /generar cobro en flow perú/i }).click();
    await expect(page.locator('img[alt="QR de cobro Flow Perú"]')).toBeVisible();
    await expect(page.getByText(/Orden Flow #/i)).toBeVisible();
    await saveScreenshot(page, 'e2e-c1a-flow-qr-pendiente.png');

    // 1.ª verificación -> sigue pendiente, NO emite comprobante
    await page.getByRole('button', { name: /verificar pago en flow/i }).click();
    await expect(page.getByText(/Pago aún pendiente en Flow Perú/i)).toBeVisible();

    // 2.ª verificación -> Flow confirma status 2 -> emite comprobante interno + PDF
    await page.getByRole('button', { name: /verificar pago en flow/i }).click();
    const modalComp = page.locator('div.fixed', { hasText: '¡Venta realizada!' });
    await expect(modalComp).toBeVisible();
    await expect(modalComp).toContainText('Pago verificado por Flow Perú');
    await expect(modalComp).toContainText('S/ 40.00');
    await saveScreenshot(page, 'e2e-c1b-flow-comprobante.png');
    await modalComp.getByRole('button', { name: /nueva venta/i }).click();

    // Vendedor entra a /caja y verifica gaveta intacta en S/ 100.00 + tarjeta Flow S/ 40.00
    await page.goto('/caja');
    await expect(page.getByText('Total Flow Perú (pasarela)')).toBeVisible();
    await expect(page.getByText('S/ 100.00').first()).toBeVisible();

    // Gerente verifica /reportes y PDF real
    await uiLogin(page, ACTORS.GER);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/reportes');

    const cardConfirmado = page.locator('div.rounded-2xl', { hasText: 'Cobro confirmado' }).first();
    const cardPendiente = page.locator('div.rounded-2xl', { hasText: 'Pendiente de verificar' }).first();
    await expect(cardConfirmado).toContainText('S/ 40.00');
    await expect(cardPendiente).toContainText('S/ 0.00');

    const pdfDlPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /descargar reporte pdf/i }).click();
    const pdfPath = await (await pdfDlPromise).path();
    const filasPdf = extraerFilasTextoPdf(fs.readFileSync(pdfPath));
    verificarFilasPdfDinero(filasPdf, {
      ventasRegistradas: 'S/ 40.00',
      cobroConfirmado: 'S/ 40.00',
      pendienteVerificar: 'S/ 0.00',
      cantidadVentas: 1,
    });

    // Administrador filtra por Flow en /ventas/historial, anula con Reembolso_Flow y descarga copia ANULADA
    await page.route('**/api/ventas/*/anular', async (route) => {
      await route.continue({
        headers: { ...route.request().headers(), 'x-test-flow-mode': 'pagado' },
      });
    });

    await uiLogin(page, ACTORS.ADM);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/ventas/historial');

    const filtroSelect = page.locator('select').filter({ has: page.locator('option[value="Flow"]') });
    await filtroSelect.selectOption('Flow');
    const rowFlow = page.locator('tbody tr', { hasText: 'Verificado por Flow' }).first();
    await expect(rowFlow).toBeVisible();

    await rowFlow.getByRole('button', { name: /anular/i }).click();
    const modalAnular = page.locator('div.fixed', { hasText: 'Gestión de devolución Flow Perú' });
    await modalAnular.locator('input[type="radio"][value="Reembolso_Flow"]').check();
    await modalAnular.locator('textarea').fill('Devolución E2E pasarela Flow');
    await modalAnular.getByRole('button', { name: /confirmar anulación/i }).click();

    await expect(rowFlow).toContainText('Reembolso Flow');
    await expect(rowFlow).toContainText('Anulada');

    await rowFlow.getByRole('button', { name: /detalle/i }).click();
    const modalDetalle = page.locator('div.fixed', { hasText: 'Venta anulada' });
    await expect(modalDetalle).toBeVisible();
    const btnAnuladaPdf = modalDetalle.getByRole('button', { name: /descargar copia anulada pdf/i });
    await expect(btnAnuladaPdf).toBeVisible();
    const dlAnuladoPromise = page.waitForEvent('download');
    await btnAnuladaPdf.click();
    const dlAnulado = await dlAnuladoPromise;
    expect(dlAnulado.suggestedFilename()).toMatch(/^ANULADO_boleta_interna_/);
    await saveScreenshot(page, 'e2e-c1c-historial-flow-reembolso-anulada.png');
  });

  test('[E2E-C2][Flow Perú] Retorno de navegador /api/pagos/flow/retorno?token=... confirma pago en /ventas automáticamente', async ({
    page,
    request,
  }) => {
    const adm = await apiLogin(request, ACTORS.ADM);
    const ven = await apiLogin(request, ACTORS.VEN1);

    await request.put('/api/configuracion', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        nombre_empresa: 'Minimarket Retorno Flow SAC',
        ruc: buildValidRuc('2060777111'),
        direccion: 'Jr. Retorno 123, Lima',
        telefono: '01-5552020',
        igv: 18,
      },
    });
    const catRes = await request.post('/api/categorias', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { nombre: 'CatRetorno' },
    });
    const cat = await catRes.json();
    const prodRes = await request.post('/api/productos', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { nombre: 'Prod Retorno', marca: 'FlowTest', precio: 30.0, categoria_id: cat.id, maneja_vencimiento: false },
    });
    const prod = await prodRes.json();
    await request.post('/api/inventario/entradas', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { producto_id: prod.id, cantidad: 5 },
    });
    await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 100 },
    });

    const ordenRes = await request.post('/api/pagos/flow/crear', {
      headers: {
        Authorization: `Bearer ${ven.token}`,
        'x-test-flow-mode': 'pagado',
      },
      data: { tipo_comprobante: 'Boleta', items: [{ producto_id: prod.id, cantidad: 1 }] },
    });
    expect(ordenRes.status()).toBe(201);
    const orden = await ordenRes.json();

    await page.route('**/api/pagos/flow/**', async (route) => {
      await route.continue({
        headers: { ...route.request().headers(), 'x-test-flow-mode': 'pagado' },
      });
    });

    await uiLogin(page, ACTORS.VEN1);
    await expect(page).toHaveURL(/\/ventas$/);

    // Simular retorno redirigido desde Flow
    await page.goto(`/api/pagos/flow/retorno?token=${encodeURIComponent(orden.flow_token)}`);
    await expect(page).toHaveURL(/\/ventas$/);
    const modalComp = page.locator('div.fixed', { hasText: '¡Venta realizada!' });
    await expect(modalComp).toBeVisible();
    await expect(modalComp).toContainText('Pago verificado por Flow Perú');
    await expect(modalComp).toContainText('S/ 30.00');
  });
});
