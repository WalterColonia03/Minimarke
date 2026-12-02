-- 0005_bloque3_auth_clientes_config.down.sql
-- Revierte las columnas y restricciones agregadas por 0005_bloque3_auth_clientes_config.sql.
-- Nota PostgreSQL: no existe ALTER TYPE ... DROP VALUE para eliminar un valor individual
-- de enum_usuarios_motivo_sesion_cerrada sin recrear el tipo; se conserva de forma segura
-- porque el script .sql usa ADD VALUE IF NOT EXISTS (ciclo up -> down -> up 100% idempotente).

ALTER TABLE "configuracion"
  DROP CONSTRAINT IF EXISTS "configuracion_regimen_tributario_check",
  DROP CONSTRAINT IF EXISTS "configuracion_monto_minimo_apertura_check",
  DROP COLUMN IF EXISTS "regimen_tributario",
  DROP COLUMN IF EXISTS "emite_factura",
  DROP COLUMN IF EXISTS "monto_minimo_apertura";

ALTER TABLE "clientes"
  DROP CONSTRAINT IF EXISTS "clientes_tipo_documento_check",
  DROP COLUMN IF EXISTS "nombres",
  DROP COLUMN IF EXISTS "apellidos",
  DROP COLUMN IF EXISTS "tipo_documento";

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "clientes" WHERE "dni" IS NOT NULL AND LENGTH("dni") > 8
  ) THEN
    ALTER TABLE "clientes" ALTER COLUMN "dni" TYPE VARCHAR(8);
  END IF;
END $$;
