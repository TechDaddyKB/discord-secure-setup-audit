import test from "node:test";
import assert from "node:assert/strict";
import {
  access,
  audit,
  compare,
  changeRule,
  view,
  history,
  sync,
  follows,
  rules,
  project,
} from "../src/model";
import { generate, templates, memberships } from "../src/templates";
import { seal, open } from "../desktop/crypto";
import { Visit } from "../desktop/discord";
const sample = () =>
  generate("Fictional", ["Gaming Community"], "Verified", false, true);
test("every template and membership preserves sync outside entry", () => {
  assert.equal(Object.keys(templates).length, 13);
  for (const name of Object.keys(templates))
    for (const membership of memberships)
      for (const onboarding of [true, false]) {
        const s = project.parse(
          generate("Test", [name, name], membership, onboarding),
        ).draft;
        for (const c of s.rooms.filter((c) => c.type !== 4)) {
          const cat = follows(s, c)!;
          if (cat.policy === "ordinary") assert.equal(rules(c), rules(cat));
        }
        assert.equal(audit(s).length, onboarding ? 2 : 0);
        assert.ok(audit(s).every((x) => x.includes("onboarding exception")));
      }
});
test("old staff reports would expose history to members", () => {
  const p = sample(),
    s = p.draft,
    c = s.rooms.at(-1)!;
  assert.equal(access(s, c, ["Member"]), 0n);
  sync(s, c, follows(s, c)!);
  assert.ok(access(s, c, ["Member"]) & history);
  assert.ok(
    compare(p.base, s).some((x) => x.startsWith("History risk · Member")),
  );
});
test("aggregate role allows, member deny, administrator bypass and bot exclusion", () => {
  const s = sample().draft,
    c = s.rooms.at(-1)!;
  changeRule(c, "Member", view, "Deny");
  assert.ok(access(s, c, ["Member", "Moderator"]) & view);
  c.permission_overwrites.push({
    type: 1,
    id: "a",
    allow: "0",
    deny: String(view),
  });
  assert.equal(access(s, c, ["Moderator"], "a"), 0n);
  s.roles[2].permissions = "8";
  assert.equal(access(s, c, ["Moderator"], "a"), -1n);
  const cat = follows(s, c)!;
  cat.policy = "bot";
  assert.throws(() => sync(s, c, cat));
});
test("encrypted portable and local files fail closed and discard extra fields", () => {
  const p = sample(),
    pass = "test passphrase",
    mock = {
      wrap: (x: string) => Buffer.from(x),
      unwrap: (v: Buffer) => v.toString(),
    };
  assert.throws(() => seal(p, ""));
  const blob = seal({ ...p, ...{ token: "do not persist" } }, pass);
  assert.ok(!blob.includes("Fictional"));
  assert.deepEqual(open(blob, pass), p);
  assert.throws(() => open(blob, "wrong passphrase"));
  assert.throws(() =>
    open(JSON.stringify({ ...JSON.parse(blob), tag: "" }), pass),
  );
  const local = seal(p, "", mock);
  assert.throws(() => open(local, pass));
  assert.deepEqual(open(local, "", mock), p);
});
const guild = "123456789012345678";
test("multiple guilds block even the owner DM", async () => {
  const v = new Visit(async (path) => {
    assert.match(path, /guilds\?/);
    return [{ id: guild }, { id: "other" }];
  }, guild);
  await assert.rejects(v.begin(), /other servers/);
});
test("owner confirmation, limited member retention and removal", async () => {
  let code = "",
    left = false;
  const api = async (path: string, method = "GET", body?: any) => {
    if (method === "DELETE") {
      assert.equal(path, "/users/@me/guilds/" + guild);
      left = true;
      return;
    }
    if (path.includes("guilds?")) return left ? [] : [{ id: guild }];
    if (path === "/applications/@me")
      return { id: "bot", owner: { id: "owner" } };
    if (path === "/users/@me") return { id: "bot", bot: true };
    if (path.endsWith("members/bot")) return { roles: ["bot"] };
    if (path === "/users/@me/channels") {
      assert.equal(body.recipient_id, "owner");
      return { id: "dm" };
    }
    if (path === "/channels/dm/messages") {
      assert.match(body.content, /react to THIS message/);
      return { id: "proof" };
    }
    if (path.includes("/reactions/"))
      return code === "yes" ? [{ id: "owner" }] : [{ id: "someone" }];
    assert.equal(method, "GET");
    if (path.includes("members?"))
      return [{ user: { id: "private" }, roles: [] }];
    if (path.endsWith(guild))
      return {
        id: guild,
        name: "Test",
        features: [],
        owner_id: "owner",
        roles: [
          {
            id: guild,
            position: 0,
            name: "@everyone",
            permissions: "0",
            managed: false,
          },
          {
            id: "bot",
            name: "Bot",
            permissions: "8",
            position: 1,
            managed: true,
            tags: { bot_id: "bot" },
          },
        ],
      };
    return [];
  };
  const v = new Visit(api, guild, true, false, true);
  await v.begin();
  await assert.rejects(v.scan(false), /Waiting/);
  code = "yes";
  const s = await v.scan(true);
  assert.equal(s.members?.length, 1);
  assert.match(s.members![0].ref!, /^[a-f0-9]{32}$/);
  assert.doesNotMatch(JSON.stringify(s.members), /private/);
  assert.deepEqual(s.members![0].roles, []);
  await v.leave();
  assert.ok(left);
});
import { share, assess } from "../src/review";
test("anonymous reviews strip private fields and retain permission structure", () => {
  const p = sample();
  p.notes = "confidential";
  p.draft.members = [{ roles: ["Member"], bot: false }];
  const redacted = share(p, false, false, false);
  assert.doesNotMatch(
    JSON.stringify(redacted),
    /confidential|Fictional|old-reports|Moderator|staff-chat/,
  );
  assert.equal(redacted.draft.members, undefined);
  assert.equal(
    access(redacted.draft, redacted.draft.rooms.at(-1)!, [
      redacted.draft.roles[2].id,
    ]) & view,
    view,
  );
});
test("a change to the destination blocks the dependent move", () => {
  const p = sample(),
    c = p.draft.rooms.at(-1)!,
    cat = follows(p.draft, c)!;
  sync(p.draft, c, cat);
  const live = structuredClone(p.base);
  changeRule(
    live.rooms.find((x) => x.id === cat.id)!,
    "Member",
    view,
    "Deny",
  );
  assert.match(assess(p.base, p.draft, live)[0].result, /Conflict/);
});
