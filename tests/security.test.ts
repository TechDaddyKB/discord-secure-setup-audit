import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { LibraryStore, verified, endpoint } from "../desktop/library";
import bundle from "../docs/security-library.json";
import { generate } from "../src/templates";
import {
  view,
  history,
  send,
  changeRule,
  sync,
  rules,
  project,
} from "../src/model";
import { operations, report, scope } from "../src/audits";
import { createSession, encode, unlock } from "../desktop/vault";
import { resolve } from "../src/permissions";
import { bit, mask } from "../src/catalog";
import {
  applyPreset,
  approve,
  choice,
  drift,
  proposal,
  setCategory,
} from "../src/policy";
import { profile, scenarios, splitPreview } from "../src/roles";
import { share } from "../src/review";
const lib = verified(bundle).payload;
const sample = () => generate("Fictional", [], "Verified", false, true);
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pub = publicKey.export({ type: "spki", format: "pem" }).toString();
function signed(version = lib.version + 1, level = 3) {
  const payload = structuredClone(lib);
  payload.version = version;
  payload.rules.find((x) => x.bit === 17)!.level = level;
  return {
    payload,
    signature: sign(
      null,
      Buffer.from(JSON.stringify(payload)),
      privateKey,
    ).toString("base64"),
  };
}
const response = (data: unknown) => async (url: any, init?: RequestInit) => {
  assert.equal(url, endpoint);
  assert.equal(init?.credentials, "omit");
  assert.equal(init?.redirect, "error");
  return Response.json(data);
};
test("Phase 3 · reopen encrypted plan after signed update, isolate new risks and preserve prior audit", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "rules-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "library.json"),
    file = join(dir, "project.vault");
  const store = new LibraryStore(path, writeFileSync, pub);
  const p = sample(),
    s = p.draft,
    r = s.roles[1];
  r.permissions = String(BigInt(r.permissions) | bit(17));
  r.sources = ["Owner"];
  const staff = s.rooms.find((c) => c.name === "Staff")!,
    welcome = s.rooms[0];
  changeRule(staff, r.id, view, "Allow");
  sync(
    s,
    s.rooms.find((c) => c.name === "staff-chat")!,
    staff,
  );
  const move = s.rooms.find((c) => c.name === "general")!;
  sync(s, move, welcome);
  // This move has no Member-specific overwrite at either end.
  for (const server of [p.base, p.draft]) {
    const source = server.rooms.find((c) => c.name === "Community")!;
    changeRule(source, r.id, view, "Inherit");
    if (server === p.base)
      sync(
        server,
        server.rooms.find((c) => c.id === move.id)!,
        source,
      );
  }
  const old = report(p, s, lib, "Original");
  p.reports = [old];
  p.decisions = [
    {
      target: "role:Member",
      summary: "Reviewed",
      date: "earlier",
      version: lib.version,
    },
  ];
  const pass = "fictional archive";
  writeFileSync(file, encode(await createSession(pass, false), p));
  const next = signed();
  const available = await store.check(response(next));
  assert.equal(available.current.version, lib.version);
  assert.equal(available.offer?.version, next.payload.version);
  await assert.rejects(
    store.requestInstall(
      lib.version,
      () => false,
      async () => true,
    ),
  );
  await store.requestInstall(
    next.payload.version,
    () => false,
    async () => true,
  );
  const current = new LibraryStore(path, writeFileSync, pub).state().current;
  const { data } = await unlock(readFileSync(file, "utf8"), pass, false);
  const rows = operations(data, current);
  const role = rows.find((x) => x.id === "role:Member")!;
  assert.match(role.review.join(), /New rule · High/);
  assert.match(
    rows.find((x) => x.title === "staff-chat")!.review.join(),
    /Review/,
  );
  const separate = rows.find((x) => x.title === "general")!;
  assert.deepEqual(
    [separate.review, separate.blocked, separate.risk],
    [[], [], []],
  );
  assert.throws(() => scope(data, current), /acknowledge/);
  assert.throws(() => scope(data, current, role.id), /acknowledge/);
  assert.equal(
    scope(data, current, separate.id).plan.draft.roles[1].permissions,
    p.base.roles[1].permissions,
  );
  assert.ok(scope(data, current, role.id, true).notes.join().includes("High"));
  const live = structuredClone(p.base);
  live.rooms[0].name = "Server rename";
  assert.match(
    operations(data, current, live)
      .find((x) => x.id === separate.id)!
      .blocked.join(),
    /Server edit/,
  );
  assert.deepEqual(data.reports, [old]);
  assert.deepEqual(data.decisions, p.decisions);
  assert.deepEqual(
    operations(data, signed(current.version, 2).payload)[0].review,
    [],
  );
});
test("reject tampering, extra code, downgrade, unsupported engines, interrupted installs and oversize responses", async () => {
  const store = new LibraryStore("unused", () => {}, pub);
  const good = signed(),
    bad = structuredClone(good);
  bad.payload.changes = "edited";
  assert.throws(() => verified(bad, pub));
  assert.throws(() => verified({ ...good, script: "run" }, pub));
  assert.throws(() => verified(good));
  const newer = structuredClone(good);
  newer.payload.engine++;
  newer.signature = sign(
    null,
    Buffer.from(JSON.stringify(newer.payload)),
    privateKey,
  ).toString("base64");
  assert.throws(() => verified(newer, pub), /Update the app/);
  await store.check(response(good));
  await store.requestInstall(
    good.payload.version,
    () => false,
    async () => true,
  );
  for (const data of [
    bad,
    newer,
    signed(lib.version),
    signed(good.payload.version, 4),
    "x".repeat(66000),
  ]) {
    const state = await store.check(response(data));
    assert.deepEqual(state.current, good.payload);
    assert.equal(state.offer, undefined);
  }
  const interrupted = new LibraryStore(
    "unused",
    () => {
      throw Error("full");
    },
    pub,
  );
  await interrupted.check(response(good));
  await assert.rejects(
    interrupted.requestInstall(
      good.payload.version,
      () => false,
      async () => true,
    ),
  );
  assert.deepEqual(interrupted.state().current, lib);
});
test("timeouts, role and personal precedence, implicit rights, thread visibility and owner bypass", () => {
  const s = sample().draft,
    c = s.rooms.find((x) => x.name === "general")!;
  const m = { ref: "member", roles: ["Moderator", "Member"], bot: false };
  changeRule(c, "Moderator", view, "Deny");
  changeRule(c, "Member", send, "Deny");
  changeRule(c, "Member", mask(14, 15, 38), "Allow");
  const normal = resolve(s, c, m.roles, m);
  assert.ok(normal.value & view);
  assert.match(normal.why.join(), /wins/);
  assert.equal(normal.value & mask(11, 14, 15), 0n);
  assert.ok(resolve(s, c, m.roles, m, { private: false }).value & send);
  assert.equal(
    resolve(s, c, m.roles, m, { private: true, joined: false }).value,
    0n,
  );
  assert.ok(resolve(s, c, m.roles, m, { private: true }).unknown.length);
  assert.equal(
    resolve(s, c, m.roles, { ...m, timedOut: true }).value,
    view | history,
  );
  c.permission_overwrites.push({
    id: "member",
    type: 1,
    allow: "0",
    deny: String(view),
  });
  assert.equal(resolve(s, c, m.roles, m).value, 0n);
  assert.equal(resolve(s, c, m.roles, { ...m, owner: true }).value, -1n);
  assert.ok(resolve(s, c, ["missing"]).unknown.length);
});
test("role advice, potential menu paths and a six-of-87 staff preview never assign roles", () => {
  const p = sample(),
    s = p.draft,
    r = s.roles[1],
    c = s.rooms.find((x) => x.name === "Staff")!;
  r.name = "VIP";
  r.permissions = String(bit(40));
  r.purpose = ["Benefits", "Moderation"];
  r.sources = ["Self-selection menu"];
  s.roles[2].sources = ["Automatic"];
  s.members = Array.from({ length: 87 }, () => ({ roles: [r.id], bot: false }));
  const before = structuredClone(s);
  const a = profile(s, r, lib);
  assert.ok(
    a.high && a.conflict && a.split && a.suggested.includes("Benefits"),
  );
  assert.ok(
    scenarios(s, c).some(
      (x) => x.roles.length === 2 && x.path.includes("Automatic"),
    ),
  );
  const lines = splitPreview(s, r, bit(40), [0, 1, 2, 3, 4, 5]);
  assert.equal(lines.filter((x) => x.includes("keeps")).length, 6);
  assert.equal(lines.filter((x) => x.includes("loses server")).length, 81);
  assert.deepEqual(s, before);
  assert.throws(() => scope(p, lib, "role:Member"), /acknowledge/);
  assert.match(
    scope(p, lib, "role:Member", true).notes.join(),
    /Unknown assignment/,
  );
});
test("approved policies survive fresh scans and selective shared updates, personal choices remain visible", () => {
  const p = sample(),
    s = p.draft,
    cats = s.rooms.filter((c) => c.type === 4);
  const t = {
    id: "games",
    name: "Game rooms",
    rules: structuredClone(cats[1].permission_overwrites),
  };
  p.presets = [t];
  for (const c of cats) approve(p, s, c, "Players", t.id);
  const policy = p.policies![2],
    original = structuredClone(policy);
  const live = structuredClone(s),
    c = live.rooms.find((x) => x.id === cats[2].id)!;
  changeRule(c, "Member", view, "Allow");
  assert.match(drift(policy, live, c).join(), /Member gains/);
  assert.deepEqual(policy, original);
  const template = { ...cats[1], permission_overwrites: t.rules };
  changeRule(template, "everyone", send, "Deny");
  t.rules = template.permission_overwrites;
  const preview = proposal(p, policy)!;
  assert.ok(preview.rooms.some((x) => x.name === "staff-chat"));
  assert.ok(preview.custom.some((x) => x.id === "Member" && x.bit === 10));
  const saved = rules(cats[1]);
  applyPreset(p, [policy.id], []);
  assert.equal(rules(cats[1]), saved);
  assert.equal(choice(cats[2].permission_overwrites, "Member", 10), "Inherit");
  assert.equal(choice(cats[2].permission_overwrites, "everyone", 11), "Deny");
  assert.equal(rules(cats[2]), rules(preview.rooms[0]));
  const custom = proposal(p, policy)!.custom.find((y) => y.id === "Member")!;
  applyPreset(p, [policy.id], [custom.key]);
  assert.equal(choice(cats[2].permission_overwrites, "Member", 10), "Allow");
  setCategory(s, cats[2], policy.rules);
  assert.deepEqual(drift(policy, s, cats[2]), []);
  p.reports = [report(p, s, lib, "Draft")];
  s.roles[1].sources = ["Self-selection menu"];
  assert.doesNotMatch(
    JSON.stringify(share(p, false, false, false)),
    /Self-selection|Players|Game rooms|Draft/,
  );
  assert.deepEqual(project.parse(p), p);
});
test("missing or unknown inputs hold dependencies even with acknowledgment", () => {
  const p = sample(),
    s = p.draft,
    c = s.rooms[0];
  const next = structuredClone(c);
  changeRule(next, "absent", view, "Allow");
  setCategory(s, c, next.permission_overwrites);
  const rows = operations(p, lib);
  assert.match(rows[0].blocked.join(), /Missing role/);
  assert.match(rows[1].blocked.join(), /Blocked by/);
  assert.throws(() => scope(p, lib, rows[1].id, true), /Missing data/);
  s.roles[1].permissions = String(bit(60));
  assert.match(report(p, s, lib, "sample").findings.join(), /Unfamiliar/);
  assert.ok(operations(p, lib)[0].blocked.length);
});

