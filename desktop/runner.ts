import { timeout } from "../src/protection";
import type { Visit } from "./discord";
import type { Assignment } from "./records";
import {
  hash,
  signature,
  simulate,
  remap,
  room,
  role,
  equalRoom,
  equalRole,
  type Run,
  type Step,
} from "./plan";
import type { Journal } from "./rescue";
import { audit, type Server } from "../src/model";
import type { Review } from "../src/migration";
import type { Library } from "../src/catalog";

export type Port = {
  read: () => Promise<Server>;
  write: (step: Step) => Promise<{ id: string } | null>;
  active: () => boolean;
};
export function transport(v: Visit, run: Run, active: () => boolean): Port {
  let people: Assignment[] = [];
  return {
    active,
    async read() {
      people = [];
      return await v.scan(true, undefined, people);
    },
    write(op) {
      return v.executeStep(op, run.id, people);
    },
  };
}
export const fingerprint = (run: Run) =>
  hash([
    run.id,
    run.action,
    run.mode,
    run.protected,
    run.library,
    run.expected,
    run.cursor,
    run.steps.slice(run.cursor),
    run.target,
    run.deadline,
    run.pilot,
  ]);
export function review(run: Run, kit = false): Review {
  const pending = run.steps.slice(run.cursor);
  const pilot = run.cursor < run.pilot;
  const lines = pending.map(
    (x, i) =>
      (pilot && i + run.cursor < run.pilot ? "Pilot · " : "") +
      x.title +
      (x.rooms && x.rooms.length > 1
        ? " · " +
          x.rooms
            .slice(1)
            .map((c) => "#" + c.name)
            .join(", ")
        : ""),
  );
  const changed = run.steps.filter((x) => x.phase === "Change");
  const maintenance = run.mode !== "Live Migration";
  return {
    id: run.id,
    mode: run.mode,
    name: run.original.name,
    guild: run.original.id,
    timeout: pending.some((x) => timeout(x.fix)),
    history: run.history,
    risks: run.risks,
    maintenance,
    kit,
    pilot,
    count: pending.length,
    action: run.action,
    backup: run.state !== "Prepared",
    digest: fingerprint(run),
    lines: [...lines, ...run.details],
    warnings: [
      ...new Set(run.warnings),
      ...(changed.length >= 5
        ? [
            "Large migration. Start with a low-risk pilot, then inspect access and resident bots.",
          ]
        : []),
    ],
  };
}
export function status(run: Run, live: Server) {
  if (run.original.id !== live.id) throw Error("Wrong recovery server.");
  const actual = signature(live),
    op = run.steps[run.cursor];
  if (op && op.status === "Unverified" && run.after === actual) {
    op.status = "Verified";
    op.observed = actual;
    run.cursor++;
    run.expected = actual;
    delete run.after;
    run.events.push("Confirmed on reconnect · " + op.title);
  }
  if (actual !== run.expected) {
    if (op?.create && op.status === "Unverified") {
      const matches =
        op.fix?.kind === "rule"
          ? (live.native?.rules?.filter(
              (r) => op.fix?.kind === "rule" && r.name === op.fix.after.name,
            ) ?? [])
          : op.rooms
            ? live.rooms.filter(
                (c) =>
                  c.name === op.rooms![0].name &&
                  c.parent_id === op.rooms![0].parent_id &&
                  c.type === op.rooms![0].type,
              )
            : live.roles.filter((r) => r.name === op.roles![0].name);
      run.state =
        "Creation unverified. Do not repeat it. Compare these possible matches in Discord · " +
        (matches.map((x) => x.name + " (" + x.id + ")").join(", ") ||
          "none found");
      return false;
    }
    if (op && op.status !== "Unverified") op.status = "Conflict";
    run.state = "Conflict · check later edits and remaining restrictions.";
    return false;
  }
  if (op && op.status === "Unverified" && run.steps[run.cursor] === op) {
    if (op.create) {
      run.state =
        "Creation unverified. Compare IDs in Discord before planning again.";
      return false;
    }
    op.status = "Failed";
  }
  return true;
}
function auditEnd(run: Run, live: Server, lib: Library) {
  if (
    signature(live) !== run.expected ||
    run.target.rooms.length !== live.rooms.length ||
    (run.steps.some((x) => x.fix) &&
      (hash(run.target.native) !== hash(live.native) ||
        run.target.onboarding !== live.onboarding)) ||
    run.target.roles.length !== live.roles.length ||
    run.target.rooms.some((x) => !equalRoom(x, room(live, x.id))) ||
    run.target.roles.some((x) => !equalRole(x, role(live, x.id)))
  )
    throw Error("Final audit found a difference.");
  const findings = audit(
    live,
    lib.rules.map(
      (r) => [1n << BigInt(r.bit), "Review", r.why] as [bigint, string, string],
    ),
  );
  run.target.security = live.security;
  run.target.roles = structuredClone(live.roles);
  run.events.push(
    (run.steps.some((x) => x.fix)
      ? "Final audit verified the approved security settings. "
      : "Final audit verified every planned room, role and membership. ") +
      findings.length +
      " security findings remain. Review Security audit.",
  );
  run.warnings.push(...findings);
  run.state = "Complete";
}
// Each request has a durable intent, a fresh authority and state check, and an
// independent readback. A new batch cannot begin after a failed verification.
export async function execute(
  run: Run,
  port: Port,
  journal: Pick<Journal, "save" | "verify">,
  lib: Library,
) {
  const until = run.cursor < run.pilot ? run.pilot : run.steps.length;
  try {
    journal.verify(run);
    if (run.library !== lib.version)
      throw Error("Security library changed. Review again.");
    run.state = "Applying";
    while (run.cursor < until) {
      const end = Math.min(until, run.cursor + 5);
      for (; run.cursor < end;) {
        const op = run.steps[run.cursor];
        const live = await port.read();
        if (signature(live) !== run.expected) {
          op.status = "Conflict";
          throw Error("Server changed before " + op.title);
        }
        if (!port.active()) throw Error("Visit interrupted.");
        const next = structuredClone(live);
        if (!op.create) {
          simulate(next, op);
          run.after = signature(next);
        }
        op.status = "Unverified";
        op.at = new Date().toISOString();
        op.attempts++;
        run.events.push("Attempt " + op.attempts + " · " + op.title);
        journal.save(run);
        const response = await port.write(op);
        if (op.create) {
          if (!response?.id)
            throw Error(
              "Creation response missing. Do not retry automatically.",
            );
          remap(
            run,
            op.fix?.kind === "rule"
              ? op.fix.after.id
              : (op.rooms ?? op.roles)![0].id,
            response.id,
          );
          simulate(next, op);
          run.after = signature(next);
          journal.save(run);
        }
        const observed = signature(await port.read());
        op.observed = observed;
        if (observed !== run.after) {
          if (observed === run.expected && !op.create) op.status = "Failed";
          throw Error("Check " + op.title + " in Discord.");
        }
        op.status = "Verified";
        run.expected = observed;
        delete run.after;
        run.cursor++;
        journal.save(run);
      }
      if (signature(await port.read()) !== run.expected)
        throw Error("Batch verification failed.");
      run.events.push("Batch verified through step " + end);
      journal.save(run);
    }
    if (run.cursor < run.steps.length)
      run.state =
        "Pilot verified · inspect rooms, staff and bots before continuing.";
    else auditEnd(run, await port.read(), lib);
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith("Discord returned 429")
    )
      run.events.push(
        "Discord asked us to slow down. Wait before rechecking. No write was retried.",
      );
    run.state =
      "Paused · recheck the server before retrying. Verified work is preserved.";
    run.events.push(
      "Stopped at step " +
        (run.cursor + 1) +
        ". Inspect remaining restrictions first.",
    );
  }
  journal.save(run);
}
