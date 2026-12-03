-- 0007_cierre_flow_pasarela.down.sql
-- Revierte tabla pagos_flow y columnas de Flow Perú en ventas.
-- Nota PostgreSQL: no existe ALTER TYPE ... DROP VALUE para eliminar un valor individual
-- de enum_ventas_metodo_pago / enum_movimientos_caja_metodo sin recrear los tipos;
-- se conservan de forma segura porque el script .sql usa ADD VALUE IF NOT EXISTS
-- (ciclo up -> down -> up 100% idempotente).

DROP INDEX IF EXISTS "idx_pagos_flow_turno_estado";
DROP INDEX IF EXISTS "pagos_flow_idempotency_key_unique";
DROP TABLE IF EXISTS "pagos_flow";

DROP INDEX IF EXISTS "ventas_flow_order_completada_unique";

ALTER TABLE "ventas"
  DROP CONSTRAINT IF EXISTS "ventas_metodo_devolucion_check";

ALTER TABLE "ventas"
  ADD CONSTRAINT "ventas_metodo_devolucion_check"
  CHECK ("metodo_devolucion" IS NULL OR "metodo_devolucion" IN ('Efectivo', 'Extorno_Yape', 'Reutilizar_Abono'));

ALTER TABLE "ventas"
  DROP COLUMN IF EXISTS "flow_reembolso_estado",
  DROP COLUMN IF EXISTS "flow_reembolso_id",
  DROP COLUMN IF EXISTS "flow_medio_pago",
  DROP COLUMN IF EXISTS "flow_commerce_order",
  DROP COLUMN IF EXISTS "flow_order";
