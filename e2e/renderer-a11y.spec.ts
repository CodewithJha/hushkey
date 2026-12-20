import { expect, test } from '@playwright/test';
import {
  assertClean,
  assertNoHorizontalOverflow,
  enterFallback,
  openRenderer,
} from './helpers';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

test.describe('renderer accessibility and layout', () => {
  for (const viewport of VIEWPORTS) {
    test(`consent and workbench stay usable at ${viewport.name} ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const hygiene = await openRenderer(page);

      await expect(page.getByRole('heading', { name: /before the camera turns on/i })).toBeVisible();
      await expect(page.getByRole('list', { name: /privacy commitments/i })).toBeVisible();
      await expect(page.getByRole('status').filter({ hasText: /fallback mode/i })).toBeVisible();
      await assertNoHorizontalOverflow(page);

      const fallback = page.getByRole('button', { name: /continue with keyboard \/ dwell/i });
      await fallback.focus();
      await expect(fallback).toBeFocused();

      await enterFallback(page);
      await expect(page.getByRole('status').filter({ hasText: /keyboard \+ dwell/i }).first()).toBeVisible();
      await expect(page.getByRole('region', { name: /switch instruments/i })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Reading' })).toBeVisible();
      await expect(page.getByRole('button', { name: /caregiver override/i })).toBeVisible();
      await assertNoHorizontalOverflow(page);

      await page.keyboard.press('Tab');
      await expect(page.locator('[data-switch-id].sw-focus')).toHaveCount(1);

      await page.getByRole('button', { name: 'Reading' }).click();
      await expect(page.locator('[aria-live="polite"]').first()).toBeVisible();
      await assertNoHorizontalOverflow(page);

      await page.getByRole('button', { name: /back to workspaces/i }).click();
      await page.getByRole('button', { name: 'Quick Phrases' }).click();
      await expect(page.locator('[aria-live="assertive"]')).toBeVisible();
      await assertNoHorizontalOverflow(page);

      await page.getByRole('button', { name: /back to workspaces/i }).click();
      await page.getByRole('button', { name: 'Call for Help' }).click();
      await page.getByRole('button', { name: /call for help/i }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await assertNoHorizontalOverflow(page);

      assertClean(hygiene);
    });
  }
});
