import test from "node:test";
import { resolve } from "../src/permissions";
import { repair } from "../desktop/exception";
import assert from "node:assert/strict";
import { choices, rows } from "../src/handoff";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  readFileSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import signed from "../docs/security-library.json";
import { generate } from "../src/templates";
import {
  access,
  changeRule,
  history,
  send,
  view,
  rules,
  sync,
  follows,
  type Project,
  type Server,
  type Room,
} from "../src/model";
import { operations } from "../src/audits";
import { setCategory } from "../src/policy";
import { options, modes, bindSetup } from "../src/migration";
import {
  compile,
  commitResult,
  signature,
  room,
  role,
  simulate,
  remap,
  type Run,
  type Step,
} from "../desktop/plan";
import { execute, status, review, type Port } from "../desktop/runner";
import {
  Journal,
  migrationPending,
  rescue,
  kitData,
  reverse,
  openKit,
  writeKit,
  phone,
} from "../desktop/rescue";

const lib = signed.payload,
  guild = "111111111111111111",
  staff = "111111111111111112",
  member = "111111111111111113";
const snow = (i: number) => String(220000000000000000n + BigInt(i));
function fixture() {
  const s: Server = {
    name: "Lantern",
    id: guild,
    roles: [
      {
        name: "@everyone",
        id: guild,
        managed: false,
        position: 0,
        permissions: String(view | send | history),
        purpose: [],
      },
      {
        name: "Staff",
        id: staff,
        position: 2,
        managed: false,
        permissions: "8192",
        purpose: [],
      },
      {
        name: "Member",
        id: member,
        position: 1,
        managed: false,
        permissions: "0",
        purpose: [],
      },
    ],
    rooms: [],
    members: [
      { ref: "owner", owner: true, bot: false, roles: [] },
      { ref: "regular", roles: [member], bot: false },
      { ref: "moderator", roles: [staff], bot: false },
      { ref: "new", roles: [], bot: false },
    ],
    security: [],
    threads: [],
    coverage: "Synthetic",
    defaults: [],
    onboarding: false,
    advanced: false,
  };
  for (let i = 0; i < 4; i++) {
    const cat: Room = {
      id: snow(i),
      name: ["Public", "Games", "Club", "Private"][i],
      type: 4,
      parent_id: null,
      policy: "ordinary",
      permission_overwrites: [],
    };
    if (i === 3) {
      changeRule(cat, guild, view, "Deny");
      changeRule(cat, staff, view, "Allow");
    }
    s.rooms.push(cat, {
      ...structuredClone(cat),
      id: snow(i + 10),
      name: "room" + i,
      type: 0,
      parent_id: cat.id,
    });
  }
  const p = generate("Club", [], "Private", false);
  p.base = structuredClone(s);
  p.draft = structuredClone(s);
  p.mode = "Review";
  delete p.setup;
  return { s, p };
}
function move(p: Project, i = 0, j = 1) {
  sync(p.draft, room(p.draft, snow(10 + i))!, room(p.draft, snow(j))!);
}
const opts = (p: Project, i = 0) =>
  options.parse({
    selected: operations(p, lib).map((x) => x.id),
    mode: modes[i],
  });
