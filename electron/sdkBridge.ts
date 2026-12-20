/**
 * Loads the native SmartSpectra runtime in the main process and binds the
 * official Electron IPC bridge. The renderer captures camera frames and the
 * main process runs the native SDK; processing stays on this device.
 *
 * The SDK is imported lazily so the app (and tests) can start on machines
 * where the native library cannot load; the failure is reported honestly.
 */
import { app, type BrowserWindow } from 'electron';
import path from 'node:path';
import type { SdkStatus } from '../src/engine/controller';

const NATIVE_LIB: Partial<Record<NodeJS.Platform, string>> = {
  darwin: 'libsmartspectra_capi.dylib',
  win32: 'smartspectra_capi.dll',
  linux: 'libsmartspectra_capi.so',
};

const started = new Set<{ destroy(): Promise<void> }>();

/**
 * Destroys native sessions before Node shuts down; a koffi callback that lands
 * during environment cleanup aborts the process.
 */
export async function shutdownSmartSpectra(): Promise<void> {
  const pending = [...started];
  await Promise.allSettled(pending.map((sdk) => sdk.destroy()));
}

export async function initSmartSpectra(win: BrowserWindow): Promise<SdkStatus> {
  const keyConfigured = Boolean(process.env.PRESAGE_API_KEY);
  if (app.isPackaged) {
    const lib = NATIVE_LIB[process.platform];
    if (lib) process.env.SMARTSPECTRA_CAPI_PATH = path.join(process.resourcesPath, 'smartspectra', lib);
  }
  try {
    const { bindSmartSpectraIpc, SmartSpectraSDK } = await import('@smartspectra/node-sdk/main');
    const proto = SmartSpectraSDK.prototype;
    const { start, destroy } = proto;
    proto.start = function () {
      started.add(this);
      return start.call(this);
    };
    proto.destroy = function () {
      const done = destroy.call(this);
      void done.finally(() => started.delete(this));
      return done;
    };
    bindSmartSpectraIpc(win, {
      logger: (level, msg) => console[level]('[smartspectra] ' + msg),
    });
    return { loaded: true, version: SmartSpectraSDK.version, error: null, keyConfigured };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      loaded: false,
      version: null,
      error: 'SmartSpectra SDK could not load on this machine (' + message.slice(0, 160) + ')',
      keyConfigured,
    };
  }
}
