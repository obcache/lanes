import { contextBridge, ipcRenderer } from "electron";
import type { DesktopBridge } from "../src/shared/model";
const bridge: DesktopBridge = {
  read: (name) => ipcRenderer.invoke("store:read", name),
  write: (name, value) => ipcRenderer.invoke("store:write", name, value),
  importAudio: (id, bytes) => ipcRenderer.invoke("audio:import", id, bytes),
  audioUrl: (id) => ipcRenderer.invoke("audio:url", id),
  api: (path, method, body) =>
    ipcRenderer.invoke("api:request", path, method, body),
  authStatus: () => ipcRenderer.invoke("auth:status"),
  window: (action) => ipcRenderer.send("window:action", action),
  exportData: (value) => ipcRenderer.invoke("backup:export", value),
  importData: () => ipcRenderer.invoke("backup:import"),
  managerStatus: () => ipcRenderer.invoke("manager:status"),
  managerOpen: (request) => ipcRenderer.invoke("manager:open", request),
  managerWeb: (request) => ipcRenderer.invoke("manager:web", request),
  catalogAudio: (id) => ipcRenderer.invoke("catalog:audio", id),
  removeCatalogAudio: (id) => ipcRenderer.invoke("catalog:remove-audio", id),
};
contextBridge.exposeInMainWorld("lanes", bridge);
