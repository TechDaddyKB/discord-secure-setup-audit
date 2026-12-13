import test from "node:test";
import { offlineDraft } from "../src/transfer";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { generate } from "../src/templates";
import { changeRule, sync, rules, project, type Project } from "../src/model";
import {
  checkpoint,
  portable,
  prepare,
  privacy,
  reviewFile,
  profiles,
} from "../src/transfer";
import { finish, suggestions, preview, stage } from "../src/proposals";
import { choice, setCategory, approve } from "../src/policy";
import { report, operations } from "../src/audits";
import { createSession, encode, unlock } from "../desktop/vault";
import { snapshot, Records, valid } from "../desktop/records";
import library from "../docs/security-library.json";
const lib = library.payload;
const pass = "fictional test export";
const guild = "123456789012345678",
  member = "234567890123456789",
  role = "345678901234567890";
function sample() {
  const p = generate("Secret Club", [], "Verified", false, true);
  for (const s of [p.base, p.draft]) {
    s.id = guild;
    s.roles[0].id = guild;
    s.roles[1].purpose = ["Interest", "Benefits"];
    s.roles[1].sources = ["Bot"];
    s.roles[1].id = role;
    s.members = [{ roles: [role], ref: member, bot: false }];
    s.threads = [
      {
        name: "private-thread",
        parent: s.rooms[0].id,
        private: true,
        locked: false,
      },
    ];
    s.security = ["raw diagnostic " + member];
    for (const c of s.rooms)
      for (const row of c.permission_overwrites) {
        if (row.id === "everyone") row.id = guild;
        if (row.id === "Member") row.id = role;
      }
    s.rooms[0].permission_overwrites.push({
      id: member,
      type: 1,
      allow: "0",
      deny: "1024",
    });
  }
  p.comments = "private-comment";
  p.notes = "private-note";
  p.messages = ["private-message"];
  p.presets = [
    {
      id: "template",
      name: "private-template",
      rules: p.draft.rooms[0].permission_overwrites,
    },
  ];
  approve(p, p.draft, p.draft.rooms[0], "private-policy", "template");
  p.reports = [report(p, p.draft, lib, "private-audit")];
  p.decisions = [
    { summary: "private-approval", date: "Test", target: guild, version: 1 },
  ];
  checkpoint(p, p.base);
  return p;
}
async function roundtrip(p: Project) {
  const raw = encode(await createSession(pass, false), p);
  assert.ok(!raw.includes("Secret Club"));
  return (await unlock(raw, pass, false)).data;
}
test("Phase 4 · anonymous encrypted plan and reply, accept only the attachment rule", async () => {
  const owner = sample(),
    live = structuredClone(owner.base);
  const { packet, sent } = prepare(owner, privacy(profiles[2]), lib);
  owner.sent = [sent];
  const reviewer = await roundtrip(reviewFile(packet, "plan"));
  const clean = (p: Project) => {
    assert.doesNotMatch(
      JSON.stringify(p),
      /Secret Club|Moderator|private-|old-reports|123456789012345678|234567890123456789|345678901234567890|raw diagnostic|self-selection/i,
    );
    assert.deepEqual(p.draft.roles[1].purpose, ["Interest", "Benefits"]);
    assert.ok(p.review!.findings.length);
    assert.equal(p.policies![0].template, p.presets![0].id);
    assert.ok(
      !p.sent &&
        !p.reports &&
        !p.backups &&
        !p.decisions &&
        !p.draft.members &&
        !p.draft.threads,
    );
    assert.deepEqual(
      p.presets![0].rules.filter((x) => x.type),
      [],
    );
  };
  clean(reviewer);
  const s = reviewer.draft,
    community = s.rooms.find(
      (c) => c.type === 4 && c.id === s.rooms.at(-1)!.parent_id,
    )!,
    old = s.rooms.at(-1)!;
  const next = structuredClone(community);
  changeRule(next, s.roles[1].id, 32768n, "Deny");
  setCategory(s, community, next.permission_overwrites);
  sync(s, old, community);
  reviewer.comments = "I would limit uploads.";
  reviewer.reports = owner.reports;
  reviewer.decisions = owner.decisions;
  reviewer.notes = owner.notes;
  reviewer.backups = owner.backups;
  reviewer.sent = owner.sent;
  const reply = await roundtrip(reviewFile(reviewer, "return"));
  clean(reply);
  const reopened = await roundtrip(owner);
  const rows = suggestions(reopened, reply);
  const rule = rows.findIndex((r) => r.label.includes("Attach files")),
    move = rows.findIndex((r) => r.label.includes("old-reports"));
  assert.ok(rule >= 0 && move >= 0);
  assert.match(
    preview(reopened, stage(reopened, rows, [move], true)).join(),
    /History risk/,
  );
  const accepted = finish(reopened, reply, [rule]);
  const cat = accepted.draft.rooms.find((x) => x.name === "Community")!;
  assert.equal(choice(cat.permission_overwrites, role, 15), "Deny");
  assert.deepEqual(accepted.draft.rooms.at(-1), owner.draft.rooms.at(-1));
  assert.deepEqual(accepted.base, live);
  assert.equal(accepted.comments, owner.comments);
  assert.deepEqual(accepted.policies, owner.policies);
  assert.ok(operations(accepted, lib).some((x) => x.title === "Community"));
  assert.ok(accepted.history!.at(-1)!.event.includes("Rejected"));
  assert.deepEqual(reopened.draft, owner.draft);
  assert.throws(() => suggestions(sample(), reply), /does not match/);
});
test("profiles have independent field selection and no personal rules even with identifiers", () => {
  const p = sample();
  for (const profile of profiles) {
    const options = privacy(profile);
    const { packet } = prepare(p, options, lib);
    const trusted = profile === "Trusted Staff";
    assert.equal(packet.draft.name === "Secret Club", trusted);
    assert.equal(
      packet.draft.roles[1].name === "Member",
      profile !== "Anonymous Review",
    );
    assert.equal(
      packet.draft.rooms[0].name === "Welcome",
      profile !== "Anonymous Review",
    );
    assert.equal(packet.draft.rooms[1].name === "rules", trusted);
    assert.equal(packet.draft.coverage.includes("1 members"), trusted);
    assert.ok(!JSON.stringify(packet).includes(member));
  }
  const { packet } = prepare(
    p,
    {
      ...privacy(),
      identifiers: true,
      messages: true,
      server: true,
      counts: true,
    },
    lib,
  );
  assert.equal(packet.draft.id, guild);
  assert.equal(packet.draft.roles[1].id, role);
  assert.deepEqual(packet.messages, p.messages);
  assert.equal(packet.comments, "");
  assert.ok(!JSON.stringify(packet).includes(member));
  assert.deepEqual(
    JSON.parse(JSON.stringify(packet)),
    JSON.parse(JSON.stringify(reviewFile(packet, "plan"))),
  );
  assert.throws(() => portable(packet));
});
test("three-way comparison trusts the saved baseline, flags conflict, supports group decisions and preserves unrelated settings", () => {
  const p = sample(),
    { packet, sent } = prepare(p, privacy(), lib);
  p.sent = [sent];
  const reply = reviewFile(packet, "return");
  reply.base.roles[1].purpose = ["tampered"];
  reply.draft.roles[1].purpose = ["Reviewer"];
  reply.draft.roles[1].permissions = String(
    BigInt(reply.draft.roles[1].permissions) | 8n,
  );
  p.draft.roles[1].purpose = ["Owner"];
  p.draft.roles[1].permissions = String(
    BigInt(p.draft.roles[1].permissions) | 4n,
  );
  const rows = suggestions(p, reply);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].conflict, true);
  assert.match(rows[0].before, /Benefits/);
  assert.throws(() => finish(p, reply, [0, 1]), /conflict/);
  assert.deepEqual(finish(p, reply, []).draft, p.draft);
  const result = finish(p, reply, [0, 1], true);
  assert.deepEqual(result.draft.roles[1].purpose, ["Reviewer"]);
  assert.equal(BigInt(result.draft.roles[1].permissions) & 12n, 12n);
  assert.match(operations(result, lib)[0].risk.join(), /Member/);
  assert.throws(() => finish({ ...p, mode: "Check Only" }, reply, [0], true));
});
test("portable archives preserve history, strip authority, and separate backup and member choices", async () => {
  const p = sample();
  p.history = [{ date: "Today", event: "Fictional checkpoint" }];
  const x = await roundtrip(portable(p));
  assert.deepEqual(x.history, p.history);
  assert.deepEqual(x.reports, p.reports);
  assert.ok(!x.decisions && !x.backups && !x.draft.members && !x.base.members);
  const y = portable(p, true, true);
  assert.ok(y.draft.members && y.backups?.length);
  assert.ok(!y.backups![0].settings.members);
  assert.equal(y.draft.id, guild);
  assert.ok(!portable(p, false, true).draft.members);
  assert.throws(() =>
    project.parse({
      ...p,
      backups: [{ date: "x", settings: { ...p.base, id: "other" } }],
    }),
  );
});
test("full backups and separate local records preserve assignment IDs and deadlines across import, deletion and expiration", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "phase4-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const records = new Records(dir, writeFileSync),
    key = Buffer.alloc(32, 1),
    id = crypto.randomUUID();
  const bucket = records.open(id, key, guild);
  const created = Date.now() - 86400000;
  const row = snapshot(guild, [{ member, roles: [role] }], 30, created);
  assert.equal(row.expires - created, 30 * 86400000);
  bucket.save(row);
  const rawLocal = readFileSync(join(dir, readdirSync(dir)[0]), "utf8");
  assert.ok(!rawLocal.includes(member));
  assert.throws(() => records.open(id, Buffer.alloc(32, 2), guild).read());
  assert.deepEqual(bucket.read(), [row]);
  assert.throws(() => valid([row], "other"));
  const p = portable(sample(), false, true);
  const archive = encode(await createSession(pass, false), p, bucket.read());
  assert.ok(!archive.includes(member));
  await assert.rejects(unlock(archive, "wrong portable password", false));
  bucket.clear();
  assert.equal(bucket.read().length, 0);
  const restored = await unlock(archive, pass, false);
  assert.deepEqual(restored.records, [row]);
  assert.ok(restored.data.backups?.length && !restored.data.draft.members);
  assert.deepEqual(valid(restored.records, guild, row.expires), []);
  bucket.save(restored.records![0]);
  bucket.shorten(2);
  assert.equal(bucket.read()[0].expires, created + 2 * 86400000);
  bucket.shorten(300);
  assert.equal(bucket.read()[0].expires, created + 2 * 86400000);
  records.prune(created + 2 * 86400000);
  assert.equal(readdirSync(dir).length, 0);
  assert.equal(
    (await unlock(archive, pass, false)).records![0].expires,
    row.expires,
  );
  assert.equal(
    (await unlock(encode(await createSession(pass, false), p), pass, false))
      .records,
    undefined,
  );
});

