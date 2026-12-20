import { expect, test } from '@playwright/test';
import { acceptCamera, assertClean, openDesktop } from './helpers';

test.describe('calibration', () => {
  test('shows progress, optional local preview, and engine-backed cancel', async ({ page }) => {
    const hygiene = await openDesktop(page);
    await acceptCamera(page);

    await expect(page.getByRole('heading', { name: /learning your breath and blink/i })).toBeVisible();
    await expect(page.getByRole('list', { name: /calibration steps/i })).toBeVisible();
    const progress = page.getByRole('progressbar', { name: /calibration progress/i });
    await expect(progress).toBeVisible();
    await expect(progress).toHaveAttribute('aria-valuenow', '28');

    const previewToggle = page.getByRole('button', { name: /hide alignment preview|show alignment preview/i });
    await expect(previewToggle).toBeVisible();
    await expect(page.getByLabel(/local camera alignment preview/i)).toBeVisible();
    await previewToggle.click();
    await expect(page.getByLabel(/local camera alignment preview/i)).toHaveCount(0);
    await page.getByRole('button', { name: /show alignment preview/i }).click();
    await expect(page.getByLabel(/local camera alignment preview/i)).toBeVisible();
    await expect(page.getByText(/local only\. never recorded or saved/i)).toBeVisible();

    await page.getByRole('button', { name: /cancel and use keyboard \/ dwell/i }).click();
    await expect(page.getByRole('button', { name: 'Reading' })).toBeVisible();
    await expect(page.getByText(/keyboard \+ dwell fallback mode/i)).toBeVisible();
    const state = await page.evaluate(() => window.__e2e);
    expect(state?.cancelCalls ?? 0).toBeGreaterThan(0);
    assertClean(hygiene);
  });
});
