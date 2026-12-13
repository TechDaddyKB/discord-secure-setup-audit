import { remapPosts } from "../src/posts";
import type { Fix } from "../src/protection-schema";
import { createHash, randomUUID } from "node:crypto";
import {
  access,
  admin,
  changeRule,
  follows,
  history,
  rules,
  send,
  view,
  type Room,
  type Server,
  type Project,
} from "../src/model";
import { channels, known, mask, list, type Library } from "../src/catalog";
import { closure, operations } from "../src/audits";
import { resolve, gaps, type Role, type Member } from "../src/permissions";
import { settings, checkpoint } from "../src/transfer";
import { effects } from "../src/policy";
import { modes, type Options, type LogView } from "../src/migration";

export const hash = (x: unknown) =>
  createHash("sha256").update(JSON.stringify(x)).digest("hex");
export const room = (s: Server, id: string) => s.rooms.find((c) => c.id === id);
export const role = (s: Server, id: string) => s.roles.find((c) => c.id === id);
const kids = (s: Server, id: string) =>
  s.rooms.filter((c) => c.parent_id === id);
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
export const roomShape = (c?: Room) =>
  c && [c.id, c.name, c.type, c.parent_id, rules(c), !!c.incomplete];
export const roleShape = (r?: Role) =>
  r && [r.id, r.name, r.permissions, r.managed, ...(r.botId ? [r.botId] : [])];
export const equalRoom = (a?: Room, b?: Room) =>
  same(roomShape(a), roomShape(b));
export const equalRole = (a?: Role, b?: Role) =>
  same(roleShape(a), roleShape(b));
const sorted = (xs: unknown[]) => xs.map((x) => JSON.stringify(x)).sort();
export const signature = (s: Server) =>
  hash([
    s.id,
    s.name,
    sorted(s.rooms.map(roomShape)),
    sorted(s.roles.map(roleShape)),
    s.roles
      .slice()
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
      .map((r) => r.id),
    s.onboarding,
    s.advanced,
    sorted(s.defaults),
    sorted(s.threads ?? []),
    s.native,
    sorted(
      (s.members ?? []).map((m) => [
        m.ref,
        m.owner,
        m.bot,
        m.pending,
        m.timedOut,
        sorted(m.roles),
      ]),
    ),
  ]);