const memory = { save: (_r: Run) => {}, verify: (_r: Run) => {} };
function transport(s: Server, fail = 0, lost = false) {
  let writes = 0;
  const port: Port = {
    active: () => true,
    read: async () => structuredClone(s),
    async write(step) {
      const op = structuredClone(step);
      writes++;
      if (writes === fail && !lost) throw Error("offline");
      const id = snow(100 + writes);
      if (op.create) (op.rooms ?? op.roles)![0].id = id;
      simulate(s, op);
      if (writes === fail) throw Error("lost response");
      return { id };
    },
  };
  return { port, count: () => writes };
}
test("Phase 7 · interrupted full maintenance, independent kit on another device, later staff edits and private rooms", async () => {
  const { s, p } = fixture();
  move(p);
  const run = compile(p, s, opts(p, 2), lib);
  assert.equal(run.steps.filter((x) => x.phase === "Restrict").length, 4);
  const dir = mkdtempSync(join(tmpdir(), "rescue-")),
    key = randomBytes(32),
    id = randomUUID(),
    pass = "second device password";
  try {
    const journal = new Journal(dir, id, key, writeFileSync);
    const file = join(dir, "emergency.kit");
    await writeKit(file, run, pass, writeFileSync);
    assert.match(phone, /Reset Token/);
    assert.doesNotMatch(phone, /Lantern|111111111111111111/);
    journal.backup(run, s);
    journal.save(run);
    const connection = transport(s, 4);
    await execute(run, connection.port, journal, lib);
    assert.equal(connection.count(), 4);
    assert.equal(run.cursor, 3);
    assert.equal(run.steps[3].status, "Unverified");
    for (const f of readdirSync(dir))
      assert.ok(!readFileSync(join(dir, f), "utf8").includes("Lantern"));
    const second = new Journal(dir, id, key, writeFileSync);
    assert.equal(second.load(run.id).cursor, 3);
    assert.throws(() =>
      new Journal(dir, id, randomBytes(32), writeFileSync).load(run.id),
    );
    const text = readFileSync(file, "utf8");
    await assert.rejects(openKit(text, "wrong password", guild));
    await assert.rejects(openKit(text, pass, snow(4)));
    await assert.rejects(
      openKit(text.replace(/"tag":"./, '"tag":"!'), pass, guild),
    );
    const kit = await openKit(text, pass, guild);
    const edited = room(s, snow(1))!;
    const revised = structuredClone(edited);
    changeRule(revised, guild, history, "Deny");
    setCategory(s, edited, revised.permission_overwrites);
    assert.equal(access(s, room(s, snow(10))!, []) & send, 0n);
    assert.ok(access(s, room(s, snow(10))!, [staff]) & send);
    const restore = rescue(kit, structuredClone(s), lib);
    assert.equal(restore.steps.length, 2);
    assert.match(restore.warnings.join(" "), /Games/);
    await execute(restore, transport(s).port, memory, lib);
    assert.equal(restore.state, "Complete");
    assert.ok(access(s, room(s, snow(10))!, []) & send);
    assert.equal(access(s, room(s, snow(13))!, [member]), 0n);
    assert.deepEqual(edited, revised);
    assert.equal(rescue(kit, s, lib).steps.length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test("Limited touches only the source and destination, reopens and verifies synced children", async () => {
  const { p, s } = fixture();
  move(p);
  const run = compile(p, s, opts(p, 1), lib);
  assert.deepEqual(
    run.steps.filter((x) => x.phase === "Restrict").map((x) => x.rooms![0].id),
    [snow(0), snow(1)],
  );
  await execute(run, transport(s).port, memory, lib);
  assert.equal(run.state, "Complete");
  assert.equal(room(s, snow(10))!.parent_id, snow(1));
  assert.equal(signature(s), signature(p.draft));
});
test("Pilot pauses, restart verifies lost response, selective undo protects later edits", async () => {
  const { s, p } = fixture();
  move(p);
  move(p, 2, 1);
  const run = compile(p, s, opts(p), lib),
    port = transport(s);
  assert.ok(review(run).pilot);
  await execute(run, port.port, memory, lib);
  assert.equal(port.count(), 1);
  assert.match(run.state, /Pilot verified/);
  const pilotUndo = reverse(run, s, [], lib);
  assert.equal(pilotUndo.steps.length, 1);
  const lost = transport(s, 1, true);
  await execute(run, lost.port, memory, lib);
  assert.equal(run.steps[1].status, "Unverified");
  assert.ok(status(run, s));
  assert.equal(run.cursor, 2);
  await execute(run, lost.port, memory, lib);
  assert.equal(lost.count(), 1);
  assert.equal(run.state, "Complete");
  room(s, snow(12))!.name = "later-staff-edit";
  const back = reverse(run, s, [], lib);
  assert.equal(back.steps.length, 1);
  assert.match(back.warnings.join(" "), /Later staff edits/);
  await execute(back, transport(s).port, memory, lib);
  assert.equal(room(s, snow(10))!.parent_id, snow(0));
  assert.equal(room(s, snow(12))!.name, "later-staff-edit");
});
test("Live defers access loss, requires history review for gains and rejects incomplete inputs", () => {
  const { p, s } = fixture();
  move(p, 0, 3);
  assert.throws(() => compile(p, s, opts(p), lib), /Defer/);
  const another = fixture();
  move(another.p, 3, 2);
  const run = compile(another.p, another.s, opts(another.p), lib);
  assert.ok(run.history);
  assert.match(run.details.join(" "), /older messages/);
  p.mode = "Check Only";
  assert.throws(() => compile(p, s, opts(p), lib));
  p.mode = "Review";
  delete s.members;
  assert.throws(() => compile(p, s, opts(p), lib));
});
test("No write without a readable backup, durable intent, matching preflight and active visit", async () => {
  for (const fault of ["backup", "save", "drift", "expired"]) {
    const { p, s } = fixture();
    move(p);
    const run = compile(p, s, opts(p), lib),
      t = transport(s);
    if (fault === "expired") t.port.active = () => false;
    if (fault === "drift") room(s, snow(10))!.name = "changed";
    const log = {
      save: () => {
        if (fault === "save") throw Error("disk");
      },
      verify: () => {
        if (fault === "backup") throw Error("unreadable");
      },
    };
    await execute(run, t.port, log, lib).catch(() => {});
    assert.equal(t.count(), 0);
    assert.notEqual(run.state, "Complete");
  }
});
test("Bind setup additively, create dependencies first and never delete a channel or retry an uncertain creation", async () => {
  const { s } = fixture();
  s.rooms = [];
  s.roles = s.roles.slice(0, 1);
  s.members = s.members!.slice(0, 1);
  const setup = generate("New", ["Gaming Community"], "Verified", true);
  setup.handoff = choices(setup);
  const p = bindSetup(setup, s);
  assert.equal(rows(p).find((r) => r.j === "gate")?.room, undefined);
  const run = compile(p, s, { ...opts(p), pilot: false }, lib);
  const t = transport(s);
  await execute(run, t.port, memory, lib);
  assert.equal(run.state, "Complete");
  assert.ok(run.steps[0].roles);
  assert.ok(s.rooms.every((c) => c.type === 4 || follows(s, c)));
  const finished = commitResult(p, run);
  const gate = rows(finished).find((r) => r.j === "gate")!;
  assert.equal(gate.room?.id, s.rooms.find((c) => c.name === "verify")?.id);
  assert.equal(gate.role?.id, s.roles.find((r) => r.name === "Member")?.id);
  assert.match(gate.notes.join(), /Created in last recorded run/);
  assert.equal(operations(finished, lib).length, 0);
  assert.equal(reverse(run, s, [], lib).steps.length, 0);
  const extra = structuredClone(s.rooms[0]);
  extra.id = "proposal";
  extra.name = "Empty";
  p.draft.rooms.push(extra);
  const create = compile(p, s, opts(p), lib);
  const lost = transport(s, 1, true);
  await execute(create, lost.port, memory, lib);
  assert.equal(status(create, s), false);
  assert.equal(lost.count(), 1);
});
test("All verification choices skip owners, bots and staff and operate on one role at a time", async () => {
  for (const [choice, count] of [
    ["Keep current access", 1],
    ["Verify everyone", 1],
    ["Verify selected groups", 1],
    ["Phase in · return visit", 1],
    ["Phase in · resident bot", 1],
  ] as const) {
    const { p, s } = fixture();
    p.migration = choice;
    const roleId = snow(20);
    for (const current of [p.base, p.draft, s])
      current.roles.push({
        id: roleId,
        managed: false,
        name: "Trusted",
        position: 3,
        permissions: "0",
        purpose: [],
      });
    const opts = options.parse({
      members: member,
      trusted: [roleId],
      deadline: "2099-01-01",
    });
    const run = compile(p, s, opts, lib);
    assert.equal(run.steps.length, count);
    assert.equal(run.steps[0].member?.role, member);
    assert.ok(!["owner", "moderator"].includes(run.steps[0].member!.ref));
    await execute(run, transport(s).port, memory, lib);
    assert.equal(run.state, "Complete");
    if (choice.startsWith("Phase in")) {
      assert.equal(run.deadline, "2099-01-01");
      const finish = compile(p, s, { ...opts, finish: true }, lib);
      assert.equal(
        finish.steps.filter((x) => x.member && !x.member.add).length,
        2,
      );
    }
  }
});
test("Permanent read-only change is reversible even when hidden by the temporary hold", async () => {
  const { s, p } = fixture();
  const cat = room(p.draft, snow(0))!,
    next = structuredClone(cat);
  changeRule(next, guild, send, "Deny");
  changeRule(next, staff, send, "Allow");
  setCategory(p.draft, cat, next.permission_overwrites);
  const run = compile(p, s, opts(p, 1), lib);
  await execute(run, transport(s).port, memory, lib);
  assert.equal(run.state, "Complete");
  assert.equal(access(s, room(s, snow(10))!, []) & send, 0n);
  const undo = reverse(run, s, [], lib);
  assert.equal(undo.steps.length, 1);
  await execute(undo, transport(s).port, memory, lib);
  assert.equal(signature(s), signature(p.base));
});
test("A representative pilot precedes full restrictions and can be undone immediately", async () => {
  const { s, p } = fixture();
  move(p);
  move(p, 2, 1);
  const run = compile(p, s, opts(p, 2), lib);
  await execute(run, transport(s).port, memory, lib);
  assert.equal(run.cursor, 1);
  assert.equal(run.steps[0].phase, "Change");
  assert.ok(
    run.steps.some((x) => x.phase === "Restrict" && x.status === "Pending"),
  );
  const undo = reverse(run, s, [], lib);
  await execute(undo, transport(s).port, memory, lib);
  assert.equal(signature(s), signature(p.base));
});
test("Independent scope can proceed past unrelated drift and the next batch cannot start after a failed check", async () => {
  const { s, p } = fixture();
  move(p);
  move(p, 2, 1);
  room(s, snow(12))!.name = "edited";
  assert.throws(() => compile(p, s, opts(p), lib), /Server edit/);
  const run = compile(
    p,
    s,
    { ...opts(p, 2), selected: ["room:" + snow(10)] },
    lib,
  );
  const t = transport(s);
  let reads = 0;
  const port = {
    ...t.port,
    read: async () => {
      if (++reads === 11) room(s, snow(13))!.name = "staff-edited";
      return structuredClone(s);
    },
  };
  await execute(run, port, memory, lib);
  assert.equal(t.count(), 5);
  assert.match(run.state, /Paused/);
  assert.equal(room(s, snow(12))!.name, "edited");
  assert.equal(status(run, s), false);
});
test("Full maintenance exempts resident bots but not human subscribers and preserves unrelated server drift", async () => {
  const { p, s } = fixture();
  move(p);
  const badge = snow(31),
    resident = snow(32);
  for (const server of [p.base, p.draft, s]) {
    for (const id of [badge, resident])
      server.roles.push({
        id,
        permissions: "0",
        name: id === badge ? "Subscriber" : "Resident bot",
        position: id === badge ? 3 : 4,
        managed: true,
        purpose: [],
      });
    server.members!.push(
      { ref: "subscriber", bot: false, roles: [badge] },
      { ref: "bot", bot: true, roles: [resident] },
    );
  }
  room(s, snow(12))!.name = "staff-choice";
  const run = compile(p, s, opts(p, 2), lib);
  const held = run.steps[0].rooms![0];
  assert.equal(access(s, held, [badge]) & send, 0n);
  assert.ok(access(s, held, [resident]) & send);
  await execute(run, transport(s).port, memory, lib);
  assert.equal(run.state, "Complete");
  commitResult(p, run);
  assert.equal(room(p.base, snow(12))!.name, "room2");
  assert.equal(room(s, snow(12))!.name, "staff-choice");
  assert.equal(operations(p, lib).length, 0);
});

function ticketFixture() {
  const { s, p } = fixture();
  for (const server of [s, p.base, p.draft]) {
    const c = room(server, snow(13))!;
    changeRule(c, member, view, "Allow");
    c.permission_overwrites.push({
      id: "regular",
      type: 1,
      allow: String(view),
      deny: "0",
    });
    server.members!.push({ ref: "other", bot: false, roles: [member] });
  }
  room(p.draft, snow(3))!.policy = "bot";
  return {
    s,
    p,
    o: options.parse({ exceptionRoom: snow(13), exceptionRole: member }),
  };
}
test("One managed ticket repair preserves participants and can be reversed after a fresh check", async () => {
  const { s, p, o } = ticketFixture(),
    before = structuredClone(s);
  const run = repair(p, s, o, lib),
    tx = transport(s);
  await execute(run, tx.port, memory, lib);
  assert.equal(tx.count(), 1);
  assert.equal(run.cursor, 1);
  const expected = structuredClone(before);
  changeRule(room(expected, snow(13))!, member, view, "Deny");
  assert.deepEqual(s, expected);
  const ticket = room(s, snow(13))!;
  for (const m of s.members!.filter(
    (m) => m.ref === "regular" || m.ref === "other",
  )) {
    assert.equal(
      resolve(s, ticket, m.roles, m).value & (view | history | send),
      m.ref === "regular" ? view | history | send : 0n,
    );
  }
  commitResult(p, run);
  assert.equal(rules(room(p.draft, snow(13))!), rules(room(s, snow(13))!));
  const changed = structuredClone(s);
  changed.threads!.push({
    name: "new thread",
    parent: snow(13),
    private: true,
    locked: false,
  });
  assert.equal(reverse(run, changed, [], lib).steps.length, 0);
  const undo = reverse(run, s, [], lib);
  assert.equal(undo.history, true);
  assert.equal(undo.steps[0]?.exceptionRole, member);
  await execute(undo, tx.port, memory, lib);
  assert.deepEqual(s, before);
});
test("One-room repairs refuse ordinary categories, staff, onboarding, drift and unresolved people", () => {
  for (const variant of [
    "ordinary",
    "staff",
    "default",
    "drift",
    "missing",
    "scope",
    "noGrant",
    "sync",
  ]) {
    const { s, p, o } = ticketFixture();
    if (variant === "ordinary") room(p.draft, snow(3))!.policy = "ordinary";
    if (variant === "staff") o.exceptionRole = staff;
    if (variant === "default") s.defaults.push(snow(13));
    if (variant === "drift") room(s, snow(13))!.name = "changed";
    if (variant === "missing") s.members = [];
    if (variant === "scope")
      p.layout = { ...p.layout!, strategy: "Custom Scope", selected: [] };
    if (variant === "noGrant") o.exceptionRole = guild;
    if (variant === "sync")
      for (const server of [s, p.base, p.draft])
        room(server, snow(13))!.permission_overwrites = structuredClone(
          room(server, snow(3))!.permission_overwrites,
        );
    assert.throws(() => repair(p, s, o, lib), variant);
  }
});

test("Phase 11.1 · reopen a 40-room move after a pilot, rate limit and hierarchy drift", async (t) => {
  const { p, s } = fixture();
  const untouched = structuredClone(room(s, snow(13)));
  for (let i = 0; i < 40; i++) {
    const c = { ...room(s, snow(10))!, id: snow(200 + i), name: "games-" + i };
    for (const server of [s, p.base, p.draft])
      server.rooms.push(structuredClone(c));
    sync(p.draft, room(p.draft, c.id)!, room(p.draft, snow(1))!);
  }
  const dir = mkdtempSync(join(tmpdir(), "pilot-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const key = randomBytes(32),
    slot = randomUUID();
  const journal = new Journal(dir, slot, key, writeFileSync);
  const run = compile(p, s, opts(p), lib);
  journal.backup(run, s);
  journal.save(run);
  const { port, count } = transport(s);
  const check = (n: number) => {
    assert.equal(s.rooms.filter((c) => c.parent_id === snow(1)).length, n + 1);
    assert.equal(new Set(s.rooms.map((c) => c.id)).size, s.rooms.length);
    assert.deepEqual(room(s, snow(13)), untouched);
    for (const c of s.rooms.filter((c) => c.name.startsWith("games-"))) {
      assert.equal(rules(c), rules(follows(s, c)!));
      assert.equal(
        access(s, c, []) & (view | history | send),
        view | history | send,
      );
    }
  };
  await execute(run, port, journal, lib);
  assert.match(run.state, /Pilot verified/);
  check(1);
  const normal = port.write;
  let rejected = 0;
  port.write = async (op) => {
    if (count() === 6) {
      rejected++;
      throw Error("Discord returned 429. Wait before trying again.");
    }
    return normal(op);
  };
  await execute(run, port, journal, lib);
  assert.equal(rejected, 1);
  assert.match(run.events.join(" "), /No write was retried/);
  check(6);
  const reopened = new Journal(dir, slot, key, writeFileSync).load(run.id);
  role(s, member)!.position = 3;
  assert.equal(status(reopened, s), false);
  assert.equal(count(), 6);
  role(s, member)!.position = 1;
  assert.equal(status(reopened, s), true);
  port.write = normal;
  await execute(reopened, port, journal, lib);
  assert.equal(reopened.state, "Complete");
  assert.equal(count(), 40);
  assert.equal(signature(s), signature(p.draft));
  assert.deepEqual(
    reopened.events
      .filter((x) => x.startsWith("Batch verified"))
      .map((x) => Number(x.split(" ").at(-1))),
    [1, 6, 11, 16, 21, 26, 31, 36, 40],
  );
  check(40);
});

test("Phase 11.1 · lost grant response and phased return preserve verified and exempt people", async () => {
  const { s, p } = fixture();
  const verified = snow(50);
  for (const server of [s, p.base, p.draft]) {
    server.roles.push({
      ...role(server, member)!,
      id: verified,
      name: "Verified",
      position: 3,
    });
    server.members!.push(
      { ref: "trusted", roles: [member, verified], bot: false },
      { ref: "pending", roles: [], bot: false, pending: true },
      { ref: "timeout", roles: [], bot: false, timedOut: true },
      { ref: "bot", roles: [], bot: true },
    );
  }
  p.migration = "Phase in · return visit";
  const o = options.parse({
    members: member,
    deadline: "2099-01-01",
    trusted: [verified],
  });
  const run = compile(p, s, o, lib);
  const lost = transport(s, 1, true);
  await execute(run, lost.port, memory, lib);
  assert.equal(run.steps[0].status, "Unverified");
  assert.equal(status(run, s), true);
  await execute(run, lost.port, memory, lib);
  assert.equal(lost.count(), 1);
  assert.equal(run.state, "Complete");
  assert.deepEqual(
    s.members!.filter((x) => x.roles.includes(member)).map((x) => x.ref),
    ["regular", "new", "trusted"],
  );
  const before = signature(s);
  const finish = compile(p, s, { ...o, finish: true }, lib);
  assert.equal(signature(s), before);
  await execute(finish, transport(s).port, memory, lib);
  assert.equal(finish.state, "Complete");
  assert.deepEqual(
    s.members!.filter((x) => x.roles.includes(member)).map((x) => x.ref),
    ["trusted"],
  );
});

test("Phase 11.1 · pin the opaque everyone flag during scoped moves and reject other unfamiliar grants", () => {
  for (const [id, flag] of [
    [guild, 47],
    [guild, 60],
    [member, 47],
  ] as const) {
    const { p, s } = fixture();
    for (const server of [s, p.base, p.draft]) {
      const r = role(server, id)!;
      r.permissions = String(BigInt(r.permissions) | (1n << BigInt(flag)));
    }
    move(p);
    if (id !== guild || flag !== 47) {
      assert.throws(() => compile(p, s, opts(p), lib));
      continue;
    }
    const run = compile(p, s, opts(p), lib);
    assert.match(run.warnings.join(" "), /47/);
    assert.deepEqual(run.target.roles, s.roles);
    assert.ok(run.steps.every((op) => !op.roles));
    const changed = structuredClone(s);
    role(changed, guild)!.permissions = String(view | send | history);
    assert.equal(status(run, changed), false);
    role(p.draft, guild)!.permissions = String(view | send | history);
    assert.throws(() => compile(p, s, opts(p), lib));
  }
});

test("Phase 11.1 · undo closes newly exposed history only with an exact verified baseline", async () => {
  const { p, s } = fixture();
  for (const server of [p.base, p.draft, s]) {
    for (const i of [3, 13])
      changeRule(room(server, snow(i))!, staff, view, "Inherit");
  }
  const before = structuredClone(s);
  move(p, 3, 2);
  move(p, 0, 1);
  const run = compile(p, s, opts(p), lib);
  const tx = transport(s);
  await execute(run, tx.port, memory, lib);
  await execute(run, tx.port, memory, lib);
  assert.equal(run.state, "Complete");
  assert.ok(access(s, room(s, snow(13))!, [staff]) & view);
  const selected = run.steps
    .filter((op) => op.rooms![0].id === snow(13))
    .map((op) => op.id);
  assert.equal(selected.length, 1);
  for (const drift of [
    "new staff",
    "extra thread",
    "new baseline",
    "paused",
    "other edit",
  ]) {
    const changed = structuredClone(s),
      old = structuredClone(run);
    if (drift === "new staff")
      changed.members!.push({ ref: "added", bot: false, roles: [staff] });
    if (drift === "extra thread")
      changed.threads!.push({
        name: "active",
        parent: snow(13),
        private: true,
        locked: false,
      });
    if (drift === "new baseline") old.initial = "unverified";
    if (drift === "paused") old.state = "Paused";
    if (drift === "other edit") room(changed, snow(12))!.name = "edited";
    assert.throws(() => reverse(old, changed, selected, lib), /Preserve staff/);
  }
  const undo = reverse(run, s, selected, lib);
  assert.equal(undo.risks, true);
  assert.match(undo.warnings.join(" "), /Restore private access/);
  assert.deepEqual(review(undo).lines.slice(0, 1), [
    "Restore #room3 → Private",
  ]);
  await execute(undo, tx.port, memory, lib);
  assert.equal(undo.state, "Complete");
  assert.deepEqual(room(s, snow(13)), room(before, snow(13)));
  assert.equal(room(s, snow(10))!.parent_id, snow(1));
  assert.equal(access(s, room(s, snow(13))!, [staff]), 0n);
});

test("Phase 11.1 · a resident service handles the deadline separately and a fresh scan respects its grants", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2030, 0, 1) });
  const { p, s } = fixture();
  const verified = snow(44);
  for (const server of [p.base, p.draft, s]) {
    server.roles.push({
      ...role(server, member)!,
      id: verified,
      name: "Passed",
      position: 3,
    });
    server.members!.push({ ref: "service", bot: true, roles: [] });
    for (const i of [2, 12]) {
      const c = room(server, snow(i))!;
      changeRule(c, guild, view, "Deny");
      changeRule(c, member, view, "Allow");
      changeRule(c, verified, view, "Deny");
    }
  }
  p.migration = "Phase in · resident bot";
  const o = options.parse({
    members: member,
    deadline: "2030-01-02",
    trusted: [verified],
  });
  const staged = compile(p, s, o, lib);
  assert.match(staged.warnings.join(" "), /never schedules/);
  const tx = transport(s);
  await execute(staged, tx.port, memory, lib);
  assert.equal(staged.state, "Complete");
  const before = signature(s);
  t.mock.timers.tick(3 * 86400000);
  assert.equal(signature(s), before);
  assert.equal(tx.count(), 1);
  // A compatible external service supplies the new membership snapshot.
  // One person passed. One did not. The app never schedules either write.
  const passed = s.members!.find((m) => m.ref === "regular")!;
  passed.roles.push(verified);
  const failed = s.members!.find((m) => m.ref === "new")!;
  failed.roles = [];
  const c = room(s, snow(12))!;
  assert.equal(
    resolve(s, c, passed.roles, passed).value & (view | send | history),
    view | send | history,
  );
  assert.equal(resolve(s, c, failed.roles, failed).value, 0n);
  assert.throws(
    () => compile(p, s, { ...o, finish: true }, lib),
    /No outstanding changes/,
  );
  assert.equal(tx.count(), 1);
});

test("Two fictional ticket authors stay separate during repair, fresh intake and closure", async () => {
  const { s, p, o } = ticketFixture();
  const first = room(s, snow(13))!;
  const misplaced = {
    ...structuredClone(first),
    id: snow(50),
    parent_id: null,
    name: "closed-0001",
  };
  misplaced.permission_overwrites = misplaced.permission_overwrites.filter(
    (x) => !x.type,
  );
  changeRule(misplaced, member, view, "Deny");
  for (const server of [s, p.base, p.draft])
    server.rooms.push(structuredClone(misplaced));
  const check = (c: Room, author?: string) => {
    for (const m of s.members!.filter((m) => !m.owner)) {
      const result = resolve(s, c, m.roles, m);
      assert.deepEqual(result.unknown, []);
      assert.equal(
        result.value & (view | history | send),
        m.ref === author || m.ref === "moderator" ? view | history | send : 0n,
        c.name + " " + m.ref,
      );
    }
  };
  const run = repair(p, s, o, lib);
  await execute(run, transport(s).port, memory, lib);
  const repaired = room(s, snow(13))!;
  check(repaired, "regular");
  assert.deepEqual(room(s, misplaced.id), misplaced);
  check(misplaced);
  const fresh = {
    ...structuredClone(repaired),
    id: snow(51),
    name: "ticket-0002",
  };
  fresh.permission_overwrites.find((x) => x.type)!.id = "other";
  s.rooms.push(fresh);
  check(fresh, "other");
  check(repaired, "regular");
  for (const c of [fresh, repaired])
    c.permission_overwrites = c.permission_overwrites.filter((x) => !x.type);
  check(fresh);
  check(repaired);
  check(misplaced);
});

test("unfinished and restored checkpoints defer updates across locked projects", (t) => {
  const { s, p } = fixture();
  move(p);
  const run = compile(p, s, opts(p, 2), lib);
  const dir = mkdtempSync(join(tmpdir(), "wait-")),
    key = randomBytes(32),
    id = randomUUID();
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const journal = new Journal(dir, id, key, writeFileSync);
  assert.equal(migrationPending(dir), false);
  run.state = "Paused";
  journal.save(run);
  const path = join(dir, id + "." + run.id + ".run"),
    old = readFileSync(path);
  assert.ok(migrationPending(dir));
  const reopened = new Journal(dir, id, key, writeFileSync);
  const previous = reopened.load(run.id);
  previous.state = "Stopped · keep completed changes.";
  reopened.save(previous);
  assert.equal(migrationPending(dir), false);
  rmSync(path + ".closed");
  assert.ok(migrationPending(dir));
  reopened.certify(reopened.load(run.id));
  assert.equal(migrationPending(dir), false);
  writeFileSync(path, old);
  assert.ok(migrationPending(dir));
});
