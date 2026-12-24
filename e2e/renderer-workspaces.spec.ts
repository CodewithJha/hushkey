import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { assertClean, enterFallback, openDesktop, openRenderer } from './helpers';

async function fallbackWorkbench(page: import('@playwright/test').Page) {
  const hygiene = await openRenderer(page);
  await enterFallback(page);
  return hygiene;
}

test.describe('workspaces', () => {
  test('reading: text size, contrast, navigation, and progress', async ({ page }) => {
    const hygiene = await fallbackWorkbench(page);
    await page.getByRole('button', { name: 'Reading' }).click();
    await expect(page.getByRole('heading', { name: /the window at dawn/i })).toBeVisible();
    await expect(page.getByRole('progressbar', { name: /reading progress/i })).toHaveAttribute('aria-valuenow', '1');

    const article = page.locator('article');
    const before = await article.locator('div').last().evaluate((el) => getComputedStyle(el).fontSize);
    await page.getByRole('button', { name: /larger text/i }).click();
    const after = await article.locator('div').last().evaluate((el) => getComputedStyle(el).fontSize);
    expect(parseFloat(after)).toBeGreaterThan(parseFloat(before));
    await page.getByRole('button', { name: /smaller text/i }).click();

    await page.getByRole('button', { name: /high contrast/i }).click();
    await expect(page.getByRole('button', { name: /standard contrast/i })).toBeVisible();
    await expect(article).toHaveClass(/reading-contrast/);

    await page.getByRole('button', { name: /next page/i }).click();
    await expect(page.getByRole('heading', { name: /by the river/i })).toBeVisible();
    await expect(page.getByText(/page 2 of 4/i)).toBeVisible();
    await expect(page.getByRole('progressbar', { name: /reading progress/i })).toHaveAttribute('aria-valuenow', '2');
    await page.getByRole('button', { name: /previous page/i }).click();
    await expect(page.getByRole('heading', { name: /the window at dawn/i })).toBeVisible();
    assertClean(hygiene);
  });

  test('quick phrases speak, mute, and survive missing SpeechSynthesis', async ({ page }) => {
    await page.addInitScript(() => {
      const spoken: string[] = [];
      (window as unknown as { __spoken: string[] }).__spoken = spoken;
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: {
          getVoices: () => [],
          cancel: () => {
            spoken.length = 0;
          },
          speak: (utterance: { text: string }) => {
            spoken.push(utterance.text);
          },
        },
      });
      window.SpeechSynthesisUtterance = class {
        text: string;
        rate = 1;
        pitch = 1;
        voice = null;
        constructor(text: string) {
          this.text = text;
        }
      } as unknown as typeof SpeechSynthesisUtterance;
    });

    const hygiene = await fallbackWorkbench(page);
    await page.getByRole('button', { name: 'Quick Phrases' }).click();
    await page.getByRole('button', { name: /^needs/i }).click();
    await page.getByRole('button', { name: /i need water/i }).click();
    await expect(page.getByText(/said:/i)).toBeVisible();
    await expect(page.locator('[aria-live="assertive"]')).toContainText('I need water');
    const spoken = await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);
    expect(spoken).toContain('I need water');

    await page.getByRole('button', { name: /back to groups/i }).click();
    await page.getByRole('button', { name: /mute speech/i }).click();
    await expect(page.getByText(/speech is muted/i)).toBeVisible();
    await page.getByRole('button', { name: /^needs/i }).click();
    await page.getByRole('button', { name: /please adjust my pillow/i }).click();
    await expect(page.locator('[aria-live="assertive"]')).toContainText('Please adjust my pillow');
    const afterMute = await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);
    expect(afterMute).toEqual([]);
    assertClean(hygiene);
  });

  test('quick phrases do not throw when SpeechSynthesis is absent', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: undefined });
    });
    const hygiene = await fallbackWorkbench(page);
    await page.getByRole('button', { name: 'Quick Phrases' }).click();
    await page.getByRole('button', { name: /^needs/i }).click();
    await page.getByRole('button', { name: /i need water/i }).click();
    await expect(page.locator('[aria-live="assertive"]')).toContainText('I need water');
    await expect(page.getByText(/speech output is not available|no speech synthesis/i)).toBeVisible();
    await page.getByRole('button', { name: /back to groups/i }).click();
    await page.getByRole('button', { name: /mute speech/i }).click();
    await expect(page.getByRole('button', { name: /unmute speech/i })).toBeVisible();
    assertClean(hygiene);
  });

  test('quick phrases do not throw when SpeechSynthesis.speak throws', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', {
        configurable: true,
        value: {
          getVoices: () => [],
          cancel: () => undefined,
          speak: () => {
            throw new Error('speech unavailable');
          },
        },
      });
      window.SpeechSynthesisUtterance = class {
        text: string;
        rate = 1;
        pitch = 1;
        voice = null;
        constructor(text: string) {
          this.text = text;
        }
      } as unknown as typeof SpeechSynthesisUtterance;
    });
    const hygiene = await fallbackWorkbench(page);
    await page.getByRole('button', { name: 'Quick Phrases' }).click();
    await page.getByRole('button', { name: /^needs/i }).click();
    await page.getByRole('button', { name: /i need water/i }).click();
    await expect(page.locator('[aria-live="assertive"]')).toContainText('I need water');
    await expect(page.getByText(/speech output is not available/i)).toBeVisible();
    await page.getByRole('button', { name: /back to groups/i }).click();
    await page.getByRole('button', { name: /mute speech/i }).click();
    await expect(page.getByRole('button', { name: /unmute speech/i })).toBeVisible();
    assertClean(hygiene);
  });

  test('media play, skip, pause/stop, and calm volume feedback', async ({ page }) => {
    const hygiene = await fallbackWorkbench(page);
    await page.getByRole('button', { name: 'Media' }).click();
    await expect(page.getByText(/nothing playing/i)).toBeVisible();

    await page.getByRole('button', { name: /soft rain/i }).click();
    await expect(page.getByText(/playing: rain/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /soft rain/i })).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: /slow ocean/i }).click();
    await expect(page.getByText(/playing: ocean/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /soft rain/i })).toHaveAttribute('aria-pressed', 'false');

    await page.getByRole('button', { name: /louder/i }).click();
    await expect(page.getByText(/volume 45%/i)).toBeVisible();
    await page.getByRole('button', { name: /quieter/i }).click();
    await expect(page.getByText(/volume 35%/i)).toBeVisible();

    await page.getByRole('button', { name: /^stop$/i }).click();
    await expect(page.getByText(/nothing playing/i)).toBeVisible();
    assertClean(hygiene);
  });

  test('call for help raises a banner and caregiver acknowledge clears it', async ({ page }) => {
    const hygiene = await fallbackWorkbench(page);
    await page.getByRole('button', { name: 'Call for Help' }).click();
    await page.getByRole('button', { name: /call for help/i }).click();
    await expect(page.getByRole('alert')).toContainText(/help requested/i);
    await page.getByRole('button', { name: /acknowledge alert/i }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText(/help alert acknowledged/i)).toBeVisible();
    assertClean(hygiene);
  });
});

