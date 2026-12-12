import { contextBridge, ipcRenderer } from "electron";
contextBridge.exposeInMainWorld("desktop", {
  call: (action: string, ...args: unknown[]) =>
    ipcRenderer.invoke("task", action, ...args),
  notice: (fn: (message: string) => void) =>
    ipcRenderer.on("notice", (_, message) => fn(message)),
});
