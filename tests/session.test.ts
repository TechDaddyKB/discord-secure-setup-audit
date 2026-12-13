import { test } from "node:test";
import assert from "node:assert/strict";
import { Visit, client, Pending, type Request } from "../desktop/discord";
import { Visits, Timer, defaults } from "../desktop/session";
import { generate } from "../src/templates";
import { sync, follows } from "../src/model";
const guild = "111111111111111111",
  other = "222222222222222222";
function mock(invalidate?: () => void) {
  const state = {
    guilds: [{ id: guild, name: "River Club" }],
    owner: "owner",
    top: false,
    admin: true,
    extra: false,
    reacted: "",
    messages: [] as string[],
    deleted: [] as string[],
    reads: [] as string[],
    stillPresent: false,
    dmFails: false,
  };
  const api: Request = async (path, method = "GET", body: any) => {
    state.reads.push(path);
    if (method === "DELETE") {
      state.deleted.push(path);
      if (!state.stillPresent)
        state.guilds = state.guilds.filter((x) => !path.endsWith(x.id));
      return;
    }
    if (path.includes("/guilds?")) return state.guilds;
    if (path === "/applications/@me")
      return { id: "bot", team: { owner_user_id: "owner" } };
    if (path === "/users/@me") return { id: "bot", bot: true };
    if (path === "/guilds/" + guild)
      return {
        id: guild,
        name: "River Club",
        owner_id: state.owner,
        features: [],
        roles: [
          {
            id: guild,
            name: "@everyone",
            position: 0,
            permissions: "0",
            managed: false,
          },
          {
            id: "helper",
            name: "Helper",
            position: state.top ? 4 : 1,
            permissions: state.admin ? "8" : "0",
            managed: true,
            tags: { bot_id: "bot" },
          },
          {
            id: "mod",
            name: "Staff",
            position: 2,
            permissions: "0",
            managed: false,
          },
          {
            id: "resident",
            name: "Support",
            position: 3,
            permissions: "0",
            managed: true,
          },
        ],
      };
    if (path.endsWith("/members/bot"))
      return { roles: state.extra ? ["helper", "mod"] : ["helper"] };
    if (path === "/users/@me/channels") {
      assert.equal(body.recipient_id, state.owner);
      return { id: "dm" };
    }
    if (path === "/channels/dm/messages") {
      if (state.dmFails) throw Error("DM blocked");
      state.messages.push(body.content);
      return { id: String(state.messages.length) };
    }
    if (path.includes("/reactions/"))
      return [
        { id: state.reacted === path.split("/")[4] ? state.owner : "imposter" },
      ];
    if (path.endsWith("/channels") || path.endsWith("/auto-moderation/rules"))
      return [];
    throw Error("Unexpected route");
  };
  const notices: string[] = [];
  let marked = false,
    saves = 0;
  const visits = new Visits(
    (x) => notices.push(x),
    async () => {
      saves++;
    },
    (open) => {
      marked = open;
    },
    invalidate,
  );
  return {
    api,
    state,
    visits,
    notices,
    marked: () => marked,
    saves: () => saves,
  };
}
test("interrupted visit blocks a different target without inspecting it or silently removing any bot", async () => {
  const { api, state } = mock();
  await new Visit(api, guild).begin();
  const before = state.reads.length;
  await assert.rejects(
    new Visit(api, other).begin(),
    /River Club.*Remove it there first/,
  );
  assert.equal(state.reads.length, before + 1);
  state.guilds.push({ id: other, name: "Second" });
  await assert.rejects(new Visit(api, guild).begin(), /Second/);
  assert.deepEqual(state.deleted, []);
  state.guilds.pop();
  await new Visit(api, guild).begin();
});
test("placement is rechecked and managed roles remain protected", async () => {
  const { api, state } = mock();
  const v = new Visit(api, guild);
  const { placement } = await v.begin();
  assert.deepEqual(placement.higher, ["Staff", "Support"]);
  state.top = true;
  assert.deepEqual((await v.check()).managed, ["Helper", "Support"]);
  assert.ok((await v.check()).recommended);
  await assert.rejects(v.scan(false), Pending);
  assert.ok(!state.reads.includes("/guilds/" + guild + "/channels"));
  state.reacted = "1";
  await v.scan(false);
  state.owner = "different";
  await assert.rejects(v.check(), /owner/);
});
test("reject missing Administrator, other service roles and blocked DMs", async () => {
  for (const key of ["admin", "extra", "dmFails"] as const) {
    const { api, state, visits } = mock();
    state[key] = key !== "admin";
    await assert.rejects(
      visits.start(new Visit(api, guild), 15, false),
      /Administrator|dedicated|DM blocked/,
    );
    assert.equal(visits.active, false);
    assert.equal(state.deleted.length, key === "extra" ? 0 : 1);
  }
});
test("session proof expires, does not transfer between visits and Check Only rejects review", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1 });
  const { api, state } = mock();
  const v = new Visit(api, guild);
  await v.begin();
  state.reacted = "1";
  t.mock.timers.tick(180001);
  await assert.rejects(v.scan(false), /expired/);
  const fresh = new Visit(api, guild);
  await fresh.begin();
  await assert.rejects(fresh.scan(false), Pending);
  state.reacted = "2";
  await fresh.scan(false);
  await assert.rejects(
    fresh.authorize("Test", "digest", true),
    /cannot approve/,
  );
});
test("sensitive reviews require a new reaction for each plan and never grant a write", async () => {
  const { api, state, visits } = mock();
  const p = generate("Fictional", [], "Verified", false, true);
  const fixture: Request = async (path, method, body) => {
    if (path.endsWith("/channels") && path.startsWith("/guilds/"))
      return structuredClone(p.base.rooms);
    const result = await api(path, method, body);
    if (path === "/guilds/" + guild)
      result.roles = [...p.base.roles, result.roles[1]];
    return result;
  };
  const unrelated = structuredClone(p);
  for (const s of [p.base, p.draft]) {
    s.id = guild;
    s.roles[0].id = guild;
    s.roles[1].sources = ["Owner"];
    s.roles[2].sources = ["Staff"];
    for (const c of s.rooms)
      for (const rule of c.permission_overwrites)
        if (rule.id === "everyone") rule.id = guild;
  }
  await visits.start(new Visit(fixture, guild, false), 0, true);
  state.reacted = "1";
  await visits.scan(false);
  await assert.rejects(
    visits.review(unrelated, async () => true),
    /does not belong/,
  );
  const room = p.draft.rooms.at(-1)!;
  sync(p.draft, room, follows(p.draft, room)!);
  const approve = () => visits.review(p, async () => true);
  assert.deepEqual(await visits.review(p, async () => false), {
    approved: false,
  });
  assert.ok("label" in (await approve()));
  assert.match(state.messages[1], /History risk/);
  state.reacted = "2";
  p.draft.rooms[0].name = "Changed";
  assert.ok("label" in (await approve()));
  assert.ok("waiting" in (await approve()));
  state.reacted = "3";
  assert.deepEqual(await approve(), { approved: true });
  assert.ok("label" in (await approve()));
  await visits.end();
  await assert.rejects(approve(), /verified/);
});
test("offline planning flushes drafts, checks removal and leaves only the selected server", async () => {
  const { api, state, visits, saves, marked } = mock();
  await visits.start(new Visit(api, guild), 0, false);
  assert.ok(marked());
  state.reacted = "1";
  const scan = await visits.scan(false);
  assert.ok("result" in scan && scan.result.includes("verified"));
  assert.equal(saves(), 1);
  assert.ok(!marked() && !visits.active);
  assert.deepEqual(state.deleted, ["/users/@me/guilds/" + guild]);
});
test("failed departure retains the interrupted-visit marker and manual help", async () => {
  const { api, state, visits, marked } = mock();
  await visits.start(new Visit(api, guild), 15, true);
  state.stillPresent = true;
  assert.match(await visits.end(), /unconfirmed.*Members/);
  assert.ok(marked());
});
test("timer warns before leaving, can be extended and can be disabled", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1 });
  const events: number[] = [];
  const timer = new Timer(
    (n) => events.push(n),
    () => events.push(-1),
  );
  timer.reset(0);
  t.mock.timers.tick(600000);
  assert.deepEqual(events, []);
  timer.reset(1);
  t.mock.timers.tick(30000);
  assert.deepEqual(events, [30]);
  timer.reset(1);
  t.mock.timers.tick(60000);
  assert.deepEqual(events, [30, 0, 30, -1]);
  assert.equal(defaults(-1), 15);
  assert.equal(defaults(0), 0);
});
test("idle expiry saves and removes the bot even during connected planning", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1 });
  let invalidated = false;
  const { api, state, visits, notices, saves } = mock(() => {
    invalidated = true;
  });
  await visits.start(new Visit(api, guild), 1, true);
  state.reacted = "1";
  await visits.scan(false);
  t.mock.timers.tick(30000);
  assert.match(notices[0], /30 seconds/);
  t.mock.timers.tick(30000);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(saves(), 1);
  assert.equal(state.deleted.length, 1);
  assert.match(notices.at(-1)!, /verified/);
  assert.ok(invalidated);
});
test("Discord transport respects retry_after and omits JSON headers on an empty DELETE", async (t) => {
  let count = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      assert.equal(init.method, "DELETE");
      assert.equal(new Headers(init.headers).get("Content-Type"), null);
      return ++count === 1
        ? Response.json({ retry_after: 0.001 }, { status: 429 })
        : new Response(null, { status: 204 });
    },
  );
  await client("fictional".repeat(4))("/users/@me/guilds/" + guild, "DELETE");
  assert.equal(count, 2);
});

