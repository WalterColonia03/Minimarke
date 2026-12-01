/**
 * tests/e2e/smoke-y-sin-turno.uat-ven-01.spec.mjs
 *
 * Pruebas E2E Playwright contra app compilada (`client/dist`), Express `/api`
 * y PostgreSQL efímero aislado:
 *  1. Smoke SPA + deep-links directos (`/ventas`, `/clientes`) + `/api/health` SQL real.
 *  2. UAT-VEN-01 (independiente de DEC-CAJ-02 · CA-VEN-02, CP-VEN-21):
 *     Vendedor sintético sin turno inicia sesión en `/login`, verifica identidad
 *     visible, abre `/ventas`, comprueba el bloqueo sin turno y el enlace "Ir a Mi Caja",
 *     cierra sesión y verifica que el botón Atrás del navegador protege la ruta.
 */

import { test, expect } from '@playwright/test';

const VENDEDOR_EMAIL = 'uat.vendedor1@minimarket.test';
const TEST_PASSWORD = process.env.TEST_ACTORS_PASSWORD || 'TestMinimarket2026*';

test.describe('[UAT-VEN-01] Smoke SPA/API y bloqueo de venta sin turno en entorno aislado', () => {
  test('[UAT-VEN-01][CA-TEC-01-OBJ][SCREEN:/login] Carga inicial, deep-links SPA (/ventas, /clientes) sin 404 y /api/health con PostgreSQL vivo', async ({
    page,
    request,
  }) => {
    const healthRes = await request.get('/api/health');
    expect(healthRes.status()).toBe(200);
    const healthJson = await healthRes.json();
    expect(healthJson.status).toBe('ok');
    expect(healthJson.database).toBe('up');

    // Deep-link directo a rutas protegidas debe responder HTML 200 (rewrite SPA) y redirigir a /login
    for (const deepRoute of ['/ventas', '/clientes']) {
      const resp = await page.goto(deepRoute, { waitUntil: 'domcontentloaded' });
      expect(resp?.status()).toBe(200);
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByRole('button', { name: /iniciar sesión/i })).toBeVisible();
    }
  });

  test('[UAT-VEN-01][CA-VEN-02][CP-VEN-21][SCREEN:/login][SCREEN:/ventas] Vendedor sin turno ve bloqueo claro en /ventas, cierra sesión y botón Atrás protege la vista', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.locator('input[type="email"]').fill(VENDEDOR_EMAIL);
    await page.locator('input[type="password"]').fill(TEST_PASSWORD);
    await page.getByRole('button', { name: /iniciar sesión/i }).click();

    // Redirección inicial por rol Vendedor -> /ventas e identidad visible
    await expect(page).toHaveURL(/\/ventas$/);
    await expect(page.getByText('UAT Vendedor Uno').first()).toBeVisible();

    // Aviso claro de ausencia real de turno (GET /api/caja/activo -> 200 { turno: null })
    await expect(
      page.getByText(/no puedes realizar ventas porque no tienes un turno de caja abierto/i)
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /ir a mi caja/i }).or(page.getByRole('link', { name: /ir a mi caja/i }))).toBeVisible();

    // Confirmación negativa: no existe botón habilitado "Realizar Venta" sin turno
    const realizarBtn = page.getByRole('button', { name: /realizar venta/i });
    const countBtn = await realizarBtn.count();
    if (countBtn > 0) {
      await expect(realizarBtn.first()).toBeDisabled();
    }

    // Cerrar sesión y comprobar que botón Atrás del navegador protege la vista
    await page.getByRole('button', { name: /cerrar sesión/i }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goBack();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('button', { name: /iniciar sesión/i })).toBeVisible();
  });
});
