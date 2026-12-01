-- 0001_initial_schema.sql
-- Esquema inicial versionado de Minimarket (16 tablas, 12 ENUMs, FKs, índice único parcial y CHECK).
-- Reemplaza el uso de sequelize.sync({ alter: true }) en arranque (CHG-02 / H-TEC-01).

-- ─── Tipos ENUM PostgreSQL (idempotentes) ─────────────────────────────────────
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_usuarios_rol') THEN
    CREATE TYPE "enum_usuarios_rol" AS ENUM ('Administrador', 'Vendedor', 'Almacenero', 'Gerente', 'SuperAdmin');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_usuarios_motivo_sesion_cerrada') THEN
    CREATE TYPE "enum_usuarios_motivo_sesion_cerrada" AS ENUM (
      'Cambio de contraseña',
      'Cierre forzado por SuperAdmin',
      'Nuevo inicio de sesión en otro dispositivo'
    );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_turnos_estado') THEN
    CREATE TYPE "enum_turnos_estado" AS ENUM ('Abierto', 'Cerrado');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_ventas_metodo_pago') THEN
    CREATE TYPE "enum_ventas_metodo_pago" AS ENUM ('Efectivo', 'Yape');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_ventas_tipo_comprobante') THEN
    CREATE TYPE "enum_ventas_tipo_comprobante" AS ENUM ('Boleta', 'Factura');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_ventas_estado') THEN
    CREATE TYPE "enum_ventas_estado" AS ENUM ('Completada', 'Anulada');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_movimientos_caja_tipo') THEN
    CREATE TYPE "enum_movimientos_caja_tipo" AS ENUM ('Apertura', 'Venta', 'Ingreso', 'Egreso', 'Anulacion');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_movimientos_caja_metodo') THEN
    CREATE TYPE "enum_movimientos_caja_metodo" AS ENUM ('Efectivo', 'Yape', 'NA');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_solicitudes_reposicion_estado') THEN
    CREATE TYPE "enum_solicitudes_reposicion_estado" AS ENUM ('Pendiente', 'Aprobada', 'Rechazada', 'Completada');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_bajas_inventario_motivo') THEN
    CREATE TYPE "enum_bajas_inventario_motivo" AS ENUM (
      'Vencido',
      'Dañado',
      'Robo o faltante',
      'Consumo interno',
      'Error de registro',
      'Otro'
    );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_consumos_lote_tipo') THEN
    CREATE TYPE "enum_consumos_lote_tipo" AS ENUM ('Venta', 'Baja', 'Ajuste');
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_logs_acceso_tipo') THEN
    CREATE TYPE "enum_logs_acceso_tipo" AS ENUM ('Login', 'Logout', 'Otro');
  END IF;
END $$;

