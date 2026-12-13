import { reverseFix } from "./protections";
import { label, readers } from "../src/protection";
import { randomBytes, hkdfSync } from "node:crypto";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { server, rules, follows, type Server } from "../src/model";
import { list } from "../src/catalog";
import { options } from "../src/migration";
import { settings } from "../src/transfer";
import type { Library } from "../src/catalog";
import { encrypt, decrypt, derive, box } from "./vault";
import {
  blank,
  categoryStep,
  room,
  role,
  equalRole,
  equalRoom,
  hash,
  restrict,
  simulate,
  step,
  validate,
  type Run,
} from "./plan";

function read(file: string) {
  if (statSync(file).size > 64000000) throw Error("Recovery file too large.");
  return readFileSync(file, "utf8");
}
// Bind a completion receipt to the encrypted bytes. Any new checkpoint
// invalidates it, even after a crash or when the project is locked.
export function migrationPending(dir: string) {
  return readdirSync(dir)
    .filter((n) => n.endsWith(".run"))
    .some((n) => {
      const path = join(dir, n);
      return (
        !existsSync(path + ".closed") ||
        read(path + ".closed") !== hash(read(path))
      );
    });
}
export class Journal {
  private key: Buffer;
  constructor(
    private dir: string,
    private slot: string,
    key: Buffer,
    private write: (path: string, data: string) => void,
  ) {
    this.key = Buffer.from(
      hkdfSync("sha256", key, z.uuid().parse(slot), "migration-v1", 32),
    );
  }
  private path(id: string) {
    return join(this.dir, this.slot + "." + z.uuid().parse(id) + ".run");
  }
  list() {
    return readdirSync(this.dir)
      .filter((n) => n.startsWith(this.slot + ".") && n.endsWith(".run"))
      .map((n) => this.load(n.split(".")[1]))
      .sort((a, b) => b.date.localeCompare(a.date));
  }
  load(id: string): Run {
    const value = box.parse(JSON.parse(read(this.path(id))));
    return JSON.parse(decrypt(this.key, value, "run:" + id).toString());
  }
  certify(run: Run) {
    if (run.state !== "Complete" && !run.state.startsWith("Stopped")) return;
    const path = this.path(run.id);
    if (hash(this.load(run.id)) !== hash(run))
      throw Error("Reopen migration history.");
    this.write(path + ".closed", hash(read(path)));
  }
  save(run: Run) {
    const path = this.path(run.id);
    const raw = JSON.stringify(
      encrypt(this.key, Buffer.from(JSON.stringify(run)), "run:" + run.id),
    );
    if (raw.length > 64000000)
      throw Error("Use smaller batches for this backup.");
    this.write(path, raw);
    if (hash(this.load(run.id)) !== hash(run))
      throw Error("Cannot verify recovery journal.");
    this.certify(run);
  }
  backup(run: Run, live: Server) {
    const file = this.path(run.id) + ".before";
    if (existsSync(file)) throw Error("Choose a new recovery session.");
    const data = Buffer.from(JSON.stringify(settings(live)));
    this.write(
      file,
      JSON.stringify(encrypt(this.key, data, "before:" + run.id)),
    );
    this.verify(run);
  }
  verify(run: Run) {
    const saved = decrypt(
      this.key,
      box.parse(JSON.parse(read(this.path(run.id) + ".before"))),
      "before:" + run.id,
    );
    if (hash(JSON.parse(saved.toString())) !== hash(run.original))
      throw Error("The backup no longer matches this run.");
  }
}
const kit = z.object({
  version: z.literal(1),
  created: z.string(),
  guild: z.string(),
  original: server,
  target: server,
  holds: z.array(server.shape.rooms.element),
  protected: z.array(z.string()),
});
export type Kit = z.infer<typeof kit>;
export function kitData(run: Run): Kit {
  return {
    version: 1,
    created: run.date,
    guild: run.original.id,
    original: settings(run.original),
    target: settings(run.target),
    holds: run.steps
      .filter((x) => x.phase === "Restrict")
      .map((x) => x.rooms![0]),
    protected: run.protected,
  };
}
const envelope = z.object({ salt: z.base64().length(24), data: box });
export async function sealKit(data: Kit, password: string) {
  const salt = randomBytes(16).toString("base64");
  return JSON.stringify({
    salt,
    data: encrypt(
      await derive(password, salt),
      Buffer.from(JSON.stringify(kit.parse(data))),
      "maintenance-kit-1",
    ),
  });
}
export async function openKit(raw: string, password: string, guild: string) {
  try {
    const { salt, data } = envelope.parse(JSON.parse(raw));
    const k = kit.parse(
      JSON.parse(
        decrypt(
          await derive(password, salt),
          data,
          "maintenance-kit-1",
        ).toString(),
      ),
    );
    if (
      k.guild !== guild ||
      k.original.id !== guild ||
      k.target.id !== guild ||
      k.original.members ||
      k.target.members
    )
      throw Error();
    return k;
  } catch {
    throw Error(
      "Check the kit, passphrase and selected server. No changes were made.",
    );
  }
}
export const phone = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Restore access · Tech Daddy Digital</title>
<style>body{background:#071124;color:white;max-width:40rem;margin:auto;padding:1rem;font:18px/1.55 system-ui;border-top:6px solid #6ee5d1}h1,h2,b{color:#6ee5d1}li{margin-bottom:1rem}</style>
<b>Tech Daddy Digital · Emergency Recovery Kit</b><h1>Restore essential access</h1>
<p>This guide works offline. Your encrypted kit records a plan before maintenance. It cannot tell you what actually happened.</p>
<ol><li>Use the owner account. Ask staff to pause changes. Keep private rooms private. Never turn on Administrator or View Channel for everyone to reopen chat.</li>
<li>If the bot is untrusted, go to Server Settings → Members, remove the management bot and check that it is gone. In the Discord Developer Portal open its application → Bot → Reset Token. Update the tool with the new token only. Secure the owner account and reset its password if needed.</li>
<li>On a trusted computer open the app, invite your dedicated bot to this server alone, select a migration visit and verify ownership. Open Migrate → Recover on another device → Open Emergency Kit. Choose the encrypted file and enter its separate passphrase.</li>
<li>Compare the original rooms with current restrictions. Restore only matching holds. Check the role names, staff and private audiences first. Skip anything staff changed later. Confirm the displayed plan and matching Discord message.</li>
<li>If the app is unavailable, use the owner account in Discord. Open Edit Category → Permissions for a known public help room. Compare with your last verified backup or a staff record. Restore only known previous posting and voice settings. Do not reset all permissions, sync exceptions or grant visibility. If unsure use a private staff message until you can check the backup.</li>
<li>Test chat, voice and reporting with a regular account. Confirm private rooms still stay hidden. Check staff, bots and the Audit Log. End the visit and verify removal in Members. Keep the encrypted kit and passphrase apart.</li></ol></html>`;
export async function writeKit(
  path: string,
  run: Run,
  password: string,
  write: (file: string, data: string) => void,
) {
  const guide = path + ".html";
  if (existsSync(path) || existsSync(guide))
    throw Error("Choose a new file name so an earlier kit stays intact.");
  const data = kitData(run);
  write(path, await sealKit(data, password));
  write(guide, phone);
  await verifyKit(path, run, password);
}
export async function verifyKit(path: string, run: Run, password: string) {
  const data = await openKit(read(path), password, run.original.id);
  if (
    hash(data) !== hash(kit.parse(kitData(run))) ||
    read(path + ".html") !== phone
  )
    throw Error("Save and verify the complete kit again.");
}
export function readKit(path: string, password: string, guild: string) {
  return openKit(read(path), password, guild);
}
export function rescue(k: Kit, live: Server, lib: Library) {
  if (live.id !== k.guild) throw Error("Wrong server.");
  const run = blank(
    live,
    options.parse({ protected: k.protected }),
    lib,
    "Restore restrictions",
  );
  const s = structuredClone(live);
  for (const hold of k.holds) {
    const id = hold.id;
    const c = room(s, id);
    if (!c) {
      run.warnings.push("Missing category · check manually.");
      continue;
    }
    const variants = [k.original, k.target].filter((v) => room(v, id));
    const prior = variants.map((v) => room(v, id)!);
    if (prior.some((old) => equalRoom(old, c))) {
      run.details.push(
        c.name + " · no matching hold to lift. Check chat manually.",
      );
      continue;
    }
    try {
      if (
        !equalRoom(
          hold,
          restrict(k.original, room(k.original, id)!, k.protected),
        )
      )
        throw Error();
      const match = variants.find((v) => {
        const old = room(v, id)!;
        return (
          old.policy === "ordinary" &&
          old.type === 4 &&
          equalRoom(restrict(v, old, k.protected), c)
        );
      });
      if (
        !match ||
        c.type !== 4 ||
        s.roles.some(
          (r) =>
            !equalRole(r, role(k.original, r.id)) &&
            !equalRole(r, role(k.target, r.id)),
        ) ||
        k.original.roles.some((r) => !role(s, r.id)) ||
        s.rooms.some(
          (x) =>
            x.parent_id === id &&
            !variants.some(
              (v) =>
                room(v, x.id)?.parent_id === id &&
                room(v, x.id)?.name === x.name &&
                room(v, x.id)?.type === x.type,
            ),
        )
      )
        throw Error();
      const target = room(match, id)!;
      // A kit may only lift participation restrictions. It cannot move rooms or grant visibility.
      const op = categoryStep(s, c, target, "Restore");
      run.details.push(
        c.name +
          " · matches a planned restriction. Return to " +
          target.name +
          " with these rules · " +
          (target.permission_overwrites
            .map(
              (x) =>
                role(s, x.id)!.name +
                " allows " +
                (list(BigInt(x.allow)) || "nothing extra") +
                " / blocks " +
                (list(BigInt(x.deny)) || "nothing"),
            )
            .join(", ") || "server defaults"),
      );
      run.steps.push(op);
      simulate(s, op);
    } catch {
      run.warnings.push(
        c.name +
          " · changed or uncertain. Leave untouched and review with staff.",
      );
    }
  }
  run.target = settings(s);
  validate(run, live);
  if (run.history)
    throw Error("Restoration could expose history. Review manually.");
  return run;
}
export function reverse(
  old: Run,
  live: Server,
  selected: string[],
  lib: Library,
) {
  if (
    old.original.id !== live.id ||
    !["Migration", "Security"].includes(old.action)
  )
    throw Error("Select this server’s original migration.");
  const run = blank(
    live,
    options.parse({ protected: old.protected }),
    lib,
    "Undo",
  );
  run.source = old.id;
  const s = structuredClone(live);
  const verified = old.steps.filter(
    (x) => x.status === "Verified" && (x.phase === "Change" || x.permanent),
  );
  const requested = selected.length ? selected : verified.map((x) => x.id);
  for (const op of verified.reverse()) {
    if (!requested.includes(op.id)) continue;
    const skip = (reason: string) =>
      run.warnings.push(op.title + " · " + reason);
    if (op.create) {
      skip(
        "New object left in place. Check content and dependencies manually.",
      );
      continue;
    }
    let inverse;
    if (op.fix) {
      const fix = reverseFix(op.fix, s, old.protected);
      if (
        !fix ||
        (fix.kind === "onboarding" &&
          (s.native?.questions !== old.target.native?.questions ||
            hash(s.defaults) !== hash(old.target.defaults)))
      ) {
        skip("Security settings changed or alert privacy uncertain.");
        continue;
      }
      run.risks = true;
      run.details.push(label(s, fix));
      if (fix.kind === "access" && fix.after.room)
        run.details.push(readers(s, fix.after.room, old.protected).text);
      if (fix.kind === "rule")
        for (const a of fix.after.actions)
          if (a.type === 2)
            run.details.push(
              readers(s, a.metadata.channel_id!, old.protected).text,
            );
      inverse = step("Undo " + op.title, "Undo", { fix });
    } else if (op.member) {
      const m = s.members?.find((x) => x.ref === op.member!.ref);
      if (
        !m ||
        m.pending ||
        m.timedOut ||
        m.owner ||
        m.bot ||
        s.rooms.some((c) => !equalRoom(c, room(old.target, c.id))) ||
        m.roles.includes(op.member.role) !== op.member.add ||
        !equalRole(role(live, op.member.role), role(old.target, op.member.role))
      ) {
        skip("Member or role changed.");
        continue;
      }
      inverse = step("Undo " + op.title, "Undo", {
        member: { ...op.member, add: !op.member.add },
      });
    } else if (op.roles) {
      if (
        !equalRole(role(s, op.roles[0].id), op.roles[0]) ||
        live.rooms.some((c) => !equalRoom(c, room(old.target, c.id)))
      ) {
        skip("Later role or room edits.");
        continue;
      }
      inverse = step("Undo " + op.title, "Undo", {
        roles: op.beforeRoles,
        beforeRoles: op.roles,
      });
    } else {
      const current = op.rooms!.map((x) => room(s, x.id));
      const prior = op.beforeRooms!.map((x) => room(old.original, x.id) ?? x);
      if (
        current.some(
          (c, i) => !c || !equalRoom(c, room(old.target, op.rooms![i].id)),
        ) ||
        old.target.roles.some((r) => !equalRole(r, role(live, r.id)))
      ) {
        skip("Later staff edits or remaining restrictions.");
        continue;
      }
      const c = current[0]!;
      if (op.exceptionRole) {
        const parent = follows(s, c);
        if (
          !parent ||
          !equalRoom(parent, room(old.target, parent.id)) ||
          s.threads?.some((t) => t.parent === c.id) ||
          s.defaults.includes(c.id) ||
          s.native?.answerRooms?.includes(c.id) ||
          (s.native?.community && !s.native.onboardingKnown) ||
          s.roles.length !== old.target.roles.length ||
          c.permission_overwrites.some(
            (x) => x.type && !s.members?.some((m) => m.ref === x.id),
          )
        ) {
          skip("Review changed ticket access first.");
          continue;
        }
        run.risks = true;
        inverse = step(
          "Restore the original View Channel grant in #" +
            c.name +
            " for " +
            op.exceptionRole,
          "Undo",
          {
            exceptionRole: op.exceptionRole,
            rooms: prior,
            beforeRooms: [structuredClone(c)],
          },
        );
      } else if (c.type === 4) {
        const kids = s.rooms.filter((x) => x.parent_id === c.id);
        if (
          kids.length !== prior.length - 1 ||
          kids.some((k) => !prior.some((x) => x.id === k.id))
        ) {
          skip("Review changed siblings first.");
          continue;
        }
        inverse = categoryStep(s, c, prior[0], "Undo");
      } else {
        const parent = follows(s, prior[0]);
        if (
          !parent ||
          parent.policy !== "ordinary" ||
          rules(parent) !== rules(prior[0]) ||
          (s.rooms.filter((x) => x.parent_id === parent.id).length >= 50 &&
            c.parent_id !== parent.id)
        ) {
          skip("Original category or sync is unsafe.");
          continue;
        }
        inverse = step(
          "Restore #" + prior[0].name + " → " + parent.name,
          "Undo",
          {
            rooms: prior,
            beforeRooms: [structuredClone(c)],
          },
        );
      }
    }
    run.steps.push(inverse);
    simulate(s, inverse);
  }
  run.target = settings(s);
  run.warnings.push(
    "Undo can restore earlier risks. It cannot erase anything already read or recreate deleted content.",
  );
  validate(run, live, old);
  return run;
}
