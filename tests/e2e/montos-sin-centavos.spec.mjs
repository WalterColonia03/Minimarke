/**
 * tests/e2e/montos-sin-centavos.spec.mjs
 *
 * Verificación exhaustiva multi-rol (UI real en Chromium + API real + PostgreSQL)
 * de que los 13 campos monetarios del sistema y todos los endpoints de entrada
 * aceptan únicamente múltiplos exactos de S/ 0.10 (sin céntimos .01..09).
 */

import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';

const require = createRequire(import.meta.url);
const { resetTestDatabase } = require('../../scripts/db/reset-test-db.js');
const { hoyPeru } = require('../../server/utils/fechas.js');

const TEST_PASSWORD = process.env.TEST_ACTORS_PASSWORD || 'TestMinimarket2026*';
const ACTORS = {
  ADM: 'uat.admin@minimarket.test',
  ALM: 'uat.almacenero@minimarket.test',
  VEN1: 'uat.vendedor1@minimarket.test',
  GER: 'uat.gerente@minimarket.test',
};

const apiLogin = async (request, email) => {
  const res = await request.post('/api/auth/login', {
    data: { email, password: TEST_PASSWORD },
  });
  expect(res.status()).toBe(200);
  return res.json();
};

const uiLogin = async (page, email) => {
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
  await page.getByRole('button', { name: /iniciar sesión/i }).click();
};

async function comprobarBloqueoTecladoYMultiplo(locator, textoConCentavos, esperadoTruncado, textoValido) {
  await locator.fill('');
  await locator.pressSequentially(textoConCentavos);
  await expect(locator).toHaveValue(esperadoTruncado);
  await locator.fill('');
  await locator.pressSequentially(textoValido);
  await expect(locator).toHaveValue(textoValido);
}