export type Step = {
  id: string;
  title: string;
  phase: "Restrict" | "Change" | "Reopen" | "Restore" | "Undo";
  status: "Pending" | "Unverified" | "Verified" | "Failed" | "Conflict";
  rooms?: Room[];
  roles?: Role[];
  exceptionRole?: string;
  fix?: Fix;
  member?: { ref: string; role: string; add: boolean };
  create?: boolean;
  permanent?: boolean;
  beforeRooms?: Room[];
  beforeRoles?: Role[];
  attempts: number;
  observed?: string;
  at?: string;
  low: boolean;
};
export type Run = {
  id: string;
  date: string;
  action: string;
  original: Server;
  target: Server;
  mode: Options["mode"];
  protected: string[];
  steps: Step[];
  warnings: string[];
  details: string[];
  history: boolean;
  risks: boolean;
  pilot: number;
  cursor: number;
  state: string;
  initial: string;
  expected: string;
  library: number;
  deadline?: string;
  source?: string;
  aliases: Record<string, string>;
  events: string[];
  record?: number;
  after?: string;
};
export const step = (
  title: string,
  phase: Step["phase"],
  data: Partial<Step>,
): Step => ({
  id: randomUUID(),
  title,
  phase,
  status: "Pending",
  attempts: 0,
  low: false,
  ...data,
});
export function blank(
  live: Server,
  opts: Options,
  lib: Library,
  action: string,
): Run {
  if (
    !live.members ||
    !live.threads ||
    !live.members.some((m) => m.owner) ||
    // Some older @everyone roles carry reserved bit 47. Keep it opaque and
    // pinned in the signature. Role edits still reject unknown bits in audits.
    live.roles.some(
      (r) =>
        BigInt(r.permissions) & ~(known | (r.id === live.id ? 1n << 47n : 0n)),
    ) ||
    !role(live, live.id) ||
    BigInt(role(live, live.id)!.permissions) & admin
  )
    throw Error(
      "A complete deep scan, known permissions, safe @everyone and owner access are required.",
    );
  if (opts.protected.some((id) => id === live.id || !role(live, id)))
    throw Error("Check your essential staff roles.");
  return {
    id: randomUUID(),
    date: new Date().toISOString(),
    action,
    original: settings(live),
    target: settings(live),
    mode: opts.mode,
    protected: opts.protected,
    steps: [],
    details: [],
    warnings: [],
    history: false,
    risks: false,
    pilot: 0,
    cursor: 0,
    state: "Prepared",
    initial: signature(live),
    expected: signature(live),
    library: lib.version,
    aliases: {},
    events: [],
  };
}
export function logView(run: Run): LogView {
  return {
    id: run.id,
    date: run.date,
    mode: run.mode,
    state: run.state,
    action: run.action,
    deadline: run.deadline,
    steps: run.steps.map((x) => ({
      id: x.id,
      title: x.title,
      phase: x.phase,
      status: x.status,
      canUndo:
        x.status === "Verified" &&
        !x.create &&
        (x.phase === "Change" || !!x.permanent),
    })),
    summary: [...run.warnings, ...run.events.slice(-8)],
  };
}
export function simulate(s: Server, op: Step) {
  const f = op.fix;
  if (f) {
    if (!s.native) throw Error("Missing security settings.");
    if (f.kind === "access") {
      s.native.features = [...f.after.features];
      s.native.raidDisabled = f.after.features.includes("RAID_ALERTS_DISABLED");
      s.native.raidAlerts = f.after.room;
    } else if (f.kind === "rule") {
      const rows = s.native.rules!;
      const i = rows.findIndex((x) => x.id === f.after.id);
      if (i === -1) rows.push(structuredClone(f.after));
      else rows[i] = structuredClone(f.after);
      rows.sort((a, b) => a.id.localeCompare(b.id));
    } else if (f.kind === "onboarding") s.onboarding = f.after;
    else s.native[f.kind] = f.after;
    return;
  }
  for (const c of op.rooms ?? []) {
    const old = room(s, c.id);
    if (old) Object.assign(old, structuredClone(c));
    else s.rooms.push(structuredClone(c));
  }
  for (const r of op.roles ?? []) {
    const old = role(s, r.id);
    if (old) Object.assign(old, structuredClone(r));
    else {
      for (const x of s.roles) if (x.id !== s.id) x.position++;
      s.roles.push({ ...structuredClone(r), position: 1 });
    }
  }
  if (op.member) {
    const m = s.members?.find((x) => x.ref === op.member!.ref);
    if (!m) throw Error("Member no longer present.");
    m.roles = m.roles.filter((x) => x !== op.member!.role);
    if (op.member.add) m.roles.push(op.member.role);
  }
}
export function remap(run: Run, from: string, to: string) {
  if (
    !/^\d{16,21}$/.test(to) ||
    run.original.native?.rules?.some((r) => r.id === to) ||
    room(run.original, to) ||
    role(run.original, to) ||
    Object.values(run.aliases).includes(to)
  )
    throw Error("Unexpected creation ID.");
  run.aliases[from] = to;
  const replace = (id: string) => (id === from ? to : id);
  function mapRooms(rooms: Room[]) {
    for (const c of rooms) {
      c.id = replace(c.id);
      if (c.parent_id) c.parent_id = replace(c.parent_id);
      for (const row of c.permission_overwrites) row.id = replace(row.id);
    }
  }
  for (const r of run.target.native?.rules ?? []) r.id = replace(r.id);
  run.target.native?.rules?.sort((a, b) => a.id.localeCompare(b.id));
  mapRooms(run.target.rooms);
  for (const r of run.target.roles) r.id = replace(r.id);
  for (const x of run.steps) {
    if (x.fix?.kind === "rule") x.fix.after.id = replace(x.fix.after.id);
    mapRooms(x.rooms ?? []);
    mapRooms(x.beforeRooms ?? []);
    for (const r of [...(x.roles ?? []), ...(x.beforeRoles ?? [])])
      r.id = replace(r.id);
    if (x.member) x.member.role = replace(x.member.role);
  }
}
export const participation = mask(
  6,
  9,
  11,
  20,
  21,
  25,
  31,
  35,
  36,
  38,
  39,
  42,
  45,
);
const interruption =
  participation | mask(12, 14, 15, 17, 46, 49, 4, 8, 22, 23, 24, 32, 48);
const privileged = mask(1, 2, 3, 4, 5, 13, 22, 23, 24, 28, 29, 34, 40);
export const essential = (r: Role, ids: string[]) =>
  ids.includes(r.id) || !!(BigInt(r.permissions) & privileged);
