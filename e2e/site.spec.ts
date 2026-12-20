import { expect, test } from '@playwright/test';
import { SITE, assertClean, assertNoHorizontalOverflow, attachHygiene } from './helpers';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

test.describe('showcase site', () => {
  test('preview workspaces, live regions, and keyboard scanning work', async ({ page }) => {
    const hygiene = attachHygiene(page);
    await page.goto(SITE);
    await expect(page.getByRole('heading', { name: /a slow breath out/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /skip to content/i })).toBeAttached();

    await page.getByRole('button', { name: /focus the preview/i }).click();
    const preview = page.getByRole('application', { name: /switch board preview/i });
    await expect(preview).toBeFocused();
    await expect(page.getByRole('log', { name: /recent preview actions/i }).or(page.getByLabel(/recent preview actions/i))).toBeVisible();

    await page.keyboard.press('Enter');
    await expect(page.getByText(/opened reading/i)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /quick phrases/i })).toBeVisible();

    await page.getByRole('button', { name: /preview slow exhale/i }).click();
    await expect(page.getByText(/preview slow exhale → next item/i)).toBeVisible();
    await page.getByRole('button', { name: /preview held blink/i }).click();
    await expect(page.getByText(/preview held blink → opened/i)).toBeVisible();
    await page.getByRole('button', { name: /back to workspaces/i }).click();

    await page.getByRole('button', { name: /call for help/i }).click();
    await page.getByRole('button', { name: 'CALL FOR HELP' }).click();
    await expect(page.getByRole('alert')).toContainText(/help requested/i);
    await page.getByRole('button', { name: /caregiver: clear alert/i }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);

    assertClean(hygiene);
  });

  for (const viewport of VIEWPORTS) {
    test(`showcase has no horizontal overflow at ${viewport.name} ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const hygiene = attachHygiene(page);
      await page.goto(SITE);
      await expect(page.getByRole('heading', { name: /a slow breath out/i })).toBeVisible();
      await assertNoHorizontalOverflow(page);

      await page.keyboard.press('Tab');
      const skip = page.getByRole('link', { name: /skip to content/i });
      await expect(skip).toBeFocused();

      await page.locator('#preview').scrollIntoViewIfNeeded();
      await expect(page.getByRole('button', { name: /focus the preview/i })).toBeVisible();
      await assertNoHorizontalOverflow(page);
      assertClean(hygiene);
    });
  }
});
