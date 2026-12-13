import { app, BrowserWindow, ipcMain, dialog, clipboard } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { existsSync, readFileSync } from "node:fs";
import { Projects, atomic } from "./projects";
import { client, Visit } from "./discord";
import { project, compare } from "../src/model";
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
let projects: Projects;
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
  if (action === "status") return { ...(await projects.status()), minutes };
  if (projects.handles(action)) return projects.request(win, action, args);
  if (action === "preview") {
    const { base, draft } = project.parse(a);
    return compare(base, draft);
  }
  if (busy) throw Error("Wait for the current operation.");
  busy = true;
  try {
    if (action === "leave") return await end();
    if (action === "connect") {
      if (visit) throw Error("End your previous visit first.");
      minutes = z.number().int().min(0).max(1440).parse(c);
      const v = new Visit(client(a), b);
      const choice = await dialog.showMessageBox(win, {
        type: "warning",
        buttons: ["Cancel", "Contact Discord"],
        defaultId: 0,
        cancelId: 0,
        message: "Start a temporary visit to server " + v.guild + "?",
        detail:
          "The Administrator bot can see private rooms. This visit checks bot membership, sends a private code to the server owner and can read configuration and member roles after verification. The bot will leave at the end. No saved plan can approve a visit.",
      });
      if (choice.response !== 1)
        throw Error("Visit canceled before contacting Discord.");
      if (d) atomic(pref, JSON.stringify(minutes));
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
    projects = new Projects(folder);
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
      e.preventDefault();
      if (busy) return;
      busy = true;
      await projects.flush();
      if (visit) dialog.showMessageBoxSync(win, { message: await end() });
      closing = true;
      win.close();
    });
    win.loadFile(file);
  });
app.on("window-all-closed", () => app.quit());
