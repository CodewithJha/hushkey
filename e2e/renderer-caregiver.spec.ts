import { expect, test } from '@playwright/test';
import { assertClean, enterFallback, openRenderer } from './helpers';

test.describe('caregiver override and pause', () => {
  test('pause badge blocks switch input until resume; override still works while paused', async ({ page }) => {
    const hygiene = await openRenderer(page);
    await enterFallback(page);

    await page.getByRole('button', { name: /caregiver override/i }).click();
    await expect(page.getByRole('dialog', { name: /caregiver control/i })).toBeVisible();
    await expect(page.getByRole('banner').getByText(/paused by caregiver/i)).toBeVisible();

    await page.getByRole('button', { name: /go to workspaces \(keep paused\)/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('banner').getByText(/paused by caregiver/i)).toBeVisible();

    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: /the window at dawn/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Reading' })).toBeVisible();

    await page.getByRole('button', { name: 'Reading' }).click();
    await expect(page.getByRole('heading', { name: /the window at dawn/i })).toHaveCount(0);
    await page.getByRole('button', { name: 'Quick Phrases' }).hover();
    await page.waitForTimeout(1800);
    await expect(page.getByRole('heading', { name: /quick phrases/i })).toHaveCount(0);

    await page.getByRole('button', { name: /caregiver override/i }).click();
    await expect(page.getByRole('dialog', { name: /caregiver control/i })).toBeVisible();
    await page.getByRole('button', { name: /resume hands-free control/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('banner').getByText(/paused by caregiver/i)).toHaveCount(0);

    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: /the window at dawn/i })).toBeVisible();
    assertClean(hygiene);
  });
});
