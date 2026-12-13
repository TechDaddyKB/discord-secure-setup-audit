import { contextBridge, ipcRenderer } from "electron";
if (!process.sandboxed || !process.contextIsolated)
  throw Error("Unsafe renderer configuration");
const allowed = new Set([
  "activity",
  "guide",
  "copy",
  "book",
  "status",
  "records",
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
  "check",
  "review",
  "migration",
  "publish",
  "library",
  "installRules",
]);
contextBridge.exposeInMainWorld("desktop", {
  call: (action: string, ...args: unknown[]) => {
    if (!allowed.has(action)) throw Error("Unsupported action");
    return ipcRenderer.invoke("task", action, ...args);
  },
  notice: (fn: (message: { message: string; ended: boolean }) => void) => {
    ipcRenderer.on("notice", (_, message) => fn(message));
  },
});