test("a policy suggestion stays pending and linked until the owner confirms it", () => {
  const p = sample(),
    { packet, sent } = prepare(p, privacy("Anonymous Review"), lib);
  p.sent = [sent];
  const r = reviewFile(packet, "return");
  r.policies![0].name = "Welcome team";
  const rows = suggestions(p, r);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].conflict, false);
  const next = finish(p, r, [0]);
  assert.equal(next.proposedPolicies![0].name, "Welcome team");
  assert.equal(next.proposedPolicies![0].template, "template");
  assert.deepEqual(next.policies, p.policies);
  assert.deepEqual(next.draft, p.draft);
});

test("An offline draft uses a separate copy of the baseline and leaves authority and shared work behind", () => {
  const p = sample();
  p.mode = "Check Only";
  p.draft.name = "Changed after scan";
  const copy = offlineDraft(p);
  assert.equal(copy.mode, "Review");
  assert.equal(copy.draft.name, p.base.name);
  assert.equal(copy.notes, p.notes);
  assert.deepEqual(copy.messages, []);
  assert.equal(copy.decisions, undefined);
  assert.equal(copy.sent, undefined);
  assert.equal(copy.policies, undefined);
  assert.equal(copy.backups?.[0].settings.members, undefined);
  copy.draft.roles[0].name = "other";
  assert.notEqual(copy.base.roles[0].name, "other");
  assert.notEqual(p.base.roles[0].name, "other");
  assert.throws(() => offlineDraft(copy));
  assert.throws(() =>
    offlineDraft({ ...p, review: prepare(p, privacy(), lib).packet.review }),
  );
});
