-- 0004_bloque3_ventas_yape_snapshot.sql
-- Bloque 3 (DEC-VEN-01, DEC-VEN-02 Art. 8.3.10 SUNAT, DEC-VEN-03, DEC-DOC-01):
-- 1. Reemplaza el índice único global de ventas.referencia_pago por un índice único parcial
--    sobre ventas completadas (permitiendo reutilización controlada de abonos Yape vigentes).
-- 2. Agrega trazabilidad de devoluciones/reutilización Yape, FK de verificador Yape,
--    snapshots inmutables de emisor e IGV, y campos Art. 8.3.10 R.S. 007-99/SUNAT.
-- 3. Agrega snapshots inmutables de producto/marca en detalle_ventas.

ALTER TABLE "ventas"
  DROP CONSTRAINT IF EXISTS "ventas_referencia_pago_key";

DROP INDEX IF EXISTS "ventas_referencia_pago_key";

CREATE UNIQUE INDEX IF NOT EXISTS "ventas_referencia_pago_completada_unique"
  ON "ventas" ("referencia_pago")
  WHERE ("referencia_pago" IS NOT NULL AND "estado" = 'Completada');

ALTER TABLE "ventas"
  ALTER COLUMN "cliente_dni" TYPE VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "estado_abono_yape" VARCHAR(30),
  ADD COLUMN IF NOT EXISTS "metodo_devolucion" VARCHAR(30),
  ADD COLUMN IF NOT EXISTS "venta_reemplazada_id" INTEGER REFERENCES "ventas" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "yape_verificado_por" INTEGER,
  ADD COLUMN IF NOT EXISTS "yape_verificado_en" TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS "emisor_nombre_snapshot" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "emisor_ruc_snapshot" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "emisor_direccion_snapshot" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "emisor_telefono_snapshot" VARCHAR(50),
  ADD COLUMN IF NOT EXISTS "igv_porcentaje_snapshot" INTEGER,
  ADD COLUMN IF NOT EXISTS "cliente_tipo_doc" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "cliente_doc" VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "cliente_apellidos" VARCHAR(150),
  ADD COLUMN IF NOT EXISTS "cliente_nombres" VARCHAR(150),
  ADD COLUMN IF NOT EXISTS "identificacion_solicitada" BOOLEAN NOT NULL DEFAULT FALSE;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ventas_yape_verificado_por_fkey'
  ) THEN
    ALTER TABLE "ventas"
      ADD CONSTRAINT "ventas_yape_verificado_por_fkey"
      FOREIGN KEY ("yape_verificado_por") REFERENCES "usuarios" ("id")
      ON UPDATE CASCADE ON DELETE SET NULL;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ventas_estado_abono_yape_check'
  ) THEN
    ALTER TABLE "ventas"
      ADD CONSTRAINT "ventas_estado_abono_yape_check"
      CHECK ("estado_abono_yape" IS NULL OR "estado_abono_yape" IN ('vigente', 'devuelto', 'reutilizado'));
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ventas_metodo_devolucion_check'
  ) THEN
    ALTER TABLE "ventas"
      ADD CONSTRAINT "ventas_metodo_devolucion_check"
      CHECK ("metodo_devolucion" IS NULL OR "metodo_devolucion" IN ('Efectivo', 'Extorno_Yape', 'Reutilizar_Abono'));
  END IF;
END $$;

UPDATE "ventas"
SET "estado_abono_yape" = 'vigente'
WHERE "metodo_pago" = 'Yape'
  AND "estado" = 'Completada'
  AND "estado_abono_yape" IS NULL;

ALTER TABLE "detalle_ventas"
  ADD COLUMN IF NOT EXISTS "producto_nombre_snapshot" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "producto_marca_snapshot" VARCHAR(150);
