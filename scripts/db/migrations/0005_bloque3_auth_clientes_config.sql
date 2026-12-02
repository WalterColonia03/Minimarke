-- 0005_bloque3_auth_clientes_config.sql
-- Bloque 3 (DEC-AUT-01, DEC-CLI-01, DEC-CFG-01, DEC-CAJ-01):
-- 1. Agrega motivo de cierre de sesión por cambio de rol en usuarios.
-- 2. Amplía clientes para soportar DNI, RUC, CE y Pasaporte + apellidos/nombres (Art. 8.3.10 / DEC-CLI-01).
-- 3. Agrega fondo mínimo de apertura, habilitación de factura y régimen tributario en configuracion.

ALTER TYPE "enum_usuarios_motivo_sesion_cerrada"
  ADD VALUE IF NOT EXISTS 'Cambio de rol por SuperAdmin';

ALTER TABLE "clientes"
  ALTER COLUMN "dni" TYPE VARCHAR(20),
  ADD COLUMN IF NOT EXISTS "tipo_documento" VARCHAR(20) NOT NULL DEFAULT 'DNI',
  ADD COLUMN IF NOT EXISTS "apellidos" VARCHAR(150),
  ADD COLUMN IF NOT EXISTS "nombres" VARCHAR(150);

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'clientes_tipo_documento_check'
  ) THEN
    ALTER TABLE "clientes"
      ADD CONSTRAINT "clientes_tipo_documento_check"
      CHECK ("tipo_documento" IN ('DNI', 'RUC', 'CE', 'Pasaporte'));
  END IF;
END $$;

ALTER TABLE "configuracion"
  ADD COLUMN IF NOT EXISTS "monto_minimo_apertura" DECIMAL(10, 2) NOT NULL DEFAULT 100.00,
  ADD COLUMN IF NOT EXISTS "emite_factura" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS "regimen_tributario" VARCHAR(40) NOT NULL DEFAULT 'Régimen General';

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'configuracion_monto_minimo_apertura_check'
  ) THEN
    ALTER TABLE "configuracion"
      ADD CONSTRAINT "configuracion_monto_minimo_apertura_check"
      CHECK ("monto_minimo_apertura" >= 0);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'configuracion_regimen_tributario_check'
  ) THEN
    ALTER TABLE "configuracion"
      ADD CONSTRAINT "configuracion_regimen_tributario_check"
      CHECK ("regimen_tributario" IN ('NRUS', 'RER', 'RMT', 'Régimen General'));
  END IF;
END $$;
