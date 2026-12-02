-- 0002_ventas_idempotency_key.sql
-- Agrega clave de idempotencia opcional en ventas con índice único parcial (CHG-07).

ALTER TABLE "ventas"
  ADD COLUMN IF NOT EXISTS "idempotency_key" VARCHAR(100);

CREATE UNIQUE INDEX IF NOT EXISTS "ventas_idempotency_key_unique"
  ON "ventas" ("idempotency_key")
  WHERE ("idempotency_key" IS NOT NULL);