test("a server added mid-visit is identified and never removed by the tool", async () => {
  const { api, state, visits } = mock();
  await visits.start(new Visit(api, guild), 0, true);
  state.guilds.push({ id: other, name: "Other club" });
  await assert.rejects(visits.check(), /Other club.*Removal unconfirmed/);
  assert.deepEqual(state.deleted, ["/users/@me/guilds/" + guild]);
  assert.deepEqual(state.guilds, [{ id: other, name: "Other club" }]);
});
test("routine review needs an in-app decision but no second Discord message", async () => {
  const { api, state, visits } = mock();
  await visits.start(new Visit(api, guild, false), 0, true);
  state.reacted = "1";
  const result = await visits.scan(false);
  assert.ok("server" in result);
  const p = generate("River Club", [], "Private", false);
  p.mode = "Review";
  p.base = result.server;
  p.draft = structuredClone(result.server);
  p.draft.rooms.push({
    name: "New category",
    type: 4,
    id: "new",
    policy: "ordinary",
    permission_overwrites: [],
    parent_id: null,
  });
  assert.deepEqual(await visits.review(p, async () => false), {
    approved: false,
  });
  assert.deepEqual(await visits.review(p, async () => true), {
    approved: true,
  });
  assert.equal(state.messages.length, 1);
  await visits.end();
});

