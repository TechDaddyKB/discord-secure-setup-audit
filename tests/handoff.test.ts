import { access } from "../src/permissions";
import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { generate } from "../src/templates";
import {
  catalog,
  stale,
  ticketKeys,
  ticketChecks,
  reviewed,
} from "../src/services";
import { book } from "../src/book";
import { choices, mapping, source, worksheet } from "../src/handoff";
import { project, changeRule } from "../src/model";
import { mask } from "../src/catalog";
import { checkpoint, portable, reviewFile } from "../src/transfer";
import { protection } from "../src/protection-schema";
const date = new Date("2026-12-13");
function example() {
  const p = generate("Example", [], "Verified", false);
  const s = p.base;
  const id = "111111111111111111";
  s.roles[0].id = id;
  for (const c of s.rooms)
    for (const x of c.permission_overwrites) if (x.id === s.id) x.id = id;
  s.id = id;
  s.native = protection.parse({
    community: true,
    onboardingKnown: true,
    rules: [
      {
        id: "rule",
        name: "test",
        trigger_type: 3,
        event_type: 1,
        actions: [{ type: 1 }],
        enabled: true,
        exempt_roles: [],
        exempt_channels: [],
      },
    ],
  });
  s.roles.push({
    id: "greeter",
    botId: catalog[0].id,
    position: 5,
    name: "Renamed",
    managed: true,
    permissions: String(mask(10, 11, 14)),
    purpose: [],
  });
  for (const c of s.rooms.filter(
    (c) =>
      c.name === "welcome" ||
      c.id === s.rooms.find((r) => r.name === "welcome")!.parent_id ||
      c.name === "rules",
  ))
    changeRule(c, "greeter", mask(10, 11, 14), "Allow");
  p.draft = structuredClone(s);
  p.mode = "Check Only";
  p.handoff = choices(p);
  p.handoff.web = true;
  return project.parse(p);
}
test("prefer native spam, reuse a known welcome ID, research only the missing web gate", () => {
  const p = example(),
    s = source(p),
    h = choices(p);
  assert.equal(worksheet(s, h, "spam", date).checked, true);
  assert.equal(worksheet(s, h, "welcome", date).service, "Dyno · installed");
  assert.equal(worksheet(s, h, "gate", date).service, "Evaluate Captcha.bot");
  assert.equal(worksheet(s, h, "gate", date).prepared, false);
  h.web = false;
  assert.equal(worksheet(s, h, "gate", date).method, "Manual");
  h.web = true;
  assert.equal(
    worksheet(s, h, "gate", new Date("2027-03-12")).method,
    "Manual",
  );
  assert.equal(stale(new Date("2026-01-01")), true);
  assert.equal(new Set(catalog.map((c) => c.name)).size, 15);
  s.roles.at(-1)!.name = "Dyno";
  delete s.roles.at(-1)!.botId;
  assert.equal(worksheet(s, h, "welcome", date).method, "Research");
});
test("confirmation expires at scan. Draft backups never count as Discord observations", () => {
  const p = example(),
    s = source(p),
    h = choices(p),
    t = h.tasks.welcome!;
  t.confirmed = true;
  t.bot = "greeter";
  t.configured = t.tested = worksheet(s, h, "welcome", date).stamp;
  assert.equal(worksheet(s, h, "welcome", date).tested, true);
  p.draft.rooms.find((c) => c.id === t.room)!.name = "Not approved";
  checkpoint(p, p.draft);
  assert.equal(source(p).rooms.find((c) => c.id === t.room)?.name, "welcome");
  s.rooms.find((c) => c.id === t.room)!.name = "New entrance";
  checkpoint(p, s, true);
  assert.equal(t.tested, undefined);
  assert.match(book(p, false), /New entrance/);
  s.rooms = s.rooms.filter((c) => c.id !== t.room);
  s.rooms.push({
    ...p.draft.rooms.find((c) => c.id === t.room)!,
    id: "new",
    name: "welcome",
  });
  assert.equal(worksheet(s, h, "welcome", date).room, undefined);
  s.rooms.push({ ...s.rooms.at(-1)!, id: "another" });
  assert.equal(mapping(s, "welcome").room, undefined);
});
test("broad powers, duplicate services, hidden entrance, missing spam and bypasses block readiness", () => {
  const p = example(),
    s = source(p),
    h = choices(p);
  h.tasks.welcome!.confirmed = true;
  const r = s.roles.at(-1)!;
  r.permissions = "8";
  assert.match(
    worksheet(s, h, "welcome", date).blockers.join(),
    /Administrator/,
  );
  h.tasks.welcome!.duplicate = true;
  assert.match(
    worksheet(s, h, "welcome", date).blockers.join(),
    /two services/,
  );
  h.tasks.welcome!.room = s.rooms.find((c) => c.name === "general")!.id;
  assert.match(worksheet(s, h, "welcome", date).blockers.join(), /Newcomers/);
  delete s.native!.rules;
  assert.match(worksheet(s, h, "spam", date).blockers.join(), /unknown/);
  s.native!.answerRoles = [h.tasks.gate!.role!];
  assert.match(worksheet(s, h, "gate", date).blockers.join(), /bypass/);
  r.botId = catalog[1].id;
  r.permissions = String(mask(10, 11, 14, 28));
  r.position = 0;
  assert.match(
    worksheet(s, h, "gate", date).blockers.join(),
    /above the grant/,
  );
});
test("private book escapes input. Checklist and collaborative files omit identities and owner choices", () => {
  const p = example();
  p.base.name = '<ScRiPt data-a="&">alert("x")</ScRiPt>';
  p.base.rooms.find((c) => c.name === "welcome")!.id = "222222222222222222";
  p.handoff!.tasks.welcome!.room = "222222222222222222";
  const owner = book(p, false);
  assert.ok(
    owner.includes(
      "&lt;ScRiPt data-a=&quot;&amp;&quot;&gt;alert(&quot;x&quot;)&lt;/ScRiPt&gt;",
    ),
  );
  assert.ok(!owner.includes(p.base.name));
  assert.match(
    owner,
    /https:\/\/discord.com\/channels\/111111111111111111\/222222222222222222/,
  );
  assert.doesNotMatch(book(p, true), /\d{16}|Renamed|alert\(|Dyno|script&gt;/i);
  assert.equal(portable(p).handoff?.web, true);
  p.review = {
    kind: "plan",
    library: 1,
    findings: [],
    id: crypto.randomUUID(),
  };
  assert.doesNotMatch(JSON.stringify(reviewFile(p, "return")), /botId|handoff/);
  assert.throws(() => book(p, true));
});
test("web privacy takes precedence over a detected provider and unknown grants block the gate", () => {
  const p = example(),
    s = source(p),
    h = choices(p);
  s.roles.at(-1)!.botId = catalog.find((c) => c.name === "Captcha.bot")!.id;
  h.web = false;
  assert.equal(worksheet(s, h, "gate", date).method, "Manual");
  h.web = true;
  s.native!.onboardingKnown = false;
  assert.match(
    worksheet(s, h, "gate", date).blockers.join(),
    /Onboarding grants are unknown/,
  );
});
test("Dyno's invitation application and managed bot IDs are distinct, even after renaming", () => {
  const p = example(),
    s = source(p),
    h = choices(p);
  const html = book(p, false);
  assert.match(html, /Bot user ID 155149108183695360/);
  assert.match(html, /Invitation application ID 161660517914509312/);
  assert.doesNotMatch(book(p, true), /155149108183695360|161660517914509312/);
  s.roles.at(-1)!.botId = "161660517914509312";
  assert.equal(worksheet(s, h, "welcome", date).method, "Research");
});
test("only greeting estimates tolerate reserved everyone bit 47 and surface other writable rooms", () => {
  const p = example(),
    s = source(p),
    h = choices(p),
    everyone = s.roles[0],
    bot = s.roles.at(-1)!;
  h.tasks.welcome!.confirmed = true;
  everyone.permissions = String(BigInt(everyone.permissions) | mask(47));
  const before = structuredClone(s);
  const result = worksheet(s, h, "welcome", date);
  assert.equal(result.prepared, true);
  assert.match(result.notes.join(), /reserved bit 47/);
  assert.match(result.notes.join(), /also post.*#rules/);
  assert.deepEqual(s, before);
  assert.match(
    worksheet(s, h, "gate", date).blockers.join(),
    /Incomplete or individual/,
  );
  bot.permissions = String(mask(47, 14));
  assert.equal(worksheet(s, h, "welcome", date).prepared, false);
  bot.permissions = "16384";
  everyone.permissions = String(mask(47, 60, 10, 11, 16));
  assert.equal(worksheet(s, h, "welcome", date).prepared, false);
  everyone.permissions = String(mask(47, 10, 11, 16));
  const channel = s.rooms.find((r) => r.id === h.tasks.welcome!.room)!;
  changeRule(channel, bot.id, mask(11), "Deny");
  assert.equal(worksheet(s, h, "welcome", date).prepared, false);
});
test("Every candidate has an explicit, job-specific research path with expiry and no certification", () => {
  const p = example(),
    s = source(p),
    h = choices(p);
  const guides = new Set();
  const page = readFileSync("docs/providers.html", "utf8")
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ");
  for (const c of catalog) {
    const t = (h.tasks[c.job] = {
      ...mapping(s, c.job),
      method: "Research",
      research: c.name,
      confirmed: true,
    });
    const result = worksheet(s, h, c.job, date);
    assert.equal(result.provider?.name, c.name);
    assert.equal(result.prepared, false);
    assert.ok(result.steps?.includes(c.steps), c.name);
    assert.ok(result.steps?.includes(c.evidence), c.name);
    const recipe = page
      .split("<summary>" + c.name + " · ")[1]
      ?.split("</details>")[0];
    assert.ok(recipe?.startsWith(c.rating + "</summary>"), c.name);
    for (const value of [reviewed, c.limit, c.rollback, c.evidence])
      assert.ok(recipe.includes(value), c.name + " " + value);
    assert.ok(result.steps?.includes(c.rating));
    assert.ok(result.steps?.includes(c.rollback));
    for (const value of [
      c.steps,
      c.evidence,
      c.site,
      c.review,
      c.cost,
      c.policy,
    ])
      if (value) assert.ok(page.includes(value), c.name + " " + value);
    guides.add(c.steps);
    assert.equal(
      worksheet(s, h, c.job, new Date("2027-04-01")).steps,
      undefined,
    );
    if (!stale())
      assert.ok(
        book(p, false).includes(c.steps.replaceAll("&", "&amp;")),
        c.name,
      );
    assert.ok(!book(p, true).includes(c.steps));
    t.research = "Unknown";
    assert.equal(worksheet(s, h, c.job, date).steps, undefined);
  }
  assert.equal(guides.size, 15);
  h.web = false;
  h.tasks.gate!.research = "Wick";
  assert.equal(worksheet(s, h, "gate", date).steps, undefined);
});
test("Unaudited identities and wrong jobs cannot inherit the greeting test", () => {
  const p = example(),
    s = source(p),
    h = choices(p);
  h.tasks.welcome = {
    ...mapping(s, "welcome"),
    method: "Installed",
    bot: "greeter",
    confirmed: true,
  };
  for (const id of [
    "unknown",
    catalog.find((c) => c.name === "Carl-bot")!.id,
    catalog.find((c) => c.name === "ProBot")!.id,
  ]) {
    s.roles.at(-1)!.botId = id;
    assert.equal(worksheet(s, h, "welcome", date).prepared, false);
  }
});
test("Public help and private ticket mapping remain independent, including in the local guide", () => {
  const p = example(),
    s = source(p),
    h = choices(p);
  const intake = s.rooms.find((c) => c.name === "welcome")!;
  const cat = s.rooms.find((c) => c.type === 4 && c.id !== intake.parent_id)!;
  cat.policy = "bot";
  p.draft.rooms.find((c) => c.id === cat.id)!.policy = "bot";
  h.tasks.tickets = {
    ...mapping(s, "tickets"),
    method: "Research",
    room: intake.id,
    research: "Ticket Tool",
  };
  assert.match(
    worksheet(s, h, "tickets", date).blockers.join(" "),
    /separate bot-managed/,
  );
  h.tasks.tickets.category = cat.id;
  const res = worksheet(s, h, "tickets", date);
  assert.match(res.notes.join(" "), /fresh ticket/);
  assert.ok(book(p, false).includes("Private destination · " + cat.name));
  assert.ok(!book(p, true).includes(cat.name + " · " + cat.id));
  const task = h.tasks.tickets!;
  task.method = "Installed";
  task.bot = "greeter";
  changeRule(cat, s.id, mask(10), "Deny");
  task.ticketResult = "Passed";
  const hidden = worksheet(s, h, "tickets", date);
  assert.match(hidden.blockers.join(" "), /skip that category/);
  assert.equal(hidden.canRecordTicket, false);
  assert.doesNotMatch(hidden.notes.join(" "), /owner report · Passed/);
  changeRule(cat, "greeter", mask(10), "Allow");
  s.rooms.push({
    ...intake,
    parent_id: null,
    id: "orphan",
    name: "closed-0002",
  });
  assert.match(
    worksheet(s, h, "tickets", date).notes.join(" "),
    /misplaced tickets.*closed-0002/,
  );

  const report = () => worksheet(s, h, "tickets", date).notes.join(" ");
  assert.doesNotMatch(report(), /owner report · Passed/);
  for (const key of ticketKeys) {
    assert.ok(
      readFileSync("docs/providers.html", "utf8")
        .replace(/\s+/g, " ")
        .includes(ticketChecks[key]),
    );
    task.ticketChecks = ticketKeys.filter((k) => k !== key);
    task.ticketChecks.push(task.ticketChecks[0]);
    assert.doesNotMatch(report(), /owner report · Passed/);
  }
  task.ticketChecks = [...ticketKeys];
  task.ticketResult = "Failed";
  assert.match(report(), /owner report · Failed/);
  delete task.ticketResult;
  assert.match(
    worksheet(s, h, "tickets", date).notes.join(" "),
    /owner report · Passed/,
  );
  assert.equal(worksheet(s, h, "tickets", date).prepared, false);
  checkpoint(p, s, true);
  assert.equal(task.ticketResult, undefined);
  assert.equal(task.ticketChecks, undefined);
  changeRule(cat, s.id, mask(10), "Allow");
  assert.equal(worksheet(s, h, "tickets", date).canRecordTicket, false);
  assert.match(
    worksheet(s, h, "tickets", date).blockers.join(" "),
    /Hide the private/,
  );
});
test("A tested Carl-bot menu still requires role hierarchy, room powers and member confirmation", () => {
  const p = example(),
    s = source(p),
    h = choices(p);
  const bot = s.roles.at(-1)!;
  bot.botId = catalog.find((c) => c.name === "Carl-bot")!.id;
  bot.permissions = String(mask(10, 11, 14, 16, 28));
  s.roles.push({
    id: "badge",
    name: "Phase 11 Badge",
    permissions: "0",
    purpose: [],
    position: 1,
    managed: false,
  });
  const room = s.rooms.find((c) => c.name === "welcome")!;
  h.tasks.menu = {
    ...mapping(s, "menu"),
    method: "Installed",
    bot: bot.id,
    confirmed: true,
    room: room.id,
    role: "badge",
  };
  assert.match(
    worksheet(s, h, "menu", date).blockers.join(" "),
    /Add Reactions/,
  );
  bot.permissions = String(BigInt(bot.permissions) | mask(6));
  const ready = worksheet(s, h, "menu", date);
  assert.deepEqual(ready.blockers, []);
  assert.equal(ready.tested, false);
  bot.position = 1;
  assert.equal(worksheet(s, h, "menu", date).prepared, false);
});

test("A fictional newcomer without DMs can ask for help before getting a role", () => {
  const p = generate(
    "Lantern Club",
    ["General Community"],
    "Verified",
    false,
    true,
  );
  const s = p.base;
  const help = s.rooms.find((c) => c.name === "ask-for-help")!;
  const parent = s.rooms.find((c) => c.id === help.parent_id)!;
  assert.equal(parent.policy, "ordinary");
  assert.deepEqual(help.permission_overwrites, parent.permission_overwrites);
  assert.equal(access(s, help, []) & mask(10, 11), mask(10, 11));
  for (const name of ["old-reports", "staff-chat", "general"])
    assert.equal(
      access(
        s,
        s.rooms.find((c) => c.name === name)!,
        [],
      ) & mask(10),
      0n,
    );
  assert.match(p.messages[3], /#ask-for-help/);
});
