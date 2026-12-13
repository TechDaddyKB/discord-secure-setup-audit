import { contextBridge, ipcRenderer } from "electron";
if (!process.sandboxed || !process.contextIsolated)
  throw Error("Unsafe renderer configuration");
const allowed = new Set([
  "activity",
  "copy",
  "status",
  "projects",
  "save",
  "export",
  "resume",
  "import",
  "recovery",
  "recover",
  "forget",
  "locate",
  "preview",
  "leave",
  "connect",
  "scan",
]);
contextBridge.exposeInMainWorld("desktop", {
  call: (action: string, ...args: unknown[]) => {
    if (!allowed.has(action)) throw Error("Unsupported action");
    return ipcRenderer.invoke("task", action, ...args);
  },
  notice: (fn: (message: string) => void) => {
    ipcRenderer.on("notice", (_, message) => fn(message));
  },
});
