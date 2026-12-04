/**
 * tests/e2e/bloque4-demo.spec.mjs
 *
 * Pruebas E2E Playwright contra frontend compilado (`client/dist`), Express `/api`
 * y PostgreSQL 18 real demostrando los Criterios 1–4 del Bloque 4:
 *  - E2E-B4-1 (Criterio 3 — Dinero declarado vs confirmado): 1 venta Yape/Plin S/ 25
 *    pendiente -> Pantalla, CSV y texto real extraído del binario PDF muestran
 *    Ventas registradas S/ 25.00, Cobro confirmado S/ 0.00, Pendiente S/ 25.00
 *    (cero "Entró: Yape/Plin pendiente"); tras conciliar en /ventas/historial ->
 *    Cobro confirmado S/ 25.00, Pendiente S/ 0.00 (1 venta) en Pantalla, CSV y PDF.
 *  - E2E-B4-2 (Criterio 4 — Fidelidad PDF/CSV + filtro sin aplicar): turno nocturno
 *    medianoche 80 (D1) + 50 (D2) = 130 + devoluciones S/ 25 Efectivo / S/ 25 Extorno;
 *    cambiar inputs de fecha a 2025-01-01..2025-01-31 SIN pulsar "Aplicar filtros"
 *    muestra aviso y descarga PDF/CSV reales que conservan D1..D2 y S/ 130.00.
 *  - E2E-B4-3 (Criterios 1 y 2 — Auditoría SuperAdmin exclusivo en /logs-acceso):
 *    Administrador no ve menú ni accede a /logs-acceso (redirige); SuperAdmin ve
 *    Sin identificar (login_fallido sin correo), datos_personales_consulta (Art. 46.3 + IP)
 *    y reporte_exportado (Operativo 180 días + IP "—").
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import { extraerFilasTextoPdf, verificarFilasPdfDinero } from '../helpers/pdf-rows.mjs';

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

const decodificarLiteralPdf = (raw) =>
  raw
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)))
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');

const extraerOperadoresTextoPdf = (streamStr) => {
  const lineas = [];
  // Operadores simples (...) Tj
  const regexTj = /\(((?:\\.|[^\\()])*)\)\s*Tj/g;
  let m;
  while ((m = regexTj.exec(streamStr)) !== null) {
    lineas.push(decodificarLiteralPdf(m[1]));
  }
  // Operadores de arreglo [(...) -10 (...)] TJ
  const regexTJ = /\[((?:[^\]])*?)\]\s*TJ/g;
  while ((m = regexTJ.exec(streamStr)) !== null) {
    const inner = m[1];
    const partes = [];
    const subRegex = /\(((?:\\.|[^\\()])*)\)/g;
    let sm;
    while ((sm = subRegex.exec(inner)) !== null) {
      partes.push(decodificarLiteralPdf(sm[1]));
    }
    if (partes.length > 0) {
      lineas.push(partes.join(''));
    }
  }
  return lineas;
};

/**
 * Extractor puro en Node (con zlib.inflateSync para streams /FlateDecode y soporte
 * directo para streams sin compresión de jsPDF/jspdf-autotable) que verifica el texto
 * real incrustado dentro del archivo binario .pdf descargado por Chromium.
 */
const extraerTextoPdfBinario = (filePath) => {
  const buf = fs.readFileSync(filePath);
  expect(buf.subarray(0, 5).toString('latin1')).toBe('%PDF-');

  const rawLatin1 = buf.toString('latin1');
  const textos = [];
  const streamToken = Buffer.from('stream');
  const endstreamToken = Buffer.from('endstream');

  let pos = 0;
  while (pos < buf.length) {
    const startIdx = buf.indexOf(streamToken, pos);
    if (startIdx === -1) break;
    let dataStart = startIdx + streamToken.length;
    if (buf[dataStart] === 0x0d && buf[dataStart + 1] === 0x0a) dataStart += 2;
    else if (buf[dataStart] === 0x0a) dataStart += 1;
    else {
      pos = startIdx + 1;
      continue;
    }

    const endIdx = buf.indexOf(endstreamToken, dataStart);
    if (endIdx === -1) break;

    let dataEnd = endIdx;
    while (dataEnd > dataStart && (buf[dataEnd - 1] === 0x0a || buf[dataEnd - 1] === 0x0d)) {
      dataEnd -= 1;
    }

    const headerSlice = buf.subarray(Math.max(0, startIdx - 256), startIdx).toString('latin1');
    const chunk = buf.subarray(dataStart, dataEnd);
    let decoded = null;
    if (/\/FlateDecode\b/.test(headerSlice)) {
      try {
        decoded = zlib.inflateSync(chunk).toString('latin1');
      } catch {
        try {
          decoded = zlib.inflateRawSync(chunk).toString('latin1');
        } catch {
          decoded = chunk.toString('latin1');
        }
      }
    } else {
      decoded = chunk.toString('latin1');
    }

    textos.push(...extraerOperadoresTextoPdf(decoded));
    pos = endIdx + endstreamToken.length;
  }

  // Fallback adicional sobre el PDF completo si algún operador quedó fuera de stream
  if (textos.length === 0) {
    textos.push(...extraerOperadoresTextoPdf(rawLatin1));
  }

  return textos.join('\n');
};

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
    marca = 'Demo B4',
    precio,
    cantidad = 20,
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
      maneja_vencimiento: false,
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
    },
  });
  expect(entRes.status()).toBe(201);
  return { cat, prod };
};

