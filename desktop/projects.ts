import { book } from "../src/book";
import { Journal, migrationPending } from "./rescue";
import { Records, lifetime, type Undo } from "./records";
import { portable, reviewFile } from "../src/transfer";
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
import { project, sent } from "../src/model";
import { detect } from "./keyring";
import {
  createSession,
  encode,
  recover,
  reopen,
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
  "book",
  "records",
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
  private records: Records;
  private incoming?: { id: string; rows: Undo[] };
  pending(id: string, rows: Undo[]) {
    this.incoming = { id, rows };
  }
  constructor(private folder: string) {
    this.records = new Records(folder, atomic);
    const clean = () => {
      try {
        this.records.prune();
      } catch {
        /* Never expose expired rows, even if removal fails. */
      }
    };
    clean();
    setInterval(clean, 60000).unref();
  }
  workspace(id: string) {
    const active = this.active;
    if (!active || id !== active.id)
      throw Error("Open a saved encrypted project first.");
    const path = this.file(id);
    const load = () => reopen(this.read(path), active.session);
    const data = load();
    if (data.review || data.mode !== "Review")
      throw Error("Only verified owner projects support migration.");
    const journal = new Journal(this.folder, id, active.session.key, atomic);
    const records = this.records.open(id, active.session.key, data.base.id);
    return {
      data,
      journal,
      records,
      save: (p: typeof data) => {
        if (this.active !== active) throw Error("Reopen this project.");
        atomic(path, encode(active.session, p));
      },
    };
  }
  pendingMigration() {
    if (!migrationPending(this.folder)) return false;
    if (this.active) {
      const journal = new Journal(
        this.folder,
        this.active.id,
        this.active.session.key,
        atomic,
      );
      for (const run of journal.list()) journal.certify(run);
    }
    return migrationPending(this.folder);
  }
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
    if (action === "book") {
      const shared = z.boolean().parse(b),
        body = book(project.parse(a), shared);
      const choice = await dialog.showSaveDialog(win, {
        title: shared
          ? "Save shareable test checklist"
          : "Private unencrypted setup book · keep this file safe",
        defaultPath: shared ? "member-checklist.html" : "private-setup.html",
        filters: [{ name: "Offline web page", extensions: ["html"] }],
      });
      if (choice.canceled || !choice.filePath) return "Canceled.";
      if (choice.filePath.startsWith(this.folder))
        throw Error("Choose a location outside the project folder.");
      if (!choice.filePath.toLowerCase().endsWith(".html"))
        throw Error("Choose an HTML file.");
      atomic(choice.filePath, body);
      return "Saved. Open the HTML file in your browser to print.";
    }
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
      this.incoming = undefined;
      return;
    }
    if (action === "records") {
      if (!this.active || this.active.id !== a)
        throw Error("Unlock this project first.");
      const store = this.records.open(
        this.active.id,
        this.active.session.key,
        z.string().parse(b),
      );
      if (c === "delete") store.clear();
      if (c === "shorten") store.shorten(lifetime.parse(d));
      return store.read().map((r) => ({
        created: r.created,
        expires: r.expires,
        count: r.previous.length,
      }));
    }
    if (action === "save" || action === "export") {
      let data = project.parse(a);
      const password = z.string().parse(b);
      if (action === "export") {
        const options = z
          .object({
            kind: z.enum(["portable", "full", "plan", "return"]),
            members: z.boolean().default(false),
            backups: z.boolean().default(false),
          })
          .parse(d);
        const { kind } = options;
        let records: Undo[] | undefined;
        if (kind === "plan" || kind === "return") {
          data = reviewFile(data, kind);
        } else {
          data = portable(
            data,
            options.members,
            options.backups || kind === "full",
          );
          if (kind === "full") {
            if (!this.active || this.active.id !== c)
              throw Error("Save this project first.");
            records = this.records
              .open(this.active.id, this.active.session.key, data.base.id)
              .read();
          }
        }
        const archive = encode(
          await createSession(password, false),
          data,
          records,
        );
        const { filePath } = await dialog.showSaveDialog(win, {
          defaultPath: kind + ".vault",
          filters: [{ name: "Encrypted plan", extensions: ["vault"] }],
        });
        if (!filePath) return false;
        if (filePath.startsWith(this.folder))
          throw Error("Select a different backup location.");
        if (kind === "plan") {
          // Save the matching baseline before releasing the file. Closing
          // during the following renderer autosave must not orphan a reply.
          const session = this.active;
          if (!session || session.id !== c)
            throw Error("Save this project first.");
          const registered = sent.parse(args[4]);
          const path = this.file(session.id);
          const local = reopen(this.read(path), session.session);
          if (
            local.review ||
            data.review?.id !== registered.id ||
            registered.ids.find(([alias]) => alias === data.base.id)?.[1] !==
              local.base.id
          )
            throw Error("Reopen the original project before sharing.");
          (local.sent ??= []).push(registered);
          atomic(path, encode(session.session, local));
        }
        atomic(filePath, archive);
        return true;
      }
      if (d !== true) {
        delete data.base.members;
        delete data.draft.members;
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
      if (existsSync(path)) {
        const stored = reopen(this.read(path), session);
        if (
          JSON.stringify(stored.posts?.receipts ?? []) !==
          JSON.stringify(data.posts?.receipts ?? [])
        )
          throw Error(
            "Delivery records changed. Reopen the project before editing.",
          );
      }
      atomic(path, encode(session, data));
      if (this.incoming?.id === id) {
        const store = this.records.open(id, session.key, data.base.id);
        while (this.incoming.rows.length) {
          store.save(this.incoming.rows[0]);
          this.incoming.rows.shift();
        }
        this.incoming = undefined;
      }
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
        const { data, session, records } = await unlock(
          raw,
          secret,
          action === "resume",
          ring,
        );
        if (action === "resume") {
          this.active = { id: slot.parse(b), session };
          return { data, recovery: !!session.header.recovery };
        }
        if (records) this.pending(slot.parse(b), records);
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