-- ─── Tablas maestras ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "usuarios" (
  "id" SERIAL PRIMARY KEY,
  "nombre" VARCHAR(255) NOT NULL,
  "email" VARCHAR(255) NOT NULL UNIQUE,
  "password_hash" VARCHAR(255) NOT NULL,
  "rol" "enum_usuarios_rol" NOT NULL,
  "activo" BOOLEAN DEFAULT true,
  "reset_code" VARCHAR(255),
  "reset_expiry" TIMESTAMPTZ,
  "reset_used" BOOLEAN DEFAULT false,
  "intentos_fallidos" INTEGER DEFAULT 0,
  "bloqueo_hasta" TIMESTAMPTZ,
  "session_version" INTEGER NOT NULL DEFAULT 0,
  "motivo_sesion_cerrada" "enum_usuarios_motivo_sesion_cerrada",
  "sesion_activa" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "categorias" (
  "id" SERIAL PRIMARY KEY,
  "nombre" VARCHAR(255) NOT NULL UNIQUE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "proveedores" (
  "id" SERIAL PRIMARY KEY,
  "nombre" VARCHAR(255) NOT NULL,
  "ruc" VARCHAR(11) NOT NULL UNIQUE,
  "contacto" VARCHAR(255),
  "activo" BOOLEAN DEFAULT true,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "clientes" (
  "id" SERIAL PRIMARY KEY,
  "nombre" VARCHAR(255) NOT NULL,
  "dni" VARCHAR(8) UNIQUE,
  "email" VARCHAR(255),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "configuracion" (
  "id" INTEGER PRIMARY KEY DEFAULT 1,
  "nombre_empresa" VARCHAR(255) NOT NULL DEFAULT 'EMPRESA DE PRUEBA',
  "ruc" VARCHAR(11) NOT NULL DEFAULT '99999999999',
  "direccion" VARCHAR(255) NOT NULL DEFAULT 'Av. Prueba 000, Ciudad',
  "telefono" VARCHAR(255) NOT NULL DEFAULT '000-000000',
  "igv" INTEGER NOT NULL DEFAULT 18,
  "serie_boleta" VARCHAR(4) NOT NULL DEFAULT 'B001',
  "serie_factura" VARCHAR(4) NOT NULL DEFAULT 'F001',
  "correlativo_boleta" INTEGER NOT NULL DEFAULT 0,
  "correlativo_factura" INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS "productos" (
  "id" SERIAL PRIMARY KEY,
  "nombre" VARCHAR(255) NOT NULL,
  "marca" VARCHAR(255) NOT NULL,
  "categoria_id" INTEGER REFERENCES "categorias" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "precio" NUMERIC(10, 2) NOT NULL,
  "stock" INTEGER DEFAULT 0 CONSTRAINT "stock_no_negativo" CHECK ("stock" >= 0),
  "proveedor_id" INTEGER REFERENCES "proveedores" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "codigo_barras" VARCHAR(255) UNIQUE,
  "activo" BOOLEAN DEFAULT true,
  "maneja_vencimiento" BOOLEAN NOT NULL DEFAULT true,
  "costo_promedio" NUMERIC(10, 2),
  "stock_minimo" INTEGER,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Caja y Ventas ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "turnos" (
  "id" SERIAL PRIMARY KEY,
  "usuario_id" INTEGER NOT NULL REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "monto_apertura" NUMERIC(10, 2) NOT NULL DEFAULT 0,
  "estado" "enum_turnos_estado" NOT NULL DEFAULT 'Abierto',
  "fecha_apertura" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "fecha_cierre" TIMESTAMPTZ,
  "monto_esperado_efectivo" NUMERIC(10, 2),
  "monto_esperado_yape" NUMERIC(10, 2),
  "monto_contado_efectivo" NUMERIC(10, 2),
  "monto_contado_yape" NUMERIC(10, 2),
  "diferencia_efectivo" NUMERIC(10, 2),
  "diferencia_yape" NUMERIC(10, 2),
  "observaciones" TEXT,
  "aprobado_por" INTEGER REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "cerrado_por" INTEGER REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "motivo_cierre_forzado" VARCHAR(255)
);

CREATE UNIQUE INDEX IF NOT EXISTS "turnos_usuario_abierto_unico"
  ON "turnos" ("usuario_id")
  WHERE ("estado" = 'Abierto');

CREATE TABLE IF NOT EXISTS "ventas" (
  "id" SERIAL PRIMARY KEY,
  "usuario_id" INTEGER NOT NULL REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "cliente_id" INTEGER REFERENCES "clientes" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "turno_id" INTEGER REFERENCES "turnos" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "metodo_pago" "enum_ventas_metodo_pago" NOT NULL,
  "monto_total" NUMERIC(10, 2) NOT NULL,
  "monto_recibido" NUMERIC(10, 2),
  "monto_yape" NUMERIC(10, 2),
  "monto_efectivo" NUMERIC(10, 2),
  "vuelto" NUMERIC(10, 2),
  "tipo_comprobante" "enum_ventas_tipo_comprobante" DEFAULT 'Boleta',
  "numero_comprobante" INTEGER,
  "serie_comprobante" VARCHAR(4),
  "cliente_dni" VARCHAR(8),
  "cliente_ruc" VARCHAR(11),
  "cliente_razon_social" VARCHAR(255),
  "cliente_direccion" VARCHAR(255),
  "yape_verificado" BOOLEAN DEFAULT false,
  "yape_verificado_por" INTEGER,
  "yape_verificado_en" TIMESTAMPTZ,
  "referencia_pago" VARCHAR(6) UNIQUE,
  "estado" "enum_ventas_estado" NOT NULL DEFAULT 'Completada',
  "motivo_anulacion" VARCHAR(255),
  "anulado_por" INTEGER REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "anulado_en" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "detalle_ventas" (
  "id" SERIAL PRIMARY KEY,
  "venta_id" INTEGER NOT NULL REFERENCES "ventas" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  "producto_id" INTEGER NOT NULL REFERENCES "productos" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "cantidad" INTEGER NOT NULL,
  "precio_unitario" NUMERIC(10, 2) NOT NULL,
  "subtotal" NUMERIC(10, 2) NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "movimientos_caja" (
  "id" SERIAL PRIMARY KEY,
  "turno_id" INTEGER NOT NULL REFERENCES "turnos" ("id") ON UPDATE CASCADE ON DELETE CASCADE,
  "tipo" "enum_movimientos_caja_tipo" NOT NULL,
  "descripcion" VARCHAR(255),
  "metodo" "enum_movimientos_caja_metodo" NOT NULL DEFAULT 'NA',
  "monto" NUMERIC(10, 2) NOT NULL,
  "venta_id" INTEGER REFERENCES "ventas" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "usuario_id" INTEGER NOT NULL REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Inventario, Lotes y Abastecimiento ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS "solicitudes_reposicion" (
  "id" SERIAL PRIMARY KEY,
  "producto_id" INTEGER NOT NULL REFERENCES "productos" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "cantidad" INTEGER NOT NULL,
  "estado" "enum_solicitudes_reposicion_estado" DEFAULT 'Pendiente',
  "proveedor_id" INTEGER REFERENCES "proveedores" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "fecha_estimada" DATE,
  "motivo_rechazo" VARCHAR(255),
  "usuario_solicitante_id" INTEGER NOT NULL REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "usuario_aprobador_id" INTEGER REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "solicitud_origen_id" INTEGER REFERENCES "solicitudes_reposicion" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "ajustes_inventario" (
  "id" SERIAL PRIMARY KEY,
  "producto_id" INTEGER NOT NULL REFERENCES "productos" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "cantidad_sistema" INTEGER NOT NULL,
  "cantidad_contada" INTEGER NOT NULL,
  "diferencia" INTEGER NOT NULL,
  "observaciones" VARCHAR(255),
  "usuario_id" INTEGER NOT NULL REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "entradas_mercaderia" (
  "id" SERIAL PRIMARY KEY,
  "producto_id" INTEGER NOT NULL REFERENCES "productos" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "proveedor_id" INTEGER REFERENCES "proveedores" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "cantidad" INTEGER NOT NULL,
  "cantidad_restante" INTEGER NOT NULL,
  "usuario_id" INTEGER NOT NULL REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "solicitud_id" INTEGER REFERENCES "solicitudes_reposicion" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "ajuste_id" INTEGER REFERENCES "ajustes_inventario" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "fecha_vencimiento" DATE,
  "codigo_lote" VARCHAR(255),
  "costo_unitario" NUMERIC(10, 2),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "bajas_inventario" (
  "id" SERIAL PRIMARY KEY,
  "producto_id" INTEGER NOT NULL REFERENCES "productos" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "cantidad" INTEGER NOT NULL,
  "motivo" "enum_bajas_inventario_motivo" NOT NULL,
  "motivo_detalle" VARCHAR(255),
  "usuario_id" INTEGER NOT NULL REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "venta_id" INTEGER REFERENCES "ventas" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "consumos_lote" (
  "id" SERIAL PRIMARY KEY,
  "entrada_id" INTEGER NOT NULL REFERENCES "entradas_mercaderia" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "cantidad" INTEGER NOT NULL,
  "tipo" "enum_consumos_lote_tipo" NOT NULL,
  "detalle_venta_id" INTEGER REFERENCES "detalle_ventas" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "baja_id" INTEGER REFERENCES "bajas_inventario" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "ajuste_id" INTEGER REFERENCES "ajustes_inventario" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─── Auditoría de accesos ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "logs_acceso" (
  "id" SERIAL PRIMARY KEY,
  "usuario_id" INTEGER NOT NULL REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "nombre_usuario" VARCHAR(255) NOT NULL,
  "rol" VARCHAR(255) NOT NULL,
  "tipo" "enum_logs_acceso_tipo" NOT NULL DEFAULT 'Login',
  "fecha_hora" TIMESTAMPTZ DEFAULT NOW(),
  "detalle" VARCHAR(255)
);
