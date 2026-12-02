-- 0004_bloque3_ventas_yape_snapshot.down.sql
-- Revierte las columnas, restricciones e índice único parcial del Bloque 3 en ventas y detalle_ventas.

ALTER TABLE "detalle_ventas"
  DROP COLUMN IF EXISTS "producto_marca_snapshot",
  DROP COLUMN IF EXISTS "producto_nombre_snapshot";

DROP INDEX IF EXISTS "ventas_referencia_pago_completada_unique";

ALTER TABLE "ventas"
  DROP CONSTRAINT IF EXISTS "ventas_metodo_devolucion_check",
  DROP CONSTRAINT IF EXISTS "ventas_estado_abono_yape_check",
  DROP CONSTRAINT IF EXISTS "ventas_yape_verificado_por_fkey",
  DROP COLUMN IF EXISTS "identificacion_solicitada",
  DROP COLUMN IF EXISTS "cliente_nombres",
  DROP COLUMN IF EXISTS "cliente_apellidos",
  DROP COLUMN IF EXISTS "cliente_doc",
  DROP COLUMN IF EXISTS "cliente_tipo_doc",
  DROP COLUMN IF EXISTS "igv_porcentaje_snapshot",
  DROP COLUMN IF EXISTS "emisor_telefono_snapshot",
  DROP COLUMN IF EXISTS "emisor_direccion_snapshot",
  DROP COLUMN IF EXISTS "emisor_ruc_snapshot",
  DROP COLUMN IF EXISTS "emisor_nombre_snapshot",
  DROP COLUMN IF EXISTS "venta_reemplazada_id",
  DROP COLUMN IF EXISTS "metodo_devolucion",
  DROP COLUMN IF EXISTS "estado_abono_yape",
  ALTER COLUMN "cliente_dni" TYPE VARCHAR(8) USING LEFT("cliente_dni", 8);

CREATE UNIQUE INDEX IF NOT EXISTS "ventas_referencia_pago_key"
  ON "ventas" ("referencia_pago");
