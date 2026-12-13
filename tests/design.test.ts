import test from "node:test";
import assert from "node:assert/strict";
import {
  access,
  audit,
  follows,
  history,
  onboardingStatus,
  project,
  rules,
  send,
  view,
  type Server,
} from "../src/model";
import {
  activities,
  consolidate,
  enabled,
  initial,
  outline,
  recommendation,
  selectActivity,
  templates,
  type Activity,
  type Design,
} from "../src/design";
import { buildDraft, generate, order } from "../src/templates";
import {
  addEntrance,
  addTemplateRoom,
  bindRole,
  binding,
  configure,
  pendingDesign,
  posting,
  tasks,
} from "../src/layout";
import { portable, prepare, privacy } from "../src/transfer";
import library from "../docs/security-library.json";
import { mask } from "../src/catalog";
const combo = (): Design => ({
  ...initial("Gaming Community"),
  templates: ["Gaming Community", "Streamer / Content Creator"],
});
const combined = (patch: Partial<Design> = {}) =>
  buildDraft("Arcade", { ...combo(), announcements: "Share", ...patch });
function room(s: Server, name: string) {
  const found = s.rooms.find((r) => r.name === name && r.type !== 4);
  assert.ok(found, name);
  return found;
}
function allowed(s: Server, name: string, ...roles: string[]) {
  return access(s, room(s, name), roles);
}
test("Gaming and streaming ask before sharing and consolidate only matching proposals", () => {
  const d = combo(),
    plan = outline(d);
  assert.ok(plan.unresolved);
  assert.throws(() => buildDraft("Arcade", d), /Choose separate/);
  const rulesRoom = plan.spaces.filter((x) => x.name === "rules");
  assert.equal(rulesRoom.length, 1);
  assert.deepEqual(rulesRoom[0].sources, d.templates);
  for (const announcements of ["Share", "Separate"] as const) {
    const p = combined({ announcements }),
      s = p.draft;
    assert.equal(s.rooms.filter((x) => x.name === "rules").length, 1);
    assert.equal(
      s.rooms.filter((x) => x.type === 4 && x.name === "News").length,
      1,
    );
    assert.equal(s.roles.filter((x) => x.name === "Member").length, 1);
    assert.equal(s.roles.filter((x) => x.name === "Moderator").length, 1);
    const feeds = s.rooms.filter((c) =>
      ["announcements", "stream-alerts", "event-announcements"].includes(
        c.name,
      ),
    );
    assert.deepEqual(
      feeds.map((c) => c.name).sort(),
      announcements === "Share"
        ? ["announcements"]
        : ["event-announcements", "stream-alerts"],
    );
    for (const c of feeds) {
      assert.equal(allowed(s, c.name, "Member") & posting, 0n);
      assert.ok(allowed(s, c.name, "Member") & history);
    }
    assert.notEqual(
      room(s, "subscriber-chat").parent_id,
      room(s, "guild-leadership").parent_id,
    );
    for (const [name, role, other] of [
      ["subscriber-chat", "Subscriber", "GuildLead"],
      ["guild-leadership", "GuildLead", "Subscriber"],
    ]) {
      assert.equal(allowed(s, name, "Member", other), 0n);
      assert.ok(allowed(s, name, role) & send);
      assert.equal(allowed(s, name), 0n);
    }
    assert.deepEqual(p.base, p.draft);
    assert.equal(d.announcements, "Ask");
  }
});
test("Consolidation compares meaning, audience, mode and dependencies independently of display labels", () => {
  const a = outline(combo()).spaces[0];
  const items = consolidate([
    a,
    { ...a, name: "same-meaning", sources: ["another"] },
    { ...a, purpose: "support" },
    { ...a, audience: "Subscriber" },
    { ...a, mode: "voice" },
    { ...a, dependencies: ["payment"] },
  ]);
  assert.equal(items.length, 5);
  assert.equal(items[0].sources.length, 3);
  assert.equal(a.sources.length, 2);
});
test("All template pairs share one foundation and every ordinary room exactly follows its category", () => {
  for (const first of Object.keys(templates))
    for (const second of Object.keys(templates)) {
      const d = {
        ...initial(first),
        templates: [first, second],
        announcements: "Separate" as const,
      };
      const s = project.parse(buildDraft("Pair", d)).draft;
      for (const group of [
        s.rooms.filter((x) => x.type === 4),
        s.rooms.filter((x) => x.type !== 4),
        s.roles,
      ])
        assert.equal(
          new Set(group.map((x) => x.name)).size,
          group.length,
          first + " + " + second,
        );
      for (const c of s.rooms.filter((x) => x.type !== 4))
        assert.equal(rules(c), rules(follows(s, c)!));
      assert.ok(
        s.roles.every(
          (r) => !(BigInt(r.permissions) & mask(3, 5, 17, 28, 29, 50)),
        ),
      );
    }
});
test("Owner choices change features, role order, voice, services and moderation", () => {
  let d = initial("Custom Server");
  assert.equal(enabled(d).length, 0);
  for (const key of Object.keys(activities) as Activity[])
    d = selectActivity(d, key, true);
  d = {
    ...d,
    privateEvents: true,
    alerts: true,
    moderation: "Strict",
    membership: "Hybrid",
    announcements: "Share",
  };
  const plan = outline(d),
    p = buildDraft("River", d),
    s = p.draft;
  assert.equal(plan.separate, true);
  assert.equal(p.profile, "Strict");
  assert.deepEqual(
    s.roles.slice(1).map((r) => r.id),
    order,
  );
  assert.ok(plan.advice.some((x) => x.includes("resident verification bot")));
  assert.ok(plan.advice.some((x) => x.includes("#safety-alerts")));
  assert.equal(allowed(s, "safety-alerts", "Member"), 0n);
  assert.ok(allowed(s, "safety-alerts", "Moderator") & view);
  assert.ok(allowed(s, "lobby") & send);
  assert.equal(allowed(s, "verify") & (view | send), view);
  assert.equal(allowed(s, "choose-interests"), 0n);
  assert.equal(allowed(s, "choose-interests", "Member") & (view | send), view);
  assert.equal(allowed(s, "interest-chat", "Member"), 0n);
  assert.ok(allowed(s, "interest-chat", "Member", "Interest") & send);
  assert.equal(room(s, "Voice lounge").type, 2);
  assert.equal(
    allowed(s, "Voice lounge", "Member") & mask(20, 21),
    mask(20, 21),
  );
  assert.equal(allowed(s, "Voice lounge"), 0n);
  assert.equal(allowed(s, "event-announcements", "Member"), 0n);
  assert.ok(allowed(s, "event-announcements", "Events") & history);
  assert.ok(allowed(s, "stream-alerts", "Member") & view);
  assert.equal(allowed(s, "schedule", "Member"), 0n);
  assert.match(p.messages.join(" "), /River.*#help/);
  const fewer = buildDraft("Club", {
    ...selectActivity(d, "perks", false),
    staff: false,
    membership: "Open",
  }).draft;
  assert.ok(
    fewer.roles.every(
      (r) => !["Subscriber", "Moderator", "Member"].includes(r.id),
    ),
  );
  assert.equal(allowed(fewer, "safety-alerts"), 0n);
  assert.ok(allowed(fewer, "general") & send);
});
test("Membership recommendation and owner choice remain distinct", () => {
  const d = initial();
  assert.equal(recommendation(d), "Verified");
  d.verification = false;
  assert.equal(recommendation(d), "Private");
  d.publicChat = "Everyone";
  assert.equal(recommendation(d), "Open");
  d.publicChat = "Lobby only";
  assert.equal(recommendation(d), "Hybrid");
  const p = buildDraft("Quiet", { ...d, membership: "Private" });
  assert.equal(allowed(p.draft, "general"), 0n);
  assert.deepEqual(p.draft.roles.find((x) => x.id === "Member")?.sources, [
    "Staff",
  ]);
  assert.equal(
    p.draft.rooms.some((x) => x.name === "lobby"),
    false,
  );
});
test("Standard counts require visible, complete default rooms and advanced remains subject to question review", () => {
  const s = combined({ onboarding: true, membership: "Private" }).draft;
  assert.equal(s.rooms.filter((x) => x.policy === "entry").length, 1);
  assert.ok(onboardingStatus(s).ready);
  assert.equal(s.defaults.length, 7);
  assert.equal(
    s.defaults.filter(
      (id) =>
        access(
          s,
          s.rooms.find((x) => x.id === id)!,
          [],
        ) & send,
    ).length,
    5,
  );
  assert.equal(allowed(s, "general"), 0n);
  room(s, "rules").incomplete = true;
  assert.ok(!onboardingStatus(s).ready);
  delete room(s, "rules").incomplete;
  s.advanced = true;
  assert.match(onboardingStatus(s).message, /questions/);
  assert.equal(onboardingStatus(s).ready, false);
  s.advanced = false;
  s.defaults[0] = room(s, "general").id;
  assert.ok(audit(s).some((x) => x.includes("Review standard")));
  assert.equal(allowed(s, "general"), 0n);
});
test("Redesign leaves live IDs and collisions intact, requires role choices and respects Check Only", () => {
  const p = generate(
    "Existing",
    ["General Community"],
    "Verified",
    false,
    true,
  );
  const live = structuredClone(p.base);
  configure(p, { strategy: "Complete Redesign", design: combo() });
  assert.equal(tasks(p).length, 0);
  assert.match(pendingDesign(p).join(" "), /share a room/);
  configure(p, { design: { ...combo(), announcements: "Separate" } });
  assert.ok(!tasks(p).some((t) => t.create?.name === "guild-leadership"));
  assert.throws(() => bindRole(p, "GuildLead", p.draft.id));
  bindRole(p, "GuildLead", "create");
  const id = binding(p, "GuildLead")!;
  assert.throws(() => bindRole(p, "Subscriber", id));
  bindRole(p, "Subscriber", "create");
  bindRole(p, "Member", "Member");
  const t = tasks(p).find((t) => t.create?.name === "guild-leadership")!;
  assert.ok(t);
  assert.deepEqual(p.draft.rooms, live.rooms);
  addTemplateRoom(p, t.create!);
  assert.ok(allowed(p.draft, "guild-leadership", id) & view);
  assert.equal(
    allowed(p.draft, "guild-leadership", binding(p, "Subscriber")!),
    0n,
  );
  assert.deepEqual(p.base, live);
  assert.deepEqual(p.draft.rooms.slice(0, live.rooms.length), live.rooms);
  assert.equal(
    p.draft.rooms.filter((c) => c.name === "announcements").length,
    1,
  );
  p.mode = "Check Only";
  assert.throws(() => bindRole(p, "Events", "create"));
  assert.throws(() => addTemplateRoom(p, t.create!));
});
test("Entrance is additive and unknown or existing onboarding is never replaced", () => {
  const p = generate(
    "Existing",
    ["General Community"],
    "Verified",
    false,
    true,
  );
  const before = structuredClone(p.draft);
  configure(p, {
    strategy: "Complete Redesign",
    design: { ...initial(), onboarding: true },
  });
  p.draft.security.push("Onboarding status unknown. Check in Discord.");
  assert.throws(() => addEntrance(p));
  p.draft.security = [];
  addEntrance(p);
  assert.deepEqual(p.draft.rooms.slice(0, before.rooms.length), before.rooms);
  assert.equal(
    p.draft.defaults.some((id) => before.rooms.some((c) => c.id === id)),
    false,
  );
  assert.equal(onboardingStatus(p.draft).ready, true);
  assert.throws(() => addEntrance(p));
  assert.deepEqual(p.base, before);
});
test("Portable exports retain decisions while anonymous review omits questionnaire and bindings", () => {
  const p = combined();
  configure(p, {
    strategy: "Complete Redesign",
    design: combo(),
    bindings: { Member: "Member" },
  });
  assert.deepEqual(portable(p).setup, p.setup);
  assert.deepEqual(portable(p).layout, p.layout);
  const shared = prepare(
    p,
    privacy("Anonymous Review"),
    library.payload,
  ).packet;
  assert.ok(!shared.setup && !shared.layout);
  assert.ok(!JSON.stringify(shared).includes("Gaming Community"));
});

test("Suggested redesign never binds a role by its name or a managed or administrative role", () => {
  const p = generate("Existing", [], "Verified", false, true);
  for (const s of [p.base, p.draft]) {
    for (const c of s.rooms) if (c.type !== 4) c.parent_id = null;
    s.rooms.push({
      ...s.rooms[1],
      id: "loose1",
      parent_id: null,
      name: "unplaced",
    });
  }
  assert.equal(binding(p, "Member"), undefined);
  configure(p, {
    strategy: "Complete Redesign",
    design: initial(),
    bindings: { Owner: "Member" },
  });
  assert.equal(binding(p, "Owner"), undefined);
  const r = p.draft.roles[1];
  r.managed = true;
  assert.throws(() => bindRole(p, "Member", r.id));
  r.managed = false;
  r.permissions = "8";
  assert.throws(() => bindRole(p, "Member", r.id));
});

test("Same names with different policies stay distinct and repeated additions reuse the compatible category", () => {
  const p = generate("Club", [], "Verified", false, true);
  configure(p, {
    strategy: "Complete Redesign",
    design: initial("Gaming Community"),
  });
  bindRole(p, "Member", "Member");
  const original = structuredClone(p.draft.rooms);
  for (const name of ["game-chat", "looking-for-group"]) {
    const item = tasks(p).find((t) => t.create?.name === name)!.create!;
    addTemplateRoom(p, item);
  }
  const s = p.draft;
  assert.deepEqual(s.rooms.slice(0, original.length), original);
  assert.equal(follows(s, room(s, "game-chat"))?.name, "Community (planned)");
  assert.equal(
    room(s, "game-chat").parent_id,
    room(s, "looking-for-group").parent_id,
  );
  assert.notEqual(room(s, "game-chat").parent_id, room(s, "general").parent_id);
});

test("Phase 11.1 · a failed check and each help choice leave private areas closed", () => {
  for (const membership of ["Open", "Verified", "Private", "Hybrid"]) {
    const p = generate("Practice", ["General Community"], membership, false);
    const before = structuredClone(p.draft);
    assert.equal(p.fallback, "Manual staff approval");
    for (const fallback of [
      "Manual staff approval",
      "Ticket service",
      "External contact",
      "Wait for recovery",
    ]) {
      p.fallback = fallback;
      const saved = project.parse(JSON.parse(JSON.stringify(p)));
      const s = saved.draft;
      assert.equal(saved.fallback, fallback);
      assert.deepEqual(s.rooms, before.rooms);
      const rights = (name: string, roles: string[] = []) =>
        access(s, room(s, name), roles) & (view | history | send);
      assert.equal(rights("rules"), view | history);
      assert.equal(rights("staff-chat", ["Member"]), 0n);
      assert.equal(
        rights("general"),
        membership === "Open" ? view | history | send : 0n,
      );
      assert.equal(rights("general", ["Member"]), view | history | send);
      if (membership === "Hybrid")
        assert.equal(rights("lobby"), view | history | send);
      if (membership === "Private")
        assert.equal(rights("how-to-join"), view | history);
      if (membership === "Verified" || membership === "Hybrid")
        assert.equal(rights("verify"), view | history);
    }
  }
});
