-- 0003_bloque2_proveedores_auditoria.sql
-- Agrega columnas de auditoría de verificación SUNAT y alta manual excepcional en proveedores (DEC-PRV-20).

ALTER TABLE "proveedores"
  ADD COLUMN IF NOT EXISTS "alta_manual" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "verificacion_sunat_estado" VARCHAR(30) NOT NULL DEFAULT 'verificado',
  ADD COLUMN IF NOT EXISTS "motivo_alta_manual" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "autorizado_manual_por" INTEGER REFERENCES "usuarios" ("id") ON UPDATE CASCADE ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "autorizado_manual_en" TIMESTAMPTZ;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'proveedores_verificacion_sunat_estado_check'
  ) THEN
    ALTER TABLE "proveedores"
      ADD CONSTRAINT "proveedores_verificacion_sunat_estado_check"
      CHECK ("verificacion_sunat_estado" IN ('verificado', 'pendiente_verificacion'));
  END IF;
END $$;
