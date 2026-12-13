import { baseline } from "../src/scanSummary";
import test from "node:test";
import assert from "node:assert/strict";
import { inventory, parseRule } from "../desktop/inventory";
import { protectedPlan, writeFix, reverseFix } from "../desktop/protections";
import { preferences, protection } from "../src/protection-schema";
import {
  candidates,
  fixes,
  suggestion,
  tryExample,
  readers,
  proposal,
} from "../src/protection";
import { controls } from "../src/walkthroughs";
import { server, changeRule, view, project } from "../src/model";
import { generate } from "../src/templates";
import { prepare, privacy, reviewFile } from "../src/transfer";
import { signature, simulate, compile, commitResult } from "../desktop/plan";
import { options } from "../src/migration";
import { operations } from "../src/audits";
import { review, execute, status } from "../desktop/runner";
import { reverse } from "../desktop/rescue";
import { setCategory } from "../src/policy";
import libFile from "../docs/security-library.json";

const lib = libFile.payload;
const id = (n: number) => String(340000000000000000n + BigInt(n));
const guild = id(0),
  staff = id(1),
  regular = id(2),
  cat = id(3),
  alerts = id(4),
  mention = id(5);
const rule = {
  id: mention,
  guild_id: guild,
  name: "Custom reminders",
  enabled: false,
  trigger_type: 5,
  event_type: 1,
  trigger_metadata: {
    mention_total_limit: 9,
    mention_raid_protection_enabled: false,
  },
  actions: [
    { type: 1, metadata: { custom_message: "Kindly split your announcement" } },
  ],
  exempt_roles: [staff],
  exempt_channels: [alerts],
};
const hold = [
  { id: guild, type: 0, allow: "0", deny: "1024" },
  { id: staff, type: 0, allow: "1024", deny: "0" },
];
function fixture() {
  const s = server.parse({
    id: guild,
    name: "Lantern club",
    roles: [
      {
        id: guild,
        name: "@everyone",
        permissions: String(68608n | (1n << 47n)),
        position: 0,
        managed: false,
      },
      {
        id: staff,
        name: "Mods",
        permissions: "8192",
        position: 2,
        managed: false,
      },
      {
        id: regular,
        name: "Member",
        permissions: "0",
        position: 1,
        managed: false,
      },
    ],
    rooms: [
      {
        id: cat,
        name: "Staff",
        type: 4,
        parent_id: null,
        permission_overwrites: hold,
      },
      {
        id: alerts,
        name: "safety-alerts",
        type: 0,
        parent_id: cat,
        permission_overwrites: hold,
      },
    ],
    threads: [],
    members: [
      { ref: "owner", roles: [], owner: true, bot: false },
      { ref: "regular", roles: [regular], bot: false },
      { ref: "staff", roles: [staff], bot: false },
    ],
    onboarding: false,
    native: protection.parse({
      verification: 1,
      media: 0,
      mfa: true,
      community: true,
      features: ["COMMUNITY", "RAID_ALERTS_DISABLED", "SOMETHING_ELSE"],
      raidAlerts: null,
      raidDisabled: true,
      onboardingKnown: true,
      answerRoles: [],
      answerRooms: [],
      rules: [parseRule(rule, guild)],
    }),
  });
  const p = project.parse({
    ...generate("Practice", [], "Verified", false),
    mode: "Review",
    base: s,
    draft: s,
    profile: "Balanced",
    defense: preferences.parse({ selected: [mention], staff: [staff] }),
  });
  return { s, p, prefs: p.defense!, r: s.native!.rules![0] };
}
const log = { verify() {}, save() {} };
test("Balanced previews and updates the same custom rule, verifies private alerts and undoes without deleting", async () => {
  const { s, p, r } = fixture(),
    start = signature(s);
  const run = protectedPlan(p, s, lib);
  const preview = review(run);
  assert.match(
    preview.lines.join(" "),
    /over 9 unique mentions.*over 5 unique mentions/,
  );
  assert.match(preview.lines.join(" "), /Member 3/);
  assert.doesNotMatch(preview.lines.join(" "), /Member 2/);
  assert.equal(preview.timeout, false);
  assert.equal(run.steps.length, 1);
  assert.equal(signature(s), start);
  const requests: string[] = [];
  await execute(
    run,
    {
      read: async () => structuredClone(s),
      active: () => true,
      write: async (op) =>
        writeFix(
          async (path, method, body: any) => {
            requests.push(method + " " + path);
            assert.equal(
              body.actions[0].metadata.custom_message,
              rule.actions[0].metadata.custom_message,
            );
            assert.deepEqual(
              body.actions.map((a: any) => a.type),
              [1, 2],
            );
            assert.equal(body.actions[1].metadata.channel_id, alerts);
            assert.deepEqual(Object.keys(body).sort(), [
              "actions",
              "enabled",
              "trigger_metadata",
            ]);
            Object.assign(r, body);
          },
          "/guilds/" + guild,
          op.fix!,
          "audit",
        ),
    },
    log,
    lib,
  );
  assert.equal(run.state, "Complete");
  assert.deepEqual(requests, [
    "PATCH /guilds/" + guild + "/auto-moderation/rules/" + mention,
  ]);
  assert.deepEqual(r.exempt_roles, [staff]);
  assert.deepEqual(r.exempt_channels, [alerts]);
  assert.ok(r.enabled);
  const updated = commitResult(p, run);
  assert.deepEqual(updated.defense!.selected, []);
  assert.deepEqual(updated.base.native, s.native);
  assert.throws(() => protectedPlan(updated, s, lib), /No changes needed/);
  const undo = reverse(run, s, [], lib);
  assert.equal(undo.steps.length, 1);
  simulate(s, undo.steps[0]);
  assert.equal(signature(s), start);
});
test("Ordinary, public, personal, incomplete and unknown readers fail closed, even if marked trusted", () => {
  for (const reason of [
    "ordinary",
    "public",
    "personal",
    "incomplete",
    "standard",
    "timedOut",
  ]) {
    const { s, p, prefs } = fixture();
    const c = s.rooms[1];
    if (reason === "ordinary" || reason === "timedOut") {
      changeRule(c, regular, view, "Allow");
      prefs.staff.push(regular);
      s.members![1].timedOut = reason === "timedOut";
    } else if (reason === "public") changeRule(c, guild, view, "Allow");
    else if (reason === "personal")
      c.permission_overwrites.push({
        id: "regular",
        type: 1,
        allow: "1024",
        deny: "0",
      });
    else if (reason === "standard") delete s.members;
    else c.incomplete = true;
    assert.ok(!readers(s, alerts, prefs.staff).safe);
    assert.throws(() => protectedPlan(p, s, lib));
  }
});
test("Profiles are editable, add no timeout and keep false positive practice offline", () => {
  const { s, r, p, prefs } = fixture();
  for (const profile of ["Relaxed", "Balanced", "Strict"]) {
    const t = suggestion(s, r, profile);
    assert.equal(t.seconds, 0);
    assert.equal(t.block, profile !== "Relaxed");
    assert.equal(t.alert, true);
    assert.equal(
      suggestion(
        s,
        candidates(s).find((r) => r.trigger_type === 1)!,
        profile,
      ).block,
      profile === "Strict",
    );
  }
  const t = suggestion(s, r, "Balanced");
  assert.equal(tryExample(t, 5, "Thanks @one @one @one"), false);
  assert.equal(tryExample(t, 5, "Event helpers @a @b @c @d @e @f"), true);
  t.limit = 6;
  assert.equal(tryExample(t, 5, "Event helpers @a @b @c @d @e @f"), false);
  t.words = ["blue lantern"];
  assert.equal(tryExample(t, 1, "Our blue lantern club"), true);
  t.seconds = 90;
  prefs.tuning.push(t);
  assert.ok(review(protectedPlan(p, s, lib)).timeout);
  assert.throws(
    () =>
      proposal(
        s,
        prefs,
        candidates(s).find((r) => r.trigger_type === 3)!,
        t,
      ),
    /Only keyword or mention/,
  );
});
test("Check Only, stale scans and changes before or after a request cannot become verified fixes", async () => {
  const { s, p, r } = fixture();
  p.mode = "Check Only";
  assert.throws(() => protectedPlan(p, s, lib));
  p.mode = "Review";
  const run = protectedPlan(p, s, lib);
  let writes = 0;
  r.name = "Later";
  assert.throws(() => protectedPlan(p, s, lib), /changed/);
  const port = {
    active: () => true,
    read: async () => structuredClone(s),
    write: async () => {
      writes++;
      return null;
    },
  };
  await execute(run, port, log, lib);
  assert.equal(writes, 0);
  assert.match(run.state, /Paused/);
  r.name = rule.name;

  const mismatch = protectedPlan(p, s, lib);
  await execute(mismatch, port, log, lib);
  assert.equal(writes, 1);
  assert.equal(mismatch.steps[0].status, "Failed");
  assert.notEqual(mismatch.state, "Complete");
});
test("Native verification, media, invite and raid controls only send the reviewed fields", async () => {
  const { s, prefs } = fixture();
  prefs.selected = ["verification", "media", "pause", "raid"];
  prefs.destination = alerts;
  const planned = fixes(s, prefs, "Balanced");
  const patches: any[] = [];
  for (const f of planned)
    await writeFix(
      async (_, method, data) => {
        assert.equal(method, "PATCH");
        patches.push(data);
      },
      "/guilds/" + guild,
      f,
      "approved",
    );
  assert.deepEqual(patches, [
    {
      features: ["COMMUNITY", "INVITES_DISABLED", "SOMETHING_ELSE"],
      safety_alerts_channel_id: alerts,
    },
    { verification_level: 2 },
    { explicit_content_filter: 2 },
  ]);
  assert.equal(controls(s).length, 11);
  prefs.selected = ["onboarding"];
  assert.throws(() => fixes(s, prefs, "Balanced"), /onboarding/);
  for (let i = 0; i < 7; i++) {
    s.defaults.push(id(20 + i));
    s.rooms.push({ ...s.rooms[1], id: id(20 + i), permission_overwrites: [] });
  }
  const ob = fixes(s, prefs, "Balanced")[0];
  await writeFix(
    async (path, method, data) => {
      assert.equal(method, "PUT");
      assert.ok(path.endsWith("/onboarding"));
      assert.deepEqual(data, { enabled: true });
    },
    "/guilds/" + guild,
    ob,
    "approved",
  );
});
test("Only missing, supported rules may be created. Lost creation response requires reconciliation", async () => {
  const { s, p, prefs } = fixture();
  const spam = candidates(s).find((x) => x.trigger_type === 3)!;
  assert.equal(candidates(s).filter((x) => x.trigger_type === 5).length, 1);
  prefs.selected = [spam.id];
  const run = protectedPlan(p, s, lib);
  await execute(
    run,
    {
      active: () => true,
      read: async () => structuredClone(s),
      write: async (op) =>
        writeFix(
          async (path, method, body: any) => {
            assert.equal(method, "POST");
            assert.equal(body.trigger_type, 3);
            s.native!.rules!.push(
              parseRule({ ...body, guild_id: guild, id: id(8) }, guild),
            );
            return { id: id(8) };
          },
          "/guilds/" + guild,
          op.fix!,
          "approved",
        ),
    },
    log,
    lib,
  );
  assert.equal(run.state, "Complete");
  assert.equal(run.aliases[spam.id], id(8));
  const extra = fixture();
  extra.prefs.selected = [spam.id];
  const lost = protectedPlan(extra.p, extra.s, lib);
  await execute(
    lost,
    {
      active: () => true,
      read: async () => extra.s,
      write: async () => {
        throw Error("lost");
      },
    },
    log,
    lib,
  );
  assert.equal(status(lost, extra.s), false);
  assert.match(lost.state, /unverified/);
  delete extra.s.native!.rules;
  assert.equal(candidates(extra.s).length, 0);
  assert.throws(() => fixes(extra.s, extra.prefs, "Balanced"));
});
test("Inventory discards secrets and shared files exclude private filters, roles and alert settings", async () => {
  const { p, s } = fixture();
  const n = await inventory(
    async (path) =>
      path.endsWith("/invites")
        ? [
            {
              code: "private-link",
              max_age: 0,
              max_uses: 0,
              channel: { id: alerts },
            },
          ]
        : path.endsWith("webhooks")
          ? [
              {
                token: "secret-webhook",
                url: "private-url",
                guild_id: guild,
                channel_id: alerts,
              },
            ]
          : [rule],
    { id: guild, features: [] },
    {},
    true,
  );
  assert.doesNotMatch(
    JSON.stringify(n),
    /private-link|secret-webhook|private-url/,
  );
  assert.equal(n.invites?.lasting, 1);
  assert.deepEqual(n.hooks, [alerts]);
  const packet = prepare(p, privacy(), lib).packet;
  packet.base.native = n;
  packet.draft.native = n;
  packet.defense = p.defense;
  assert.doesNotMatch(
    JSON.stringify(reviewFile(packet, "plan")),
    /Custom reminders|defense|native|exempt_roles/,
  );
  const r = parseRule(
    {
      ...rule,
      trigger_metadata: { ...rule.trigger_metadata, newOption: true },
    },
    guild,
  );
  assert.ok(r.unsupported);
  assert.throws(() => proposal(s, p.defense!, r, suggestion(s, r, "Balanced")));
});
test("Preserve custom keyword lists, regex, explanations and allow lists", () => {
  const { s, prefs } = fixture();
  const r = parseRule(
    {
      ...rule,
      trigger_type: 1,
      trigger_metadata: {
        keyword_filter: ["blue lantern"],
        regex_patterns: ["club.*"],
        allow_list: ["blue club"],
      },
    },
    guild,
  );
  const t = suggestion(s, r, "Strict");
  const next = proposal(s, prefs, r, t);
  assert.deepEqual(next.trigger_metadata, r.trigger_metadata);
  assert.deepEqual(next.actions[0], r.actions[0]);
});
test("A later layout move may not open an alert archive, including previously collected history", () => {
  const { p, s } = fixture();
  for (const x of [p.base, p.draft, s]) {
    x.roles[0].permissions = "68608";
    x.native!.rules![0].actions.push({
      type: 2,
      metadata: { channel_id: alerts },
    });
  }
  const c = p.draft.rooms[0],
    target = structuredClone(c);
  changeRule(target, regular, view, "Allow");
  setCategory(p.draft, c, target.permission_overwrites);
  assert.throws(
    () =>
      compile(
        p,
        s,
        options.parse({ selected: operations(p, lib).map((row) => row.id) }),
        lib,
      ),
    /alert history/,
  );
});
test("Undo detects later staff edits and does not route alerts back to a now-public room", () => {
  const { s, p, r } = fixture();
  const run = protectedPlan(p, s, lib);
  const f = run.steps[0].fix!;
  simulate(s, run.steps[0]);
  s.native!.rules![0].name = "Staff revision";
  assert.equal(reverseFix(f, s, [staff]), undefined);
  const old = {
    ...r,
    actions: [{ type: 2, metadata: { channel_id: alerts } }],
  };
  s.native!.rules = [r];
  changeRule(s.rooms[1], guild, view, "Allow");
  assert.equal(
    reverseFix({ kind: "rule", before: old, after: r }, s, [staff]),
    undefined,
  );
});
test("A role with an opaque flag cannot be rewritten or granted even during an unrelated security change", () => {
  const { p, s } = fixture();
  p.draft.roles[0].permissions = "0";
  assert.throws(
    () => compile(p, s, options.parse({ selected: ["role:" + guild] }), lib),
    /unfamiliar/,
  );
  s.roles[0].permissions = String(1n << 54n);
  assert.throws(() => protectedPlan(p, s, lib), /known permissions/);
});

