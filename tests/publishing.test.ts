import test from "node:test";
import assert from "node:assert/strict";
import { Publishing, type Command } from "../desktop/publishing";
import { createSession, encode, reopen } from "../desktop/vault";
import { config, draft, put, observedChange } from "../src/posts";
import { project, type Project } from "../src/model";
import { generate } from "../src/templates";
import { checkpoint, prepare, privacy, portable } from "../src/transfer";
import library from "../docs/security-library.json";
import { Visit } from "../desktop/discord";
const bot = "222222222222222222",
  room = "333333333333333333",
  id = "444444444444444444",
  guild = "111111111111111111",
  slot = crypto.randomUUID();
function fixture() {
  const p = generate("River", [], "Verified", false);
  p.mode = "Review";
  p.base.id = guild;
  p.base.roles[0].id = guild;
  p.base.rooms = [
    {
      id: room,
      name: "welcome",
      type: 0,
      parent_id: null,
      permission_overwrites: [],
      policy: "ordinary",
    },
  ];
  p.draft = structuredClone(p.base);
  p.messages[0] = "Our tea night is Friday! Ask {service}.";
  const a = config(p);
  a.service = "staff";
  a.destinations = [room, room, room, room];
  const reads: string[] = [],
    writes: string[] = [],
    saves: Project[] = [];
  let publisher = new Publishing(),
    digest = "",
    asked = "",
    remote: any,
    lose = false;
  const ctx = {
    bot,
    server: structuredClone(p.draft),
    active: () => true,
    ask: async (_: string, x: string) => {
      asked = x;
      return "123456";
    },
    confirm: async (x: string) => {
      assert.equal(x, asked);
    },
    api: async (path: string, method = "GET", body?: any) => {
      if (method === "GET") {
        reads.push(path);
        assert.equal(path, "/channels/" + room + "/messages/" + id);
        return remote;
      }
      assert.ok(saves.at(-1)?.posts?.receipts[0]?.pending);
      assert.deepEqual(body.allowed_mentions, { parse: [] });
      if (method === "POST") {
        assert.equal(body.enforce_nonce, true);
        assert.equal(body.flags, 4100);
      }
      writes.push(method + " " + path);
      remote = {
        ...remote,
        ...body,
        channel_id: room,
        id,
        type: 0,
        author: { id: bot, bot: true },
        mentions: [],
        mention_roles: [],
        mention_everyone: false,
      };
      if (lose) throw Error("lost");
      return remote;
    },
  };
  const run = async (
    action: Command["action"],
    index = 0,
    message?: string,
    ok = true,
  ) => {
    const result = await publisher.run(
      { slot, action, index, message, digest },
      p,
      (x) => saves.push(project.parse(x)),
      ctx,
      async () => ok,
    );
    if (result.preview) digest = result.preview.digest;
    return result;
  };
  async function stage() {
    await run("preview");
    assert.equal((await run("approve")).label, "123456");
  }
  async function send() {
    await stage();
    return run("send");
  }
  return {
    p,
    a,
    ctx,
    run,
    send,
    stage,
    reads,
    writes,
    saves,
    lose: () => (lose = true),
    remote: () => remote,
    reconnect: () => (publisher = new Publishing()),
  };
}
test("change verification and keep custom words, only the designated bot post and no mentions", async () => {
  const f = fixture();
  const help = draft(f.p, 3);
  put(f.a.owners, 3, { room, text: help.body, stamp: help.stamp });
  await f.send();
  f.reconnect();
  f.a.service = "a moderator";
  assert.equal(draft(f.p, 0).stale, true);
  assert.equal(draft(f.p, 3).stale, false);
  const v = (await f.run("preview")).preview!;
  assert.match(v.before!, /staff/);
  assert.equal(v.after, "Our tea night is Friday! Ask a moderator.");
  await f.run("approve");
  assert.equal(f.writes.length, 1);
  await f.run("send");
  assert.deepEqual(f.writes, [
    "POST /channels/" + room + "/messages",
    "PATCH /channels/" + room + "/messages/" + id,
  ]);
  assert.equal(f.a.receipts[0]?.prior, v.before);
  assert.equal(draft(f.p, 0).stale, false);
  await assert.rejects(f.run("preview", 3), /owner/);
  await f.run("preview");
  await f.run("approve");
  assert.equal(f.writes.length, 2);
});
test("owner, bot, project, post, access and stale approval conflicts fail closed", async () => {
  const f = fixture();
  await f.run("preview");
  await f.run("approve", 0, undefined, false);
  await assert.rejects(f.run("send"));
  await f.stage();
  f.ctx.server.rooms[0].permission_overwrites.push({
    id: guild,
    type: 0,
    allow: "0",
    deny: "1024",
  });
  await assert.rejects(f.run("send"), /Compare/);
  f.ctx.server.rooms[0].permission_overwrites = [];
  await f.stage();
  f.p.messages[0] += "!";
  await assert.rejects(f.run("send"), /changed/);
  await f.send();
  f.p.messages[0] += "?";
  f.remote().content = "Staff edit";
  assert.equal((await f.run("preview")).preview?.changed, true);
  await f.run("approve");
  f.remote().content += "!";
  await assert.rejects(f.run("send"), /changed/);
  f.remote().author.id = "owner";
  await assert.rejects(f.run("preview"), /Cannot verify/);
  f.remote().author.id = bot;
  f.ctx.bot = "777777777777777777";
  await assert.rejects(f.run("preview"), /original bot/);
  f.ctx.bot = bot;
  delete f.remote().id;
  await assert.rejects(f.run("preview"), /Cannot verify/);
  assert.equal(f.writes.length, 1);
});
test("lost delivery survives encrypted restart, no retry, reconcile only an exact post", async () => {
  const f = fixture();
  f.lose();
  assert.ok((await f.send()).receipt?.pending);
  const session = await createSession("fictional test passphrase", true);
  const saved = reopen(encode(session, f.saves.at(-1)!), session);
  Object.assign(f.p, saved);
  f.reconnect();
  await assert.rejects(f.run("preview"), /uncertain/);
  await assert.rejects(f.run("recover"), /designated/);
  assert.equal((await f.run("recover", 0, id)).receipt?.id, id);
  assert.equal(f.writes.length, 1);
  assert.equal(portable(f.p).posts?.receipts[0]?.id, id);
  const { packet } = prepare(
    f.p,
    { ...privacy(), messages: true },
    library.payload,
  );
  assert.ok(!packet.posts && !JSON.stringify(packet).includes(id));
});
test("role, rule, verification and live channel drift are visible before approval", () => {
  const { p, a } = fixture();
  p.draft.roles.push({
    id: "member",
    name: "Reader",
    managed: false,
    purpose: [],
    position: 1,
    permissions: "0",
  });
  a.role = "member";
  a.rules = room;
  p.messages[0] = "Visit {rules} for {role}.";
  const d = draft(p, 0);
  assert.equal(d.body, "Visit #welcome for Reader.");
  put(a.owners, 0, { text: d.body, room, stamp: d.stamp });
  p.messages[1] += "!";
  assert.ok(draft(p, 0).stale);
  p.messages[1] = p.messages[1].slice(0, -1);
  const live = structuredClone(p.draft);
  live.rooms[0].name = "renamed";
  checkpoint(p, live, true);
  assert.ok(observedChange(p, 0));
  p.draft.roles.at(-1)!.name = "Guest";
  assert.ok(draft(p, 0).stale);
  p.draft.roles.pop();
  assert.ok(draft(p, 0).issues.length);
});
test("unsafe mentions, long text, wrong visits, missing dependencies and unauthenticated edits never publish", async () => {
  const f = fixture();
  for (const body of [
    "@everyone",
    "@here",
    "<@&123>",
    "<@456>",
    "{verification}",
    "a".repeat(2001),
    " ",
  ]) {
    f.p.messages[0] = body;
    await assert.rejects(f.run("preview"));
  }
  for (const [check, exec] of [
    [true, false],
    [false, false],
    [false, true],
  ]) {
    const visit = new Visit(f.ctx.api, guild, check, exec);
    await assert.rejects(
      visit.publish(
        { slot, index: 0, action: "preview" },
        f.p,
        () => {},
        () => true,
        async () => true,
      ),
      /verified migration/,
    );
  }
  assert.equal(f.writes.length, 0);
});