function protectedMember(s: Server, m: Member, ids: string[]) {
  return (
    m.owner ||
    m.bot ||
    m.roles.some((id) => {
      const r = role(s, id);
      return r && essential(r, ids);
    })
  );
}
function validRoom(s: Server, c: Room) {
  if (
    ![0, 2, 4, 5, 13, 15, 16].includes(c.type) ||
    gaps(s, c).length ||
    c.permission_overwrites.some((r) => r.type) ||
    c.permission_overwrites.length > 100
  )
    throw Error(
      "Check missing data, personal rules or unsupported type in " +
        c.name +
        ".",
    );
}
export function restrict(s: Server, c: Room, ids: string[]) {
  validRoom(s, c);
  const held = structuredClone(c);
  for (const row of c.permission_overwrites) {
    const r = role(s, row.id)!;
    if (r.id !== s.id && !essential(r, ids))
      changeRule(held, r.id, participation & BigInt(row.allow), "Inherit");
  }
  changeRule(held, s.id, participation, "Deny");
  for (const r of s.roles)
    if (
      r.id !== s.id &&
      essential(r, ids) &&
      !(BigInt(r.permissions) & admin)
    ) {
      const allow = access(s, c, [r.id]) & participation;
      if (allow) changeRule(held, r.id, allow, "Allow");
    }
  validRoom(s, held);
  // A temporary hold must not introduce readers or interrupt staff and bots.
  for (const m of [
    ...s.roles.map((r) => ({ roles: [r.id], bot: false })),
    ...(s.members ?? []),
  ]) {
    const v = (x: Room) => resolve(s, x, m.roles, m, undefined, false).value;
    const a = v(c),
      b = v(held);
    if (
      b & ~a ||
      (a ^ b) & (view | history) ||
      (protectedMember(s, m, ids) && a !== b)
    )
      throw Error(
        "Cannot preserve staff, bot or private access in " +
          c.name +
          ". Review its roles.",
      );
  }
  return held;
}
export function family(s: Server, c: Room) {
  const children = kids(s, c.id);
  if (
    c.type !== 4 ||
    c.policy !== "ordinary" ||
    children.some(
      (x) =>
        rules(x) !== rules(c) || (s.defaults.includes(x.id) && s.onboarding),
    )
  )
    throw Error(
      "Review separate, bot or onboarding rules in " +
        c.name +
        " before changing this category.",
    );
  for (const x of [c, ...children]) validRoom(s, x);
  return [c, ...children];
}
export function categoryStep(
  s: Server,
  c: Room,
  target: Room,
  phase: Step["phase"],
) {
  const before = family(s, c);
  return step(
    phase + " · " + c.name + " and " + (before.length - 1) + " synced rooms",
    phase,
    {
      beforeRooms: structuredClone(before),
      rooms: before.map((x, i) =>
        i
          ? {
              ...structuredClone(x),
              permission_overwrites: structuredClone(
                target.permission_overwrites,
              ),
            }
          : structuredClone(target),
      ),
    },
  );
}
function membership(run: Run, p: Project, s: Server, o: Options) {
  if (!o.members) return;
  const r = role(s, o.members);
  if (
    !r ||
    r.id === s.id ||
    r.managed ||
    BigInt(r.permissions) & privileged ||
    o.protected.includes(r.id) ||
    s.rooms.some((c) =>
      c.permission_overwrites.some(
        (x) => x.id === r.id && BigInt(x.allow) & privileged,
      ),
    )
  )
    throw Error("Choose a regular membership role without moderation powers.");
  if (
    BigInt(r.permissions) & mask(17, 50, 19, 30, 33, 41, 43) ||
    s.rooms.some((c) =>
      c.permission_overwrites.some(
        (x) => x.id === r.id && BigInt(x.allow) & mask(17, 50),
      ),
    )
  )
    throw Error(
      "Remove mass mentions, external app posting and management powers from membership roles first.",
    );
  const trusted = o.trusted;
  const phased = p.migration.startsWith("Phase in");
  if (phased && !o.finish) {
    if (!o.deadline || !(Date.parse(o.deadline) > Date.now()))
      throw Error("Choose a future verification date.");
    run.deadline = o.deadline;
    run.warnings.push(
      p.migration.includes("resident")
        ? "Configure and test the deadline on your resident bot separately. This app never schedules a removal."
        : "Return on " +
            o.deadline +
            " and choose a separate verified role to keep. The date alone changes nothing.",
    );
  }
  if (p.migration === "Verify selected groups" || o.finish) {
    if (
      !trusted.length ||
      trusted.some(
        (id) =>
          id === s.id || id === r.id || !role(s, id) || role(s, id)?.managed,
      )
    )
      throw Error("Select separate trusted or verified roles first.");
  }
  if (
    ![
      "Verify everyone",
      "Verify selected groups",
      "Keep current access",
      "Phase in · return visit",
      "Phase in · resident bot",
    ].includes(p.migration) ||
    (o.finish && !phased)
  )
    throw Error("Select a membership plan first.");
  let kept = 0;
  for (const [i, m] of (s.members ?? []).entries()) {
    if (protectedMember(s, m, o.protected) || m.pending || m.timedOut) continue;
    const keep =
      p.migration === "Keep current access" ||
      (phased && !o.finish) ||
      (p.migration !== "Verify everyone" &&
        trusted.some((id) => m.roles.includes(id)));
    if (keep) kept++;
    if (m.roles.includes(r.id) === keep) continue;
    if (!m.ref) throw Error("Run a fresh deep scan.");
    run.steps.push(
      step(
        "Member " + (i + 1) + (keep ? " · grant " : " · remove ") + r.name,
        "Change",
        { member: { ref: m.ref, role: r.id, add: keep } },
      ),
    );
  }
  run.risks = true;
  run.details.push(
    p.migration +
      " · " +
      kept +
      " eligible members retain access. Owner, staff, bots, pending and timed-out accounts excluded. Review alternative role paths.",
  );
}
export function compile(p: Project, live: Server, o: Options, lib: Library) {
  if (
    p.mode !== "Review" ||
    p.review ||
    live.id !== p.base.id ||
    p.draft.id !== live.id
  )
    throw Error("Use the owner’s project for this server.");
  // A managed badge can belong to human subscribers. Only exempt bot-only roles.
  const botRoles = live.roles.filter(
    (r) =>
      r.managed &&
      live.members?.some((m) => m.bot && m.roles.includes(r.id)) &&
      !live.members.some((m) => !m.bot && m.roles.includes(r.id)),
  );
  o = {
    ...o,
    protected: [...new Set([...o.protected, ...botRoles.map((r) => r.id)])],
  };
  const run = blank(live, o, lib, "Migration");
  if (
    p.layout?.strategy === "Custom Scope" &&
    (o.members || o.mode === modes[2]) &&
    live.rooms.some((c) => !p.layout!.selected.includes("room:" + c.id))
  )
    throw Error("Expand Custom Scope before server-wide work.");
  const rows = operations(p, lib, live),
    selection = new Set(o.selected);
  if (!selection.size && !o.members) throw Error("Select changes to preview.");
  for (const id of selection)
    if (!rows.some((r) => r.id === id))
      throw Error("Refresh the selected changes.");
  const included = new Set([...selection].flatMap((id) => closure(rows, id)));
  const selected = rows.filter((r) => included.has(r));
  const s = structuredClone(live);
  for (const c of s.rooms) c.policy = room(p.draft, c.id)?.policy ?? c.policy;
  run.original = settings(s);
  const desired = structuredClone(s);
  for (const row of selected) {
    const [kind, id] = row.id.split(":");
    const c = room(p.draft, id);
    // New reviewed entrypoint rooms are the sole permitted non-synced creations.
    const entry =
      kind === "room" &&
      c &&
      !room(live, id) &&
      p.draft.onboarding &&
      !live.onboarding &&
      (c.policy === "entry" ||
        (follows(p.draft, c)?.policy === "entry" &&
          p.draft.defaults.includes(c.id)));
    const blocked = row.blocked.filter(
      (x) =>
        !entry ||
        (![
          "Review the exception separately",
          "Review separate rules or sync first",
        ].includes(x) &&
          !x.startsWith("Blocked by ")),
    );
    if (blocked.length) throw Error(row.title + " · " + blocked.join(" / "));
    if (row.review.length || row.risk.length) {
      run.risks = true;
      run.warnings.push(
        ...row.review,
        ...row.risk.map(
          (x) => "Check who can obtain " + x + " before granting access.",
        ),
      );
    }
    if (kind === "role") {
      const r = p.draft.roles.find((x) => x.id === id)!,
        old = role(s, id);
      if (
        r.managed ||
        old?.managed ||
        (old && old.name !== r.name) ||
        (r.id === s.id && BigInt(r.permissions) & admin)
      )
        throw Error("Managed roles and unsafe role edits are excluded.");
      if (old) role(desired, id)!.permissions = r.permissions;
      else desired.roles.push({ ...structuredClone(r), position: 1 });
    } else {
      if (!c) throw Error("Missing room.");
      validRoom(p.draft, c);
      const old = room(s, id);
      if (
        old &&
        (old.type !== c.type ||
          old.policy !== "ordinary" ||
          follows(s, old)?.policy === "bot" ||
          (live.onboarding && live.defaults.includes(id)))
      )
        throw Error("Protect bot-managed and onboarding rooms.");
      if (old) {
        if (
          old.parent_id !== c.parent_id &&
          follows(s, old)?.policy === "entry"
        )
          throw Error("Keep the designated entrance intact.");
        validRoom(s, old);
        Object.assign(room(desired, id)!, structuredClone(c));
      } else desired.rooms.push(structuredClone(c));
    }
  }
  if (
    selected.some((row) => room(desired, row.id.slice(5))?.policy === "entry")
  )
    run.warnings.push(
      "This sets up the entry rooms only. Check the default rooms and enable onboarding in Discord separately.",
    );
  if (desired.rooms.length > 500 || desired.roles.length >= 250)
    throw Error("Check server room and role capacity.");
  const changed = desired.rooms.filter((c) => !equalRoom(c, room(s, c.id)));
  const affected = new Set<string>();
  for (const c of changed) {
    if (c.type === 4) affected.add(c.id);
    else {
      const parent = follows(desired, c);
      if (
        !parent ||
        parent.policy === "bot" ||
        (parent.policy === "entry" &&
          (!p.draft.onboarding ||
            live.onboarding ||
            !p.draft.defaults.includes(c.id) ||
            !!room(live, c.id))) ||
        (parent.policy !== "entry" && rules(parent) !== rules(c)) ||
        kids(desired, parent.id).length > 50
      )
        throw Error("Review sync and capacity for " + c.name);
      affected.add(parent.id);
      const old = room(s, c.id);
      if (old?.parent_id) affected.add(old.parent_id);
    }
  }
  const powers = desired.roles.filter((r) => !equalRole(r, role(s, r.id)));
  if (powers.some((r) => role(s, r.id)) || o.members) {
    if (
      !same(
        sorted(s.rooms.map(roomShape)),
        sorted(p.base.rooms.map(roomShape)),
      ) ||
      !same(sorted(s.roles.map(roleShape)), sorted(p.base.roles.map(roleShape)))
    )
      throw Error("Refresh server-wide changes after resolving drift.");
    for (const c of s.rooms) {
      if (
        gaps(s, c).length ||
        c.permission_overwrites.some(
          (x) => x.type && !s.members!.some((m) => m.ref === x.id),
        )
      )
        throw Error(
          "Resolve missing access information in " +
            c.name +
            " before server-wide changes.",
        );
      if (c.type === 4) affected.add(c.id);
    }
  }
  const liveMode = o.mode === modes[0],
    locked = new Set<string>();
  const apply = (op: Step) => {
    run.steps.push(op);
    simulate(s, op);
  };
  // Move an independent synced room before even temporary restrictions.
  const pilot =
    o.pilot && changed.length > 1
      ? changed.find((c) => {
          const old = room(s, c.id),
            parent = follows(s, c);
          return (
            old &&
            old.parent_id !== c.parent_id &&
            c.type !== 4 &&
            parent &&
            parent.policy === "ordinary" &&
            rules(old) === rules(c) &&
            rules(c) === rules(parent) &&
            kids(s, parent.id).length < 50 &&
            !!follows(s, old) &&
            rules(follows(s, old)!) === rules(old)
          );
        })
      : undefined;
  if (pilot)
    apply(
      step("Move #" + pilot.name + " → " + follows(s, pilot)!.name, "Change", {
        low: true,
        rooms: [structuredClone(pilot)],
        beforeRooms: [structuredClone(room(s, pilot.id)!)],
      }),
    );
  if (!liveMode) {
    if (changed.some((c) => c.type === 4 && !room(live, c.id)))
      throw Error(
        "Create new categories in a separate Live Migration before maintenance so the kit knows their IDs.",
      );
    for (const cat of s.rooms.filter(
      (c) => c.type === 4 && (o.mode === modes[2] || affected.has(c.id)),
    )) {
      if (
        p.layout?.strategy === "Custom Scope" &&
        [cat, ...kids(s, cat.id)].some(
          (c) => !p.layout!.selected.includes("room:" + c.id),
        )
      )
        throw Error(
          "Include all affected rooms in Custom Scope before maintenance.",
        );
      const next = restrict(s, cat, o.protected);
      if (!equalRoom(cat, next)) {
        const op = categoryStep(s, cat, next, "Restrict");
        if (equalRoom(next, room(desired, cat.id))) {
          op.permanent = true;
          op.title += " · keep the approved restrictions after maintenance";
        }
        apply(op);
      }
      locked.add(cat.id);
    }
    if (
      o.mode === modes[2] &&
      s.rooms.some((c) => c.type !== 4 && !follows(s, c))
    )
      throw Error("Place loose rooms before full maintenance.");
  }
  for (const r of powers.sort((a, b) => b.position - a.position)) {
    const old = role(s, r.id);
    apply(
      step(
        (old ? "Update " : "Create ") +
          r.name +
          " · " +
          (list(BigInt(r.permissions)) || "no server powers"),
        "Change",
        {
          roles: [structuredClone(r)],
          beforeRoles: old ? [structuredClone(old)] : [],
          create: !old,
          low: !old && !BigInt(r.permissions),
        },
      ),
    );
  }
  const pending = new Set(changed.filter((c) => c !== pilot).map((c) => c.id));
  while (pending.size) {
    const start = pending.size;
    for (const id of pending) {
      const c = room(desired, id)!,
        old = room(s, id);
      if (c.type === 4) {
        if (
          old &&
          kids(s, id).some((k) => room(desired, k.id)?.parent_id !== id)
        )
          continue;
        const target = locked.has(id) ? restrict(desired, c, o.protected) : c;
        if (old) {
          const op = categoryStep(s, old, target, "Change");
          if (
            op
              .rooms!.slice(1)
              .some((k) => rules(room(desired, k.id)!) !== rules(c))
          )
            throw Error("Sync all affected siblings before continuing.");
          if (!equalRoom(old, target)) apply(op);
          for (const k of op.rooms!.slice(1))
            if (k.name === room(desired, k.id)?.name) pending.delete(k.id);
        } else
          apply(
            step("Create category · " + c.name, "Change", {
              rooms: [structuredClone(c)],
              create: true,
              low: true,
            }),
          );
      } else {
        if (!c.parent_id || pending.has(c.parent_id) || !room(s, c.parent_id))
          continue;
        if (kids(s, c.parent_id).length >= 50 && old?.parent_id !== c.parent_id)
          continue;
        const target = structuredClone(c);
        if (locked.has(c.parent_id))
          target.permission_overwrites = structuredClone(
            follows(s, c)!.permission_overwrites,
          );
        if (!equalRoom(old, target))
          apply(
            step(
              (old ? "Move or sync #" : "Create #") +
                c.name +
                " → " +
                follows(s, c)!.name,
              "Change",
              {
                rooms: [target],
                beforeRooms: old ? [structuredClone(old)] : [],
                create: !old,
                low: !old || rules(old) === rules(target),
              },
            ),
          );
      }
      pending.delete(id);
    }
    if (start === pending.size)
      throw Error(
        "No safe ordering for these moves. Split the scope or add a private staging category.",
      );
  }
  membership(run, p, s, o);
  for (const id of locked) {
    const c = room(s, id)!,
      target = room(desired, id)!;
    if (!equalRoom(c, target)) {
      const op = categoryStep(s, c, target, "Reopen");
      if (
        !equalRoom(room(run.original, id), target) &&
        !run.steps.some((x) => x.phase === "Change" && x.rooms?.[0].id === id)
      ) {
        op.permanent = true;
        op.title += " · apply permanent category rules";
      }
      apply(op);
    }
  }
  run.target = settings(desired);
  if (!run.steps.some((x) => x.phase === "Change") && !changed.length)
    throw Error("No outstanding changes in this selection.");
  validate(run, live);
  const first = run.steps.findIndex((x) => x.phase === "Change");
  if (
    o.pilot &&
    first >= 0 &&
    run.steps.filter((x) => x.phase === "Change").length > 1
  ) {
    if (first === 0 && run.steps[first].low) run.pilot = 1;
    else
      run.warnings.push(
        "No independent low-risk first change. Split off a smaller selection for a pilot.",
      );
  }
  return run;
}
export function validate(run: Run, live: Server, source?: Run) {
  // A room move may have introduced staff readers. Only the authenticated
  // original run can prove that a reversal removes exactly that new access.
  const baseline =
    run.action === "Undo" &&
    source?.action === "Migration" &&
    source.id === run.source &&
    source.state === "Complete" &&
    source.expected === signature(live) &&
    source.initial ===
      signature({ ...source.original, members: live.members }) &&
    source.steps.every(
      (op) =>
        op.rooms && !op.exceptionRole && !op.member && !op.roles && !op.fix,
    ) &&
    run.steps.every(
      (op) =>
        op.phase === "Undo" && op.rooms?.length === 1 && op.rooms[0].type === 0,
    )
      ? source.original
      : undefined;
  const restored = new Set<string>();
  const s = structuredClone(live),
    final = structuredClone(live);
  for (const op of run.steps) simulate(final, op);
  if (
    !same(
      sorted(final.rooms.map(roomShape)),
      sorted(run.target.rooms.map(roomShape)),
    ) ||
    !same(
      sorted(final.roles.map(roleShape)),
      sorted(run.target.roles.map(roleShape)),
    )
  )
    throw Error("The proposed sequence cannot reach the intended settings.");
  const positions = new Map(live.members!.map((m, i) => [m.ref, i]));
  for (const c of final.rooms)
    if (!room(live, c.id)) {
      const readers = final.roles.filter(
        (r) => access(final, c, [r.id]) & view,
      );
      run.details.push(
        c.name +
          " · new room. Roles that can see it alone · " +
          (readers.map((r) => r.name).join(", ") || "owner only") +
          ". " +
          c.permission_overwrites
            .map(
              (x) =>
                role(final, x.id)!.name +
                " allows " +
                (list(BigInt(x.allow)) || "nothing extra") +
                " / blocks " +
                (list(BigInt(x.deny)) || "nothing"),
            )
            .join(" · "),
      );
    }
  const actors: Member[] = [
    ...final.roles.map((r) => ({ roles: [r.id], bot: false })),
    ...(live.members ?? []),
  ];
  for (const op of run.steps) {
    const before = structuredClone(s);
    simulate(s, op);
    if (op.fix) continue;
    const check = op.roles || op.member ? s.rooms : op.rooms!;
    for (const c of check) {
      const original = room(live, c.id),
        prior = room(before, c.id),
        target = room(final, c.id)!;
      if (!original || !prior) {
        if (!op.create && prior && !equalRoom(target, c))
          throw Error("Review new room access separately.");
        continue;
      }
      if (!op.member && !op.roles && rules(prior) === rules(c)) continue;
      for (const actor of actors) {
        if (op.member && actor.ref !== op.member.ref) continue;
        if (!actor.ref && !role(live, actor.roles[0])) continue;
        const permissions = (server: Server, item: Room) => {
          const m = actor.ref
            ? server.members![positions.get(actor.ref)!]
            : actor;
          return resolve(server, item, m.roles, m, undefined, false).value;
        };
        const was = permissions(live, original),
          now = permissions(s, c),
          end = permissions(final, target);
        if (now & history && !(was & history) && !(end & history))
          throw Error("Temporary history exposure in " + c.name);
        if (
          now & ~was & (view | history) &&
          (live.native?.raidAlerts === c.id ||
            live.native?.rules?.some((r) =>
              r.actions.some(
                (a) => a.type === 2 && a.metadata.channel_id === c.id,
              ),
            ))
        )
          throw Error(
            "Keep alert history private in " +
              c.name +
              ". Move alerts to a new private room before widening access.",
          );
        if (now & ~(was | end))
          throw Error(
            "Unexpected temporary access in " +
              c.name +
              ". Separate these changes.",
          );
        if (
          was &
          end &
          ~now &
          (run.mode === modes[0] || protectedMember(live, actor, run.protected)
            ? -1n
            : ~interruption)
        )
          throw Error(
            "Unsafe temporary interruption in " + c.name + ". Split this plan.",
          );
        if (
          protectedMember(live, actor, run.protected) &&
          was & ~now & (view | history | send | privileged | mask(20, 21, 38))
        ) {
          const old = baseline && room(baseline, c.id);
          const parent = old && baseline && follows(baseline, old);
          if (
            !old ||
            !parent ||
            parent.policy !== "ordinary" ||
            old.policy !== "ordinary" ||
            !equalRoom(old, c) ||
            !equalRoom(parent, follows(live, c)) ||
            rules(old) !== rules(parent) ||
            live.threads?.some((t) => t.parent === c.id) ||
            live.defaults.includes(c.id) ||
            live.native?.answerRooms?.includes(c.id) ||
            live.native?.raidAlerts === c.id ||
            live.native?.rules?.some((r) =>
              r.actions.some(
                (a) => a.type === 2 && a.metadata.channel_id === c.id,
              ),
            ) ||
            now & view ||
            !(was & view)
          )
            throw Error(
              "Preserve staff and integration access in " + c.name + " first.",
            );
          restored.add(c.name);
        }
      }
    }
  }
  for (const name of restored) {
    run.risks = true;
    run.warnings.push(
      "Restore private access in #" +
        name +
        ". Staff or bots that gained access during this migration will lose it again. Check their work before approving.",
    );
  }
  for (const c of live.rooms) {
    const t = room(final, c.id)!;
    const lines = effects(live, final, c, t, false);
    const gains: string[] = [],
      losses: string[] = [];
    for (const [i, m] of actors.entries()) {
      if (!m.ref && !role(live, m.roles[0])) continue;
      const n = m.ref ? final.members![positions.get(m.ref)!] : m;
      const a = resolve(live, c, m.roles, m, undefined, false).value,
        b = resolve(final, t, n.roles, n, undefined, false).value;
      const label = m.ref
        ? "Member " + (i - final.roles.length + 1)
        : role(live, m.roles[0])!.name;
      if (b & history && !(a & history) && c.type !== 4) {
        run.history = true;
        gains.push(label);
      }
      if (a & ~b & channels) losses.push(label);
    }
    if (gains.length)
      run.details.push(
        "#" +
          c.name +
          " · older messages become visible to " +
          gains.join(", ") +
          ". Prefer a fresh room.",
      );
    if (losses.length && run.mode === modes[0] && run.action === "Migration")
      throw Error(
        "Defer " +
          c.name +
          " in Live Migration. Access would be interrupted for " +
          losses.slice(0, 5).join(", ") +
          ". Select independent work or use Limited Maintenance.",
      );
    if (losses.length)
      run.details.push(c.name + " · reduced access for " + losses.join(", "));
    for (const line of lines) run.details.push(c.name + " · " + line);
  }
  if (run.mode !== modes[0]) {
    run.details.push(
      live.members!.filter((m) => !protectedMember(live, m, run.protected))
        .length +
        " regular accounts in scope for maintenance checks. Protected roles · " +
        (live.roles
          .filter((r) => r.id !== live.id && essential(r, run.protected))
          .map((r) => r.name)
          .join(", ") || "none"),
    );
  }
  if (run.mode !== modes[0])
    run.warnings.push(
      "Temporary restrictions stop messages, thread activity, reactions and voice participation. Existing voice sessions may need a manual check. Inspect bots and webhooks before continuing. Owners and administrators retain access.",
    );
}

