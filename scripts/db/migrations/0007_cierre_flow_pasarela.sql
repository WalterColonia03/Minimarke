-- 0007_cierre_flow_pasarela.sql
-- Blindaje final + Integración Pasarela Digital Flow Perú:
-- 1. Agrega 'Flow' a enum_ventas_metodo_pago y enum_movimientos_caja_metodo.
-- 2. Extiende tabla ventas con metadatos verificados de Flow Perú y amplía
--    ventas_metodo_devolucion_check con 'Reembolso_Flow'.
-- 3. Crea índice único parcial ventas_flow_order_completada_unique.
-- 4. Crea tabla transaccional pagos_flow para órdenes, webhooks idempotentes,
--    estado Conflicto (stock/turno agotado durante checkout) y reembolsos.

ALTER TYPE "enum_ventas_metodo_pago" ADD VALUE IF NOT EXISTS 'Flow';
ALTER TYPE "enum_movimientos_caja_metodo" ADD VALUE IF NOT EXISTS 'Flow';

ALTER TABLE "ventas"
  ADD COLUMN IF NOT EXISTS "flow_order" INTEGER,
  ADD COLUMN IF NOT EXISTS "flow_commerce_order" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "flow_medio_pago" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "flow_reembolso_id" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "flow_reembolso_estado" VARCHAR(30);

ALTER TABLE "ventas"
  DROP CONSTRAINT IF EXISTS "ventas_metodo_devolucion_check";

ALTER TABLE "ventas"
  ADD CONSTRAINT "ventas_metodo_devolucion_check"
  CHECK ("metodo_devolucion" IS NULL OR "metodo_devolucion" IN ('Efectivo', 'Extorno_Yape', 'Reutilizar_Abono', 'Reembolso_Flow'));

CREATE UNIQUE INDEX IF NOT EXISTS "ventas_flow_order_completada_unique"
  ON "ventas" ("flow_order")
  WHERE ("flow_order" IS NOT NULL AND "estado" = 'Completada');

CREATE TABLE IF NOT EXISTS "pagos_flow" (
  "id" SERIAL PRIMARY KEY,
  "usuario_id" INTEGER NOT NULL REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "turno_id" INTEGER NOT NULL REFERENCES "turnos" ("id") ON UPDATE CASCADE ON DELETE RESTRICT,
  "venta_id" INTEGER REFERENCES "ventas" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  "commerce_order" VARCHAR(64) NOT NULL UNIQUE,
  "flow_token" VARCHAR(128) NOT NULL UNIQUE,
  "flow_order" INTEGER,
  "checkout_url" VARCHAR(512) NOT NULL,
  "monto" NUMERIC(10, 2) NOT NULL CHECK ("monto" > 0),
  "moneda" VARCHAR(10) NOT NULL DEFAULT 'PEN',
  "email_pagador" VARCHAR(255) NOT NULL,
  "estado" VARCHAR(30) NOT NULL DEFAULT 'Pendiente' CHECK ("estado" IN ('Pendiente', 'Pagado', 'Rechazado', 'Anulado', 'Conflicto', 'Reembolsado')),
  "flow_status" INTEGER,
  "flow_medio_pago" VARCHAR(80),
  "motivo_conflicto" VARCHAR(255),
  "flow_reembolso_id" VARCHAR(64),
  "flow_reembolso_estado" VARCHAR(30),
  "idempotency_key" VARCHAR(100),
  "payload_venta" JSONB NOT NULL,
  "confirmado_en" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS "pagos_flow_idempotency_key_unique"
  ON "pagos_flow" ("idempotency_key")
  WHERE ("idempotency_key" IS NOT NULL);

CREATE INDEX IF NOT EXISTS "idx_pagos_flow_turno_estado"
  ON "pagos_flow" ("turno_id", "estado");
