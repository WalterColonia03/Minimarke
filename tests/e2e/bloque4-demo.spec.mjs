/**
 * tests/e2e/bloque4-demo.spec.mjs
 *
 * Pruebas E2E Playwright contra frontend compilado (`client/dist`), Express `/api`
 * y PostgreSQL 18 real demostrando los Criterios 1–4 del Bloque 4:
 *  - E2E-B4-1 (Criterio 3 — Dinero declarado vs confirmado): 1 venta Yape S/ 25
 *    pendiente -> Pantalla, CSV y texto real extraído del binario PDF muestran
 *    Ventas registradas S/ 25.00, Cobro confirmado S/ 0.00, Pendiente S/ 25.00
 *    (cero "Entró: Yape pendiente"); tras conciliar en /ventas/historial ->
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

  // ─── E2E-B4-1: Criterio 3 — S/ 25 Yape pendiente -> conciliado (UI + CSV + PDF real)
  test('[E2E-B4-1][Criterio-3] S/ 25 Yape pendiente -> conciliado: Ventas registradas, Cobro confirmado y Pendiente coherentes en Pantalla, CSV y PDF real', async ({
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
      nombre: 'Combo Yape 25 B4',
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

    // 1. Gerente abre /reportes con la venta Yape S/ 25 PENDIENTE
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
    await expect(page.locator('body')).not.toContainText('Entró: Yape pendiente');
    await expect(page.locator('body')).not.toContainText('Qué dinero entró');
    await saveScreenshot(page, 'e2e-b4-1a-reportes-yape-25-pendiente.png');

    // Verificar CSV descargado (pendiente)
    const csvDl1Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /exportar csv/i }).click();
    const csv1 = fs.readFileSync(await (await csvDl1Promise).path(), 'utf8');
    expect(csv1).toContain('Ventas registradas,1,S/ 25.00');
    expect(csv1).toContain('Cobro confirmado (Efectivo + Yape conciliado),0,S/ 0.00');
    expect(csv1).toContain('Pendiente de verificar (Yape declarado),1,S/ 25.00');
    expect(csv1).not.toContain('Entró:');

    // Verificar PDF BINARIO REAL descargado (pendiente)
    const pdfDl1Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /descargar reporte pdf/i }).click();
    const pdf1Text = extraerTextoPdfBinario(await (await pdfDl1Promise).path());
    expect(pdf1Text).toContain('Minimarket B4 Confirmado SAC');
    expect(pdf1Text).toContain('Ventas registradas');
    expect(pdf1Text).toContain('Cobro confirmado');
    expect(pdf1Text).toContain('Pendiente de verificar');
    expect(pdf1Text).toContain('S/ 25.00');
    expect(pdf1Text).toContain('S/ 0.00');
    expect(pdf1Text).not.toContain('Entró:');
    expect(pdf1Text).not.toContain('S/.');

    // 2. Gerente concilia la venta Yape en /ventas/historial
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
    expect(csv2).toContain('Cobro confirmado (Efectivo + Yape conciliado),1,S/ 25.00');
    expect(csv2).toContain('Pendiente de verificar (Yape declarado),0,S/ 0.00');

    // Verificar PDF BINARIO REAL descargado (conciliado)
    const pdfDl2Promise = page.waitForEvent('download');
    await page.getByRole('button', { name: /descargar reporte pdf/i }).click();
    const pdf2Text = extraerTextoPdfBinario(await (await pdfDl2Promise).path());
    expect(pdf2Text).toContain('Minimarket B4 Confirmado SAC');
    expect(pdf2Text).toContain('Cobro confirmado');
    expect(pdf2Text).toContain('S/ 25.00');
    expect(pdf2Text).toContain('S/ 0.00');
    expect(pdf2Text).not.toContain('Entró:');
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

    // D1: Efectivo 30 + Yape conciliado 50 = 80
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

    // D2: Yape pendiente 50 (total 80 + 50 = 130) + 2 devoluciones 25 Efectivo / 25 Extorno_Yape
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
});
