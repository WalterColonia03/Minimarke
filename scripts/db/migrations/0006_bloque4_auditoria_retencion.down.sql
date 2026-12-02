-- 0006_bloque4_auditoria_retencion.down.sql
-- Revierte los cambios de auditoría, privacidad y retención aplicados en 0006_bloque4_auditoria_retencion.sql.
-- Reversión limpia e idempotente (up -> down -> up).

DROP INDEX IF EXISTS "idx_logs_acceso_accion";
DROP INDEX IF EXISTS "idx_logs_acceso_fecha_hora_desc";
DROP INDEX IF EXISTS "idx_logs_acceso_categoria_retencion_hasta";

ALTER TABLE "logs_acceso"
  DROP CONSTRAINT IF EXISTS "logs_acceso_categoria_retencion_check",
  DROP CONSTRAINT IF EXISTS "logs_acceso_resultado_check",
  DROP COLUMN IF EXISTS "detalle_tecnico",
  DROP COLUMN IF EXISTS "retener_hasta",
  DROP COLUMN IF EXISTS "categoria_retencion",
  DROP COLUMN IF EXISTS "resultado",
  DROP COLUMN IF EXISTS "registro_id",
  DROP COLUMN IF EXISTS "entidad",
  DROP COLUMN IF EXISTS "ip",
  DROP COLUMN IF EXISTS "accion";

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'enum_logs_acceso_tipo') THEN
    CREATE TYPE "enum_logs_acceso_tipo" AS ENUM ('Login', 'Logout', 'Otro');
  END IF;
END $$;

UPDATE "logs_acceso"
SET "tipo" = 'Otro'
WHERE "tipo" IS NULL OR "tipo" NOT IN ('Login', 'Logout', 'Otro');

ALTER TABLE "logs_acceso"
  ALTER COLUMN "tipo" DROP DEFAULT,
  ALTER COLUMN "tipo" TYPE "enum_logs_acceso_tipo" USING "tipo"::"enum_logs_acceso_tipo",
  ALTER COLUMN "tipo" SET DEFAULT 'Login';

UPDATE "logs_acceso" SET "nombre_usuario" = 'Sin identificar' WHERE "nombre_usuario" IS NULL;
UPDATE "logs_acceso" SET "rol" = 'Sin identificar' WHERE "rol" IS NULL;

ALTER TABLE "logs_acceso"
  ALTER COLUMN "nombre_usuario" DROP DEFAULT,
  ALTER COLUMN "nombre_usuario" SET NOT NULL,
  ALTER COLUMN "rol" DROP DEFAULT,
  ALTER COLUMN "rol" SET NOT NULL;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM "logs_acceso" WHERE "usuario_id" IS NULL) THEN
    ALTER TABLE "logs_acceso" ALTER COLUMN "usuario_id" SET NOT NULL;
  END IF;
END $$;