import signedRules from "../docs/security-library.json";
test("unresolved role grant requires acknowledgment and a fresh Discord reaction tied to that grant", async () => {
  const { api, state, visits } = mock();
  await visits.start(new Visit(api, guild, false), 0, true);
  state.reacted = "1";
  const result = await visits.scan(false);
  assert.ok("server" in result);
  const p = generate("River Club", [], "Private", false);
  p.mode = "Review";
  p.base = result.server;
  p.draft = structuredClone(result.server);
  const r = p.draft.roles.find((x) => x.id === "mod")!;
  r.permissions = "4";
  const request = { lib: signedRules.payload, id: "role:mod", ack: false };
  const confirm = () => visits.review(p, async () => true, request);
  await assert.rejects(confirm(), /acknowledge/);
  assert.equal(state.messages.length, 1);
  request.ack = true;
  assert.ok("label" in (await confirm()));
  assert.match(state.messages[1], /Unknown assignment for Staff/);
  state.reacted = "2";
  r.permissions = "2";
  assert.ok("label" in (await confirm()));
  assert.ok("waiting" in (await confirm()));
  state.reacted = "3";
  assert.deepEqual(await confirm(), { approved: true });
  assert.ok("label" in (await confirm()));
  await visits.end();
});
test("deep visits match personal rules without exporting usernames, raw IDs or private threads in shared reviews", async () => {
  const { api, state, visits } = mock();
  const user = "554433221199887766";
  const fixture: Request = async (path, method, body) => {
    if (path.endsWith("/threads/active"))
      return {
        threads: [
          {
            name: "private-ticket",
            parent_id: "room",
            type: 12,
            thread_metadata: { locked: true },
          },
        ],
      };
    if (path.includes("/members?"))
      return [
        {
          user: { id: user, username: "fictional-name" },
          roles: ["mod"],
          communication_disabled_until: "2099-01-01",
        },
      ];
    if (path.endsWith(guild + "/channels"))
      return [
        {
          name: "private",
          id: "room",
          parent_id: null,
          type: 0,
          permission_overwrites: [
            { type: 1, id: user, allow: "1024", deny: "0" },
          ],
        },
      ];
    return api(path, method, body);
  };
  await visits.start(new Visit(fixture, guild, true, false, true), 0, false);
  state.reacted = "1";
  const result = await visits.scan(true);
  assert.ok("server" in result);
  const s = result.server,
    m = s.members![0];
  assert.equal(result.labels[m.ref!], "fictional-name");
  assert.doesNotMatch(JSON.stringify(s), /fictional-name|554433221199887766/);
  assert.equal(s.rooms[0].permission_overwrites[0].id, m.ref);
  assert.ok(m.timedOut && s.threads?.[0].private && s.threads[0].locked);
  const p = generate("Test", [], "Private", false);
  const { share } = await import("../src/review");
  assert.doesNotMatch(
    JSON.stringify(share({ ...p, base: s, draft: s }, true, true, true)),
    /private-ticket|fictional-name/,
  );
});
test("Only an owner-confirmed execution segment can consume a write once", async () => {
  const { api, state } = mock();
  state.top = true;
  let writes = 0;
  const fake: Request = async (path, method, body, reason) => {
    if (path.endsWith("/threads/active")) return { threads: [] };
    if (path.includes("/members?"))
      return [{ user: { id: "owner" }, roles: [] }];
    if (reason) {
      writes++;
      return { id: "555555555555555555" };
    }
    return api(path, method, body);
  };
  const { step } = await import("../desktop/plan");
  const op = step("Create empty category", "Change", {
    create: true,
    rooms: [
      {
        id: "test",
        type: 4,
        name: "test",
        parent_id: null,
        permission_overwrites: [],
        policy: "ordinary",
      },
    ],
  });
  const scope = { run: "run", steps: [op] };
  for (const [only, execution] of [
    [true, false],
    [false, false],
    [false, true],
  ]) {
    const v = new Visit(fake, guild, only, execution, true);
    await v.begin();
    state.reacted = String(state.messages.length);
    await v.scan(true);
    await assert.rejects(v.executeStep(op, "run", []));
    if (!execution) {
      await assert.rejects(v.authorize("approve", "digest", true, scope));
      continue;
    }
    assert.equal(
      (await v.authorize("approve", "digest", true, scope)).approved,
      false,
    );
    await assert.rejects(v.executeStep(op, "run", []));
    state.reacted = String(state.messages.length);
    assert.equal(
      (await v.authorize("approve", "digest", true, scope)).approved,
      true,
    );
    await assert.rejects(v.executeStep(op, "different", []));
    await v.executeStep(op, "run", []);
    assert.deepEqual(
      scope.steps,
      [op],
      "consuming approval must preserve the original plan",
    );
    await assert.rejects(v.executeStep(op, "run", []));
  }
  assert.equal(writes, 1);
});
test("A verified repair sends only the selected role overwrite and accepts Discord's empty response", async () => {
  const { api, state } = mock();
  state.top = true;
  const writes: unknown[] = [];
  const fake: Request = async (path, method, body, reason) => {
    if (path.endsWith("/threads/active")) return { threads: [] };
    if (path.includes("/members?"))
      return [{ user: { id: "owner" }, roles: [] }];
    if (reason) {
      writes.push([path, method, body]);
      return null;
    }
    return api(path, method, body);
  };
  const { step } = await import("../desktop/plan");
  const op = step("Fix one ticket", "Change", {
    exceptionRole: other,
    rooms: [
      {
        id: "333333333333333333",
        type: 0,
        name: "ticket",
        parent_id: "444444444444444444",
        permission_overwrites: [
          { type: 0, id: other, allow: "2048", deny: "1024" },
          { type: 1, id: "private", allow: "1024", deny: "0" },
        ],
        policy: "ordinary",
      },
    ],
  });
  const v = new Visit(fake, guild, false, true);
  await v.begin();
  state.reacted = String(state.messages.length);
  await v.scan(true);
  const scope = { run: "run", steps: [op] };
  await v.authorize("approve", "digest", true, scope);
  state.reacted = String(state.messages.length);
  assert.ok((await v.authorize("approve", "digest", true, scope)).approved);
  await v.executeStep(op, "run", []);
  assert.deepEqual(
    scope.steps,
    [op],
    "consuming approval must preserve the original plan",
  );
  await assert.rejects(v.executeStep(op, "run", []));
  assert.deepEqual(writes, [
    [
      "/channels/333333333333333333/permissions/" + other,
      "PUT",
      { allow: "2048", deny: "1024", type: 0 },
    ],
  ]);
});