test.describe('[Exhaustivo] Regla de múltiplos exactos de S/ 0.10 en todo el sistema', () => {
  test.beforeEach(async () => {
    await resetTestDatabase({ env: process.env });
  });

  test('API rechaza céntimos (.01, .05, .77, .99) en los 9 endpoints monetarios y acepta múltiplos de S/ 0.10', async ({
    request,
  }) => {
    const adm = await apiLogin(request, ACTORS.ADM);
    const alm = await apiLogin(request, ACTORS.ALM);
    const ven = await apiLogin(request, ACTORS.VEN1);

    // 1. Categoría base
    const catRes = await request.post('/api/categorias', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { nombre: 'Abarrotes Exactos' },
    });
    expect(catRes.status()).toBe(201);
    const cat = await catRes.json();

    // 2. POST /api/productos rechaza 3.99, 0.05, 0.01; acepta 3.50
    for (const badPrecio of [3.99, 0.05, 0.01, 99.77]) {
      const badProd = await request.post('/api/productos', {
        headers: { Authorization: `Bearer ${adm.token}` },
        data: {
          nombre: `Prod Bad ${badPrecio}`,
          marca: 'Test',
          precio: badPrecio,
          categoria_id: cat.id,
          maneja_vencimiento: false,
          stock_minimo: 1,
        },
      });
      expect(badProd.status()).toBe(400);
    }

    const okProdRes = await request.post('/api/productos', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        nombre: 'Galleta Exacta 3.50',
        marca: 'Exacta',
        precio: 3.5,
        categoria_id: cat.id,
        maneja_vencimiento: false,
        stock_minimo: 1,
      },
    });
    expect(okProdRes.status()).toBe(201);
    const prod = await okProdRes.json();

    // 3. PUT /api/productos/:id rechaza 99.77; acepta 3.60 y vuelve a 3.50
    const badPutProd = await request.put(`/api/productos/${prod.id}`, {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { precio: 99.77 },
    });
    expect(badPutProd.status()).toBe(400);

    // 4. POST /api/inventario/entradas rechaza costo_unitario 2.77; acepta 2.10
    const badEnt = await request.post('/api/inventario/entradas', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { producto_id: prod.id, cantidad: 10, costo_unitario: 2.77 },
    });
    expect(badEnt.status()).toBe(400);

    const okEntRes = await request.post('/api/inventario/entradas', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { producto_id: prod.id, cantidad: 10, costo_unitario: 2.1 },
    });
    expect(okEntRes.status()).toBe(201);
    const entrada = await okEntRes.json();

    // 5. PATCH /api/inventario/entradas/:id/costo rechaza 2.55; acepta 2.20
    const badPatchCosto = await request.patch(`/api/inventario/entradas/${entrada.id}/costo`, {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { costo_unitario: 2.55 },
    });
    expect(badPatchCosto.status()).toBe(400);

    const okPatchCosto = await request.patch(`/api/inventario/entradas/${entrada.id}/costo`, {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { costo_unitario: 2.2 },
    });
    expect(okPatchCosto.status()).toBe(200);

    // 6. POST /api/inventario/ajustes (sobrante) rechaza 1.99; acepta 1.80
    const badAjuste = await request.post('/api/inventario/ajustes', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        producto_id: prod.id,
        cantidad_contada: 12,
        costo_unitario: 1.99,
        observaciones: 'Test centavos ajuste',
      },
    });
    expect(badAjuste.status()).toBe(400);

    const okAjuste = await request.post('/api/inventario/ajustes', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        producto_id: prod.id,
        cantidad_contada: 12,
        costo_unitario: 1.8,
        observaciones: 'Ajuste válido',
      },
    });
    expect(okAjuste.status()).toBe(201);

    // 7. PATCH /api/inventario/solicitudes/:id/completar rechaza 4.35; acepta 4.30
    const solRes = await request.post('/api/inventario/solicitudes', {
      headers: { Authorization: `Bearer ${alm.token}` },
      data: { producto_id: prod.id, cantidad: 5, fecha_estimada: hoyPeru() },
    });
    expect(solRes.status()).toBe(201);
    const sol = await solRes.json();

    const aprRes = await request.patch(`/api/inventario/solicitudes/${sol.id}/aprobar`, {
      headers: { Authorization: `Bearer ${adm.token}` },
    });
    expect(aprRes.status()).toBe(200);

    const badRecibir = await request.patch(`/api/inventario/solicitudes/${sol.id}/completar`, {
      headers: { Authorization: `Bearer ${alm.token}` },
      data: { cantidad_recibida: 5, costo_unitario: 4.35 },
    });
    expect(badRecibir.status()).toBe(400);

    const okRecibir = await request.patch(`/api/inventario/solicitudes/${sol.id}/completar`, {
      headers: { Authorization: `Bearer ${alm.token}` },
      data: { cantidad_recibida: 5, costo_unitario: 4.3 },
    });
    expect(okRecibir.status()).toBe(200);

    // 8. POST /api/caja/abrir rechaza 100.99; acepta 100.90
    const badAbrir = await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 100.99 },
    });
    expect(badAbrir.status()).toBe(400);

    const okAbrir = await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 100.9 },
    });
    expect(okAbrir.status()).toBe(201);
    const turno = await okAbrir.json();

    // 9. POST /api/caja/movimientos rechaza 10.05; acepta 10.50
    const badMov = await request.post('/api/caja/movimientos', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { tipo: 'Ingreso', monto: 10.05, descripcion: 'Centavos prohibidos' },
    });
    expect(badMov.status()).toBe(400);

    const okMov = await request.post('/api/caja/movimientos', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { tipo: 'Ingreso', monto: 10.5, descripcion: 'Refuerzo válido' },
    });
    expect(okMov.status()).toBe(201);

    // 10. POST /api/ventas rechaza monto_recibido 3.99; acepta 4.00
    const badVenta = await request.post('/api/ventas', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: {
        metodo_pago: 'Efectivo',
        monto_recibido: 3.99,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: prod.id, cantidad: 1 }],
      },
    });
    expect(badVenta.status()).toBe(400);

    const okVenta = await request.post('/api/ventas', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: {
        metodo_pago: 'Efectivo',
        monto_recibido: 4.0,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: prod.id, cantidad: 1 }],
      },
    });
    expect(okVenta.status()).toBe(201);

    // 11. POST /api/caja/cerrar rechaza 100.99 y 0.05; acepta 114.90 y 0.00
    const badCerrarEf = await request.post('/api/caja/cerrar', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_contado_efectivo: 100.99, monto_contado_yape: 0 },
    });
    expect(badCerrarEf.status()).toBe(400);

    const badCerrarYape = await request.post('/api/caja/cerrar', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_contado_efectivo: 114.9, monto_contado_yape: 0.05 },
    });
    expect(badCerrarYape.status()).toBe(400);

    const okCerrar = await request.post('/api/caja/cerrar', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_contado_efectivo: 114.9, monto_contado_yape: 0 },
    });
    expect(okCerrar.status()).toBe(200);

    // 12. PATCH /api/caja/:id/cerrar-forzado rechaza 100.99 / 0.05
    const reAbrir = await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 100.0 },
    });
    expect(reAbrir.status()).toBe(201);
    const turno2 = await reAbrir.json();

    const badForzado = await request.patch(`/api/caja/${turno2.id}/cerrar-forzado`, {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { monto_contado_efectivo: 100.99, monto_contado_yape: 0.05, motivo: 'Prueba centavos' },
    });
    expect(badForzado.status()).toBe(400);

    const okForzado = await request.patch(`/api/caja/${turno2.id}/cerrar-forzado`, {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { monto_contado_efectivo: 100.0, monto_contado_yape: 0, motivo: 'Cierre exacto' },
    });
    expect(okForzado.status()).toBe(200);
    expect(turno.id).toBeTruthy();

    // 13. PUT /api/configuracion rechaza monto_minimo_apertura 99.77; acepta 100.50
    const cfgGet = await request.get('/api/configuracion', {
      headers: { Authorization: `Bearer ${adm.token}` },
    });
    const cfg = await cfgGet.json();
    const badCfg = await request.put('/api/configuracion', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { ...cfg, monto_minimo_apertura: 99.77 },
    });
    expect(badCfg.status()).toBe(400);

    const okCfg = await request.put('/api/configuracion', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { ...cfg, monto_minimo_apertura: 100.5 },
    });
    expect(okCfg.status()).toBe(200);
  });

  test('UI en Chromium bloquea céntimos en los 13 inputs monetarios de Vendedor y Administrador', async ({
    page,
    request,
  }) => {
    test.setTimeout(90_000);
    const adm = await apiLogin(request, ACTORS.ADM);
    const alm = await apiLogin(request, ACTORS.ALM);

    // Seed mínimo: 1 categoría, 1 producto S/ 3.50 con stock 10 y 1 solicitud aprobada
    const catRes = await request.post('/api/categorias', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { nombre: 'Cat UI Exacta' },
    });
    const cat = await catRes.json();

    const prodRes = await request.post('/api/productos', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        nombre: 'Bebida Exacta UI',
        marca: 'Exacta',
        precio: 3.5,
        categoria_id: cat.id,
        maneja_vencimiento: false,
        stock_minimo: 1,
      },
    });
    const prod = await prodRes.json();

    await request.post('/api/inventario/entradas', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { producto_id: prod.id, cantidad: 10, costo_unitario: 2.0 },
    });

    const solRes = await request.post('/api/inventario/solicitudes', {
      headers: { Authorization: `Bearer ${alm.token}` },
      data: { producto_id: prod.id, cantidad: 4, fecha_estimada: hoyPeru() },
    });
    const sol = await solRes.json();
    await request.patch(`/api/inventario/solicitudes/${sol.id}/aprobar`, {
      headers: { Authorization: `Bearer ${adm.token}` },
    });

    // ─── RECORRIDO VENDEDOR (/caja + /ventas) ───────────────────────────────────
    await uiLogin(page, ACTORS.VEN1);
    await expect(page).toHaveURL(/\/ventas$/);

    // 1. /caja: Abrir turno (100.99 -> 100.9; abrir con 100.90)
    await page.goto('/caja');
    await page.getByRole('button', { name: /abrir turno/i }).click();
    const modalAbrir = page.locator('div.fixed', { hasText: 'Monto inicial en caja (S/)' });
    await comprobarBloqueoTecladoYMultiplo(modalAbrir.locator('input'), '100.99', '100.9', '100.90');
    await modalAbrir.getByRole('button', { name: /abrir turno/i }).click();
    await expect(page.getByText('S/ 100.90').first()).toBeVisible();

    // 2. /caja: Movimiento Ingreso (10.05 -> 10.0; registrar 10.50)
    await page.getByRole('button', { name: /^ingreso$/i }).click();
    const modalIng = page.locator('div.fixed', { hasText: 'Registrar ingreso a caja' });
    await comprobarBloqueoTecladoYMultiplo(modalIng.locator('input').nth(0), '10.05', '10.0', '10.50');
    await modalIng.locator('input').nth(1).fill('Sencillo 10.50');
    await modalIng.getByRole('button', { name: /registrar ingreso/i }).click();
    await expect(page.getByText(/Ingreso de S\/ 10\.50 registrado/i)).toBeVisible();

    // 3. /ventas: Monto recibido (3.99 -> 3.9; cobrar con 4.00)
    await page.goto('/ventas');
    await page.getByRole('button', { name: /mostrar lista de productos/i }).click();
    await page.getByText('Bebida Exacta UI').first().click();
    const inputRecibido = page.getByPlaceholder('Monto recibido (S/)');
    await comprobarBloqueoTecladoYMultiplo(inputRecibido, '3.99', '3.9', '4.00');
    await expect(page.getByText('S/ 0.50')).toBeVisible();
    await page.getByRole('button', { name: /realizar venta/i }).click();
    await expect(page.getByText('¡Venta realizada!')).toBeVisible();

    // 4 & 5. /caja: Cerrar turno (Efectivo 114.99 -> 114.9, Yape 0.05 -> 0.0; cerrar con 114.90 y 0.00)
    await page.goto('/caja');
    await page.getByRole('button', { name: /cerrar turno/i }).click();
    const modalCerrar = page.locator('div.fixed', { hasText: 'Cerrar turno' });
    await comprobarBloqueoTecladoYMultiplo(modalCerrar.locator('input').nth(0), '114.99', '114.9', '114.90');
    await comprobarBloqueoTecladoYMultiplo(modalCerrar.locator('input').nth(1), '0.05', '0.0', '0.00');
    await modalCerrar.getByRole('button', { name: /cerrar turno/i }).click();
    await expect(page.getByRole('heading', { name: 'Turno cerrado' })).toBeVisible();

    // Reabrir turno de Vendedor vía API para probar Egreso y Cierre Forzado en /caja/historial como Admin
    const ven = await apiLogin(request, ACTORS.VEN1);
    const reopenRes = await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 100.0 },
    });
    expect(reopenRes.status()).toBe(201);

    // ─── RECORRIDO ADMINISTRADOR ───────────────────────────────────────────────
    await uiLogin(page, ACTORS.ADM);
    await expect(page).toHaveURL(/\/dashboard$/);

    // 6. /productos: Precio en ModalProducto (3.99 -> 3.9; crear con 5.20)
    await page.goto('/productos');
    await page.getByRole('button', { name: /nuevo producto/i }).click();
    const modalProd = page.locator('div.fixed', { hasText: 'Nuevo Producto' });
    await modalProd.locator('input').nth(1).fill('Jugo Exacto 5.20');
    await modalProd.locator('input').nth(2).fill('Marca Exacta');
    await comprobarBloqueoTecladoYMultiplo(modalProd.locator('input[inputmode="decimal"]'), '3.99', '3.9', '5.20');
    await modalProd.getByLabel(/este producto maneja fecha de vencimiento/i).uncheck();
    await modalProd.getByRole('button', { name: /^guardar$/i }).click();
    await expect(page.getByText('Jugo Exacto 5.20').first()).toBeVisible();

    // 7 & 8. /inventario: Entrada costo_unitario (2.77 -> 2.7; 2.10) y edición inline de costo (2.55 -> 2.5; 2.20)
    await page.goto('/inventario');
    const formEntrada = page.locator('form').filter({ hasText: 'Registrar Entrada' });
    await formEntrada.locator('select').first().selectOption(String(prod.id));
    await formEntrada.locator('input[type="number"]').fill('3');
    const inputCostoEnt = formEntrada.getByPlaceholder('Opcional — dejar vacío si se desconoce');
    await comprobarBloqueoTecladoYMultiplo(inputCostoEnt, '2.77', '2.7', '2.10');
    await formEntrada.getByRole('button', { name: /registrar entrada/i }).click();
    await expect(page.getByText('S/ 2.10').first()).toBeVisible();

    await page.locator('button[title="Editar costo unitario"]').first().click();
    const inputCostoInline = page.getByPlaceholder('Vacío = sin costo');
    await comprobarBloqueoTecladoYMultiplo(inputCostoInline, '2.55', '2.5', '2.20');
    await page.locator('button[title="Guardar costo"]').click();
    await expect(page.getByText('S/ 2.20').first()).toBeVisible();

    // 9. /inventario (Ajustes sobrante): costo_unitario (1.99 -> 1.9; 1.80)
    await page.getByRole('button', { name: /^ajustes$/i }).click();
    const formAjuste = page.locator('form').filter({ hasText: 'Cantidad Contada' });
    await formAjuste.locator('select').first().selectOption(String(prod.id));
    await formAjuste.locator('input[type="number"]').fill('15');
    const inputCostoAj = formAjuste.getByPlaceholder('Opcional — dejar vacío si se desconoce');
    await comprobarBloqueoTecladoYMultiplo(inputCostoAj, '1.99', '1.9', '1.80');
    await formAjuste.getByRole('button', { name: /registrar ajuste/i }).click();
    await expect(page.getByText(/ajuste registrado/i)).toBeVisible();

    // 10. /solicitudes: Recibir solicitud aprobada (4.35 -> 4.3; recibir con 4.30)
    await page.goto('/solicitudes');
    await page.locator('button[title="Completar"]').first().click();
    const modalRecibir = page.locator('div.fixed', { hasText: 'Cantidad recibida' });
    await comprobarBloqueoTecladoYMultiplo(
      modalRecibir.getByPlaceholder('Opcional — dejar vacío si se desconoce'),
      '4.35',
      '4.3',
      '4.30'
    );
    await modalRecibir.getByRole('button', { name: /registrar entrada/i }).click();
    await expect(page.getByText(/Completada/i).first()).toBeVisible();

    // 11, 12 & 13. /caja/historial: Egreso (15.99 -> 15.9; 10.20) y Cierre Forzado (95.77 -> 95.7, 1.05 -> 1.0)
    await page.goto('/caja/historial');
    await page.getByRole('button', { name: /^egreso$/i }).first().click();
    const modalEgreso = page.locator('div.fixed', { hasText: 'Registrar egreso' });
    await comprobarBloqueoTecladoYMultiplo(modalEgreso.getByPlaceholder('Ej: 50.00'), '15.99', '15.9', '10.20');
    await modalEgreso.getByPlaceholder(/retiro a caja fuerte/i).fill('Retiro exacto E2E');
    await modalEgreso.getByRole('button', { name: /registrar egreso/i }).click();
    await expect(page.getByText(/Egreso de S\/ 10\.20 registrado/i)).toBeVisible();

    await page.getByRole('button', { name: /cerrar turno/i }).first().click();
    const modalForzado = page.locator('div.fixed', { hasText: 'Motivo del cierre forzado' });
    await comprobarBloqueoTecladoYMultiplo(modalForzado.locator('input').nth(0), '95.77', '95.7', '89.80');
    await comprobarBloqueoTecladoYMultiplo(modalForzado.locator('input').nth(1), '1.05', '1.0', '0.00');
    await modalForzado.getByPlaceholder(/cajero no marcó salida/i).fill('Cierre forzado exacto E2E');
    await modalForzado.getByRole('button', { name: /forzar cierre/i }).click();
    await expect(modalForzado).toHaveCount(0);

    // 14. /configuracion: Fondo mínimo de apertura (99.77 -> 99.7; guardar 100.50)
    await page.goto('/configuracion');
    const inputMinimoCfg = page.locator('input[name="monto_minimo_apertura"]');
    await comprobarBloqueoTecladoYMultiplo(inputMinimoCfg, '99.77', '99.7', '100.50');
    await page.getByRole('button', { name: /guardar cambios/i }).click();
    await expect(page.getByText(/Configuración guardada correctamente/i)).toBeVisible();
  });
});
