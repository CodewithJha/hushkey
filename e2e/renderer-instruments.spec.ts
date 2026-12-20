import { expect, test } from '@playwright/test';
import { acceptCamera, assertClean, enterFallback, openDesktop, openRenderer } from './helpers';

test.describe('live instruments', () => {
  test('fallback instruments render honest empty meters with accessible labels', async ({ page }) => {
    const hygiene = await openRenderer(page);
    await enterFallback(page);
    const instruments = page.getByRole('region', { name: /switch instruments/i });
    await expect(instruments).toBeVisible();
    await expect(page.getByRole('meter', { name: /exhale progress toward next item/i })).toHaveAttribute('aria-valuenow', '0');
    await expect(page.getByRole('meter', { name: /blink hold progress toward select/i })).toHaveAttribute('aria-valuenow', '0');
    await expect(page.getByRole('img', { name: /signal quality none/i })).toBeVisible();
    await expect(page.getByText(/no camera in this mode/i)).toBeVisible();
    assertClean(hygiene);
  });

  test('camera session shows exhale, blink-hold, double-blink, and talking suppression', async ({ page }) => {
    const hygiene = await openDesktop(page, {
      readiness: 'ready',
      quality: 'good',
      exhaleProgress: 0.64,
      blinkProgress: 0.4,
      pendingDouble: true,
      talking: true,
    });
    await acceptCamera(page);
    await expect(page.getByRole('heading', { name: /learning your breath and blink/i })).toBeVisible();

    await expect(page.getByRole('meter', { name: /exhale progress toward next item/i })).toHaveAttribute('aria-valuenow', '64');
    await expect(page.getByRole('meter', { name: /blink hold progress toward select/i })).toBeVisible();
    await expect(page.getByText(/double blink/i)).toBeVisible();
    await expect(page.getByRole('img', { name: /signal quality good, talking suppressed/i })).toBeVisible();
    await expect(page.getByText(/talking detected/i)).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: /talking suppressed/i })).toBeVisible();
    assertClean(hygiene);
  });
});
