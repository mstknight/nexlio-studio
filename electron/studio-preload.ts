import { contextBridge, ipcRenderer } from "electron";
import type { StudioAPI } from "../src/studio/types.ts";
const invoke =
  (name: string) =>
  (...args: any[]) =>
    ipcRenderer.invoke("studio:" + name, ...args);
const listen = (name: string) => (callback: (value: any) => void) => {
  const handler = (_event: Electron.IpcRendererEvent, value: unknown) =>
    callback(value);
  ipcRenderer.on("studio:" + name, handler);
  return () => {
    ipcRenderer.off("studio:" + name, handler);
  };
};
const api: StudioAPI = {
  bootstrap: invoke("bootstrap"),
  setupConnect: invoke("setup-connect"),
  setupCancel: invoke("setup-cancel"),
  saveSettings: invoke("settings"),
  saveSessions: invoke("sessions"),
  chooseDirectory: invoke("directory"),
  listFiles: invoke("list"),
  searchFiles: invoke("search"),
  readFile: invoke("read"),
  writeFile: invoke("write"),
  run: invoke("run"),
  cancel: invoke("cancel"),
  approve: invoke("approve"),
  onEvent: listen("event"),
  onFilesChanged: listen("files"),
  git: invoke("git"),
  diff: invoke("diff"),
  gitAction: invoke("git-action"),
  worktree: invoke("worktree"),
  restore: invoke("restore"),
  checkpointDiff: invoke("checkpoint-diff"),
  checkpointFile: invoke("checkpoint-file"),
  exportSession: invoke("export"),
  configuration: invoke("configuration"),
  saveConfiguration: invoke("save-configuration"),
  models: invoke("models"),
  terminalOpen: invoke("terminal-open"),
  terminalClose: invoke("terminal-close"),
  onTerminal: listen("terminal-data"),
  terminalWrite: (id, data) =>
    ipcRenderer.send("studio:terminal-write", id, data),
  terminalResize: (id, cols, rows) =>
    ipcRenderer.send("studio:terminal-resize", id, cols, rows),
  notify: invoke("notify"),
};
contextBridge.exposeInMainWorld("studio", api);