import { restoration, restorePolicy } from "../src/policy";
test("restore from a return visit stages only the approved family and keeps unrelated edits", () => {
  const p = sample(),
    s = p.draft,
    cat = s.rooms.find((x) => x.name === "Staff")!;
  approve(p, s, cat, "Staff");
  const live = structuredClone(p.base),
    now = live.rooms.find((x) => x.id === cat.id)!,
    edited = structuredClone(now);
  changeRule(edited, "Member", view, "Allow");
  setCategory(live, now, edited.permission_overwrites);
  live.rooms[0].name = "Unrelated";
  const policy = p.policies![0];
  restorePolicy(p, policy, live);
  assert.notEqual(p.base.rooms[0].name, live.rooms[0].name);
  const rows = operations(p, lib, live);
  assert.equal(rows.length, 2);
  assert.ok(rows.every((r) => !r.blocked.length));
  assert.equal(
    scope(p, lib, "room:" + cat.id, true, live).plan.draft.rooms.filter(
      (x) => x.parent_id === cat.id && rules(x) === rules(cat),
    ).length,
    1,
  );
  live.rooms.find((x) => x.name === "staff-chat")!.permission_overwrites = [];
  assert.equal(restoration(p, policy, live), undefined);
});

test("10,000 fictional members agree across access previews and batch evaluation", () => {
  const s = sample().draft;
  const c = s.rooms.find((room) => room.name === "general")!;
  for (const role of s.roles) role.permissions = String(view | send);
  c.permission_overwrites = [];
  changeRule(c, s.id, view, "Deny");
  changeRule(c, "Member", view, "Allow");
  changeRule(c, "Moderator", view, "Deny");
  c.permission_overwrites.push({
    id: "7",
    type: 1,
    deny: String(view),
    allow: "0",
  });
  for (let i = 0; i < 10_000; i++) {
    const roles = [
      ...(i & 1 ? ["Member"] : []),
      ...(i & 2 ? ["Moderator"] : []),
    ];
    const m = {
      ref: String(i),
      roles,
      bot: false,
      owner: i === 0,
      timedOut: !!(i & 4),
      pending: !!(i & 8),
    };
    const visible = m.owner || (i % 2 === 1 && i !== 7);
    const writable = visible && !m.timedOut && !m.pending;
    const expected = (visible ? view : 0n) | (writable ? send : 0n);
    for (const explain of [true, false]) {
      const result = resolve(s, c, roles, m, undefined, explain);
      assert.equal(result.unknown.length, 0);
      assert.equal(result.value & (view | send), expected, "member " + i);
    }
  }
});

test("verified rules wait for recovery and fresh owner approval even across a dialog", async () => {
  const offer = signed();
  const version = offer.payload.version;
  let saves = 0,
    blocked = true;
  const store = new LibraryStore(
    "",
    () => {
      saves++;
    },
    pub,
  );
  await store.check(response(offer));
  await assert.rejects(
    store.requestInstall(
      version,
      () => blocked,
      async () => assert.fail(),
    ),
    /recovery/,
  );
  blocked = false;
  await store.requestInstall(
    version,
    () => blocked,
    async () => false,
  );
  await assert.rejects(
    store.requestInstall(
      version,
      () => blocked,
      async () => {
        blocked = true;
        return true;
      },
    ),
    /again/,
  );
  assert.equal(saves, 0);
  assert.equal(store.state().offer?.version, version);
  assert.equal(store.state().current.version, lib.version);
  blocked = false;
  await store.requestInstall(
    version,
    () => blocked,
    async (changes) => changes === offer.payload.changes,
  );
  assert.equal(saves, 1);
  assert.equal(store.state().current.version, version);
  await assert.rejects(
    store.requestInstall(
      version,
      () => false,
      async () => true,
    ),
  );
});
