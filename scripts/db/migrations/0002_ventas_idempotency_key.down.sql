-- 0002_ventas_idempotency_key.down.sql
-- Revierte la columna e índice de idempotencia en ventas.

DROP INDEX IF EXISTS "ventas_idempotency_key_unique";

ALTER TABLE "ventas"
  DROP COLUMN IF EXISTS "idempotency_key";