test("migration writes surface Discord rate limits without automatic replay", async (t) => {
  let attempts = 0;
  t.mock.method(globalThis, "fetch", async () => {
    attempts++;
    return Response.json({ retry_after: 0.001 }, { status: 429 });
  });
  await assert.rejects(
    client("fictional".repeat(4))(
      "/channels/" + guild,
      "PATCH",
      { name: "practice" },
      "Migration test",
    ),
    /Discord returned 429/,
  );
  assert.equal(attempts, 1);
});

test("settings-only consent cannot expand into a member audit", async () => {
  const { state, api, visits } = mock();
  await visits.start(new Visit(api, guild), 15, true);
  assert.match(state.messages[0], /settings and roles only/);
  state.reacted = "1";
  await visits.scan(false);
  await assert.rejects(visits.scan(true), /approve a deep audit/);
  assert.ok(!state.reads.some((path) => path.includes("/members?")));
});

test("undo consent binds the initial deep scan, project and days", async () => {
  for (const choice of [
    undefined,
    { slot: "other", days: 7 },
    { slot: "project", days: 30 },
  ]) {
    const { state, api, visits } = mock();
    const v = new Visit(api, guild, true, false, true, choice);
    await visits.start(v, 15, true);
    assert.match(state.messages[0], /Deep audit/);
    if (choice) assert.ok(state.messages[0].includes(choice.days + " days"));
    state.reacted = "1";
    await assert.rejects(
      visits.scan(true, [], "project", 7),
      /approve that undo/,
    );
    assert.ok(!state.reads.some((path) => path.includes("/members?")));
  }
  const { state, api, visits } = mock();
  await visits.start(
    new Visit(
      async (path, ...rest) =>
        path.includes("/members?")
          ? [{ user: { id: guild, username: "fixture" }, roles: [] }]
          : api(path, ...rest),
      guild,
      true,
      false,
      true,
      { slot: "project", days: 7 },
    ),
    15,
    true,
  );
  state.reacted = "1";
  const rows: import("../desktop/records").Assignment[] = [];
  await visits.scan(true, rows, "project", 7);
  assert.equal(rows.length, 1);
  await assert.rejects(
    visits.scan(true, [], "project", 7),
    /approve that undo/,
  );
});

test("start is marked before network and failed removal discards pending previews", async () => {
  let cleared = 0;
  const { state, api, visits, marked } = mock(() => cleared++);
  state.dmFails = state.stillPresent = true;
  await assert.rejects(
    visits.start(
      new Visit(async (...args) => {
        assert.ok(marked());
        return api(...args);
      }, guild),
      15,
      true,
    ),
    /DM blocked.*unconfirmed/,
  );
  assert.ok(marked());
  assert.equal(cleared, 1);
});
