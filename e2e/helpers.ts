import { expect, type Page, type ConsoleMessage } from '@playwright/test';

export const RENDERER = 'http://127.0.0.1:4173';
export const SITE = 'http://127.0.0.1:4174/hushkey/';

export interface PageHygiene {
  consoleErrors: string[];
  pageErrors: string[];
  notFound: string[];
}

export interface DesktopMockOptions {
  keyConfigured?: boolean;
  cameraError?: string | null;
  talking?: boolean;
  quality?: 'none' | 'low' | 'fair' | 'good';
  readiness?: 'uncalibrated' | 'calibrating' | 'ready' | 'low_signal' | 'paused';
  reason?: string;
  exhaleProgress?: number;
  blinkProgress?: number;
  pendingDouble?: boolean;
}

declare global {
  interface Window {
    __e2e?: {
      consentCalls: boolean[];
      cameraRequests: number;
      cameraStarts: number;
      cancelCalls: number;
      fallbackCalls: Array<{ kind: string; action: string }>;
      exportCalls: string[];
    };
  }
}

export function attachHygiene(page: Page): PageHygiene {
  const hygiene: PageHygiene = { consoleErrors: [], pageErrors: [], notFound: [] };
  page.on('console', (msg: ConsoleMessage) => {
    if (msg.type() === 'error') hygiene.consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => {
    hygiene.pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() === 404) hygiene.notFound.push(res.url());
  });
  return hygiene;
}

export function assertClean(hygiene: PageHygiene): void {
  expect(hygiene.pageErrors, 'uncaught page errors').toEqual([]);
  expect(hygiene.consoleErrors, 'console errors').toEqual([]);
  expect(hygiene.notFound, 'HTTP 404s').toEqual([]);
}

export async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    return {
      scrollWidth: Math.max(doc.scrollWidth, document.body.scrollWidth),
      clientWidth: doc.clientWidth,
    };
  });
  expect(overflow.scrollWidth, 'horizontal overflow').toBeLessThanOrEqual(overflow.clientWidth + 1);
}

export async function openRenderer(page: Page): Promise<PageHygiene> {
  const hygiene = attachHygiene(page);
  await page.goto(RENDERER + '/');
  await expect(page.getByRole('heading', { name: /before the camera turns on/i })).toBeVisible();
  return hygiene;
}

export async function enterFallback(page: Page): Promise<void> {
  await page.getByRole('button', { name: /continue with keyboard \/ dwell|use keyboard \/ dwell instead/i }).click();
  await expect(page.getByRole('button', { name: 'Reading' })).toBeVisible();
}