test.describe('[BLOQUE-4-E2E] Auditoría DEC-LOG-01, Dinero confirmado y Fidelidad PDF/CSV', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await resetTestDatabase({ env: process.env });
  });

  test.afterAll(async () => {
    await resetTestDatabase({ env: process.env });
  });

  // ─── E2E-B4-1: Criterio 3 — S/ 25 Yape/Plin pendiente -> conciliado (UI + CSV + PDF real)
  test('[E2E-B4-1][Criterio-3] S/ 25 Yape/Plin pendiente -> conciliado: Ventas registradas, Cobro confirmado y Pendiente coherentes en Pantalla, CSV y PDF real', async ({
    page,
    request,
  }) => {
    const adm = await apiLogin(request, ACTORS.ADM);
    const ven = await apiLogin(request, ACTORS.VEN1);

    await request.put('/api/configuracion', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        nombre_empresa: 'Minimarket B4 Confirmado SAC',
        ruc: buildValidRuc('2060444111'),
        direccion: 'Av. Confirmado 123, Lima',
        telefono: '987654321',
        igv: 18,
        monto_minimo_apertura: 100,
        regimen_tributario: 'Régimen General',
        emite_factura: true,
        serie_boleta: 'B001',
        serie_factura: 'F001',
      },
    });

    const { prod } = await createProductWithStock(request, adm.token, {
      categoriaNombre: 'CatYape B4',
      nombre: 'Combo Yape/Plin 25 B4',
      precio: 25.0,
      cantidad: 10,
    });

    const openRes = await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 100 },
    });
    expect(openRes.status()).toBe(201);

    const vRes = await request.post('/api/ventas', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: {
        metodo_pago: 'Yape',
        referencia_pago: '004251',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: prod.id, cantidad: 1 }],
      },
    });
    expect(vRes.status()).toBe(201);

    // 1. Gerente abre /reportes con la venta Yape/Plin S/ 25 PENDIENTE
    await uiLogin(page, ACTORS.GER);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/reportes');

    const cardVentas = page.locator('div.rounded-2xl', { hasText: 'Ventas registradas' }).first();
    const cardConfirmado = page.locator('div.rounded-2xl', { hasText: 'Cobro confirmado' }).first();
    const cardPendiente = page.locator('div.rounded-2xl', { hasText: 'Pendiente de verificar' }).first();

    await expect(cardVentas).toContainText('S/ 25.00');
    await expect(cardVentas).toContainText('1 venta');
    await expect(cardConfirmado).toContainText('S/ 0.00');
    await expect(cardPendiente).toContainText('S/ 25.00');
    await expect(page.locator('body')).not.toContainText('Entró: Yape/Plin pendiente');
    await expect(page.locator('body')).not.toContainText('Qué dinero entró');
    await saveScreenshot(page, 'e2e-b4-1a-reportes-yape-25-pendiente.png');

    // Verificar CSV descargado (pendiente)
    const csvDl1Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /exportar csv/i }).click();
    const csv1 = fs.readFileSync(await (await csvDl1Promise).path(), 'utf8');
    expect(csv1).toContain('Ventas registradas,1,S/ 25.00');
    expect(csv1).toContain('Cobro confirmado (Efectivo + Yape/Plin conciliado),0,S/ 0.00');
    expect(csv1).toContain('Pendiente de verificar (Yape/Plin declarado),1,S/ 25.00');
    expect(csv1).not.toContain('Entró:');

    // Verificar PDF BINARIO REAL descargado (pendiente) — validación estricta POR FILA VISUAL + swap-proof
    const pdfDl1Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /descargar reporte pdf/i }).click();
    const pdf1Path = await (await pdfDl1Promise).path();
    const pdf1Buf = fs.readFileSync(pdf1Path);
    const pdf1Text = extraerTextoPdfBinario(pdf1Path);
    expect(pdf1Text).toContain('Minimarket B4 Confirmado SAC');
    expect(pdf1Text).not.toContain('Entró:');
    expect(pdf1Text).not.toContain('S/.');

    const filasAntes = extraerFilasTextoPdf(pdf1Buf);
    const resumenFilasAntes = verificarFilasPdfDinero(filasAntes, {
      ventasRegistradas: 'S/ 25.00',
      cobroConfirmado: 'S/ 0.00',
      pendienteVerificar: 'S/ 25.00',
      cantidadVentas: 1,
    });
    expect(resumenFilasAntes.filaCobroConfirmado).toContain('S/ 0.00');
    expect(resumenFilasAntes.filaPendienteVerificar).toContain('S/ 25.00');
    // Prueba de mutación (swap-proof): intercambiar Cobro confirmado <-> Pendiente DEBE fallar
    expect(() =>
      verificarFilasPdfDinero(filasAntes, {
        ventasRegistradas: 'S/ 25.00',
        cobroConfirmado: 'S/ 25.00',
        pendienteVerificar: 'S/ 0.00',
        cantidadVentas: 1,
      })
    ).toThrow();

    // 2. Gerente concilia la venta Yape/Plin en /ventas/historial
    await page.goto('/ventas/historial');
    const rowYape = page.locator('tbody tr', { hasText: 'Ref. 004251' });
    await expect(rowYape).toContainText('Pendiente de verificar');
    await rowYape.getByRole('button', { name: /conciliar yape/i }).click();
    await expect(rowYape).toContainText('Conciliado');

    // 3. Regresar a /reportes -> Cobro confirmado S/ 25.00, Pendiente S/ 0.00, 1 venta
    await page.goto('/reportes');
    await expect(cardVentas).toContainText('S/ 25.00');
    await expect(cardVentas).toContainText('1 venta');
    await expect(cardConfirmado).toContainText('S/ 25.00');
    await expect(cardPendiente).toContainText('S/ 0.00');
    await saveScreenshot(page, 'e2e-b4-1b-reportes-yape-25-conciliado.png');

    // Verificar CSV descargado (conciliado)
    const csvDl2Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /exportar csv/i }).click();
    const csv2 = fs.readFileSync(await (await csvDl2Promise).path(), 'utf8');
    expect(csv2).toContain('Ventas registradas,1,S/ 25.00');
    expect(csv2).toContain('Cobro confirmado (Efectivo + Yape/Plin conciliado),1,S/ 25.00');
    expect(csv2).toContain('Pendiente de verificar (Yape/Plin declarado),0,S/ 0.00');

    // Verificar PDF BINARIO REAL descargado (conciliado) — validación estricta POR FILA VISUAL + swap-proof
    const pdfDl2Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /descargar reporte pdf/i }).click();
    const pdf2Path = await (await pdfDl2Promise).path();
    const pdf2Buf = fs.readFileSync(pdf2Path);
    const pdf2Text = extraerTextoPdfBinario(pdf2Path);
    expect(pdf2Text).toContain('Minimarket B4 Confirmado SAC');
    expect(pdf2Text).not.toContain('Entró:');
    expect(pdf2Text).not.toContain('S/.');

    const filasDespues = extraerFilasTextoPdf(pdf2Buf);
    const resumenFilasDespues = verificarFilasPdfDinero(filasDespues, {
      ventasRegistradas: 'S/ 25.00',
      cobroConfirmado: 'S/ 25.00',
      pendienteVerificar: 'S/ 0.00',
      cantidadVentas: 1,
    });
    expect(resumenFilasDespues.filaCobroConfirmado).toContain('S/ 25.00');
    expect(resumenFilasDespues.filaPendienteVerificar).toContain('S/ 0.00');
    // Prueba de mutación (swap-proof): intercambiar Cobro confirmado <-> Pendiente DEBE fallar
    expect(() =>
      verificarFilasPdfDinero(filasDespues, {
        ventasRegistradas: 'S/ 25.00',
        cobroConfirmado: 'S/ 0.00',
        pendienteVerificar: 'S/ 25.00',
        cantidadVentas: 1,
      })
    ).toThrow();
  });

  // ─── E2E-B4-2: Criterio 4 — PDF/CSV reales medianoche 80+50=130 + fechas sin aplicar
  test('[E2E-B4-2][Criterio-4] PDF real y CSV real concilian turno medianoche 80+50=130 e ignoran fechas editadas sin pulsar Aplicar', async ({
    page,
    request,
  }) => {
    const adm = await apiLogin(request, ACTORS.ADM);
    const ger = await apiLogin(request, ACTORS.GER);
    const ven = await apiLogin(request, ACTORS.VEN1);

    await request.put('/api/configuracion', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        nombre_empresa: 'Minimarket Nocturno B4 SAC',
        ruc: buildValidRuc('2060444222'),
        direccion: 'Jr. Medianoche 456, Lima',
        telefono: '987654321',
        igv: 18,
        monto_minimo_apertura: 100,
        regimen_tributario: 'Régimen General',
        emite_factura: true,
        serie_boleta: 'B001',
        serie_factura: 'F001',
      },
    });

    const hoy = hoyPeru();
    const D1 = addDaysIso(hoy, -2);
    const D2 = addDaysIso(hoy, -1);

    const { prod: p10 } = await createProductWithStock(request, adm.token, {
      categoriaNombre: 'CatNoche B4',
      nombre: 'Producto Noche 10 B4',
      precio: 10.0,
      cantidad: 50,
    });
    const { prod: p25 } = await createProductWithStock(request, adm.token, {
      categoriaNombre: 'CatDev B4',
      nombre: 'Producto Dev 25 B4',
      precio: 25.0,
      cantidad: 10,
    });

    const turno = await (
      await request.post('/api/caja/abrir', {
        headers: { Authorization: `Bearer ${ven.token}` },
        data: { monto_apertura: 100 },
      })
    ).json();

    // D1: Efectivo 30 + Yape/Plin conciliado 50 = 80
    const vD1Cash = await (
      await request.post('/api/ventas', {
        headers: { Authorization: `Bearer ${ven.token}` },
        data: { metodo_pago: 'Efectivo', monto_recibido: 30, tipo_comprobante: 'Boleta', items: [{ producto_id: p10.id, cantidad: 3 }] },
      })
    ).json();
    const vD1Yape = await (
      await request.post('/api/ventas', {
        headers: { Authorization: `Bearer ${ven.token}` },
        data: { metodo_pago: 'Yape', referencia_pago: '004801', tipo_comprobante: 'Boleta', items: [{ producto_id: p10.id, cantidad: 5 }] },
      })
    ).json();
    await request.patch(`/api/ventas/${vD1Yape.id}/verificar-yape`, {
      headers: { Authorization: `Bearer ${ger.token}` },
    });

    // D2: Yape/Plin pendiente 50 (total 80 + 50 = 130) + 2 devoluciones 25 Efectivo / 25 Extorno_Yape
    const vD2Yape = await (
      await request.post('/api/ventas', {
        headers: { Authorization: `Bearer ${ven.token}` },
        data: { metodo_pago: 'Yape', referencia_pago: '004802', tipo_comprobante: 'Boleta', items: [{ producto_id: p10.id, cantidad: 5 }] },
      })
    ).json();
    const vRefEf = await (
      await request.post('/api/ventas', {
        headers: { Authorization: `Bearer ${ven.token}` },
        data: { metodo_pago: 'Yape', referencia_pago: '004803', tipo_comprobante: 'Boleta', items: [{ producto_id: p25.id, cantidad: 1 }] },
      })
    ).json();
    await request.patch(`/api/ventas/${vRefEf.id}/anular`, {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { motivo: 'Dev efectivo B4', metodo_devolucion: 'Efectivo', detalles: [{ id: vRefEf.detalles[0].id, reponer_stock: true }] },
    });
    const vRefExt = await (
      await request.post('/api/ventas', {
        headers: { Authorization: `Bearer ${ven.token}` },
        data: { metodo_pago: 'Yape', referencia_pago: '004804', tipo_comprobante: 'Boleta', items: [{ producto_id: p25.id, cantidad: 1 }] },
      })
    ).json();
    await request.patch(`/api/ventas/${vRefExt.id}/anular`, {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: { motivo: 'Dev extorno B4', metodo_devolucion: 'Extorno_Yape', detalles: [{ id: vRefExt.detalles[0].id, reponer_stock: true }] },
    });

    await queryPg(`UPDATE turnos SET fecha_apertura = $1::timestamptz WHERE id = $2`, [`${D1} 23:00:00-05`, turno.id]);
    await queryPg(`UPDATE ventas SET "createdAt" = $1::timestamptz WHERE id = ANY($2::int[])`, [`${D1} 23:30:00-05`, [vD1Cash.id, vD1Yape.id]]);
    await queryPg(`UPDATE ventas SET "createdAt" = $1::timestamptz WHERE id = $2`, [`${D2} 00:30:00-05`, vD2Yape.id]);
    await queryPg(`UPDATE ventas SET "createdAt" = $1::timestamptz WHERE id = ANY($2::int[])`, [`${D2} 00:40:00-05`, [vRefEf.id, vRefExt.id]]);

    // Login Gerente -> /reportes y aplicar D1..D2
    await uiLogin(page, ACTORS.GER);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/reportes');

    const dateInputs = page.locator('input[type="date"]');
    await dateInputs.nth(0).fill(D1);
    await dateInputs.nth(1).fill(D2);
    await page.getByRole('button', { name: /aplicar filtros/i }).click();

    const concCard = page.locator('div.rounded-2xl', { hasText: 'Conciliación por Turno (cruce de medianoche)' }).first();
    await expect(concCard).toContainText('Cruza medianoche');
    await expect(concCard).toContainText('S/ 130.00');
    await expect(concCard).toContainText(`${D1}: S/ 80.00`);
    await expect(concCard).toContainText(`${D2}: S/ 50.00`);

    // Descargar PDF y CSV aplicados y validar contenido binario real
    const pdfDl1Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /descargar reporte pdf/i }).click();
    const pdfApplied = extraerTextoPdfBinario(await (await pdfDl1Promise).path());
    expect(pdfApplied).toContain('Minimarket Nocturno B4 SAC');
    expect(pdfApplied).toContain(D1);
    expect(pdfApplied).toContain(D2);
    expect(pdfApplied).toContain('S/ 130.00');
    expect(pdfApplied).toContain('S/ 80.00');
    expect(pdfApplied).toContain('S/ 50.00');
    expect(pdfApplied).toContain('S/ 25.00');
    expect(pdfApplied).toContain('Cruza medianoche');
    expect(pdfApplied).not.toContain('S/.');

    const csvDl1Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /exportar csv/i }).click();
    const csvApplied = fs.readFileSync(await (await csvDl1Promise).path(), 'utf8');
    expect(csvApplied).toContain('Minimarket Nocturno B4 SAC');
    expect(csvApplied).toContain(D1);
    expect(csvApplied).toContain(D2);
    expect(csvApplied).toContain('S/ 130.00');
    expect(csvApplied).toContain(`${D1}: S/ 80.00`);
    expect(csvApplied).toContain(`${D2}: S/ 50.00`);

    // Cambiar fechas en el formulario SIN pulsar "Aplicar filtros" -> aviso visible y exportaciones preservan D1..D2
    await dateInputs.nth(0).fill('2025-01-01');
    await dateInputs.nth(1).fill('2025-01-31');
    await expect(
      page.getByText(/Filtro modificado sin aplicar — las exportaciones usarán el período consultado/i)
    ).toBeVisible();
    await saveScreenshot(page, 'e2e-b4-2-reportes-medianoche-filtro-sin-aplicar.png');

    const pdfDl2Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /descargar reporte pdf/i }).click();
    const pdfStale = extraerTextoPdfBinario(await (await pdfDl2Promise).path());
    expect(pdfStale).toContain(D1);
    expect(pdfStale).toContain(D2);
    expect(pdfStale).toContain('S/ 130.00');
    expect(pdfStale).not.toContain('2025-01-01');
    expect(pdfStale).not.toContain('2025-01-31');

    const csvDl2Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /exportar csv/i }).click();
    const csvStale = fs.readFileSync(await (await csvDl2Promise).path(), 'utf8');
    expect(csvStale).toContain(D1);
    expect(csvStale).toContain(D2);
    expect(csvStale).toContain('S/ 130.00');
    expect(csvStale).not.toContain('2025-01-01');
    expect(csvStale).not.toContain('2025-01-31');
  });

  // ─── E2E-B4-3: Criterios 1 y 2 — Auditoría SuperAdmin exclusivo en /logs-acceso
  test('[E2E-B4-3][DEC-LOG-01] Administrador sin acceso a /logs-acceso; SuperAdmin audita login desconocido sin PII, consulta PII (Art. 46.3 + IP) y reporte exportado (Operativo 180d + IP "—")', async ({
    page,
    request,
  }) => {
    // Generar eventos auditables reales antes de inspeccionar la UI:
    // 1. Login fallido en cuenta desconocida (Sin identificar, cero email)
    const unknownEmail = 'intruso.no.existe@ejemplo.pe';
    const badLogin = await request.post('/api/auth/login', {
      data: { email: unknownEmail, password: 'WrongPassword99!' },
    });
    expect(badLogin.status()).toBe(401);

    // 2. Consulta de datos personales (GET /api/clientes) + exportación operativa (reporte_exportado)
    const ger = await apiLogin(request, ACTORS.GER);
    const cliRes = await request.get('/api/clientes', {
      headers: { Authorization: `Bearer ${ger.token}` },
    });
    expect(cliRes.status()).toBe(200);

    const expRes = await request.post('/api/logs-acceso/exportacion', {
      headers: { Authorization: `Bearer ${ger.token}` },
      data: { formato: 'PDF', modulo: 'Reportes', incluye_datos_personales: false },
    });
    expect(expRes.status()).toBe(201);

    // 3. Administrador: "Logs de Acceso" ausente del menú lateral y /logs-acceso redirige fuera
    await uiLogin(page, ACTORS.ADM);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.locator('aside').getByText('Logs de Acceso')).toHaveCount(0);
    await page.goto('/logs-acceso');
    await expect(page).toHaveURL(/\/dashboard$/);
    await saveScreenshot(page, 'e2e-b4-3a-admin-sin-logs-acceso.png');

    // 4. SuperAdmin: accede a /logs-acceso y verifica columnas, badges y política IP
    await uiLogin(page, ACTORS.SA);
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.locator('aside').getByText('Logs de Acceso')).toBeVisible();
    await page.goto('/logs-acceso');
    await expect(page.getByText('Logs de Acceso y Auditoría')).toBeVisible();
    await expect(page.getByText(/Exclusivo SuperAdmin/i)).toBeVisible();

    // Fila 1: login_fallido sobre cuenta desconocida -> Sin identificar, Fallo, Art. 46.3, IP presente, cero correo crudo
    const rowFail = page.locator('tbody tr', { hasText: 'login_fallido' }).first();
    await expect(rowFail).toBeVisible();
    await expect(rowFail).toContainText('Sin identificar');
    await expect(rowFail).toContainText('Fallo');
    await expect(rowFail).toContainText('Art. 46.3 · ≥ 2 años');
    const ipFailCell = (await rowFail.locator('td').nth(6).textContent()).trim();
    expect(ipFailCell).not.toBe('—');
    expect(ipFailCell.length).toBeGreaterThanOrEqual(3);

    // Fila 2: datos_personales_consulta -> Art. 46.3 + IP presente
    const rowPii = page.locator('tbody tr', { hasText: 'datos_personales_consulta' }).first();
    await expect(rowPii).toBeVisible();
    await expect(rowPii).toContainText('Art. 46.3 · ≥ 2 años');
    const ipPiiCell = (await rowPii.locator('td').nth(6).textContent()).trim();
    expect(ipPiiCell).not.toBe('—');

    // Fila 3: reporte_exportado -> Operativo · 180 días + IP "—"
    const rowOp = page.locator('tbody tr', { hasText: 'reporte_exportado' }).first();
    await expect(rowOp).toBeVisible();
    await expect(rowOp).toContainText('Operativo · 180 días');
    const ipOpCell = (await rowOp.locator('td').nth(6).textContent()).trim();
    expect(ipOpCell).toBe('—');

    // Privacidad en pantalla: jamás se muestra el correo crudo del intento fallido
    await expect(page.locator('body')).not.toContainText(unknownEmail);
    await saveScreenshot(page, 'e2e-b4-3b-superadmin-logs-auditoria.png');
  });

  // ─── E2E-B4-4: Auditoría fail-closed 503 + descargas reales PDF/CSV con cajero (Art. 46.3) vs rango vacío anónimo (180d)
  test('[E2E-B4-4][DEC-LOG-01][Art.46.3] Descarga PDF/CSV con cajero identificable: 503 bloquea descarga fail-closed; descargas reales auditan Art. 46.3 (>=2a + IP + periodo sin PII) y rango vacío anónimo audita Operativo 180d (ip "—")', async ({
    page,
    request,
  }) => {
    const adm = await apiLogin(request, ACTORS.ADM);
    const ven = await apiLogin(request, ACTORS.VEN1);
    const sa = await apiLogin(request, ACTORS.SA);

    await request.put('/api/configuracion', {
      headers: { Authorization: `Bearer ${adm.token}` },
      data: {
        nombre_empresa: 'Minimarket Auditable B4 SAC',
        ruc: buildValidRuc('2060444333'),
        direccion: 'Av. Auditoria 789, Lima',
        telefono: '987654321',
        igv: 18,
        monto_minimo_apertura: 100,
        regimen_tributario: 'Régimen General',
        emite_factura: true,
        serie_boleta: 'B001',
        serie_factura: 'F001',
      },
    });

    const hoy = hoyPeru();
    const D1 = addDaysIso(hoy, -2);
    const D2 = addDaysIso(hoy, -1);
    const D_EMPTY1 = addDaysIso(hoy, -12);
    const D_EMPTY2 = addDaysIso(hoy, -10);

    // 1. Sembrar turno con cajero sintético identificable ("UAT Vendedor 1") + venta en D1..D2
    const { prod } = await createProductWithStock(request, adm.token, {
      categoriaNombre: 'CatAud B4',
      nombre: 'Combo Auditable 40',
      precio: 40.0,
      cantidad: 20,
    });

    const openRes = await request.post('/api/caja/abrir', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: { monto_apertura: 100 },
    });
    expect(openRes.status()).toBe(201);
    const turno = await openRes.json();

    const ventaRes = await request.post('/api/ventas', {
      headers: { Authorization: `Bearer ${ven.token}` },
      data: {
        metodo_pago: 'Efectivo',
        monto_recibido: 40,
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: prod.id, cantidad: 1 }],
      },
    });
    expect(ventaRes.status()).toBe(201);
    const venta = await ventaRes.json();

    await queryPg(`UPDATE turnos SET fecha_apertura = $1::timestamptz WHERE id = $2`, [
      `${D1} 15:00:00-05`,
      turno.id,
    ]);
    await queryPg(`UPDATE ventas SET "createdAt" = $1::timestamptz WHERE id = $2`, [
      `${D2} 10:30:00-05`,
      venta.id,
    ]);

    // 2. Gerente aplica D1..D2 en /reportes y confirma cajero identificable visible
    await uiLogin(page, ACTORS.GER);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/reportes');

    const dateInputs = page.locator('input[type="date"]');
    await dateInputs.nth(0).fill(D1);
    await dateInputs.nth(1).fill(D2);
    await page.getByRole('button', { name: /aplicar filtros/i }).click();

    const nombreCajero = ven.usuario.nombre; // 'UAT Vendedor Uno'
    await expect(page.getByText(`${D1} al ${D2}`)).toBeVisible();
    await expect(page.locator('body')).toContainText('S/ 40.00');
    await expect(page.locator('body')).toContainText(nombreCajero);

    // 3. Interceptar POST /api/logs-acceso/exportacion con 503 -> FAIL-CLOSED (0 descargas + alerta Art. 46.3)
    let descargasDurante503 = 0;
    const onDownloadDurante503 = () => {
      descargasDurante503 += 1;
    };
    page.on('download', onDownloadDurante503);

    await page.route('**/api/logs-acceso/exportacion', async (route) => {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ mensaje: 'Servicio de auditoría temporalmente no disponible.' }),
      });
    });

    // Intento PDF bajo 503 -> bloqueado con alerta visible
    await page.getByRole('button', { name: /descargar reporte pdf/i }).click();
    const alertBanner = page.getByRole('alert');
    await expect(alertBanner).toBeVisible();
    await expect(alertBanner).toContainText(/Art\. 46\.3/i);
    await expect(alertBanner).toContainText(/bloqueada/i);
    await expect(alertBanner.getByRole('button', { name: /reintentar/i })).toBeVisible();
    await page.waitForTimeout(300);
    expect(descargasDurante503).toBe(0);
    await saveScreenshot(page, 'e2e-b4-4a-reportes-auditoria-503-bloqueado.png');

    // Intento CSV bajo 503 -> también bloqueado con alerta visible
    await page.getByRole('button', { name: /exportar csv/i }).click();
    await expect(alertBanner).toBeVisible();
    await expect(alertBanner).toContainText(/Art\. 46\.3/i);
    await expect(alertBanner).toContainText(/bloqueada/i);
    await page.waitForTimeout(300);
    expect(descargasDurante503).toBe(0);

    // 4. Retirar intercept 503 -> descargar PDF y CSV reales (ambos con cajero sintético en Conciliación por Turno)
    page.off('download', onDownloadDurante503);
    await page.unroute('**/api/logs-acceso/exportacion');

    const pdfDlPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /descargar reporte pdf/i }).click();
    const pdfPath = await (await pdfDlPromise).path();
    const pdfText = extraerTextoPdfBinario(pdfPath);
    expect(pdfText).toContain('Minimarket Auditable B4 SAC');
    expect(pdfText).toContain(nombreCajero);
    expect(pdfText).toContain('S/ 40.00');
    expect(pdfText).toContain(D1);
    expect(pdfText).toContain(D2);

    const csvDlPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /exportar csv/i }).click();
    const csvText = fs.readFileSync(await (await csvDlPromise).path(), 'utf8');
    expect(csvText).toContain(nombreCajero);
    expect(csvText).toContain('S/ 40.00');
    expect(csvText).toContain(D1);
    expect(csvText).toContain(D2);
    await expect(page.getByRole('alert')).toHaveCount(0);

    // 5. SuperAdmin consulta API y UI /logs-acceso -> AMBAS descargas (PDF y CSV) bajo Art. 46.3 (>=2a + IP + periodo sin PII)
    const apiPiiRes = await request.get('/api/logs-acceso?accion=datos_personales_exportacion', {
      headers: { Authorization: `Bearer ${sa.token}` },
    });
    expect(apiPiiRes.status()).toBe(200);
    const apiPiiBody = await apiPiiRes.json();
    const pdfLog = apiPiiBody.data.find(
      (r) => r.detalle_tecnico?.includes('formato=PDF') && r.detalle_tecnico?.includes(`periodo=${D1}..${D2}`)
    );
    const csvLog = apiPiiBody.data.find(
      (r) => r.detalle_tecnico?.includes('formato=CSV') && r.detalle_tecnico?.includes(`periodo=${D1}..${D2}`)
    );
    expect(pdfLog, 'Falta traza Art. 46.3 para descarga PDF real').toBeTruthy();
    expect(csvLog, 'Falta traza Art. 46.3 para descarga CSV real').toBeTruthy();

    const DIA_MS = 24 * 60 * 60 * 1000;
    for (const log of [pdfLog, csvLog]) {
      expect(log.usuario?.nombre).toBe('UAT Gerente');
      expect(log.categoria_retencion).toBe('datos_personales_art46_3');
      expect(log.ip).toBeTruthy();
      expect(log.detalle_tecnico).toContain('modulo=Reportes');
      expect(log.detalle_tecnico).toContain(`periodo=${D1}..${D2}`);
      expect(log.detalle_tecnico).toContain('datos_personales=si');
      expect(log.detalle_tecnico).not.toContain(nombreCajero);
      const diffMs = new Date(log.retener_hasta).getTime() - new Date(log.fecha_hora).getTime();
      expect(diffMs).toBeGreaterThanOrEqual(730 * DIA_MS);
    }

    await uiLogin(page, ACTORS.SA);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.setViewportSize({ width: 1440, height: 800 });
    await page.goto('/logs-acceso');
    await expect(page.getByText('Logs de Acceso y Auditoría')).toBeVisible();

    // Filtrar por Acción = datos_personales_exportacion para evidenciar ambas descargas (PDF y CSV) arriba de la tabla
    await page.locator('select').nth(3).selectOption('datos_personales_exportacion');
    await page.getByRole('button', { name: /^filtrar$/i }).click();

    const rowPdfDom = page
      .locator('tbody tr', { hasText: 'datos_personales_exportacion' })
      .filter({ hasText: 'formato=PDF' })
      .first();
    const rowCsvDom = page
      .locator('tbody tr', { hasText: 'datos_personales_exportacion' })
      .filter({ hasText: 'formato=CSV' })
      .first();

    await expect(rowPdfDom).toBeVisible();
    await expect(rowCsvDom).toBeVisible();
    for (const rowDom of [rowPdfDom, rowCsvDom]) {
      await expect(rowDom).toContainText('UAT Gerente');
      await expect(rowDom).toContainText('Art. 46.3 · ≥ 2 años');
      await expect(rowDom).toContainText(`periodo=${D1}..${D2}`);
      await expect(rowDom).not.toContainText(nombreCajero);
      const ipText = (await rowDom.locator('td').nth(6).textContent()).trim();
      expect(ipText).not.toBe('—');
      expect(ipText.length).toBeGreaterThanOrEqual(3);
    }
    await saveScreenshot(page, 'e2e-b4-4b-superadmin-auditoria-exportaciones-pdf-csv.png');
    await page.setViewportSize({ width: 1280, height: 800 });

    // 6. Rango vacío/anónimo (0 turnos, ninguna persona identificable) -> Operativo 180 días con IP "—"
    await uiLogin(page, ACTORS.GER);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/reportes');
    await dateInputs.nth(0).fill(D_EMPTY1);
    await dateInputs.nth(1).fill(D_EMPTY2);
    await page.getByRole('button', { name: /aplicar filtros/i }).click();
    await expect(page.getByText(`${D_EMPTY1} al ${D_EMPTY2}`)).toBeVisible();

    const csvAnonPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /exportar csv/i }).click();
    const csvAnon = fs.readFileSync(await (await csvAnonPromise).path(), 'utf8');
    expect(csvAnon).toContain('Ventas registradas,0,S/ 0.00');
    expect(csvAnon).not.toContain(nombreCajero);

    const saAnon = await apiLogin(request, ACTORS.SA);
    const apiOpRes = await request.get('/api/logs-acceso?accion=reporte_exportado', {
      headers: { Authorization: `Bearer ${saAnon.token}` },
    });
    expect(apiOpRes.status()).toBe(200);
    const apiOpBody = await apiOpRes.json();
    const anonLog = apiOpBody.data.find(
      (r) => r.detalle_tecnico?.includes('formato=CSV') && r.detalle_tecnico?.includes(`periodo=${D_EMPTY1}..${D_EMPTY2}`)
    );
    expect(anonLog, 'Falta traza operativa 180d para reporte anónimo').toBeTruthy();
    expect(anonLog.categoria_retencion).toBe('operativo_comercial');
    expect(anonLog.ip).toBeNull();
    expect(anonLog.detalle_tecnico).toContain('datos_personales=no');

    await uiLogin(page, ACTORS.SA);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.goto('/logs-acceso');
    const rowAnonDom = page
      .locator('tbody tr', { hasText: 'reporte_exportado' })
      .filter({ hasText: `periodo=${D_EMPTY1}..${D_EMPTY2}` })
      .first();
    await expect(rowAnonDom).toBeVisible();
    await expect(rowAnonDom).toContainText('Operativo · 180 días');
    await expect(rowAnonDom.locator('td').nth(6)).toHaveText('—');
  });
});
