import { command } from "./publishing";
import { type Assignment, lifetime, snapshot } from "./records";
import {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  clipboard,
  shell,
} from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { Projects, atomic } from "./projects";
import { client, Visit, cleanupHelp } from "./discord";
import { project, compare } from "../src/model";
import { z } from "zod";
import { Migrations } from "./migrations";
const migrations = new Migrations();
import { Visits, defaults, interval } from "./session";
import { LibraryStore } from "./library";
let library: LibraryStore, checking: Promise<unknown>;
const file = join(__dirname, "index.html");
let win: BrowserWindow,
  projects: Projects,
  visits: Visits,
  closing = false,
  confirming = false,
  closeRequested = false;
const folder = app.getPath("userData"),
  pref = join(folder, "timeout.json"),
  marker = join(folder, "visit-open");
function remembered() {
  try {
    return defaults(JSON.parse(readFileSync(pref, "utf8")));
  } catch {
    return 15;
  }
}
function mark(active: boolean) {
  if (active) atomic(marker, "Check Discord for an unfinished visit.");
  else rmSync(marker, { force: true });
}
ipcMain.handle("task", async (event, action, ...args) => {
  if (
    event.sender !== win.webContents ||
    event.senderFrame !== win.webContents.mainFrame ||
    event.senderFrame.url !== pathToFileURL(file).href
  )
    throw Error("Invalid sender");
  const [a, b, c, d] = args;
  if (action === "guide")
    return shell.openExternal(
      "https://techdaddykb.github.io/discord-secure-setup-audit/visit.html",
    );
  if (action === "activity") {
    visits.activity();
    return;
  }
  if (action === "copy") {
    clipboard.writeText(z.string().max(2000).parse(a));
    return;
  }
  if (action === "status")
    return {
      ...(await projects.status()),
      minutes: remembered(),
      interrupted: existsSync(marker),
      active: visits.active,
    };
  if (action === "library") {
    if (a === true) await checking;
    return library.state();
  }
  if (confirming && projects.handles(action))
    throw Error("Finish the active confirmation first.");
  if (projects.handles(action)) return projects.request(win, action, args);
  if (action === "preview") {
    const { base, draft } = project.parse(a);
    return compare(base, draft);
  }
  if (confirming || visits.busy || closing || closeRequested)
    throw Error("Wait for the current operation.");
  if (action === "installRules") {
    confirming = true;
    try {
      await projects.flush();
      const version = z.number().int().positive().parse(a);
      return await library.requestInstall(
        version,
        () =>
          visits.active ||
          closing ||
          closeRequested ||
          projects.pendingMigration(),
        async (detail) =>
          (
            await dialog.showMessageBox(win, {
              type: "question",
              buttons: ["Later", "Install rules"],
              defaultId: 0,
              cancelId: 0,
              message: "Install security rules v" + version + "?",
              detail:
                (existsSync(marker)
                  ? "Check Server Settings → Members and remove the bot first. An earlier visit may have been interrupted.\n\n"
                  : "") + detail,
            })
          ).response === 1,
      );
    } finally {
      confirming = false;
    }
  }
  if (action === "publish") {
    confirming = true;
    try {
      const cmd = command.parse(a);
      await projects.flush();
      const { data, save } = projects.workspace(cmd.slot);
      return await visits.migration(data.base.id, (v, active) =>
        v.publish(
          cmd,
          data,
          save,
          active,
          async (detail) =>
            (
              await dialog.showMessageBox(win, {
                type: "warning",
                buttons: ["Cancel", "Approve this post"],
                cancelId: 0,
                defaultId: 0,
                message: "Review one channel message",
                detail,
              })
            ).response === 1,
        ),
      );
    } finally {
      confirming = false;
    }
  }
  if (action === "migration") {
    confirming = true;
    try {
      return await migrations.request(
        win,
        projects,
        visits,
        library.state().current,
        a,
      );
    } finally {
      confirming = false;
    }
  }
  if (action === "leave") {
    migrations.clear();
    return visits.end();
  }
  if (action === "check") return visits.check();
  if (action === "scan") {
    const capture = a === true && b !== undefined;
    const previous: Assignment[] = [];
    const target = capture ? z.uuid().parse(b) : undefined;
    const days = capture ? lifetime.parse(c) : 30;
    const result = await visits.scan(
      a === true,
      capture ? previous : undefined,
      target,
      days,
    );
    if (target && "server" in result && previous.length)
      projects.pending(target, [snapshot(result.server.id, previous, days)]);
    return result;
  }
  if (action === "review") {
    confirming = true;
    try {
      return await visits.review(
        project.parse(a),
        async (lines) => {
          const response = await dialog.showMessageBox(win, {
            type: "warning",
            buttons: ["Cancel", "Confirm review"],
            defaultId: 0,
            cancelId: 0,
            message: "Review this proposal only?",
            detail:
              "Nothing will be applied. Access to old messages cannot be taken back once read. Prefer a new, empty channel.\n\n" +
              lines.join("\n"),
          });
          return response.response === 1;
        },
        {
          lib: library.state().current,
          id: z.string().optional().parse(b),
          ack: c === true,
        },
      );
    } finally {
      confirming = false;
    }
  }
  if (action !== "connect" || visits.active)
    throw Error("Finish the current visit first.");
  const minutes = interval.parse(c);
  const checkOnly = args[4] !== false,
    connected = args[5] === true;
  migrations.clear();
  const execution = args[7] === true;
  if (execution && (checkOnly || !connected))
    throw Error("A migration needs a separate connected visit.");
  const v = new Visit(
    client(z.string().parse(a)),
    z.string().parse(b),
    checkOnly,
    execution,
    execution || args[8] === true,
    args[9] === undefined
      ? undefined
      : z.strictObject({ slot: z.uuid(), days: lifetime }).parse(args[9]),
  );
  confirming = true;
  try {
    const choice = await dialog.showMessageBox(win, {
      type: "warning",
      buttons: ["Cancel", "Contact Discord"],
      defaultId: 0,
      cancelId: 0,
      message: "Start a temporary visit to server " + v.guild + "?",
      detail:
        v.consent +
        " " +
        "Only use a bot you created solely for this tool. Administrator can see private rooms and change the server, even in Check Only. We will check membership, message the owner, read settings after verification and remove the bot at the end. " +
        (minutes
          ? "Idle limit: " + minutes + " minutes."
          : "The idle timer is OFF. Administrator stays active until the visit ends."),
    });
    if (choice.response !== 1)
      throw Error("Visit canceled before contacting Discord.");
    if (args[6] !== true)
      throw Error("Confirm this is a dedicated management bot.");
    const started = await visits.start(v, minutes, connected);
    try {
      if (d === true || (minutes > 0 && remembered() === 0))
        atomic(pref, JSON.stringify(minutes));
    } catch {
      throw Error(
        "Timeout preference could not be saved. " + (await visits.end()),
      );
    }
    return started;
  } finally {
    confirming = false;
  }
});
if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(() => {
    library = new LibraryStore(join(folder, "security-library.json"), atomic);
    checking = library.check();
    projects = new Projects(folder);
    visits = new Visits(
      (message, ended) => {
        if (!win.isDestroyed() && !win.webContents.isDestroyed())
          win.webContents.send("notice", { message, ended });
      },
      () => projects.flush(),
      mark,
      () => migrations.clear(),
    );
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
    // The native menu normally supplies these shortcuts.
    win.webContents.on("before-input-event", (event, input) => {
      if (
        input.type !== "keyDown" ||
        input.alt ||
        !(process.platform === "darwin" ? input.meta : input.control)
      )
        return;
      const key = input.key;
      if (!["+", "=", "-", "0"].includes(key)) return;
      event.preventDefault();
      const current = win.webContents.getZoomFactor();
      win.webContents.setZoomFactor(
        key === "0"
          ? 1
          : Math.max(
              0.8,
              Math.min(
                3,
                Math.round(current * 10 + (key === "-" ? -1 : 1)) / 10,
              ),
            ),
      );
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.webContents.session.setPermissionRequestHandler((_w, _p, cb) =>
      cb(false),
    );
    win.webContents.on("render-process-gone", () => {
      void visits.end();
    });

    win.on("close", async (e) => {
      if (closing) return;
      e.preventDefault();
      if (closeRequested) return;
      closeRequested = true;
      while (confirming || visits.busy)
        await new Promise((resolve) => setTimeout(resolve, 100));
      await projects.flush();
      if (visits.active)
        dialog.showMessageBoxSync(win, { message: await visits.end() });
      else if (existsSync(marker))
        dialog.showMessageBoxSync(win, {
          message: "A previous removal is unconfirmed. " + cleanupHelp,
        });
      closing = true;
      win.close();
    });
    win.loadFile(file);
  });
app.on("window-all-closed", () => app.quit());