test.describe('session log export', () => {
  test('fallback JSON and Markdown downloads are valid', async ({ page }) => {
    const hygiene = await fallbackWorkbench(page);

    await page.getByRole('button', { name: /caregiver override/i }).click();
    const [jsonDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /export json/i }).click(),
    ]);
    expect(jsonDownload.suggestedFilename()).toMatch(/\.json$/);
    const jsonPath = await jsonDownload.path();
    expect(jsonPath).toBeTruthy();
    const json = JSON.parse(await readFile(jsonPath!, 'utf8')) as { app: string; events: unknown[] };
    expect(json.app).toBe('Hushkey');
    expect(Array.isArray(json.events)).toBe(true);
    await expect(page.getByText(/downloaded json log/i)).toBeVisible();

    const [mdDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /export markdown/i }).click(),
    ]);
    expect(mdDownload.suggestedFilename()).toMatch(/\.md$/);
    const mdPath = await mdDownload.path();
    const markdown = await readFile(mdPath!, 'utf8');
    expect(markdown).toContain('# Hushkey session log');
    expect(markdown).toContain('Keyboard + Dwell Fallback');
    await expect(page.getByText(/downloaded markdown log/i)).toBeVisible();
    assertClean(hygiene);
  });

  test('desktop export invokes IPC when the bridge is exposed', async ({ page }) => {
    const hygiene = await openDesktop(page);
    await page.getByRole('button', { name: /use keyboard or mouse instead/i }).click();
    await expect(page.getByRole('button', { name: 'Reading' })).toBeVisible();
    await page.getByRole('button', { name: /caregiver override/i }).click();
    await page.getByRole('button', { name: /export json/i }).click();
    await expect(page.getByText(/saved json log/i)).toBeVisible();
    await page.getByRole('button', { name: /export markdown/i }).click();
    await expect(page.getByText(/saved markdown log/i)).toBeVisible();
    const state = await page.evaluate(() => window.__e2e);
    expect(state?.exportCalls).toEqual(['json', 'markdown']);
    assertClean(hygiene);
  });
});