test("A manual recheck distinguishes unknown data and clears stale invite and rule choices", async () => {
  const { observe } = await import("../src/protection");
  const { p, prefs, s } = fixture();
  prefs.selected.push("pause");
  prefs.confirmed.push("mfa");
  s.native!.features!.push("INVITES_DISABLED");
  delete s.native!.rules;
  observe(p, s);
  assert.equal(p.defense?.selected.length, 0);
  assert.equal(p.defense?.confirmed.length, 0);
  assert.equal(
    controls(p.base).find((x) => x[0] === "moderation")![2],
    undefined,
  );
  assert.equal(fixes(p.base, prefs, p.profile).length, 0);
});
test("Onboarding never auto-enables an answer that could hand out staff or private access", () => {
  const { s, prefs } = fixture();
  prefs.selected = ["onboarding"];
  for (let i = 0; i < 7; i++) {
    s.defaults.push(id(21 + i));
    s.rooms.push({ ...s.rooms[1], id: id(21 + i), permission_overwrites: [] });
  }
  s.native!.answerRoles = [staff];
  assert.throws(() => fixes(s, prefs, "Balanced"), /private rooms/);
  s.native!.answerRoles = [];
  s.native!.answerRooms = [alerts];
  assert.throws(() => fixes(s, prefs, "Balanced"), /private rooms/);
});
test("Check Only keeps age flags, positions and service identities private and excludes the helper", async () => {
  const { s, p } = fixture();
  const scan = {
    botId: id(60),
    rooms: [{ id: alerts, nsfw: false, position: 3 }],
  };
  const n = await inventory(
    async (path) =>
      path.endsWith("/integrations")
        ? [
            { id: id(70), type: "discord", application: { id: id(60) } },
            {
              id: id(71),
              type: "twitch",
              enabled: true,
              role_id: regular,
              user: { username: "private-name" },
              account: { name: "private-account" },
            },
          ]
        : path.endsWith("/webhooks")
          ? [
              {
                id: id(72),
                type: 1,
                guild_id: guild,
                channel_id: alerts,
                token: "private-hook",
              },
            ]
          : [],
    { id: guild, features: [] },
    {},
    true,
    scan,
  );
  assert.deepEqual(n.inspection?.channels, [
    { id: alerts, age: false, position: 3 },
  ]);
  assert.equal(n.inspection?.integrations?.length, 1);
  assert.equal(n.inspection?.integrations?.[0].role, regular);
  assert.equal(n.inspection?.webhooks?.[0].channel, alerts);
  assert.doesNotMatch(JSON.stringify(n), /private-/);
  p.base.native = p.draft.native = n;
  assert.doesNotMatch(
    JSON.stringify(prepare(p, privacy(), lib).packet),
    /inspection|private-/,
  );
  s.native = n;
  assert.equal(baseline(s).categories[0].off, 1);
  const unavailable = await inventory(
    async () => {
      throw Error("unavailable");
    },
    { id: guild, features: [] },
    {},
    true,
    scan,
  );
  assert.equal(unavailable.inspection?.integrations, undefined);
  assert.equal(unavailable.inspection?.webhooks, undefined);
  const { observe } = await import("../src/protection");
  p.mode = "Check Only";
  const initial = structuredClone(p.base);
  observe(p, { ...s, native: unavailable, security: ["different"] });
  assert.deepEqual(p.base, initial);
  assert.deepEqual(p.base.native?.inspection, n.inspection);
});
test("Check Only separately models a visitor, gained history, posting and unrecognized rooms", () => {
  const { s } = fixture();
  s.rooms[0].permission_overwrites = [];
  s.rooms.push({
    ...s.rooms[1],
    type: 20,
    id: id(73),
    parent_id: null,
    name: "unrecognized",
  });
  const a = baseline(s);
  assert.deepEqual(a.unknown, ["@everyone"]);
  assert.equal(a.unsupported.length, 1);
  assert.equal(a.categories[0].missing, 1);
  assert.equal(a.sync.length, 1);
  assert.match(
    a.sync[0].detail,
    /1 more people could read history, 1 more could post.*visitor/,
  );
  assert.deepEqual(a.entry, []);
  delete s.members;
  assert.match(baseline(s).sync[0].detail, /unknown/);
  assert.equal(baseline(s).adminBots, undefined);
});
