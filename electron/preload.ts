/**
 * Typed, minimal bridge exposed to the UI as window.hushkey.
 * Also loads the SmartSpectra preload bridge (window.__smartspectraBridge),
 * which the renderer SDK needs to reach the native SDK in the main process.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import '@smartspectra/node-sdk/preload';
import { IPC, type HushkeyApi } from '../src/shared/ipc';
import type { CalibrationStatus } from '../src/engine/calibration';
import type { EngineStatus } from '../src/engine/controller';
import type { SwitchEvent } from '../src/engine/types';

function subscribe<T>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, payload: T): void => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: HushkeyApi = {
  getState: () => ipcRenderer.invoke(IPC.getState),
  getConsent: () => ipcRenderer.invoke(IPC.getConsent),
  setConsent: (granted) => ipcRenderer.invoke(IPC.setConsent, granted === true),
  getSdkConfig: () => ipcRenderer.invoke(IPC.getSdkConfig),
  requestCamera: () => ipcRenderer.invoke(IPC.requestCamera),
  start: () => ipcRenderer.invoke(IPC.start),
  stop: () => ipcRenderer.invoke(IPC.stop),
  calibrate: (blinkOnly) => ipcRenderer.invoke(IPC.calibrate, blinkOnly === true),
  cancelCalibrate: () => ipcRenderer.invoke(IPC.cancelCalibrate),
  fallback: (input) => ipcRenderer.invoke(IPC.fallback, input),
  setMode: (mode) => ipcRenderer.invoke(IPC.setMode, mode),
  exportLog: (format) => ipcRenderer.invoke(IPC.exportLog, format),
  setHelp: (active) => ipcRenderer.invoke(IPC.setHelp, active === true),
  setPhoneAlert: (enabled) => ipcRenderer.invoke(IPC.setPhoneAlert, enabled === true),
  setApiKey: (key) => ipcRenderer.invoke(IPC.setApiKey, key),
  reportFrames: (frames) => ipcRenderer.send(IPC.frames, frames),
  reportValidation: (code) => ipcRenderer.send(IPC.validation, code),
  reportSdkEvent: (status) => ipcRenderer.send(IPC.sdkEvent, status),
  onStatus: (listener) => subscribe<EngineStatus>(IPC.status, listener),
  onAction: (listener) => subscribe<SwitchEvent>(IPC.action, listener),
  onCalibration: (listener) => subscribe<CalibrationStatus>(IPC.calibration, listener),
};

contextBridge.exposeInMainWorld('hushkey', api);
