/**
 * tests/unit/bloque3-caja-ventas.test.mjs
 *
 * Pruebas unitarias Bloque 3 — Caja, Ventas, Yape, Comprobante Interno y Art. 8.3.10 SUNAT:
 *  - DEC-MSG-01: símbolo oficial S/ (Ley N.° 30381) sin residuos S./ ni S/.
 *  - DEC-DOC-01: fecha QR en America/Lima (20:00 Perú = mismo día, nunca UTC día siguiente),
 *    prioridad de snapshots inmutables sobre catálogo/configuración viva y leyendas honestas.
 *  - DEC-VEN-02: Art. 8.3.10 R.S. 007-99/SUNAT (S/ 700.00 sin ID permitido; S/ 700.01 exige ID completo;
 *    S/ 50.00 con identificacion_solicitada=true exige ID completo; DNI/CE/Pasaporte).
 *  - DEC-VEN-03 / DEC-CAJ-02: calcularResumenTurno con Anulacion Efectivo (-25 en gaveta) vs
 *    Extorno_Yape (gaveta intacta, Yape en 0) en centavos enteros exactos.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { formatMoneda } from '../../client/src/utils/format.js';
import {
  formatearFechaLimaQR,
  resolverEmisorComprobante,
  resolverProductoDetalle,
  calcularDesglose,
  construirContenidoQR,
  validarComprobante,
} from '../../client/src/utils/comprobante.js';

import { pruebaIdentidadSintetica } from '../integration/helpers.mjs';

const require = createRequire(import.meta.url);
const {
  calcularResumenTurno,
  validarIdentificacionAdquirenteBoleta,
} = require('../../server/utils/caja.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

describe('[Bloque 3][DEC-MSG-01] Símbolo oficial S/ (Ley N.° 30381)', () => {
  it('formatMoneda formatea con S/ sin punto', () => {
    expect(formatMoneda(0)).toBe('S/ 0.00');
    expect(formatMoneda(3.3)).toBe('S/ 3.30');
    expect(formatMoneda(700.01)).toBe('S/ 700.01');
    expect(formatMoneda('125.5')).toBe('S/ 125.50');
  });

  it('ningún archivo cliente de Caja/Ventas/Comprobante conserva S./ ni S/.', () => {
    const archivos = [
      'client/src/utils/format.js',
      'client/src/utils/comprobante.js',
      'client/src/modules/ventas/VentasPage.jsx',
      'client/src/modules/ventas/HistorialVentasPage.jsx',
      'client/src/modules/caja/CajaPage.jsx',
      'client/src/modules/caja/HistorialCajaPage.jsx',
    ];
    for (const rel of archivos) {
      const contenido = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
      expect(contenido, `${rel} no debe contener S./ ni S/.`).not.toMatch(/S\.\/|S\/\./);
    }
  });
});

describe('[Bloque 3][DEC-DOC-01] comprobante.js — QR fecha America/Lima, snapshots y honestidad', () => {
  it('formatearFechaLimaQR conserva la fecha de Perú a las 20:00 (-05:00), NO el día siguiente UTC', () => {
    // 2026-06-15 20:00:00 en Lima (UTC-5) === 2026-06-16 01:00:00Z en UTC
    const fechaNochePeru = new Date('2026-06-15T20:00:00-05:00');
    expect(fechaNochePeru.toISOString().slice(0, 10)).toBe('2026-06-16'); // UTC sería día siguiente
    expect(formatearFechaLimaQR(fechaNochePeru)).toBe('2026-06-15');

    // Medianoche exacta Perú: 2026-06-16 00:00:00-05:00 === 2026-06-16 05:00:00Z
    const fechaMedianochePeru = new Date('2026-06-16T00:00:00-05:00');
    expect(formatearFechaLimaQR(fechaMedianochePeru)).toBe('2026-06-16');
  });

  it('construirContenidoQR usa fecha Lima, RUC snapshot y tipo de documento de adquirente (CE=4, Pasaporte=7)', () => {
    const venta = {
      id: 12,
      tipo_comprobante: 'Boleta',
      serie_comprobante: 'B001',
      numero_comprobante: 12,
      monto_total: '118.00',
      emisor_ruc_snapshot: '20601234561',
      emisor_nombre_snapshot: 'Bodega Snapshot SAC',
      igv_porcentaje_snapshot: 18,
      cliente_tipo_doc: 'CE',
      cliente_doc: '001234567',
    };
    const empresaModificada = {
      ruc: '20999999999',
      nombre: 'Otra Empresa Nueva',
    };
    const desglose = calcularDesglose(venta, 0.18);
    const qr = construirContenidoQR({
      venta,
      empresa: empresaModificada,
      numero: 'B001-00000012',
      desglose,
      fecha: new Date('2026-06-15T20:00:00-05:00'),
    });

    expect(qr).toBe('20601234561|03|B001|00000012|18.00|118.00|2026-06-15|4|001234567');
  });

  it('prioriza snapshots inmutables de emisor, IGV y producto sobre valores vivos modificados', () => {
    const ventaConSnapshot = {
      id: 50,
      tipo_comprobante: 'Boleta',
      monto_total: '110.00',
      emisor_nombre_snapshot: 'Minimarket Original EIRL',
      emisor_ruc_snapshot: '20555555551',
      emisor_direccion_snapshot: 'Jr. Original 100, Lima',
      emisor_telefono_snapshot: '01-5551111',
      igv_porcentaje_snapshot: 10,
      detalles: [
        {
          cantidad: 2,
          precio_unitario: '55.00',
          subtotal: '110.00',
          producto_nombre_snapshot: 'Arroz Costeño 5kg (Nombre Histórico)',
          producto_marca_snapshot: 'Costeño',
          producto: {
            nombre: 'Arroz Renombrado Luego',
            marca: 'Marca Nueva',
            codigo_barras: '7750000000001',
          },
        },
      ],
    };

    const empresaActual = {
      nombre: 'Nombre Cambiado Hoy SAC',
      ruc: '20999999999',
      direccion: 'Av. Nueva 999',
      telefono: '01-9999999',
    };

    const emisor = resolverEmisorComprobante(ventaConSnapshot, empresaActual, 0.18);
    expect(emisor.nombre).toBe('Minimarket Original EIRL');
    expect(emisor.ruc).toBe('20555555551');
    expect(emisor.direccion).toBe('Jr. Original 100, Lima');
    expect(emisor.telefono).toBe('01-5551111');
    expect(emisor.igvPorcentaje).toBe(10);
    expect(emisor.igvRate).toBe(0.1);

    // Incluso con empresa viva en null, la validación debe aprobar usando el snapshot
    expect(validarComprobante(ventaConSnapshot, null)).toBeNull();

    const prod = resolverProductoDetalle(ventaConSnapshot.detalles[0]);
    expect(prod.nombre).toBe('Arroz Costeño 5kg (Nombre Histórico)');
    expect(prod.marca).toBe('Costeño');

    const desglose = calcularDesglose(ventaConSnapshot, 0.18);
    expect(desglose.filas[0].nombre).toBe('Arroz Costeño 5kg (Nombre Histórico)');
    expect(desglose.gravada).toBeCloseTo(100, 2);
    expect(desglose.igv).toBeCloseTo(10, 2);

    // Respaldo a valores vivos si la venta histórica no tiene snapshot
    const emisorFallback = resolverEmisorComprobante({ id: 1 }, empresaActual, 0.18);
    expect(emisorFallback.nombre).toBe('Nombre Cambiado Hoy SAC');
    expect(emisorFallback.ruc).toBe('20999999999');
    expect(emisorFallback.igvPorcentaje).toBe(18);
  });

  it('comprobante.js usa título y pie de comprobante interno sin validez tributaria SUNAT', () => {
    const src = fs.readFileSync(path.join(REPO_ROOT, 'client/src/utils/comprobante.js'), 'utf8');
    expect(src).toContain('COMPROBANTE INTERNO DE VENTA');
    expect(src).toContain('Comprobante interno de venta — Sin validez tributaria SUNAT');
    expect(src).not.toMatch(/FACTURA ELECTRÓNICA|BOLETA DE VENTA ELECTRÓNICA|Consérvela para efectos tributarios/i);
  });
});

describe('[Bloque 3][DEC-VEN-02] Art. 8.3.10 R.S. 007-99/SUNAT — identificación en Boleta', () => {
  it('permite S/ 700.00 exactos (70000 centavos) sin identificación del adquirente', () => {
    const res = validarIdentificacionAdquirenteBoleta({
      totalCentavos: 70000,
      identificacion_solicitada: false,
    });
    expect(res.ok).toBe(true);
    expect(res.requiereIdentificacion).toBe(false);
    expect(res.tieneIdentificacion).toBe(false);
  });

  it('rechaza S/ 700.01 (70001 centavos) si faltan datos de identificación del adquirente', () => {
    const res = validarIdentificacionAdquirenteBoleta({
      totalCentavos: 70001,
      identificacion_solicitada: false,
    });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/700\.00|8\.3\.10/i);
  });

  it('aprueba S/ 700.01 con DNI válido, apellidos y nombres completos', () => {
    const res = validarIdentificacionAdquirenteBoleta({
      totalCentavos: 70001,
      cliente_tipo_doc: 'DNI',
      cliente_doc: '45678912',
      cliente_apellidos: 'Quispe Ramos',
      cliente_nombres: 'María Elena',
    });
    expect(res.ok).toBe(true);
    expect(res.tieneIdentificacion).toBe(true);
    expect(res.cliente_tipo_doc).toBe('DNI');
    expect(res.cliente_doc).toBe('45678912');
    expect(res.cliente_nombre).toBe('María Elena Quispe Ramos');
  });

  it('exige identificación completa para S/ 50.00 cuando identificacion_solicitada es true', () => {
    const falloVacio = validarIdentificacionAdquirenteBoleta({
      totalCentavos: 5000,
      identificacion_solicitada: true,
    });
    expect(falloVacio.ok).toBe(false);

    const falloSinApellidos = validarIdentificacionAdquirenteBoleta({
      totalCentavos: 5000,
      identificacion_solicitada: true,
      cliente_tipo_doc: 'CE',
      cliente_doc: '001234567',
      cliente_apellidos: '   ',
      cliente_nombres: 'Carlos',
    });
    expect(falloSinApellidos.ok).toBe(false);

    const okPasaporte = validarIdentificacionAdquirenteBoleta({
      totalCentavos: 5000,
      identificacion_solicitada: true,
      cliente_tipo_doc: 'Pasaporte',
      cliente_doc: 'PE-987654',
      cliente_apellidos: 'Torres Vega',
      cliente_nombres: 'Lucía',
    });
    expect(okPasaporte.ok).toBe(true);
    expect(okPasaporte.identificacion_solicitada).toBe(true);
    expect(okPasaporte.cliente_tipo_doc).toBe('Pasaporte');
    expect(okPasaporte.cliente_doc).toBe('PE-987654');
    expect(okPasaporte.cliente_nombre).toBe('Lucía Torres Vega');
  });

  it('rechaza formatos inválidos de DNI, CE/Pasaporte o tipo de documento no permitido', () => {
    expect(
      validarIdentificacionAdquirenteBoleta({
        totalCentavos: 5000,
        identificacion_solicitada: true,
        cliente_tipo_doc: 'RUC',
        cliente_doc: '20123456789',
        cliente_apellidos: 'Empresa',
        cliente_nombres: 'SAC',
      }).ok
    ).toBe(false);

    expect(
      validarIdentificacionAdquirenteBoleta({
        totalCentavos: 70001,
        cliente_tipo_doc: 'DNI',
        cliente_doc: '1234567', // 7 dígitos
        cliente_apellidos: 'Perez',
        cliente_nombres: 'Juan',
      }).ok
    ).toBe(false);

    expect(
      validarIdentificacionAdquirenteBoleta({
        totalCentavos: 70001,
        cliente_tipo_doc: 'CE',
        cliente_doc: 'AB*12345', // carácter no permitido
        cliente_apellidos: 'Perez',
        cliente_nombres: 'Juan',
      }).ok
    ).toBe(false);
  });
});

describe('[Bloque 3][DEC-VEN-03][DEC-CAJ-02] calcularResumenTurno — Anulación Efectivo vs Extorno Yape', () => {
  it('Anulación devuelta en Efectivo descuenta S/ 25.00 de la gaveta física y conserva el abono en Yape', () => {
    const movimientos = [
      { tipo: 'Apertura', metodo: 'Efectivo', monto: '100.00' },
      { tipo: 'Venta', metodo: 'Yape', monto: '25.00' },
      // Venta Yape anulada devolviendo efectivo de la gaveta:
      { tipo: 'Anulacion', metodo: 'Efectivo', monto: '25.00' },
    ];

    const res = calcularResumenTurno(movimientos);
    expect(res.esperado_efectivo).toBe(75);
    expect(res.esperado_yape).toBe(25);
    expect(res.esperado_efectivo_centavos).toBe(7500);
    expect(res.esperado_yape_centavos).toBe(2500);
  });

  it('Anulación por Extorno_Yape mantiene intacta la gaveta de efectivo (S/ 100.00) y reduce Yape a S/ 0.00', () => {
    const movimientos = [
      { tipo: 'Apertura', metodo_pago: 'Efectivo', monto: '100.00' },
      { tipo: 'Venta', metodo_pago: 'Yape', monto: '25.00' },
      // Extorno digital Yape/Plin:
      { tipo: 'Anulacion', metodo_pago: 'Yape', monto: '25.00' },
    ];

    const res = calcularResumenTurno(movimientos);
    expect(res.esperado_efectivo).toBe(100);
    expect(res.esperado_yape).toBe(0);
    expect(res.esperado_efectivo_centavos).toBe(10000);
    expect(res.esperado_yape_centavos).toBe(0);
  });

  it('calcula ingresos, egresos y decimales en centavos exactos sin errores binarios', () => {
    const movimientos = [
      { tipo: 'Apertura', metodo: 'Efectivo', monto: '100.00' },
      { tipo: 'Ingreso', metodo: 'Efectivo', monto: '20.10' },
      { tipo: 'Venta', metodo: 'Efectivo', monto: '0.20' },
      { tipo: 'Egreso', metodo: 'Efectivo', monto: '15.30' },
      { tipo: 'Venta', metodo: 'Yape', monto: '3.30' },
    ];

    const res = calcularResumenTurno(movimientos);
    expect(res.esperado_efectivo).toBe(105);
    expect(res.esperado_yape).toBe(3.3);
  });
});

// ─── Pruebas de rutas y controladores en Express + modelo en memoria ─────────
describe('[Bloque 3] Rutas y controladores Caja + Ventas (DEC-CAJ-01..03, DEC-VEN-01..03, DEC-CFG-01, DEC-DOC-01)', () => {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'clave-sintetica-pruebas-bloque3-caja-ventas';

  const express = require('express');
  const jwt = require('jsonwebtoken');
  const request = require('supertest');
  const { Op } = require('sequelize');

  const crearEstado = () => ({
    seq: { turno: 0, mov: 0, venta: 0, detalle: 0, consumo: 0, cliente: 0 },
    usuarios: [
      { id: 1, nombre: 'Vendedor Uno', rol: 'Vendedor', activo: true, session_version: 1, sesion_activa: true, motivo_sesion_cerrada: null },
      { id: 2, nombre: 'Admin Uno', rol: 'Administrador', activo: true, session_version: 1, sesion_activa: true, motivo_sesion_cerrada: null },
      { id: 3, nombre: 'Gerente Uno', rol: 'Gerente', activo: true, session_version: 1, sesion_activa: true, motivo_sesion_cerrada: null },
      { id: 4, nombre: 'SuperAdmin Uno', rol: 'SuperAdmin', activo: true, session_version: 1, sesion_activa: true, motivo_sesion_cerrada: null },
    ],
    configuraciones: [
      {
        id: 1,
        nombre_empresa: 'Minimarket Snapshot SAC',
        ruc: '20601234561',
        direccion: 'Av. Lima 123',
        telefono: '01-4445555',
        igv: 18,
        serie_boleta: 'B001',
        serie_factura: 'F001',
        correlativo_boleta: 0,
        correlativo_factura: 0,
        monto_minimo_apertura: '100.00',
        emite_factura: true,
        regimen_tributario: 'Régimen General',
      },
    ],
    productos: [
      { id: 1, nombre: 'Arroz Premium 1kg', marca: 'Costeño', codigo_barras: '7750000001001', precio: '25.00', stock: 50, activo: true, maneja_vencimiento: false },
      { id: 2, nombre: 'Canasta Familiar', marca: 'Minimarket', codigo_barras: '7750000001002', precio: '700.10', stock: 5, activo: true, maneja_vencimiento: false },
      { id: 3, nombre: 'Pack Exacto 700', marca: 'Minimarket', codigo_barras: '7750000001003', precio: '700.00', stock: 5, activo: true, maneja_vencimiento: false },
    ],
    entradas: [
      { id: 1, producto_id: 1, codigo_lote: 'L1', cantidad: 50, cantidad_restante: 50, fecha_vencimiento: null, createdAt: '2026-01-01T10:00:00.000Z' },
      { id: 2, producto_id: 2, codigo_lote: 'L2', cantidad: 5, cantidad_restante: 5, fecha_vencimiento: null, createdAt: '2026-01-01T10:00:00.000Z' },
      { id: 3, producto_id: 3, codigo_lote: 'L3', cantidad: 5, cantidad_restante: 5, fecha_vencimiento: null, createdAt: '2026-01-01T10:00:00.000Z' },
    ],
    turnos: [],
    movimientos: [],
    clientes: [],
    ventas: [],
    detalles: [],
    consumos: [],
    bajas: [],
  });

  let estado = crearEstado();
  const envolver = (reg) => {
    if (!reg) return null;
    const copia = { ...reg };
    copia.save = async () => {
      const { save, ...planos } = copia;
      Object.assign(reg, planos);
      return copia;
    };
    return copia;
  };

  const enriquecerTurno = (t) => {
    if (!t) return null;
    return {
      ...t,
      cajero: estado.usuarios.find((u) => u.id === t.usuario_id) || null,
      aprobador: t.aprobado_por ? estado.usuarios.find((u) => u.id === t.aprobado_por) : null,
      cerrador: t.cerrado_por ? estado.usuarios.find((u) => u.id === t.cerrado_por) : null,
      movimientos: estado.movimientos
        .filter((m) => m.turno_id === t.id)
        .map((m) => ({ ...m, usuario: estado.usuarios.find((u) => u.id === m.usuario_id) || null })),
    };
  };

  const enriquecerVenta = (v) => {
    if (!v) return null;
    return {
      ...v,
      usuario: estado.usuarios.find((u) => u.id === v.usuario_id) || null,
      cliente: v.cliente_id ? estado.clientes.find((c) => c.id === v.cliente_id) : null,
      anulador: v.anulado_por ? estado.usuarios.find((u) => u.id === v.anulado_por) : null,
      verificadorYape: v.yape_verificado_por ? estado.usuarios.find((u) => u.id === v.yape_verificado_por) : null,
      ventaReemplazada: v.venta_reemplazada_id ? estado.ventas.find((x) => x.id === v.venta_reemplazada_id) : null,
      ventaReemplazo: estado.ventas.find((x) => x.venta_reemplazada_id === v.id) || null,
      detalles: estado.detalles
        .filter((d) => d.venta_id === v.id)
        .map((d) => ({ ...d, producto: estado.productos.find((p) => p.id === d.producto_id) })),
    };
  };

  const mockModels = {
    sequelize: {
      async transaction(fn) {
        const snap = structuredClone(estado);
        try {
          return await fn({ LOCK: { UPDATE: 'UPDATE' } });
        } catch (err) {
          estado = snap;
          throw err;
        }
      },
    },
    Usuario: {
      async findByPk(id) {
        return envolver(estado.usuarios.find((u) => u.id === Number(id)));
      },
    },
    Configuracion: {
      async findByPk(id) {
        return envolver(estado.configuraciones.find((c) => c.id === Number(id)));
      },
      async create(d) {
        const n = { id: 1, ...d };
        estado.configuraciones.push(n);
        return envolver(n);
      },
    },
    Turno: {
      async findOne({ where = {} }) {
        const t = estado.turnos.find(
          (x) =>
            (where.id === undefined || x.id === Number(where.id)) &&
            (where.usuario_id === undefined || x.usuario_id === Number(where.usuario_id)) &&
            (where.estado === undefined || x.estado === where.estado)
        );
        return t ? envolver(t) : null;
      },
      async findByPk(id, opts) {
        const t = estado.turnos.find((x) => x.id === Number(id));
        if (!t) return null;
        return opts?.include ? enriquecerTurno(t) : envolver(t);
      },
      async create(datos) {
        const n = {
          id: ++estado.seq.turno,
          fecha_cierre: null,
          monto_esperado_efectivo: null,
          monto_esperado_yape: null,
          monto_contado_efectivo: null,
          monto_contado_yape: null,
          diferencia_efectivo: null,
          diferencia_yape: null,
          observaciones: null,
          aprobado_por: null,
          cerrado_por: null,
          motivo_cierre_forzado: null,
          ...datos,
        };
        estado.turnos.push(n);
        return envolver(n);
      },
    },
    MovimientoCaja: {
      async findAll({ where = {} }) {
        return estado.movimientos
          .filter((m) => where.turno_id === undefined || m.turno_id === Number(where.turno_id))
          .map(envolver);
      },
      async findOne({ where = {} }) {
        const m = estado.movimientos.find(
          (x) =>
            (where.venta_id === undefined || x.venta_id === Number(where.venta_id)) &&
            (where.tipo === undefined || x.tipo === where.tipo)
        );
        return envolver(m);
      },
      async findByPk(id) {
        const m = estado.movimientos.find((x) => x.id === Number(id));
        return m ? { ...m, usuario: estado.usuarios.find((u) => u.id === m.usuario_id) || null } : null;
      },
      async create(datos) {
        const n = { id: ++estado.seq.mov, createdAt: new Date().toISOString(), venta_id: null, ...datos };
        estado.movimientos.push(n);
        return envolver(n);
      },
    },
    Producto: {
      async findByPk(id) {
        return envolver(estado.productos.find((p) => p.id === Number(id)));
      },
    },
    EntradaMercaderia: {
      async findByPk(id) {
        return envolver(estado.entradas.find((e) => e.id === Number(id)));
      },
      async findAll({ where = {} }) {
        return estado.entradas
          .filter((e) => {
            if (where.producto_id !== undefined && e.producto_id !== Number(where.producto_id)) return false;
            if (where.id !== undefined && e.id !== Number(where.id)) return false;
            if (where.cantidad_restante?.[Op.gt] !== undefined && !(e.cantidad_restante > where.cantidad_restante[Op.gt])) return false;
            return true;
          })
          .map(envolver);
      },
    },
    Cliente: {
      rawAttributes: { id: {}, nombre: {}, dni: {}, tipo_documento: {}, apellidos: {}, nombres: {} },
      async findOrCreate({ where, defaults }) {
        let c = estado.clientes.find((x) => x.dni === where.dni);
        let creado = false;
        if (!c) {
          c = { id: ++estado.seq.cliente, dni: where.dni, ...defaults };
          estado.clientes.push(c);
          creado = true;
        }
        return [envolver(c), creado];
      },
    },
    Venta: {
      async findAll({ where = {} }) {
        return estado.ventas
          .filter((v) => where.referencia_pago === undefined || v.referencia_pago === where.referencia_pago)
          .sort((a, b) => b.id - a.id)
          .map(envolver);
      },
      async findByPk(id, opts) {
        const v = estado.ventas.find((x) => x.id === Number(id));
        if (!v) return null;
        return opts?.include ? enriquecerVenta(v) : envolver(v);
      },
      async create(datos) {
        const n = {
          id: ++estado.seq.venta,
          estado: 'Completada',
          createdAt: new Date().toISOString(),
          ...datos,
        };
        estado.ventas.push(n);
        return envolver(n);
      },
    },
    DetalleVenta: {
      async bulkCreate(filas) {
        const creados = filas.map((f) => ({ id: ++estado.seq.detalle, ...f }));
        estado.detalles.push(...creados);
        return creados.map(envolver);
      },
    },
    ConsumoLote: {
      async bulkCreate(filas) {
        const creados = filas.map((f) => ({ id: ++estado.seq.consumo, ...f }));
        estado.consumos.push(...creados);
        return creados.map(envolver);
      },
      async findAll({ where = {} }) {
        return estado.consumos
          .filter((c) => {
            if (where.detalle_venta_id !== undefined && c.detalle_venta_id !== Number(where.detalle_venta_id)) return false;
            if (where.tipo !== undefined && c.tipo !== where.tipo) return false;
            return true;
          })
          .map((c) => {
            const w = envolver(c);
            w.destroy = async () => {
              estado.consumos = estado.consumos.filter((x) => x.id !== c.id);
            };
            return w;
          });
      },
      async destroy({ where = {} }) {
        estado.consumos = estado.consumos.filter(
          (c) => !(where.detalle_venta_id !== undefined && c.detalle_venta_id === Number(where.detalle_venta_id))
        );
      },
    },
    BajaInventario: {
      async create(datos) {
        const n = { id: estado.bajas.length + 1, ...datos };
        estado.bajas.push(n);
        return envolver(n);
      },
    },
  };

  const rutaModelos = require.resolve('../../server/models');
  require.cache[rutaModelos] = {
    id: rutaModelos,
    filename: rutaModelos,
    loaded: true,
    exports: mockModels,
  };

  const cajaRoutes = require('../../server/routes/caja.routes');
  const ventaRoutes = require('../../server/routes/venta.routes');

  const app = express();
  app.locals.cobrosHistoricos = true;
  app.use(express.json());
  app.use('/api/caja', cajaRoutes);
  app.use('/api/ventas', ventaRoutes);

  const tokenDe = (uid) => jwt.sign({ id: uid, sv: 1 }, process.env.JWT_SECRET, { expiresIn: '1h' });

  it('DEC-CAJ-01..03: apertura 99.99->400 / 100.00->201, Egreso 403 Vendedor / 201 Admin en turno ajeno, segregación 403 propio turno', async () => {
    estado = crearEstado();
    const tokVen = tokenDe(1);
    const tokAdm = tokenDe(2);
    const tokGer = tokenDe(3);

    // Rechazar centavos no múltiplos de S/ 0.10 en apertura (99.77 -> 400)
    const rCentavos = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({ monto_apertura: 99.77 });
    expect(rCentavos.status).toBe(400);

    // DEC-CAJ-01: 99.90 -> 400, 100.00 -> 201
    const r99 = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({ monto_apertura: 99.9 });
    expect(r99.status).toBe(400);

    const r100 = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({ monto_apertura: 100.0 });
    expect(r100.status).toBe(201);
    const turnoVenId = r100.body.id;

    // DEC-CAJ-02: Vendedor puede Ingreso (201), pero NO Egreso (403)
    const ingVen = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({ tipo: 'Ingreso', monto: 20, descripcion: 'Refuerzo sencillo' });
    expect(ingVen.status).toBe(201);

    const egrVen = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({ tipo: 'Egreso', monto: 10, descripcion: 'Intento no autorizado' });
    expect(egrVen.status).toBe(403);

    // Rechazar centavos no múltiplos de S/ 0.10 en movimiento (10.05 -> 400)
    const movCentavos = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({ tipo: 'Ingreso', monto: 10.05, descripcion: 'Centavos no permitidos' });
    expect(movCentavos.status).toBe(400);

    // Administrador puede Egreso sobre turno abierto de otro cajero vía turno_id (201) y rechaza exceso (400)
    const egrAdmExceso = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${tokAdm}`)
      .send({ tipo: 'Egreso', turno_id: turnoVenId, monto: 120.1, motivo: 'Exceso gaveta' });
    expect(egrAdmExceso.status).toBe(400);

    const egrAdmOk = await request(app)
      .post('/api/caja/movimientos')
      .set('Authorization', `Bearer ${tokAdm}`)
      .send({ tipo: 'Egreso', turno_id: turnoVenId, monto: 20, motivo: 'Retiro caja fuerte' });
    expect(egrAdmOk.status).toBe(201);

    // DEC-CAJ-03: Admin abre su propio turno -> NO puede forzar cierre ni aprobar el suyo (403)
    const turnoAdmRes = await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${tokAdm}`)
      .send({ monto_apertura: 100 });
    expect(turnoAdmRes.status).toBe(201);
    const turnoAdmId = turnoAdmRes.body.id;

    const autoForzado = await request(app)
      .patch(`/api/caja/${turnoAdmId}/cerrar-forzado`)
      .set('Authorization', `Bearer ${tokAdm}`)
      .send({ monto_contado_efectivo: 100, monto_contado_yape: 0, motivo: 'Intento propio' });
    expect(autoForzado.status).toBe(403);

    // Admin sí puede cerrar normalmente su turno, pero NO auto-aprobarlo (403); Gerente sí lo aprueba (200)
    const cierrePropio = await request(app)
      .post('/api/caja/cerrar')
      .set('Authorization', `Bearer ${tokAdm}`)
      .send({ monto_contado_efectivo: 100, monto_contado_yape: 0 });
    expect(cierrePropio.status).toBe(200);

    const autoAprobar = await request(app)
      .patch(`/api/caja/${turnoAdmId}/aprobar`)
      .set('Authorization', `Bearer ${tokAdm}`);
    expect(autoAprobar.status).toBe(403);

    const aprobarGerente = await request(app)
      .patch(`/api/caja/${turnoAdmId}/aprobar`)
      .set('Authorization', `Bearer ${tokGer}`);
    expect(aprobarGerente.status).toBe(200);
  });

  it('DEC-VEN-01..03, DEC-DOC-01, DEC-CFG-01: Yape sin auto-verificar, conciliación RBAC, devoluciones, reutilización controlada, Art. 8.3.10 y bloqueo de Factura', async () => {
    estado = crearEstado();
    const tokVen = tokenDe(1);
    const tokAdm = tokenDe(2);
    const tokGer = tokenDe(3);

    await request(app)
      .post('/api/caja/abrir')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({ monto_apertura: 100 });

    // 1. Venta Yape con ceros a la izquierda ('004125') nace yape_verificado=false y snapshots inmutables
    const vYape1 = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({
        metodo_pago: 'Yape',
        yape_verificado: true, // backend debe ignorarlo y dejarlo false
        referencia_pago: '004125',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 1, cantidad: 1 }],
      });
    expect(vYape1.status).toBe(201);
    expect(vYape1.body.referencia_pago).toBe('004125');
    expect(vYape1.body.yape_verificado).toBe(false);
    expect(vYape1.body.estado_abono_yape).toBe('vigente');
    expect(vYape1.body.emisor_nombre_snapshot).toBe('Minimarket Snapshot SAC');
    expect(vYape1.body.igv_porcentaje_snapshot).toBe(18);
    expect(vYape1.body.detalles[0].producto_nombre_snapshot).toBe('Arroz Premium 1kg');

    // 2. Conciliar Yape: Vendedor -> 403; Gerente -> 200
    const verifVen = await request(app)
      .patch(`/api/ventas/${vYape1.body.id}/verificar-yape`)
      .set('Authorization', `Bearer ${tokVen}`);
    expect(verifVen.status).toBe(403);

    const verifGer = await request(app)
      .patch(`/api/ventas/${vYape1.body.id}/verificar-yape`)
      .set('Authorization', `Bearer ${tokGer}`);
    expect(verifGer.status).toBe(200);
    expect(verifGer.body.yape_verificado).toBe(true);
    expect(verifGer.body.verificadorYape?.nombre).toBe('Gerente Uno');

    // 3. Duplicar referencia activa -> 400
    const dupActiva = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '004125',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 1, cantidad: 1 }],
      });
    expect(dupActiva.status).toBe(400);

    // 4. Anular con Reutilizar_Abono -> abono sigue 'vigente', permite 1 reemplazo y bloquea un 3er intento
    const anulReut = await request(app)
      .patch(`/api/ventas/${vYape1.body.id}/anular`)
      .set('Authorization', `Bearer ${tokAdm}`)
      .send({
        motivo: 'Error en producto escaneado',
        metodo_devolucion: 'Reutilizar_Abono',
        detalles: vYape1.body.detalles.map((d) => ({ id: d.id, reponer_stock: true })),
      });
    expect(anulReut.status).toBe(200);
    expect(anulReut.body.estado_abono_yape).toBe('vigente');
    expect(anulReut.body.metodo_devolucion).toBe('Reutilizar_Abono');

    const vReemplazo = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '004125',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 1, cantidad: 1 }],
      });
    expect(vReemplazo.status).toBe(201);
    expect(vReemplazo.body.venta_reemplazada_id).toBe(vYape1.body.id);
    expect(estado.ventas.find((v) => v.id === vYape1.body.id).estado_abono_yape).toBe('reutilizado');

    // 5. Anular con devolución en Efectivo -> baja gaveta en 25 y PROHÍBE reutilizar referencia
    const vYape2 = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '009999',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 1, cantidad: 1 }],
      });
    expect(vYape2.status).toBe(201);

    const anulEfectivo = await request(app)
      .patch(`/api/ventas/${vYape2.body.id}/anular`)
      .set('Authorization', `Bearer ${tokAdm}`)
      .send({
        motivo: 'Devolución en efectivo al cliente',
        metodo_devolucion: 'Efectivo',
        detalles: vYape2.body.detalles.map((d) => ({ id: d.id, reponer_stock: true })),
      });
    expect(anulEfectivo.status).toBe(200);
    expect(anulEfectivo.body.estado_abono_yape).toBe('devuelto');
    expect(anulEfectivo.body.metodo_devolucion).toBe('Efectivo');

    // Gaveta bajó de 100 a 75
    const resumen = calcularResumenTurno(estado.movimientos);
    expect(resumen.esperado_efectivo).toBe(75);

    // Reutilizar '009999' tras devolución -> 400
    const reusoProhibido = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '009999',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 1, cantidad: 1 }],
      });
    expect(reusoProhibido.status).toBe(400);

    // 6. Art. 8.3.10: S/ 700.00 sin ID -> 201; S/ 700.01 sin ID -> 400; S/ 700.01 con CE+apellidos+nombres -> 201 + upsert Cliente
    const bol700 = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '700000',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 3, cantidad: 1 }],
      });
    expect(bol700.status).toBe(201);

    const bol70001SinId = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '700001',
        tipo_comprobante: 'Boleta',
        items: [{ producto_id: 2, cantidad: 1 }],
      });
    expect(bol70001SinId.status).toBe(400);

    const bol70001ConId = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '700001',
        tipo_comprobante: 'Boleta',
        cliente_tipo_doc: 'CE',
        cliente_doc: '001234567',
        cliente_apellidos: 'Mendoza López',
        cliente_nombres: 'Sofía',
        prueba_identidad: pruebaIdentidadSintetica(tokVen, 'CE', '001234567', 'Sofía', 'Mendoza López'),
        items: [{ producto_id: 2, cantidad: 1 }],
      });
    expect(bol70001ConId.status).toBe(201);
    expect(bol70001ConId.body.cliente_tipo_doc).toBe('CE');
    expect(bol70001ConId.body.cliente_doc).toBe('001234567');
    expect(estado.clientes.some((c) => c.dni === '001234567' && c.tipo_documento === 'CE')).toBe(true);

    // 7. DEC-CFG-01: Factura bloqueada cuando config.emite_factura === false -> 400
    estado.configuraciones[0].emite_factura = false;
    const facBloqueada = await request(app)
      .post('/api/ventas')
      .set('Authorization', `Bearer ${tokVen}`)
      .send({
        metodo_pago: 'Yape',
        referencia_pago: '888888',
        tipo_comprobante: 'Factura',
        cliente_ruc: '20601234561',
        items: [{ producto_id: 1, cantidad: 1 }],
      });
    expect(facBloqueada.status).toBe(400);
    expect(facBloqueada.body.mensaje).toMatch(/no habilita la emisión de Facturas/i);
  });
});
