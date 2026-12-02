-- 0006_bloque4_auditoria_retencion.sql
-- Bloque 4 (DEC-LOG-01 · Opción D · Art. 46.3 Reglamento Ley N.° 29733 — D.S. N.° 016-2024-JUS):
-- 1. Permite usuario_id NULL (y defaults seguros en nombre_usuario/rol) para registrar
--    intentos fallidos sobre cuentas inexistentes sin almacenar correos sin validar.
-- 2. Convierte tipo desde ENUM rígido de 3 valores a VARCHAR(60) y agrega columna
--    canónica accion VARCHAR(60) NOT NULL para el catálogo completo de eventos auditables.
-- 3. Agrega columnas de trazabilidad, privacidad y retención diferenciada:
--    ip, entidad, registro_id, resultado, categoria_retencion, retener_hasta, detalle_tecnico.
-- 4. Agrega restricciones CHECK e índices para consulta inmediata y depuración controlada.

ALTER TABLE "logs_acceso"
  ALTER COLUMN "usuario_id" DROP NOT NULL,
  ALTER COLUMN "nombre_usuario" DROP NOT NULL,
  ALTER COLUMN "nombre_usuario" SET DEFAULT 'Sin identificar',
  ALTER COLUMN "rol" DROP NOT NULL,
  ALTER COLUMN "rol" SET DEFAULT 'Sin identificar';

ALTER TABLE "logs_acceso"
  ALTER COLUMN "tipo" DROP DEFAULT,
  ALTER COLUMN "tipo" TYPE VARCHAR(60) USING "tipo"::text,
  ALTER COLUMN "tipo" SET DEFAULT 'Otro';

ALTER TABLE "logs_acceso"
  ADD COLUMN IF NOT EXISTS "accion" VARCHAR(60),
  ADD COLUMN IF NOT EXISTS "ip" VARCHAR(45),
  ADD COLUMN IF NOT EXISTS "entidad" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "registro_id" VARCHAR(64),
  ADD COLUMN IF NOT EXISTS "resultado" VARCHAR(20) NOT NULL DEFAULT 'exito',
  ADD COLUMN IF NOT EXISTS "categoria_retencion" VARCHAR(30) NOT NULL DEFAULT 'datos_personales_art46_3',
  ADD COLUMN IF NOT EXISTS "retener_hasta" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "detalle_tecnico" VARCHAR(255);

-- Backfill de registros históricos:
-- - accion: normalizada desde tipo histórico ('Login' -> 'login', 'Logout' -> 'logout', resto -> 'otro').
-- - retener_hasta: mínimo legal Art. 46.3 (fecha_hora + 2 años).
-- - detalle_tecnico: copia acotada de detalle histórico cuando exista.
UPDATE "logs_acceso"
SET "accion" = CASE
  WHEN LOWER(COALESCE("tipo", '')) = 'login' THEN 'login'
  WHEN LOWER(COALESCE("tipo", '')) = 'logout' THEN 'logout'
  WHEN "tipo" IS NOT NULL AND TRIM("tipo") <> '' THEN LOWER(LEFT(TRIM("tipo"), 60))
  ELSE 'otro'
END
WHERE "accion" IS NULL;

ALTER TABLE "logs_acceso"
  ALTER COLUMN "accion" SET DEFAULT 'otro',
  ALTER COLUMN "accion" SET NOT NULL;

UPDATE "logs_acceso"
SET "retener_hasta" = COALESCE("fecha_hora", NOW()) + INTERVAL '2 years'
WHERE "retener_hasta" IS NULL;

UPDATE "logs_acceso"
SET "detalle_tecnico" = LEFT("detalle", 255)
WHERE "detalle_tecnico" IS NULL AND "detalle" IS NOT NULL;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'logs_acceso_resultado_check'
  ) THEN
    ALTER TABLE "logs_acceso"
      ADD CONSTRAINT "logs_acceso_resultado_check"
      CHECK ("resultado" IN ('exito', 'fallo', 'denegado'));
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'logs_acceso_categoria_retencion_check'
  ) THEN
    ALTER TABLE "logs_acceso"
      ADD CONSTRAINT "logs_acceso_categoria_retencion_check"
      CHECK ("categoria_retencion" IN ('datos_personales_art46_3', 'operativo_comercial'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "idx_logs_acceso_categoria_retencion_hasta"
  ON "logs_acceso" ("categoria_retencion", "retener_hasta");

CREATE INDEX IF NOT EXISTS "idx_logs_acceso_fecha_hora_desc"
  ON "logs_acceso" ("fecha_hora" DESC);

CREATE INDEX IF NOT EXISTS "idx_logs_acceso_accion"
  ON "logs_acceso" ("accion");
