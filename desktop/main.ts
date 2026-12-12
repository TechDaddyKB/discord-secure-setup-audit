import {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  safeStorage,
  clipboard,
} from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  existsSync,
  readdirSync,
  writeFileSync,
  renameSync,
  readFileSync,
  statSync,
} from "node:fs";
import { open, seal } from "./crypto";
import { client, Visit } from "./discord";
import { project } from "../src/model";
import { z } from "zod";
const file = join(__dirname, "index.html");
let win: BrowserWindow,
  visit: Visit | undefined,
  busy = false,
  closing = false,
  minutes = 15,
  timer: NodeJS.Timeout | undefined;
const folder = app.getPath("userData"),
  pref = join(folder, "timeout.json");
function storage() {
  if (
    !safeStorage.isEncryptionAvailable() ||
    (process.platform === "linux" &&
      !["gnome_libsecret", "kwallet", "kwallet5", "kwallet6"].includes(
        safeStorage.getSelectedStorageBackend(),
      ))
  )
    return;
  return {
    wrap: (v: string) => safeStorage.encryptString(v),
    unwrap: (v: Buffer) => safeStorage.decryptString(v),
  };
}
function atomic(path: string, body: string) {
  const tmp = path + "." + crypto.randomUUID();
  writeFileSync(tmp, body, { flag: "wx", mode: 0o600, flush: true });
  renameSync(tmp, path);
}
async function end() {
  clearTimeout(timer);
  if (!visit) return "No active session.";
  const v = visit;
  visit = undefined;
  try {
    await v.leave();
    return "Bot removal verified.";
  } catch {
    return "Removal unconfirmed. Open Server Settings → Members, find the bot and kick it. Reset its token if needed.";
  }
}
function reset() {
  clearTimeout(timer);
  if (visit && minutes)
    timer = setTimeout(async () => {
      if (busy) return reset();
      win.webContents.send("notice", await end());
    }, minutes * 60000);
}
const slot = z.string().uuid();
function local(id: string) {
  return join(folder, slot.parse(id) + ".vault");
}
ipcMain.handle("task", async (event, action, ...args) => {
  if (
    event.sender !== win.webContents ||
    event.senderFrame !== win.webContents.mainFrame ||
    event.senderFrame.url !== pathToFileURL(file).href
  )
    throw Error("Invalid sender");
  const [a, b, c, d] = args;
  if (action === "activity") {
    reset();
    return;
  }
  if (action === "copy") {
    clipboard.writeText(z.string().max(2000).parse(a));
    return;
  }
  if (action === "projects")
    return readdirSync(folder)
      .filter(
        (name) =>
          name.endsWith(".vault") && slot.safeParse(name.slice(0, -6)).success,
      )
      .map((name) => ({
        id: name.slice(0, -6),
        updated: statSync(join(folder, name)).mtimeMs,
      }))
      .sort((a, b) => b.updated - a.updated);
  if (action === "status")
    return {
      secure: !!storage(),
      minutes,
      last: existsSync(join(folder, "last"))
        ? readFileSync(join(folder, "last"), "utf8")
        : "",
    };
  if (action === "save" || action === "export") {
    const data = project.parse(a);
    for (const s of [data.base, data.draft]) if (!d) s.members = undefined;
    const value = seal(
      data,
      z.string().parse(b),
      action === "save" ? storage() : undefined,
    );
    const dest =
      action === "save"
        ? local(c)
        : (
            await dialog.showSaveDialog(win, {
              defaultPath: "Plan.vault",
              filters: [{ name: "Encrypted plan", extensions: ["vault"] }],
            })
          ).filePath;
    if (!dest) return false;
    atomic(dest, value);
    if (action === "save") atomic(join(folder, "last"), c);
    return true;
  }
  if (action === "resume" || action === "import") {
    const path =
      action === "resume"
        ? local(b)
        : (
            await dialog.showOpenDialog(win, {
              properties: ["openFile"],
              filters: [{ name: "Encrypted plan", extensions: ["vault"] }],
            })
          ).filePaths[0];
    if (!path) return;
    try {
      if (statSync(path).size > 32000000) throw Error();
      return open(
        readFileSync(path, "utf8"),
        a,
        action === "resume" ? storage() : undefined,
      );
    } catch {
      throw Error(
        "Cannot open this file. Check the passphrase and file version.",
      );
    }
  }
  if (busy) throw Error("Wait for the current operation.");
  busy = true;
  try {
    if (action === "leave") return await end();
    if (action === "connect") {
      if (visit) throw Error("End your previous visit first.");
      minutes = z.number().int().min(0).max(1440).parse(c);
      if (d) atomic(pref, JSON.stringify(minutes));
      const v = new Visit(client(a), b);
      await v.begin();
      visit = v;
      return "Check your Discord direct messages for a private code.";
    }
    if (action === "scan" && visit) {
      const server = await visit.scan(a, b === true);
      return {
        server,
        result: c ? "Connected. End your visit when done." : await end(),
      };
    }
    throw Error("Start a new visit.");
  } catch (e) {
    throw Error(
      (e instanceof Error ? e.message : "Connection failed.") +
        " " +
        (visit ? await end() : "Check bot membership manually."),
    );
  } finally {
    busy = false;
    reset();
  }
});
if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(() => {
    if (existsSync(pref))
      minutes = z
        .number()
        .int()
        .min(0)
        .max(1440)
        .parse(JSON.parse(readFileSync(pref, "utf8")));
    win = new BrowserWindow({
      width: 1250,
      height: 860,
      minWidth: 760,
      minHeight: 560,
      backgroundColor: "#081225",
      webPreferences: {
        preload: join(__dirname, "preload.cjs"),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        devTools: false,
      },
    });
    win.removeMenu();
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.webContents.session.setPermissionRequestHandler((_w, _p, cb) =>
      cb(false),
    );
    win.on("close", async (e) => {
      if (closing) return;
      if (busy || visit) {
        e.preventDefault();
        if (busy) return;
        const result = await end();
        dialog.showMessageBoxSync(win, { message: result });
        closing = true;
        win.close();
      }
    });
    win.loadFile(file);
  });
app.on("window-all-closed", () => app.quit());
