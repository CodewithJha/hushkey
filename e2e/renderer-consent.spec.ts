import { expect, test } from '@playwright/test';
import { acceptCamera, assertClean, enterFallback, openDesktop, openRenderer } from './helpers';

test.describe('consent gate', () => {
  test('browser fallback decline keeps the camera off and opens the workbench', async ({ page }) => {
    const hygiene = await openRenderer(page);
    await expect(page.getByRole('status').filter({ hasText: /keyboard and mouse mode/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /i agree, start the camera/i })).toHaveCount(0);
    await enterFallback(page);
    await expect(page.getByText(/keyboard and mouse mode/i)).toBeVisible();
    await expect(page.getByRole('region', { name: /switch instruments/i })).toHaveCount(0);
    assertClean(hygiene);
  });

  test('desktop decline never starts the camera', async ({ page }) => {
    const hygiene = await openDesktop(page);
    await expect(page.getByRole('button', { name: /i agree, start the camera/i })).toBeVisible();
    await page.getByRole('button', { name: /use keyboard or mouse instead/i }).click();
    await expect(page.getByRole('button', { name: 'Reading' })).toBeVisible();
    const state = await page.evaluate(() => window.__e2e);
    expect(state?.consentCalls ?? []).toEqual([]);
    expect(state?.cameraRequests ?? 0).toBe(0);
    expect(state?.cameraStarts ?? 0).toBe(0);
    await expect(page.getByText(/the camera is off/i)).toBeVisible();
    assertClean(hygiene);
  });

  test('desktop accept starts a session and opens calibration', async ({ page }) => {
    const hygiene = await openDesktop(page);
    await acceptCamera(page);
    await expect(page.getByRole('heading', { name: /learning your breath and blink/i })).toBeVisible();
    await expect(page.getByRole('progressbar', { name: /calibration progress/i })).toBeVisible();
    const state = await page.evaluate(() => window.__e2e);
    expect(state?.consentCalls).toEqual([true]);
    expect(state?.cameraStarts).toBe(1);
    assertClean(hygiene);
  });

  test('accept without an API key stays honest and still offers fallback', async ({ page }) => {
    const hygiene = await openDesktop(page, {
      keyConfigured: false,
      cameraError: 'No Presage API key configured (set PRESAGE_API_KEY).',
    });
    await acceptCamera(page);
    await expect(page.getByRole('alert')).toContainText(/no presage api key configured/i);
    await expect(page.getByRole('heading', { name: /before the camera turns on/i })).toBeVisible();
    await page.getByRole('button', { name: /use keyboard or mouse instead/i }).click();
    await expect(page.getByRole('button', { name: 'Reading' })).toBeVisible();
    await expect(page.getByText(/keyboard and mouse mode/i)).toBeVisible();
    assertClean(hygiene);
  });
});