export function commitResult(p: Project, run: Run) {
  if (p.base.id !== run.original.id || run.state !== "Complete")
    throw Error("Check the server before updating the project.");
  if (run.steps.some((x) => x.fix)) {
    for (const s of [p.base, p.draft]) {
      s.native = structuredClone(run.target.native);
      s.security = run.target.security;
      if (run.steps.some((x) => x.fix?.kind === "onboarding"))
        s.onboarding = run.target.onboarding;
    }
    if (p.defense) {
      p.defense.selected = [];
      p.defense.tuning = p.defense.tuning.map((t) => ({
        ...t,
        id: run.aliases[t.id] ?? t.id,
      }));
    }
  }
  const map = (id: string) =>
    Object.hasOwn(run.aliases, id) ? run.aliases[id] : id;
  remapPosts(p, map);
  for (const item of Object.values(p.handoff?.tasks ?? {})) {
    if (item.room) item.room = map(item.room);
    if (item.category) item.category = map(item.category);
    if (item.role) item.role = map(item.role);
  }
  if (p.handoff) {
    p.handoff.created = Object.values(run.aliases);
    p.handoff.changed = run.steps
      .flatMap((op) =>
        [...(op.rooms ?? []), ...(op.roles ?? [])].map((x) => x.id),
      )
      .filter((id) => !p.handoff!.created!.includes(id));
  }
  checkpoint(p, run.target, true);
  for (const r of p.draft.roles) r.id = map(r.id);
  for (const c of p.draft.rooms) {
    c.id = map(c.id);
    if (c.parent_id) c.parent_id = map(c.parent_id);
    for (const x of c.permission_overwrites) x.id = map(x.id);
  }
  p.draft.defaults = p.draft.defaults.map(map);
  for (const policy of p.policies ?? []) {
    policy.id = map(policy.id);
    for (const row of [
      ...policy.roles,
      ...policy.rules,
      ...(policy.inherited ?? []),
    ])
      row.id = map(row.id);
  }
  for (const preset of p.presets ?? [])
    for (const row of preset.rules) row.id = map(row.id);
  if (p.layout) {
    p.layout.audience = map(p.layout.audience);
    if (p.layout.focus) p.layout.focus = map(p.layout.focus);
    for (const [k, v] of Object.entries(p.layout.bindings ?? {}))
      p.layout.bindings![k] = map(v);
    for (const xs of [p.layout.selected, p.layout.skipped, p.layout.done])
      for (const [i, x] of xs.entries())
        xs[i] = x.split(":").map(map).join(":");
  }
  for (const op of run.steps) {
    for (const c of op.rooms ?? []) {
      const t = room(run.target, c.id)!;
      // A temporary hold must not adopt an unrelated outside edit as our baseline.
      if (equalRoom(t, room(run.original, c.id))) continue;
      if (op.exceptionRole) {
        const draft = room(p.draft, c.id);
        if (draft && equalRoom(draft, room(run.original, c.id)))
          draft.permission_overwrites = structuredClone(
            t.permission_overwrites,
          );
      }
      const old = room(p.base, c.id);
      if (old) Object.assign(old, structuredClone(t));
      else p.base.rooms.push(structuredClone(t));
    }
    for (const r of op.roles ?? []) {
      const t = role(run.target, r.id)!;
      const old = role(p.base, r.id);
      if (old) Object.assign(old, structuredClone(t));
      else p.base.roles.push(structuredClone(t));
    }
  }
  for (const r of run.target.roles) {
    const old = role(p.base, r.id),
      next = role(p.draft, r.id);
    if (old && next && equalRole(old, r))
      old.position = next.position = r.position;
  }
  if (p.base.members || p.draft.members) {
    // Retained samples predate this run. Do not present them as current.
    delete p.base.members;
    delete p.draft.members;
    p.base.coverage = p.draft.coverage =
      "Configuration only · run another deep scan after changes";
  }
  (p.history ??= []).push({
    date: new Date().toISOString(),
    event: "Verified " + run.action + " " + run.id,
  });
  return p;
}
