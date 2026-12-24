/**
 * Hushkey Electron main process.
 *
 * Owns the consent gate, the signal engine (gate, calibration, switch machine,
 * session log), the SmartSpectra native bridge and the local status bridge.
 * Camera frames are captured by the renderer through the SmartSpectra SDK and
 * processed by the native SDK in this process; only normalised metric samples
 * reach the engine, and frames are never stored.
 */
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, powerSaveBlocker, session, systemPreferences } from 'electron';
import { appendFileSync, mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadDotEnv } from './env';
import { HushkeyController, type Mode } from '../src/engine/controller';
import type { FallbackInput } from '../src/engine/switchMachine';
import type { SignalFrame } from '../src/engine/types';
import { IPC, type AppState, type ConsentRecord, type ExportFormat, type Result } from '../src/shared/ipc';
import { CONSENT_TEXT_VERSION, readConsent, writeConsent } from './consentStore';
import { startPhoneAlert, type PhoneAlert } from './phoneAlert';
import { readProfile, writeProfile } from './profileStore';
import { initSmartSpectra, shutdownSmartSpectra } from './sdkBridge';
import { startStatusBridge } from './statusBridge';

// Read .env at startup, before anything uses process.env.PRESAGE_API_KEY.
loadDotEnv({ execDir: path.dirname(process.execPath), userDir: app.getPath('userData') });

const controller = new HushkeyController();

// Off unless asked for: writes the engine's numeric inputs for `npm run replay`.
const recordTo = process.env.HUSHKEY_RECORD;
if (recordTo) {
  mkdirSync(path.dirname(path.resolve(recordTo)), { recursive: true });
  console.log('Recording derived signal numbers (no video) to ' + path.resolve(recordTo));
  controller.onInput = (input) => appendFileSync(recordTo, JSON.stringify(input) + '\n');
}
let win: BrowserWindow | null = null;
let consent: ConsentRecord = { granted: false, decidedAt: null, textVersion: CONSENT_TEXT_VERSION };
let bridgeUrl: string | null = null;
let tickTimer: NodeJS.Timeout | null = null;
let savedProfileAt = 0;
let helpSince: number | null = null;
let phone: PhoneAlert | null = null;
let awake: number | null = null;

const isMode = (m: unknown): m is Mode => m === 'reading' || m === 'phrases' || m === 'media' || m === 'help';
const isFallback = (f: unknown): f is FallbackInput => {
  if (!f || typeof f !== 'object') return false;
  const { kind, action } = f as Record<string, unknown>;
  return (
    (kind === 'dwell' || kind === 'keyboard' || kind === 'caregiver') &&
    (action === 'NEXT_ITEM' || action === 'SELECT' || action === 'BACK' || action === 'PAUSE' || action === 'RESUME')
  );
};

