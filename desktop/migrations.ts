import { repair } from "./exception";
import { protectedPlan } from "./protections";
import { dialog, type BrowserWindow } from "electron";
import { createHash } from "node:crypto";
import { instruction, type Outcome } from "../src/migration";
import { options } from "../src/migration";
import type { Library } from "../src/catalog";
import { atomic, type Projects } from "./projects";
import type { Visits } from "./session";
import {
  compile,
  commitResult,
  hash,
  logView,
  signature,
  type Run,
} from "./plan";
import {
  kitData,
  readKit,
  rescue,
  reverse,
  writeKit,
  verifyKit,
} from "./rescue";
import { review, fingerprint, transport, execute, status } from "./runner";
import { snapshot, type Assignment } from "./records";
import { Pending, type Visit } from "./discord";
type Ticket = {
  run: Run;
  owner: Visit;
  slot: string;
  project: string;
  kit?: string;
};
export class Migrations {
  private ticket?: Ticket;
  clear() {
    this.ticket = undefined;
  }
  async request(
    win: BrowserWindow,
    projects: Projects,
    visits: Visits,
    lib: Library,
    input: unknown,
  ): Promise<Outcome> {
    const a = instruction.parse(input);
    await projects.flush();
    const { data: p, journal, records, save } = projects.workspace(a.slot);
    const guild = p.base.id;
    const logs = () =>
      journal
        .list()
        .filter((x) => x.original.id === guild)
        .map(logView);
    if (a.cmd === "history") return { logs: logs() };
    if (a.cmd === "cancel") {
      this.clear();
      return { message: "Preview discarded. Nothing else will be applied." };
    }
    const result = await visits.migration(
      guild,
      async (v, active): Promise<Outcome> => {
        try {
          const t = this.ticket;
          if (a.cmd === "kit" || a.cmd === "run") {
            if (
              !t ||
              t.owner !== v ||
              t.slot !== a.slot ||
              t.project !== hash(p) ||
              t.run.id !== a.id ||
              t.run.library !== lib.version
            )
              throw Error(
                "The preview changed. Review the current project again.",
              );
            const run = t.run;
            if (a.cmd === "kit") {
              const { filePath } = await dialog.showSaveDialog(win, {
                defaultPath: "Emergency-" + run.id.slice(0, 8) + ".kit",
              });
              if (!filePath) return { message: "No kit was saved." };
              await writeKit(filePath, run, a.pass ?? "", atomic);
              t.kit = filePath;
              return {
                review: review(run, true),
                message:
                  "Encrypted kit and phone guide verified. Store both somewhere you can reach from another device.",
              };
            }
            if (!a.ack || (run.history && !a.history) || !run.steps.length)
              throw Error(
                "Review the scope, changed access and recovery plan first.",
              );
            if (run.mode === "Full Maintenance" && (!t.kit || !a.remote))
              throw Error(
                "Save a validated kit accessible on another device first.",
              );
            if (t.kit) await verifyKit(t.kit, run, a.pass ?? "");
            const people: Assignment[] = [];
            const live = await v.scan(true, undefined, people);
            if (!active() || signature(live) !== run.expected)
              throw Error(
                "Discord changed since preview. Recheck and resolve differences.",
              );
            const page = review(run, !!t.kit);
            if (page.timeout) {
              if (!a.timeout)
                throw Error("Automatic timeouts need separate approval.");
              const separate = await dialog.showMessageBox(win, {
                type: "warning",
                buttons: ["Cancel", "Approve automatic timeouts"],
                defaultId: 0,
                cancelId: 0,
                message: "Allow Discord to silence people automatically?",
                detail:
                  "A mistaken match can prevent someone from participating. Review the rules and durations shown before continuing.",
              });
              if (separate.response !== 1)
                return {
                  message: "Automatic timeouts declined. No changes made.",
                };
            }
            const code = page.digest.slice(0, 16);
            const answer = await dialog.showMessageBox(win, {
              type: "warning",
              buttons: ["Cancel", "Approve actual changes"],
              defaultId: 0,
              cancelId: 0,
              message: run.action + " · " + guild + " · " + run.mode,
              detail:
                "This changes Discord. " +
                (page.pilot
                  ? "Apply the pilot only, then pause. "
                  : "Apply the remaining verified batches. ") +
                "Plan " +
                code +
                " · " +
                page.count +
                " remaining steps. " +
                (page.history ? "People may read old conversations. " : "") +
                (page.maintenance
                  ? "Messages and voice may be interrupted. "
                  : "") +
                "Review the complete scope in Migrate.\n" +
                page.lines.slice(0, 8).join("\n").slice(0, 650),
            });
            if (answer.response !== 1)
              return { message: "Canceled. Nothing else was applied." };
            if (!active()) throw Error("The visit ended.");
            const end = page.pilot ? run.pilot : run.steps.length;
            const segment = run.steps.slice(run.cursor, end);
            const summary = [
              run.action +
                " · " +
                run.mode +
                " · " +
                (page.pilot ? "pilot" : "approved batches"),
              "Plan " + code + " · " + segment.length + " actual operations.",
              page.timeout ? "Automatic timeouts enabled." : "",
              page.history ? "Old messages may become visible." : "",
              page.risks ? "Check role assignments and security warnings." : "",
              ...segment.map((x) => x.title),
              ...(segment.some((x) => x.fix)
                ? [
                    "Check the full settings, private readers and exemptions in Migrate.",
                  ]
                : run.details),
            ]
              .filter(Boolean)
              .join("\n");
            const sensitive =
              page.maintenance ||
              page.history ||
              page.risks ||
              segment.length > 1 ||
              segment.some(
                (x) =>
                  !x.create ||
                  !x.low ||
                  x.rooms?.[0].type !== 4 ||
                  x.rooms[0].permission_overwrites.length,
              );
            const proof = await v.authorize(
              summary.length <= 820
                ? summary
                : summary.slice(0, 730) +
                    "…\nMatch the complete scope and fingerprint in the app.",
              fingerprint(run),
              sensitive,
              { run: run.id, steps: segment },
            );
            if (!proof.approved)
              return {
                label: proof.label,
                message:
                  "React to the matching change request, then confirm this same preview.",
              };
            if (!active()) throw Error("Visit expired.");
            const affected = run.steps.flatMap((x) =>
              x.member ? [x.member.ref] : [],
            );
            const reference = (id: string) =>
              createHash("sha256")
                .update(guild + ":" + id)
                .digest("hex")
                .slice(0, 32);
            if (run.state === "Prepared") {
              journal.backup(run, run.original);
              if (affected.length) {
                const rows = people.filter((row) =>
                  affected.includes(reference(row.member)),
                );
                if (rows.length !== affected.length)
                  throw Error("Check member recovery coverage.");
                const record = snapshot(guild, rows, p.retention ?? 30);
                records.save(record);
                if (!records.read().some((r) => hash(r) === hash(record)))
                  throw Error("Member recovery backup cannot be verified.");
                run.record = record.created;
              }
              journal.save(run);
            }
            if (
              affected.length &&
              (!run.record ||
                !records.read().some((x) => x.created === run.record))
            )
              throw Error("Member recovery records expired or were removed.");
            this.clear();
            await execute(run, transport(v, run, active), journal, lib);
            if (run.state === "Complete") {
              if (
                run.action === "Migration" ||
                run.action === "Security" ||
                run.steps.some((x) => x.fix || x.exceptionRole)
              )
                save(commitResult(p, run));
              if (run.source) {
                const src = journal.load(run.source);
                src.state = "Stopped · reviewed recovery completed.";
                journal.save(src);
              }
            }
            return {
              message: run.state,
              logs: logs(),
              refresh:
                run.state === "Complete" &&
                (run.action === "Migration" ||
                  run.action === "Security" ||
                  run.steps.some((x) => x.fix || x.exceptionRole)),
            };
          }
          this.clear();
          const live = await v.scan(true);
          let run: Run;
          if (a.cmd === "plan" || a.cmd === "protect" || a.cmd === "repair") {
            if (
              journal
                .list()
                .some(
                  (x) =>
                    x.original.id === guild &&
                    x.state !== "Complete" &&
                    !x.state.startsWith("Stopped"),
                )
            )
              throw Error(
                "Resume, recover or stop the previous run before starting another.",
              );
            run =
              a.cmd === "repair"
                ? repair(p, live, options.parse(a.options), lib)
                : a.cmd === "protect"
                  ? protectedPlan(p, live, lib)
                  : compile(p, live, options.parse(a.options), lib);
          } else if (a.cmd === "openKit") {
            const { filePaths } = await dialog.showOpenDialog(win, {
              properties: ["openFile"],
              filters: [{ name: "Emergency kit", extensions: ["kit"] }],
            });
            if (!filePaths.length) return { message: "No kit selected." };
            run = rescue(
              await readKit(filePaths[0], a.pass ?? "", guild),
              live,
              lib,
            );
          } else {
            const source = journal.load(a.id!);
            if (source.original.id !== guild) throw Error("Wrong server.");
            if (a.cmd === "resume") {
              journal.verify(source);
              if (source.state === "Prepared") source.state = "Paused";
              if (
                source.state === "Complete" ||
                source.state.startsWith("Stopped")
              )
                throw Error("This run has ended.");
              if (!status(source, live)) {
                journal.save(source);
                return { message: source.state, logs: logs() };
              }
              if (source.library !== lib.version)
                throw Error("Replan with the current security library.");
              if (source.cursor === source.steps.length) {
                await execute(
                  source,
                  transport(v, source, active),
                  journal,
                  lib,
                );
                if (
                  source.state === "Complete" &&
                  (source.action === "Migration" ||
                    source.steps.some((x) => x.fix || x.exceptionRole))
                )
                  save(commitResult(p, source));
                return {
                  message: source.state,
                  logs: logs(),
                  refresh:
                    source.state === "Complete" &&
                    (source.action === "Migration" ||
                      source.steps.some((x) => x.fix || x.exceptionRole)),
                };
              }
              journal.save(source);
              run = source;
            } else if (a.cmd === "undo") {
              if (
                source.steps.some(
                  (x) =>
                    x.member &&
                    (!a.selected?.length || a.selected.includes(x.id)),
                ) &&
                !records.read().some((x) => x.created === source.record)
              )
                throw Error(
                  "Member recovery records expired or were removed. Restore member access manually.",
                );
              run = reverse(source, live, a.selected ?? [], lib);
            } else {
              if (source.state === "Complete")
                throw Error("This run already finished.");
              run = rescue(kitData(source), live, lib);
              run.source = source.id;
              if (a.cmd === "stop" && !run.steps.length) {
                source.state =
                  "Stopped · keep completed changes. " +
                  (run.warnings.length
                    ? "Check uncertain restrictions manually."
                    : "");
                source.warnings.push(...run.warnings);
                journal.save(source);
                return { message: source.state, logs: logs() };
              }
            }
          }
          for (const op of run.steps)
            if (op.exceptionRole) {
              const c = op.rooms?.[0];
              if (
                !c ||
                !p.draft.rooms.some(
                  (x) =>
                    x.type === 4 && x.id === c.parent_id && x.policy === "bot",
                ) ||
                (p.layout?.strategy === "Custom Scope" &&
                  !p.layout.selected.includes("room:" + c.id))
              )
                throw Error(
                  "Check bot management and scope before proceeding.",
                );
            }
          this.ticket = { run, owner: v, slot: a.slot, project: hash(p) };
          return {
            review: review(run),
            logs: logs(),
            message: "Preview only. Compare scope and access before approving.",
          };
        } catch (e) {
          if (e instanceof Pending) throw e;
          return {
            message:
              e instanceof Error && e.name === "Error"
                ? e.message
                : "Unable to verify this operation. Recheck the project, backup and server.",
          };
        } finally {
          v.revoke();
        }
      },
    );
    return result;
  }
}