export async function installDesktopBridge(page: Page, options: DesktopMockOptions = {}): Promise<void> {
  await page.route('**/smartspectra.js', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'text/javascript; charset=utf-8',
      body: '/* HushkeyCamera is provided by the E2E desktop harness. */\n',
    });
  });

  await page.addInitScript((cfg: DesktopMockOptions) => {
    const listeners = {
      status: [] as Array<(status: unknown) => void>,
      action: [] as Array<(event: unknown) => void>,
      calibration: [] as Array<(status: unknown) => void>,
    };
    const idleCal = { phase: 'idle', progress: 0, message: '' };
    const restCal = { phase: 'rest', progress: 0.28, message: 'Learning resting breath and blink.' };
    let consent = { granted: false, decidedAt: null as string | null, textVersion: 1 };
    let paused = false;
    let calibration = idleCal;
    const gesture = {
      exhaleMs: Math.round((cfg.exhaleProgress ?? 0) * 2000),
      exhaleTargetMs: 2000,
      exhaleProgress: cfg.exhaleProgress ?? 0,
      blinkHeldMs: Math.round((cfg.blinkProgress ?? 0) * 600),
      blinkTargetMs: 600,
      blinkProgress: cfg.blinkProgress ?? 0,
      backTargetMs: 2000,
      pendingDouble: cfg.pendingDouble === true,
    };

    const status = () => ({
      running: consent.granted,
      paused,
      readiness: paused
        ? 'paused'
        : calibration.phase === 'settling' || calibration.phase === 'rest' || calibration.phase === 'prompt_slow_exhale'
          ? 'calibrating'
          : (cfg.readiness ?? 'uncalibrated'),
      quality: cfg.quality ?? 'good',
      reason: cfg.reason ?? 'ok',
      talking: cfg.talking === true,
      mode: 'reading',
      calibration,
      calibrated: cfg.readiness === 'ready',
      blinkOnly: false,
      sdk: {
        loaded: true,
        version: '3.5.0',
        error: null,
        keyConfigured: cfg.keyConfigured !== false,
      },
      gesture,
    });

    const emit = (kind: keyof typeof listeners, payload: unknown) => {
      for (const fn of listeners[kind]) fn(payload);
    };

    window.__e2e = {
      consentCalls: [],
      cameraRequests: 0,
      cameraStarts: 0,
      cancelCalls: 0,
      fallbackCalls: [],
      exportCalls: [],
    };

    window.hushkey = {
      getState: async () => ({
        consent,
        status: status(),
        profile: null,
        sdk: status().sdk,
        statusBridgeUrl: null,
      }),
      getConsent: async () => consent,
      setConsent: async (granted: boolean) => {
        consent = { granted: granted === true, decidedAt: new Date().toISOString(), textVersion: 1 };
        window.__e2e!.consentCalls.push(consent.granted);
        return consent;
      },
      getSdkConfig: async () =>
        cfg.keyConfigured === false ? null : { apiKey: 'e2e-test-key', enableTelemetry: false as const },
      requestCamera: async () => {
        window.__e2e!.cameraRequests += 1;
        return true;
      },
      start: async () => ({ ok: true as const, value: status() }),
      stop: async () => ({ ok: true as const, value: status() }),
      calibrate: async () => {
        calibration = restCal;
        emit('calibration', calibration);
        emit('status', status());
        return { ok: true as const, value: calibration };
      },
      cancelCalibrate: async () => {
        window.__e2e!.cancelCalls += 1;
        calibration = idleCal;
        emit('calibration', calibration);
        emit('status', status());
        return { ok: true as const, value: calibration };
      },
      fallback: async (input: { kind: string; action: string }) => {
        window.__e2e!.fallbackCalls.push(input);
        if (input.action === 'PAUSE') paused = true;
        if (input.action === 'RESUME') paused = false;
        emit('status', status());
        return { ok: true as const, value: [] };
      },
      setMode: async () => ({ ok: true as const, value: status() }),
      exportLog: async (format: 'json' | 'markdown') => {
        window.__e2e!.exportCalls.push(format);
        return { ok: true as const, value: { path: '/tmp/hushkey-session.' + (format === 'markdown' ? 'md' : 'json') } };
      },
      reportFrames: () => undefined,
      reportValidation: () => undefined,
      reportSdkEvent: () => undefined,
      onStatus: (listener: (status: unknown) => void) => {
        listeners.status.push(listener);
        return () => undefined;
      },
      onAction: (listener: (event: unknown) => void) => {
        listeners.action.push(listener);
        return () => undefined;
      },
      onCalibration: (listener: (status: unknown) => void) => {
        listeners.calibration.push(listener);
        return () => undefined;
      },
    };

    window.HushkeyCamera = class {
      active = false;
      cb: { onPreview?(stream: MediaStream): void };
      constructor(cb?: { onPreview?(stream: MediaStream): void }) {
        this.cb = cb ?? {};
      }
      async start() {
        window.__e2e!.cameraStarts += 1;
        if (cfg.cameraError) return cfg.cameraError;
        this.active = true;
        const canvas = document.createElement('canvas');
        canvas.width = 160;
        canvas.height = 120;
        const stream = canvas.captureStream(5);
        this.cb.onPreview?.(stream);
        return null;
      }
      async stop() {
        this.active = false;
      }
    };
  }, options);
}

export async function openDesktop(page: Page, options: DesktopMockOptions = {}): Promise<PageHygiene> {
  await installDesktopBridge(page, options);
  return openRenderer(page);
}

export async function acceptCamera(page: Page): Promise<void> {
  await page.getByRole('button', { name: /i agree — start the camera/i }).click();
}