test("a second template cannot duplicate a designated post, including during uncertain delivery", async () => {
  const f = fixture();
  await f.send();
  f.p.messages[1] = f.p.messages[0];
  await assert.rejects(f.run("preview", 1), /other tracked post/);
  f.a.receipts[0]!.pending = true;
  f.p.messages[1] = "Different";
  await assert.rejects(f.run("preview", 1), /other tracked post/);
  assert.equal(f.writes.length, 1);
});
test("a concurrent edit while checking the owner's reaction stops the write", async () => {
  const f = fixture();
  await f.send();
  f.a.service = "another service";
  await f.stage();
  f.ctx.confirm = async () => {
    f.remote().content = "Custom instructions added during review";
  };
  await assert.rejects(f.run("send"), /changed during approval/);
  assert.equal(f.writes.length, 1);
});
test("switching the installed verification provider updates linked words without rewriting the template", () => {
  const { p, a } = fixture();
  delete a.service;
  p.draft.roles.push(
    ...["Oak", "Pine"].map((name, i) => ({
      id: name,
      name,
      botId: "77777777777777777" + i,
      managed: true,
      permissions: "0",
      position: i + 1,
      purpose: [],
    })),
  );
  p.handoff = {
    paid: false,
    web: true,
    moderation: false,
    accessible: true,
    tasks: { gate: { method: "Installed", bot: "Oak", responsible: "Owner" } },
  };
  const d = draft(p, 0);
  assert.match(d.body, /Oak/);
  put(a.owners, 0, { room, text: d.body, stamp: d.stamp });
  p.handoff.tasks.gate!.bot = "Pine";
  assert.equal(draft(p, 0).body, "Our tea night is Friday! Ask Pine.");
  assert.ok(draft(p, 0).stale);
  assert.ok(p.messages[0].includes("{service}"));
});
