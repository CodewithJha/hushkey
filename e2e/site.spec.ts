import { expect, test, type Page } from '@playwright/test';
import { SITE, assertClean, assertNoHorizontalOverflow, attachHygiene } from './helpers';

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

async function openSite(page: Page) {
  const hygiene = attachHygiene(page);
  await page.goto(SITE);
  await expect(page.getByRole('heading', { name: /a slow breath out/i })).toBeVisible();
  await expect(page.getByRole('link', { name: /skip to content/i })).toBeAttached();
  return hygiene;
}

async function focusSimulator(page: Page) {
  await page.locator('#simulator').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: /focus simulator/i }).click();
  await expect(page.getByRole('application', { name: /hushkey browser simulator/i })).toBeFocused();
}

async function holdSpace(page: Page, ms = 1800) {
  await page.keyboard.down('Space');
  await page.waitForTimeout(ms);
  await page.keyboard.up('Space');
}

async function waitForBlink(page: Page) {
  await page.waitForTimeout(900);
}

async function waitForCooldown(page: Page) {
  await page.waitForTimeout(1300);
}

function latestLog(page: Page) {
  return page.getByLabel(/simulator event log/i).locator('li').first();
}

async function assertNoBrokenImages(page: Page) {
  const broken = await page.evaluate(() =>
    [...document.images].filter((img) => !img.complete || img.naturalWidth === 0).map((img) => img.currentSrc || img.src),
  );
  expect(broken, 'broken images').toEqual([]);
}

