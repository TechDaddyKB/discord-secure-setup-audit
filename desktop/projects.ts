import { dialog, shell, type BrowserWindow } from "electron";
import {
  existsSync,
  readFileSync,
  statSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  readdirSync,
} from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { project } from "../src/model";
import { detect } from "./keyring";
import {
  createSession,
  encode,
  recover,
  unlock,
  withRecovery,
  type Session,
} from "./vault";
import { printKey } from "./print";

export function atomic(path: string, body: string) {
  const tmp = path + "." + crypto.randomUUID();
  try {
    writeFileSync(tmp, body, { flag: "wx", mode: 0o600, flush: true });
    renameSync(tmp, path);
  } finally {
    if (existsSync(tmp)) unlinkSync(tmp);
  }
}
const slot = z.string().uuid();
const actions = [
  "projects",
  "save",
  "export",
  "resume",
  "import",
  "recover",
  "recovery",
  "forget",
  "locate",
];
export class Projects {
  private ring = detect();
  private active?: { id: string; session: Session };
  private queue = Promise.resolve();
  constructor(private folder: string) {}
  handles(action: string) {
    return actions.includes(action);
  }
  private file(id: string) {
    return join(this.folder, slot.parse(id) + ".vault");
  }
  private last() {
    return join(this.folder, "last");
  }
  async status() {
    return {
      secure: !!(await this.ring),
      last: existsSync(this.last()) ? readFileSync(this.last(), "utf8") : "",
    };
  }
  private read(path: string) {
    if (statSync(path).size > 32000000) throw Error("File too large");
    return readFileSync(path, "utf8");
  }
  // Serialize project operations, including slow native dialogs. Only an
  // unlocked slot can be overwritten. Credentials never enter the project.
  request(win: BrowserWindow, action: string, args: unknown[]) {
    const pending = this.queue.then(() => this.dispatch(win, action, args));
    this.queue = pending.then(
      () => {},
      () => {},
    );
    return pending;
  }
  async flush() {
    await this.queue;
  }
  private async dispatch(win: BrowserWindow, action: string, args: unknown[]) {
    const [a, b, c, d] = args;
    const ring = await this.ring;
    if (action === "projects")
      return readdirSync(this.folder)
        .filter(
          (name) =>
            name.endsWith(".vault") &&
            slot.safeParse(name.slice(0, -6)).success,
        )
        .map((name) => ({
          id: name.slice(0, -6),
          updated: statSync(join(this.folder, name)).mtimeMs,
        }))
        .sort((a, b) => b.updated - a.updated);
    if (action === "forget") {
      this.active?.session.key.fill(0);
      this.active = undefined;
      return;
    }
    if (action === "save" || action === "export") {
      const data = project.parse(a);
      for (const s of [data.base, data.draft])
        if (d !== true) s.members = undefined;
      const password = z.string().parse(b);
      if (action === "export") {
        const archive = encode(await createSession(password, false), data);
        const { filePath } = await dialog.showSaveDialog(win, {
          defaultPath: "Plan.vault",
          filters: [{ name: "Encrypted plan", extensions: ["vault"] }],
        });
        if (!filePath) return false;
        if (existsSync(filePath) && filePath.startsWith(this.folder))
          throw Error("Select a different backup location.");
        atomic(filePath, archive);
        return true;
      }
      const id = slot.parse(c),
        path = this.file(id);
      if (this.active?.id !== id) {
        if (existsSync(path)) throw Error("Unlock the project before editing.");
        this.active = {
          id,
          session: await createSession(password, true, ring),
        };
      }
      const session = this.active.session;
      atomic(path, encode(session, data));
      atomic(this.last(), id);
      return { recovery: !!session.header.recovery };
    }
    if (action === "locate") {
      if (!this.active || this.active.id !== a)
        throw Error("Open a project first");
      shell.showItemInFolder(this.file(this.active.id));
      return;
    }
    if (action === "recovery") {
      if (!this.active || this.active.id !== a)
        throw Error("Save the project first");
      const { id, session } = this.active;
      if (session.header.recovery) throw Error("Recovery already configured.");
      const path = this.file(id);
      const { session: next, code } = withRecovery(session);
      const raw = this.read(path);
      const { data } = await unlock(raw, z.string().parse(c), true, ring);
      const updated = encode(next, data);
      recover(updated, code);
      if (b === "print") {
        if (!(await printKey(win, id, code))) return false;
      } else if (b === "save") {
        const { filePath } = await dialog.showSaveDialog(win, {
          defaultPath: "Recovery-" + id.slice(0, 8) + ".txt",
          filters: [{ name: "Private recovery key", extensions: ["txt"] }],
        });
        if (!filePath) return false;
        if (filePath.startsWith(this.folder) || existsSync(filePath))
          throw Error("Choose a new file outside the project folder.");
        writeFileSync(
          filePath,
          "Discord Secure Setup & Audit\nLocal project " +
            id +
            ".vault\n" +
            code +
            "\nKeep this key separate from your vault. Choose Recover a project and enter only the TDD2 line.\n",
          { flag: "wx", mode: 0o600, flush: true },
        );
      } else throw Error("Choose Save or Print.");
      if (raw !== this.read(path))
        throw Error("File changed. Discard that key and reopen the project.");
      atomic(path, updated);
      this.active.session = next;
      return true;
    }
    if (action === "resume" || action === "import" || action === "recover") {
      const path =
        action === "resume"
          ? this.file(slot.parse(b))
          : (
              await dialog.showOpenDialog(win, {
                properties: ["openFile"],
                filters: [{ name: "Encrypted project", extensions: ["vault"] }],
              })
            ).filePaths[0];
      if (!path) return;
      try {
        const secret = z.string().parse(a);
        const raw = this.read(path);
        if (action === "recover") return recover(raw, secret.trim());
        const { data, session } = await unlock(
          raw,
          secret,
          action === "resume",
          ring,
        );
        if (action === "resume") {
          this.active = { id: slot.parse(b), session };
          return { data, recovery: !!session.header.recovery };
        }
        return data;
      } catch {
        throw Error(
          "Cannot open this file. Check the file type and password or recovery key.",
        );
      }
    }
    throw Error("Unsupported project operation");
  }
}