function send(channel: string, payload: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function publish(out: { status: ReturnType<HushkeyController['status']>; events: { action: string }[] }): void {
  send(IPC.status, out.status);
  for (const e of out.events) send(IPC.action, e);
  send(IPC.calibration, out.status.calibration);
  const profile = controller.getProfile();
  if (profile && profile.createdAt !== savedProfileAt) {
    savedProfileAt = profile.createdAt;
    void writeProfile(profile);
  }
}

function state(): AppState {
  return {
    consent,
    status: controller.status(),
    profile: controller.getProfile(),
    sdk: controller.status().sdk,
    statusBridgeUrl: bridgeUrl,
  };
}

// Breath and blinks are not input to the system, so it would sleep the screen on a hands-free user.
function keepAwake(): void {
  const wanted = helpSince !== null || controller.status().running;
  if (wanted && awake === null) awake = powerSaveBlocker.start('prevent-display-sleep');
  if (!wanted && awake !== null) {
    powerSaveBlocker.stop(awake);
    awake = null;
  }
}

function requireConsent<T>(): Result<T> | null {
  return consent.granted ? null : { ok: false, error: 'Camera consent has not been given.' };
}

function registerIpc(): void {
  ipcMain.handle(IPC.getState, () => state());
  ipcMain.handle(IPC.getConsent, () => consent);

  ipcMain.handle(IPC.setConsent, async (_e, granted: unknown) => {
    consent = await writeConsent(granted === true);
    controller.logger.record({ kind: 'consent', at: Date.now(), granted: consent.granted });
    if (!consent.granted) publish({ status: controller.stop(), events: [] });
    keepAwake();
    return consent;
  });

  ipcMain.handle(IPC.setApiKey, async (_e, input: unknown) => {
    const key = typeof input === 'string' ? input.trim() : '';
    // No whitespace, so it cannot add lines to the file.
    if (!/^\S{8,512}$/.test(key)) return { ok: false, error: 'That does not look like a Presage API key.' };
    await writeFile(path.join(app.getPath('userData'), '.env'), 'PRESAGE_API_KEY=' + key + '\n', { mode: 0o600 });
    process.env.PRESAGE_API_KEY = key;
    controller.setSdkStatus({ ...controller.status().sdk, keyConfigured: true });
    const status = controller.status();
    send(IPC.status, status);
    return { ok: true, value: status };
  });

  ipcMain.handle(IPC.getSdkConfig, () => {
    const apiKey = process.env.PRESAGE_API_KEY;
    if (!consent.granted || !apiKey) return null;
    return { apiKey, enableTelemetry: false as const };
  });

  ipcMain.handle(IPC.requestCamera, async () => {
    if (!consent.granted) return false;
    if (process.platform === 'darwin') return systemPreferences.askForMediaAccess('camera');
    return true;
  });

  ipcMain.handle(IPC.start, () => {
    const denied = requireConsent<ReturnType<HushkeyController['status']>>();
    if (denied) return denied;
    const status = controller.start();
    keepAwake();
    send(IPC.status, status);
    return { ok: true, value: status };
  });

  ipcMain.handle(IPC.stop, () => {
    const status = controller.stop();
    keepAwake();
    send(IPC.status, status);
    return { ok: true, value: status };
  });

  ipcMain.handle(IPC.calibrate, (_e, blinkOnly: unknown) => {
    const denied = requireConsent<ReturnType<HushkeyController['calibrate']>>();
    if (denied) return denied;
    if (!controller.status().running) controller.start();
    const status = controller.calibrate(blinkOnly === true);
    keepAwake();
    // A blink-only profile is complete at once, with no frame needed to publish or save it.
    publish({ status: controller.status(), events: [] });
    return { ok: true, value: status };
  });

  ipcMain.handle(IPC.cancelCalibrate, () => {
    const status = controller.cancelCalibration();
    send(IPC.calibration, status);
    send(IPC.status, controller.status());
    return { ok: true, value: status };
  });

  ipcMain.handle(IPC.fallback, (_e, input: unknown) => {
    if (!isFallback(input)) return { ok: false, error: 'Invalid fallback input.' };
    const out = controller.fallback(input);
    publish(out);
    return { ok: true, value: out.events };
  });

  ipcMain.handle(IPC.setMode, (_e, mode: unknown) => {
    if (!isMode(mode)) return { ok: false, error: 'Unknown mode.' };
    controller.setMode(mode);
    const status = controller.status();
    send(IPC.status, status);
    return { ok: true, value: status };
  });

  ipcMain.handle(IPC.exportLog, async (_e, format: unknown) => {
    const fmt: ExportFormat = format === 'markdown' ? 'markdown' : 'json';
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const defaultPath = 'hushkey-session-' + stamp + (fmt === 'markdown' ? '.md' : '.json');
    const options = { defaultPath, filters: [fmt === 'markdown' ? { name: 'Markdown', extensions: ['md'] } : { name: 'JSON', extensions: ['json'] }] };
    const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { ok: true, value: null };
    const text = fmt === 'markdown' ? controller.logger.toMarkdown() : JSON.stringify(controller.logger.toJSON(), null, 2);
    await writeFile(result.filePath, text, 'utf8');
    return { ok: true, value: { path: result.filePath } };
  });

  ipcMain.handle(IPC.setHelp, (_e, active: unknown) => {
    helpSince = active === true ? Date.now() : null;
    controller.logger.record({ kind: 'help', at: Date.now(), active: helpSince !== null });
    keepAwake();
    win?.flashFrame(helpSince !== null);
    if (helpSince === null) return;
    win?.show();
    win?.focus();
    app.dock?.bounce('critical');
  });

  const togglePhone = async (enabled: unknown) => {
    await phone?.close();
    phone = null;
    if (enabled !== true) return { ok: true, value: null };
    phone = await startPhoneAlert(() => helpSince);
    return phone ? { ok: true, value: phone.url } : { ok: false, error: 'This computer is not on a network the phone can reach.' };
  };
  // One at a time: overlapping calls would leave a server that "off" cannot close.
  let phoneJob: Promise<unknown> = Promise.resolve();
  ipcMain.handle(IPC.setPhoneAlert, (_e, enabled: unknown) => {
    const job = phoneJob.then(() => togglePhone(enabled));
    phoneJob = job.catch(() => undefined);
    return job;
  });

  ipcMain.on(IPC.frames, (_e, frames: unknown) => {
    if (!consent.granted || !Array.isArray(frames)) return;
    for (const frame of frames as SignalFrame[]) {
      if (!frame || typeof frame.receivedAt !== 'number') continue;
      publish(controller.frame(frame));
    }
  });

  ipcMain.on(IPC.validation, (_e, code: unknown) => {
    if (typeof code === 'number') controller.setValidation(code);
  });

  ipcMain.on(IPC.sdkEvent, (_e, status: unknown) => {
    if (typeof status === 'string') controller.logger.record({ kind: 'sdk', at: Date.now(), status: status.slice(0, 120) });
  });
}

async function createWindow(): Promise<void> {
  // A dark title bar, matching the app, whatever the system appearance is.
  nativeTheme.themeSource = 'dark';
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    title: 'Hushkey',
    backgroundColor: '#000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  const sdk = await initSmartSpectra(win);
  controller.setSdkStatus(sdk);
  if (sdk.error) controller.logger.record({ kind: 'sdk', at: Date.now(), status: sdk.error });

  await win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  // Only the caregiver button ends a help alert, so the window cannot be closed during one.
  win.on('close', (e) => {
    if (helpSince !== null && !quitting) e.preventDefault();
  });
  win.on('closed', () => {
    win = null;
    // The reopened window starts with phone alerts off; the server must match.
    void phone?.close();
    phone = null;
    // The new window starts at the first screen; a pause or calibration must not carry over.
    controller.cancelCalibration();
    controller.stop();
    keepAwake();
  });
}

app.whenReady().then(async () => {
  // Only this app's own pages may use the camera, and only after consent in the UI.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const own = wc === win?.webContents && details.requestingUrl.startsWith('file://');
    callback(permission === 'media' && consent.granted && own);
  });

  consent = await readConsent();
  const profile = await readProfile();
  if (profile) {
    controller.setProfile(profile);
    savedProfileAt = profile.createdAt;
  }

  // No Reload in the menu: it would drop a ringing help alert's only acknowledge button.
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: process.platform === 'darwin' ? 'appMenu' : 'fileMenu' },
      { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { role: 'togglefullscreen' }] },
      { role: 'windowMenu' },
    ]),
  );

  registerIpc();
  await createWindow();

  const bridge = await startStatusBridge({ status: () => controller.status(), summary: () => controller.logger.summary() });
  bridgeUrl = bridge?.url ?? null;

  tickTimer = setInterval(() => {
    if (controller.status().running) publish(controller.tick());
  }, 100);

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

let quitting = false;
app.on('before-quit', (e) => {
  if (quitting) return;
  quitting = true;
  e.preventDefault();
  if (tickTimer) clearInterval(tickTimer);
  controller.stop();
  void shutdownSmartSpectra().finally(() => app.quit());
});