async function assertReadableContrast(page: Page) {
  const issues = await page.evaluate(() => {
    const sample = (selector: string) => {
      const el = document.querySelector(selector);
      if (!el) return null;
      const style = getComputedStyle(el);
      return { selector, color: style.color, background: style.backgroundColor, fontSize: style.fontSize };
    };
    return [sample('h1'), sample('.lede'), sample('.site-header nav a'), sample('.btn-primary')].filter(Boolean);
  });
  expect(issues.length).toBeGreaterThan(0);
  const ratios = await page.evaluate(() => {
    function lum(r: number, g: number, b: number) {
      const a = [r, g, b].map((v) => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * a[0]! + 0.7152 * a[1]! + 0.0722 * a[2]!;
    }
    function parse(c: string) {
      const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      return m ? ([Number(m[1]), Number(m[2]), Number(m[3])] as const) : null;
    }
    function bgOf(el: Element) {
      let n: Element | null = el;
      while (n) {
        const bg = getComputedStyle(n).backgroundColor;
        const p = parse(bg);
        if (p && bg !== 'rgba(0, 0, 0, 0)') return p;
        n = n.parentElement;
      }
      return [20, 17, 14] as const;
    }
    const selectors = ['h1', '.lede', 'h1 em', '.gestures strong', '.honest-banner'];
    return selectors.map((selector) => {
      const el = document.querySelector(selector);
      if (!el) return { selector, ratio: 0 };
      const fg = parse(getComputedStyle(el).color);
      const bg = bgOf(el);
      if (!fg) return { selector, ratio: 0 };
      const L1 = lum(...fg);
      const L2 = lum(...bg);
      return { selector, ratio: (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05) };
    });
  });
  for (const item of ratios) {
    expect(item.ratio, item.selector + ' contrast').toBeGreaterThanOrEqual(4.5);
  }
}

test.describe('showcase site', () => {
  test('hold Space advances focus and Enter blink-selects the active item', async ({ page }) => {
    const hygiene = await openSite(page);
    await focusSimulator(page);

    const reading = page.locator('.tile.is-focus');
    await expect(reading).toContainText(/reading/i);

    await holdSpace(page);
    await expect(latestLog(page)).toContainText(/simulated slow exhale → next_item/i);
    await expect(page.locator('.tile.is-focus')).toContainText(/quick phrases/i);

    await waitForCooldown(page);
    await page.keyboard.press('Enter');
    await waitForBlink(page);
    await expect(latestLog(page)).toContainText(/simulated held blink → opened quick phrases/i);
    await expect(page.getByText(/select a phrase to hear it/i)).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /quick phrases/i })).toBeVisible();
    assertClean(hygiene);
  });

  test('exhale and blink buttons fire NEXT_ITEM and SELECT', async ({ page }) => {
    const hygiene = await openSite(page);
    await focusSimulator(page);

    const hold = page.getByRole('button', { name: /hold to exhale/i });
    await hold.dispatchEvent('pointerdown');
    await page.waitForTimeout(1800);
    await hold.dispatchEvent('pointerup');
    await expect(latestLog(page)).toContainText(/simulated slow exhale → next_item/i);
    await expect(page.locator('.tile.is-focus')).toContainText(/quick phrases/i);

    await waitForCooldown(page);
    await page.getByRole('button', { name: /blink to select/i }).click();
    await waitForBlink(page);
    await expect(page.getByText(/select a phrase to hear it/i)).toBeVisible();
    assertClean(hygiene);
  });

  test('talking suppression blocks gestures and recovers after the hold', async ({ page }) => {
    const hygiene = await openSite(page);
    await focusSimulator(page);

    await page.getByRole('button', { name: /simulate talking/i }).click();
    await expect(page.locator('.readiness')).toHaveText(/waiting while you talk/i);
    await expect(page.getByText(/waiting while you talk, and for/i)).toBeVisible();

    await holdSpace(page);
    await expect(latestLog(page)).toContainText(/simulated slow exhale blocked · waiting while you talk/i);
    await expect(page.locator('.tile.is-focus')).toContainText(/reading/i);

    await page.keyboard.press('Enter');
    await waitForBlink(page);
    await expect(latestLog(page)).toContainText(/simulated held blink blocked · waiting while you talk/i);
    await expect(page.getByRole('button', { name: /quick phrases/i })).toBeVisible();

    await focusSimulator(page);
    await page.keyboard.press('Tab');
    await expect(page.locator('.tile.is-focus')).toContainText(/quick phrases/i);

    await page.getByRole('button', { name: /simulate talking/i }).click();
    await expect(page.locator('.readiness')).toHaveText(/waiting while you talk/i);
    await page.waitForTimeout(900);
    await expect(page.locator('.readiness')).toHaveText(/^ready$/i);

    await waitForCooldown(page);
    await holdSpace(page);
    await expect(latestLog(page)).toContainText(/simulated slow exhale → next_item/i);
    assertClean(hygiene);
  });

  test('a weak breathing signal blocks breath but not blinks', async ({ page }) => {
    const hygiene = await openSite(page);
    await focusSimulator(page);

    await page.getByRole('button', { name: /simulate weak breathing/i }).click();
    await expect(page.locator('.readiness')).toHaveText(/weak breathing signal/i);
    await expect(page.getByText(/below 45\/100\)\. blinks still work/i)).toBeVisible();

    await holdSpace(page);
    await expect(latestLog(page)).toContainText(/simulated slow exhale blocked · weak breathing/i);
    await expect(page.locator('.tile.is-focus')).toContainText(/reading/i);

    await focusSimulator(page);
    await page.keyboard.press('Tab');
    await expect(page.locator('.tile.is-focus')).toContainText(/quick phrases/i);

    await page.getByRole('button', { name: /blink to select/i }).click();
    await waitForBlink(page);
    await expect(page.getByText(/select a phrase to hear it/i)).toBeVisible();

    await waitForCooldown(page);
    await page.getByRole('button', { name: /shut eyes 2 s/i }).click();
    await expect(page.locator('.tile.is-focus')).toContainText(/reading/i);
    await expect(latestLog(page)).toContainText(/eye closure → back to workspaces/i);

    await page.getByRole('button', { name: /simulate weak breathing/i }).click();
    await expect(page.locator('.readiness')).toHaveText(/^ready$/i);
    assertClean(hygiene);
  });

  test('caregiver pause blocks keyboard, dwell, click, and simulated triggers, then unpauses', async ({ page }) => {
    const hygiene = await openSite(page);
    await focusSimulator(page);

    await page.getByRole('button', { name: /caregiver pause/i }).click();
    await expect(page.getByRole('dialog', { name: /caregiver control/i })).toBeVisible();
    await page.getByRole('button', { name: /go to workspaces \(keep paused\)/i }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.readiness')).toHaveText(/paused/i);

    await focusSimulator(page);
    await page.keyboard.press('Tab');
    await expect(page.locator('.tile.is-focus')).toContainText(/reading/i);
    await expect(latestLog(page)).toContainText(/tab blocked · caregiver pause/i);
    await expect(page.getByRole('application')).not.toBeFocused();

    await focusSimulator(page);
    await page.keyboard.press('Enter');
    await waitForBlink(page);
    await expect(latestLog(page)).toContainText(/simulated held blink blocked · caregiver pause/i);
    await expect(page.getByRole('heading', { name: /the window at dawn/i })).toHaveCount(0);

    await holdSpace(page);
    await expect(latestLog(page)).toContainText(/simulated slow exhale blocked · caregiver pause/i);

    await page.getByRole('button', { name: /quick phrases/i }).click();
    await expect(page.getByText(/select a phrase to hear it/i)).toHaveCount(0);
    await expect(latestLog(page)).toContainText(/click blocked · caregiver pause/i);

    await page.getByRole('button', { name: /quick phrases/i }).hover();
    await page.waitForTimeout(1800);
    await expect(page.getByText(/select a phrase to hear it/i)).toHaveCount(0);

    await page.getByRole('button', { name: /caregiver pause/i }).click();
    await page.getByRole('button', { name: /resume hands-free control/i }).click();
    await expect(page.locator('.readiness')).toHaveText(/^ready$/i);

    await focusSimulator(page);
    await page.keyboard.press('Enter');
    await waitForBlink(page);
    await expect(page.getByRole('heading', { name: /the window at dawn/i })).toBeVisible();
    assertClean(hygiene);
  });

  test('weak breathing scans by itself, and the caregiver panel works from the keyboard', async ({ page }) => {
    await page.clock.install();
    const hygiene = await openSite(page);
    await focusSimulator(page);

    await page.getByRole('button', { name: /weak breathing/i }).click();
    await expect(page.locator('.tile.is-focus')).toContainText(/reading/i);
    await page.clock.runFor(8100);
    await expect(page.locator('.tile.is-focus')).toContainText(/quick phrases/i);

    await page.getByRole('button', { name: /caregiver pause/i }).click();
    await expect(page.getByRole('button', { name: /resume hands-free control/i })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    assertClean(hygiene);
  });

  test('reading, phrases, media, and help work end-to-end', async ({ page }) => {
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

    const hygiene = await openSite(page);
    await page.locator('#simulator').scrollIntoViewIfNeeded();

    await page.getByRole('button', { name: /reading/i }).click();
    await expect(page.getByRole('heading', { name: /the window at dawn/i })).toBeVisible();
    await page.getByRole('button', { name: /next page/i }).click();
    await expect(page.getByRole('heading', { name: /by the river/i })).toBeVisible();
    await page.getByRole('button', { name: /larger text/i }).click();
    await page.getByRole('button', { name: /high contrast/i }).click();
    await expect(page.locator('.reading')).toHaveClass(/is-contrast/);
    await page.getByRole('button', { name: /back to workspaces/i }).click();

    await page.getByRole('button', { name: /quick phrases/i }).click();
    await page.getByRole('button', { name: /i need water/i }).click();
    await expect(page.locator('.said')).toContainText('I need water');
    const spoken = await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);
    expect(spoken).toContain('I need water');
    await page.getByRole('button', { name: /mute speech/i }).click();
    await page.getByRole('button', { name: /please adjust my pillow/i }).click();
    await expect(page.locator('.said')).toContainText('Please adjust my pillow');
    await expect(page.getByText(/speech is muted/i)).toBeVisible();
    const afterMute = await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken);
    expect(afterMute).toEqual([]);
    await page.getByRole('button', { name: /back to workspaces/i }).click();

    await page.getByRole('button', { name: /media/i }).click();
    await expect(page.getByText(/nothing playing/i)).toBeVisible();
    await page.getByRole('button', { name: /soft rain/i }).click();
    await expect(page.getByText(/playing: rain/i)).toBeVisible();
    await page.getByRole('button', { name: /louder/i }).click();
    await expect(page.getByText(/volume 36%/i)).toBeVisible();
    await page.getByRole('button', { name: /^stop$/i }).click();
    await expect(page.getByText(/nothing playing/i)).toBeVisible();
    await page.getByRole('button', { name: /back to workspaces/i }).click();

    await page.getByRole('button', { name: /call for help/i }).click();
    await page.getByRole('button', { name: /call for help/i }).click();
    await expect(page.getByRole('alert')).toContainText(/help requested/i);
    await focusSimulator(page);
    await page.keyboard.press('Enter');
    await waitForBlink(page);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByRole('button', { name: /acknowledge/i }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    assertClean(hygiene);
  });

  test('quick phrases stay usable when speech synthesis is missing', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: undefined });
    });
    const hygiene = await openSite(page);
    await page.locator('#simulator').scrollIntoViewIfNeeded();
    await page.getByRole('button', { name: /quick phrases/i }).click();
    await page.getByRole('button', { name: /i need water/i }).click();
    await expect(page.locator('.said')).toContainText('I need water');
    await expect(page.getByText(/no speech synthesis/i)).toBeVisible();
    assertClean(hygiene);
  });

  test('keyboard users can leave the simulator with Escape', async ({ page }) => {
    const hygiene = await openSite(page);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: /skip to content/i })).toBeFocused();

    await focusSimulator(page);
    await page.keyboard.press('Tab');
    await expect(page.locator('.tile.is-focus')).toContainText(/quick phrases/i);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('application', { name: /hushkey browser simulator/i })).not.toBeFocused();
    await page.keyboard.press('Tab');
    const tag = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
    expect(tag.length).toBeGreaterThan(0);
    assertClean(hygiene);
  });

  test('Tab walks the highlight and then leaves the simulator in both directions', async ({ page }) => {
    const hygiene = await openSite(page);
    const simulator = page.getByRole('application');
    await focusSimulator(page);

    for (const name of [/quick phrases/i, /media/i, /call for help/i]) {
      await page.keyboard.press('Tab');
      await expect(simulator).toBeFocused();
      await expect(page.locator('.tile[aria-current="true"]')).toContainText(name);
    }
    await expect(latestLog(page)).toContainText(/tab → next item · call for help/i);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: /hold to exhale/i })).toBeFocused();
    for (let i = 0; i < 16; i++) await page.keyboard.press('Tab');
    expect(await simulator.evaluate((el) => el.contains(document.activeElement))).toBe(false);

    await focusSimulator(page);
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+Tab');
    expect(await simulator.evaluate((el) => el.contains(document.activeElement))).toBe(false);

    const talking = page.getByRole('button', { name: /simulate talking/i });
    await talking.focus();
    await page.keyboard.press('Escape');
    await expect(talking).not.toBeFocused();
    assertClean(hygiene);
  });

  test('buttons inside the simulator keep native Enter and Space', async ({ page }) => {
    const hygiene = await openSite(page);
    const talking = page.getByRole('button', { name: /simulate talking/i });
    await talking.press('Enter');
    await expect(talking).toHaveAttribute('aria-pressed', 'true');
    await talking.press('Space');
    await expect(talking).toHaveAttribute('aria-pressed', 'false');

    const weak = page.getByRole('button', { name: /simulate weak breathing/i });
    await weak.press('Enter');
    await expect(weak).toHaveAttribute('aria-pressed', 'true');
    await weak.press('Space');

    await page.getByRole('button', { name: /focus simulator/i }).press('Enter');
    await expect(page.getByRole('application')).toBeFocused();

    const care = page.getByRole('button', { name: /caregiver pause/i });
    await care.press('Enter');
    const dialog = page.getByRole('dialog', { name: /caregiver control/i });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(care).toBeFocused();
    await expect(page.locator('.readiness')).toHaveText(/paused/i);
    await care.press('Space');
    await page.getByRole('button', { name: /resume hands-free control/i }).press('Enter');
    await expect(page.locator('.readiness')).toHaveText(/^ready$/i);

    await waitForCooldown(page);
    await page.getByRole('button', { name: /hold to exhale/i }).focus();
    await holdSpace(page);
    await expect(latestLog(page)).toContainText(/simulated slow exhale → next_item · quick phrases/i);
    await expect(page.getByRole('heading', { name: /the window at dawn/i })).toHaveCount(0);
    assertClean(hygiene);
  });

  test('a help alert keeps its Acknowledge button through the caregiver panel', async ({ page }) => {
    const hygiene = await openSite(page);
    await page.getByRole('button', { name: /call for help/i }).click();
    await page.getByRole('button', { name: /call for help/i }).click();

    const care = page.getByRole('button', { name: /caregiver pause/i });
    await care.click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('alert')).toBeVisible();
    await care.click();
    await page.getByRole('button', { name: /go to workspaces/i }).click();
    await care.click();
    await page.getByRole('button', { name: /resume hands-free control/i }).click();

    await expect(page.getByRole('alert')).toBeVisible();
    await page.getByRole('button', { name: /caregiver: acknowledge alert/i }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    assertClean(hygiene);
  });

  test('the header stays stuck to the top while scrolling', async ({ page }) => {
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await openSite(page);
      await page.locator('#setup').scrollIntoViewIfNeeded();
      await expect.poll(() => page.locator('.site-header').evaluate((el) => el.getBoundingClientRect().top)).toBe(0);
      await assertNoHorizontalOverflow(page);
    }
  });

  for (const viewport of VIEWPORTS) {
    test(`showcase has no overflow, 404s, or console errors at ${viewport.name} ${viewport.width}x${viewport.height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      const hygiene = await openSite(page);
      await assertNoHorizontalOverflow(page);
      await assertNoBrokenImages(page);
      await assertReadableContrast(page);

      await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name: /skip to content/i })).toBeFocused();
      await expect(page.getByRole('navigation', { name: /sections/i })).toBeVisible();

      await page.locator('#simulator').scrollIntoViewIfNeeded();
      await expect(page.getByRole('button', { name: /focus simulator/i })).toBeVisible();
      await expect(page.getByRole('img', { name: /breath-wave and optical-blink instrument/i }).first()).toBeVisible();
      await assertNoHorizontalOverflow(page);

      await page.locator('#pipeline').scrollIntoViewIfNeeded();
      await page.getByRole('button', { name: /talking suppression/i }).click();
      await expect(page.getByText(/gestures are suppressed/i)).toBeVisible();
      await assertNoHorizontalOverflow(page);

      await page.locator('#privacy').scrollIntoViewIfNeeded();
      await expect(page.getByText(/enableTelemetry: false/i)).toBeVisible();
      await page.locator('#setup').scrollIntoViewIfNeeded();
      await expect(page.getByText(/npm start/i)).toBeVisible();
      await assertNoHorizontalOverflow(page);
      await assertNoBrokenImages(page);
      assertClean(hygiene);
    });
  }
});
