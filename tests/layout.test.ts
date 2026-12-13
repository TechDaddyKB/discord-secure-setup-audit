import test from "node:test";
import assert from "node:assert/strict";
import {
  access,
  changeRule,
  follows,
  history,
  project,
  rules,
  send,
  strategies,
  view,
  type Project,
} from "../src/model";
import { generate, templates } from "../src/templates";
import {
  addTemplateRoom,
  configure,
  decide,
  get,
  place,
  planRoom,
  movable,
  posting,
  preferences,
  recommend,
  tasks,
  inside,
} from "../src/layout";
import {
  accept,
  driftRows,
  freshCopy,
  impact,
  reconcile,
} from "../src/changes";
import { operations } from "../src/audits";
import { createSession, encode, reopen } from "../desktop/vault";
import { verified } from "../desktop/library";
import bundle from "../docs/security-library.json";
const lib = verified(bundle).payload;
const sample = () =>
  generate("Sample", ["General Community"], "Verified", false, true);
function find(p: Project, name: string) {
  return p.draft.rooms.find((c) => c.name === name)!;
}
function scoped() {
  const p = sample();
  for (const s of [p.draft, p.base])
    s.rooms = s.rooms.filter((c) => c.name !== "old-reports");
  configure(p, {
    strategy: "Custom Scope",
    selected: ["room:" + find(p, "announcements").id],
  });
  return p;
}
test("Only announcements becomes read-only after the owner accepts the additional category", () => {
  const p = scoped(),
    next = structuredClone(p),
    original = structuredClone(p);
  const [t] = tasks(p);
  assert.equal(t.plan?.target.name, "News");
  assert.equal(t.plan?.create, true);
  place(next, t.plan!);
  assert.deepEqual(
    impact(p, next).outside.map((x) => x[1]),
    ["News"],
  );
  assert.throws(() => accept(p, next, false, false), /Expand/);
  assert.deepEqual(p, original);
  decide(p, t.key, "skip");
  assert.deepEqual(p.draft, p.base);
  assert.deepEqual(project.parse(p).layout?.skipped, [t.key]);
  decide(p, t.key, "revisit");
  accept(p, next, true, false);
  const room = find(next, "announcements"),
    cat = follows(next.draft, room)!;
  assert.equal(cat.name, "News");
  assert.equal(rules(cat), rules(room));
  const bits = access(next.draft, room, ["Member", "Moderator"]);
  assert.equal(bits & posting, 0n);
  assert.equal(bits & (history | view), history | view);
  const siblings = inside(next.draft, find(next, "Community"));
  assert.equal(siblings.length, 3);
  for (const c of siblings) {
    assert.deepEqual(c, get(p.base, c.id));
    assert.ok(access(next.draft, c, ["Member"]) & send);
  }
  assert.deepEqual(next.draft.roles, p.base.roles);
  assert.equal(operations(next, lib).length, 2);
  assert.ok(operations(next, lib).every((r) => !r.blocked.length));
  configure(next, { selected: p.layout!.selected });
  assert.ok(operations(next, lib).every((r) => r.blocked.length));
});
test("Reuse compatible News, reject thread grants, special areas and full categories", () => {
  const p = scoped(),
    s = p.draft,
    c = find(p, "announcements");
  s.roles[0].permissions = String(BigInt(s.roles[0].permissions) | posting);
  const cat = planRoom(s, c, "news").target;
  s.rooms.push(cat);
  assert.equal(planRoom(s, c, "news").create, false);
  changeRule(cat, "Member", 1n << 38n, "Allow");
  assert.equal(planRoom(s, c, "news").create, true);
  changeRule(cat, "Member", 1n << 38n, "Inherit");
  for (const policy of ["bot", "entry"] as const) {
    cat.policy = policy;
    assert.equal(planRoom(s, c, "news").create, true);
  }
  cat.policy = "ordinary";
  for (let i = 0; i < 50; i++)
    s.rooms.push({ ...c, id: "extra" + i, parent_id: cat.id });
  assert.equal(planRoom(s, c, "news").create, true);
  c.permission_overwrites.push({
    id: "person",
    type: 1,
    allow: "2048",
    deny: "0",
  });
  assert.ok(planRoom(s, c, "news").blocked);
});
test("Private history requires a decision and an empty alternative preserves the original", () => {
  const p = sample(),
    next = structuredClone(p),
    c = find(p, "old-reports");
  const plan = {
    room: c.id,
    target: find(p, "Community"),
    create: false,
    reason: "Sync",
  };
  place(next, plan);
  assert.throws(() => accept(p, next, false, false), /history/);
  const fresh = freshCopy(p, next);
  assert.deepEqual(find(fresh, c.name), c);
  assert.equal(rules(find(fresh, "old-reports-new")), rules(plan.target));
  assert.equal(impact(p, fresh).exposed.length, 0);
  assert.equal(accept(p, next, false, true), next);
  p.mode = "Check Only";
  assert.throws(() => place(p, plan));
  assert.throws(() => accept(p, next, true, true));
});
test("Roles require wider review and the queue blocks after scope narrows", () => {
  const p = scoped(),
    next = structuredClone(p);
  next.draft.roles[1].permissions = "0";
  configure(next, { selected: ["role:Member"] });
  assert.throws(() => accept(p, next, false, true));
  assert.ok(operations(next, lib)[0].blocked.length);
  accept(p, next, true, true);
  assert.ok(
    next.draft.rooms.every((c) =>
      next.layout?.selected.includes("room:" + c.id),
    ),
  );
});
test("Resolve one server edit while leaving another and its dependencies on hold", async () => {
  const draft = scoped(),
    live = structuredClone(draft.base);
  const plan = tasks(draft)[0].plan!;
  place(draft, plan);
  configure(draft, { strategy: strategies[0] });
  const session = await createSession("fictional drift test", true);
  const saved = encode(session, draft);
  get(live, find(draft, "Community").id)!.name = "Edited";
  get(live, find(draft, "announcements").id)!.name = "bulletin";
  const p = reopen(saved, session);
  const parent = find(p, "Community"),
    child = find(p, "announcements");

  assert.equal(driftRows(p, live).length, 2);
  reconcile(p, live, "room:" + child.id, false);
  assert.equal(get(p.base, child.id)!.name, "bulletin");
  assert.equal(child.name, "announcements");
  assert.equal(driftRows(p, live).length, 1);
  const blocked = () =>
    operations(p, lib, live)
      .filter((r) => r.blocked.length)
      .map((r) => r.title);
  assert.deepEqual(blocked(), ["announcements"]);
  reconcile(p, live, "room:" + parent.id, true);
  assert.deepEqual(blocked(), []);
  live.roles[1].position++;
  assert.ok(blocked().includes("announcements"));
  live.rooms = live.rooms.filter((x) => x.id !== child.id);
  assert.throws(() => reconcile(p, live, "room:" + child.id, true));
  assert.throws(() => driftRows(p, { ...live, id: "wrong" }));
});
test("Every redesign template keeps IDs, offers voice and supports remapping", () => {
  for (const template of Object.keys(templates)) {
    const p = sample(),
      original = structuredClone(p.draft);
    configure(p, {
      strategy: "Complete Redesign",
      template,
      voice: true,
      audience: "Member",
    });
    const all = tasks(p);
    assert.deepEqual(p.draft, original);
    const voice = all.find((t) => t.create?.type === 2)!;
    addTemplateRoom(p, voice.create!);
    assert.equal(find(p, "Voice lounge").type, 2);
    assert.equal(preferences(project.parse(p)).template, template);
    if (template === "Gaming Community") {
      const room = find(p, "off-topic");
      addTemplateRoom(
        p,
        all.find((t) => t.create?.name === "game-chat")!.create!,
        room.id,
      );
      assert.equal(find(p, "off-topic").id, room.id);
      assert.equal(rules(room), rules(follows(p.draft, room)!));
    }
  }
});
test("Recommendations follow current layout evidence and protected entry rooms stay in place", () => {
  const p = sample();
  assert.equal(recommend(p.draft).strategy, strategies[0]);
  for (const c of p.draft.rooms) if (c.type !== 4) c.parent_id = null;
  assert.equal(recommend(p.draft).strategy, "Complete Redesign");
  const entry = generate("Server", [], "Verified", true);
  const c = find(entry, "lobby");
  assert.ok(planRoom(entry.draft, c).blocked);
  assert.throws(() =>
    place(entry, {
      target: find(entry, "Community"),
      room: c.id,
      create: false,
      reason: "Test",
    }),
  );
});

test("Keep special entries out of moves and hold edits for manual review", () => {
  const p = scoped(),
    c = find(p, "announcements");
  c.type = 20;
  assert.equal(movable(p.draft, c), false);
  assert.match(planRoom(p.draft, c).blocked!, /special entry/);
  c.name = "changed";
  assert.ok(
    operations(p, lib).some((op) =>
      op.blocked.some((v) => v.includes("special entry")),
    ),
  );
});
test("Plan a move with only the preserved everyone flag, never other unknown bits", () => {
  const p = scoped(),
    c = find(p, "announcements"),
    r = p.draft.roles.find((r) => r.id === p.draft.id)!;
  r.permissions = String(BigInt(r.permissions) | (1n << 47n));
  assert.equal(planRoom(p.draft, c).blocked, undefined);
  r.permissions = String(BigInt(r.permissions) | (1n << 60n));
  assert.match(planRoom(p.draft, c).blocked!, /unfamiliar/);
});
