import { test, expect } from '@playwright/test';

test.describe('EntryMate Web & PWA smoke E2E', () => {
  test('homepage renders without uncaught page errors', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page).toHaveTitle(/EntryMate/i);
    await expect(page.locator('body')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('public navigation routes load code-split pages cleanly', async ({ page }) => {
    await page.goto('/features');
    await expect(page.locator('body')).toContainText(/EntryMate|visitor|gate/i);

    await page.goto('/pricing');
    await expect(page.locator('body')).toContainText(/Starter|Growth|Business|Plan/i);

    await page.goto('/login');
    await expect(page.locator('input[type="email"]')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toBeVisible();
  });

  test('guard manifest is valid JSON and service worker scripts are served', async ({ request }) => {
    const manifestRes = await request.get('/guard-manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.name).toBeTruthy();

    const swRes = await request.get('/sw.js');
    expect(swRes.status()).toBe(200);

    const swGuardRes = await request.get('/sw-guard.js');
    expect(swGuardRes.status()).toBe(200);
  });
});
