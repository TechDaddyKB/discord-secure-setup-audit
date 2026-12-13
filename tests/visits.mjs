import { auditScreen } from "./accessibility.mjs";
import assert from "node:assert/strict";
// This runs in a disposable packaged app profile. No Discord credentials,
// requests, real server data, timing shortcuts or production test hooks.
async function fictional(app) {
  const id = "111111111111111111";
  await app.evaluate(({ dialog }, guild) => {
    dialog.showMessageBoxSync = () => 0;
    dialog.showMessageBox = async (_win, options) => {
      globalThis.fake.detail = options.detail;
      return { response: 1 };
    };
    globalThis.fake = {
      guild,
      other: true,
      removed: false,
      leaves: 0,
      approved: false,
      top: false,
      dms: 0,
    };
    globalThis.fetch = async (url, init) => {
      const f = globalThis.fake;
      const path = new URL(url).pathname.replace("/api/v10", "");
      if (init.method === "DELETE") {
        if (path !== "/users/@me/guilds/" + guild) throw Error("Wrong target");
        f.removed = true;
        f.leaves++;
        return new Response(null, { status: 204 });
      }
      if (path === "/users/@me/guilds")
        return Response.json(
          f.other
            ? [{ id: "222222222222222222", name: "Other club" }]
            : f.removed
              ? []
              : [{ id: guild, name: "River Club" }],
        );
      if (path === "/applications/@me")
        return Response.json({
          id: "888888888888888888",
          owner: { id: "owner" },
        });
      if (path === "/users/@me")
        return Response.json({ id: "888888888888888888", bot: true });
      if (path === "/guilds/" + guild)
        return Response.json({
          id: guild,
          name: "River Club",
          owner_id: "owner",
          features: [],
          roles: [
            {
              id: guild,
              name: "@everyone",
              permissions: "0",
              position: 0,
              managed: false,
            },
            {
              id: "helper",
              name: "Helper",
              permissions: "8",
              position: f.top ? 3 : 1,
              managed: true,
              tags: { bot_id: "888888888888888888" },
            },
            {
              id: "staff",
              name: "Staff",
              permissions: "0",
              position: 2,
              managed: false,
            },
          ],
        });
      if (path.endsWith("/integrations"))
        return Response.json([
          { id: "123456789012345678", type: "twitch", enabled: true },
        ]);
      if (path.endsWith("/members"))
        return Response.json([
          {
            user: { id: "555555555555555555", username: "secret-name" },
            roles: ["666666666666666666"],
          },
        ]);
      if (path.endsWith("/members/888888888888888888"))
        return Response.json({ roles: ["helper"] });
      if (path === "/users/@me/channels") return Response.json({ id: "dm" });
      if (path === "/channels/dm/messages")
        f.prompt = JSON.parse(init.body).content;
      if (path === "/channels/dm/messages")
        return Response.json({ id: String(++f.dms) });
      if (path.endsWith("/reactions/%E2%9C%85"))
        return Response.json(f.approved ? [{ id: "owner" }] : []);
      if (path.endsWith("/channels") || path.endsWith("/auto-moderation/rules"))
        return Response.json([]);
      throw Error("Unexpected endpoint");
    };
  }, id);
  return id;
}
export async function visits(app, page, backup) {
  const id = await fictional(app);
  const token = page.getByLabel("Bot token", { exact: true });
  const interval = page.getByLabel(/Idle minutes/);
  const status = () => page.evaluate(() => window.desktop.call("status"));
  const start = async () => {
    await token.fill("fictional".repeat(4));
    await page.getByLabel(/This bot is only/).check();
    await page
      .getByRole("button", { name: /Start temporary visit|Check Again ·/ })
      .click();
  };
  const finish = async () => {
    await page.getByText("End visit & remove bot").click();
    await page.getByText(/Bot removal verified/).waitFor();
    await app.evaluate(() => {
      globalThis.fake.removed = false;
    });
  };
  await page.getByLabel("Server ID", { exact: true }).fill(id);
  await start();
  await page.getByText(/Stop. This bot is in other servers/).waitFor();
  assert.equal(await app.evaluate(() => globalThis.fake.dms), 0);
  assert.equal(await app.evaluate(() => globalThis.fake.leaves), 0);
  assert.ok(await page.getByText("Explore a sample audit").isEnabled());
  await app.evaluate(() => {
    globalThis.fake.other = false;
  });
  await interval.fill("0");
  await start();
  await page.getByText(/cannot manage these roles/).waitFor();
  await app.evaluate(() => {
    globalThis.fake.top = true;
  });
  await page.getByRole("button", { name: "Check Again", exact: true }).click();
  await page.getByText("Top role confirmed.").waitFor();
  await finish();
  assert.equal(await interval.inputValue(), "15");
  await interval.fill("0");
  await page.getByLabel("Keep the timer off for future visits too").check();
  await start();
  await finish();
  assert.equal((await status()).minutes, 0);
  assert.equal(await interval.inputValue(), "0");
  await interval.fill("2");
  await page.getByLabel(/Deep audit/).check();
  await page.getByLabel(/Save a separate encrypted undo snapshot/).check();
  await start();
  for (const prompt of await app.evaluate(() => [
    globalThis.fake.prompt,
    globalThis.fake.detail,
  ]))
    assert.match(prompt, /Deep audit.*undo snapshot.*30 days/);
  await page.getByText("Verify reaction and scan").click();
  await page.getByText(/Waiting for the owner/).waitFor();
  await app.evaluate(() => {
    globalThis.fake.approved = true;
  });
  await page.getByText("Verify reaction and scan").click();
  await page.getByText(/Bot removal verified/).waitFor();
  await page.getByRole("heading", { name: "River Club" }).waitFor();
  await page.getByText(/Saved locally/).waitFor();
  await page.getByRole("button", { name: "Protections", exact: true }).click();
  await page.getByText("What the scan found").waitFor();
  await page.getByText("Integrations and webhook destinations").click();
  await page.getByText("Integrations · 1", { exact: true }).waitFor();
  await auditScreen(page, "Check Only findings");
  assert.equal((await status()).minutes, 2);
  assert.equal((await status()).active, false);
  assert.equal((await status()).interrupted, false);
  assert.equal(await app.evaluate(() => globalThis.fake.leaves), 3);
  await page.getByRole("button", { name: "Project", exact: true }).click();
  await page.getByText(/1 previous assignment/).waitFor();
  await backup();
  await page.getByLabel(/Deep audit/).uncheck();
  await app.evaluate(() => {
    globalThis.fake.removed = false;
  });
  await page.getByLabel(/Stay connected/).check();
  await start();
  await page.getByText("Verify reaction and scan").click();
  await page.getByText(/Compared with a fresh/).waitFor();
  assert.equal((await status()).active, true);
  await finish();
  assert.equal(await app.evaluate(() => globalThis.fake.leaves), 4);
  await page.getByRole("button", { name: "Project", exact: true }).click();
  await interval.fill("0");
  await page.getByLabel("Keep the timer off for future visits too").check();
  await start();
  await page.getByText("Verify reaction and scan").waitFor();
  assert.equal((await status()).interrupted, true);
  console.log(
    "Packaged visit checks passed: conflict, placement, timer preferences, owner reaction, offline removal and reconnect.",
  );
}

export async function migration(app, page, recover) {
  const guild = await fictional(app);
  await app.evaluate((_, restore) => {
    const f = globalThis.fake;
    Object.assign(f, { other: false, top: true, approved: true, writes: [] });
    const base = globalThis.fetch;
    const rooms = (f.rooms =
      restore ??
      ["Public", "Games", "general"].map((name, i) => ({
        id: "33333333333333333" + i,
        type: i === 2 ? 0 : 4,
        name,
        parent_id: i === 2 ? "333333333333333330" : null,
        permission_overwrites: [],
      })));
    globalThis.fetch = async (url, init) => {
      const path = new URL(url).pathname.replace("/api/v10", "");
      if (path.endsWith("/threads/active"))
        return Response.json({ threads: [] });
      if (path.endsWith("/members"))
        return Response.json([
          { user: { id: "owner" }, roles: [] },
          { user: { id: "555555555555555555" }, roles: [] },
        ]);
      if (path.endsWith("/channels") && init.method === "GET")
        return Response.json(rooms);
      if (path.startsWith("/channels/" + rooms[2].id + "/messages")) {
        const id = "777777777777777777";
        const target = "/channels/" + rooms[2].id + "/messages";
        if (init.method === "GET" && path === target + "/" + id)
          return Response.json(f.post);
        if (!(
          (path === target && init.method === "POST" && !f.post) ||
          (path === target + "/" + id && init.method === "PATCH" && f.post)
        ))
          throw Error("Unexpected message request");
        const data = JSON.parse(init.body);
        if (data.allowed_mentions?.parse?.length !== 0)
          throw Error("Mentions enabled");
        f.post = {
          ...f.post,
          ...data,
          id,
          type: 0,
          channel_id: rooms[2].id,
          author: { id: "888888888888888888", bot: true },
          mentions: [],
          mention_roles: [],
          mention_everyone: false,
        };
        (f.sent ??= []).push(f.post.content);
        return Response.json(f.post);
      }
      if (init.method === "PATCH") {
        const c = rooms.find((r) => path === "/channels/" + r.id);
        if (!c || !init.headers["X-Audit-Log-Reason"])
          throw Error("Missing audit reason");
        f.writes.push(path);
        Object.assign(c, JSON.parse(init.body));
        for (const k of rooms)
          if (k.parent_id === c.id)
            k.permission_overwrites = c.permission_overwrites;
        if (f.writes.length === 2) f.interrupted = structuredClone(rooms);
        return Response.json(c);
      }
      if (path === "/guilds/" + f.guild) {
        const value = await (await base(url, init)).json();
        value.roles[0].permissions = "68608";
        value.roles[2].id = "666666666666666666";
        return Response.json(value);
      }
      return base(url, init);
    };
  }, recover);
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.getByLabel("Server ID", { exact: true }).fill(guild);
  await page
    .getByLabel("Bot token", { exact: true })
    .fill("fictional".repeat(4));
  await page.getByLabel(/Migration visit/).check();
  await page.getByLabel(/This bot is only/).check();
  await button("Start temporary visit").click();
  await button("Verify reaction and scan").click();
  await page.getByText(/Saved locally/).waitFor();
  await button("Skip for now").click();
  if (recover) {
    await button("Migrate").click();
    await page.getByText("Recover on another device").click();
    await page.getByLabel("Kit passphrase").fill("fictional kit passphrase");
    await button("Open Emergency Kit").click();
    await page.getByText(/Games · changed or uncertain/).waitFor();
    await auditScreen(page, "Emergency recovery");
  } else {
    await button("Messages").click();
    await page
      .getByLabel("Destination for Welcome")
      .selectOption("333333333333333332");
    await page.getByLabel("Welcome wording").fill("Friday tea. Ask {service}.");
    await page.getByText("Personalize names and verification").click();
    const service = page.getByLabel(/verification name/);
    for (const name of ["staff", "a moderator"]) {
      await service.fill(name);
      await page.getByText(/Saved locally/).waitFor();
      if (name !== "staff")
        await page.getByText(/Review changes. The wording/).waitFor();
      await button("Check Discord and preview").click();
      await page.getByLabel(/I checked the destination/).check();
      await button("Approve this post").click();
      await button("Verify approval and publish").click();
      await page.getByText(/Verified in Discord. Only this post/).waitFor();
      await page.getByText(/Saved locally/).waitFor();
    }
    assert.deepEqual(await app.evaluate(() => globalThis.fake.sent), [
      "Friday tea. Ask staff.",
      "Friday tea. Ask a moderator.",
    ]);
    await button("Help").click();
    await page
      .getByLabel("Destination for Help")
      .selectOption("333333333333333332");
    await button("Copy message").click();
    await page.getByText(/Copied. Check the room/).waitFor();
    await button("I posted this myself").click();
    await page.getByText(/I edited my original post/).waitFor();
    assert.equal(await button("Check Discord and preview").count(), 0);
    console.log(
      "Packaged publishing, approved service revision and owner-only copy passed.",
    );
    await button("Visual editor").click();
    await page
      .locator("article")
      .filter({ hasText: "#general" })
      .getByRole("combobox")
      .selectOption({ label: "Games" });
    await button("Keep proposed change").click();
    await page.getByText(/Saved locally/).waitFor();
    await button("Migrate").click();
    await button("Select all for preview").click();
    await page
      .getByRole("combobox", { name: /Migration mode/ })
      .selectOption("Full Maintenance");
    await button("Check live settings and preview").click();
    await page
      .getByLabel("New kit passphrase")
      .fill("fictional kit passphrase");
    assert.ok(await button("Approve actual changes").isDisabled());
    await button("Save and validate kit").click();
    await page.getByLabel(/I can open both/).check();
  }
  await page.getByLabel(/I approve the listed/).check();
  await button("Approve actual changes").click();
  await button("Confirm matching request").waitFor();
  assert.equal(await app.evaluate(() => globalThis.fake.writes.length), 0);
  await button("Confirm matching request").click();
  await page.getByText(/Final audit verified/).waitFor();
  assert.equal(
    await app.evaluate(() => globalThis.fake.writes.length),
    recover ? 1 : 5,
  );
  if (recover) {
    const current = await app.evaluate(() => globalThis.fake.rooms);
    assert.deepEqual(current[1], recover[1]);
    assert.deepEqual(current[0].permission_overwrites, []);
    assert.deepEqual(current[2].permission_overwrites, []);
  }
  await button("End visit & remove bot").click();
  await page.getByText(/Bot removal verified/).waitFor();
  console.log(
    recover
      ? "Packaged recovery passed in a separate profile with later staff changes intact."
      : "Packaged migration passed with verified kit, separate owner approval, scoped writes and cleanup.",
  );
  return app.evaluate(() => globalThis.fake.interrupted);
}

export async function protections(app, page) {
  const guild = await fictional(app);
  await app.evaluate(() => {
    const f = globalThis.fake;
    Object.assign(f, { other: false, top: true, approved: true, writes: [] });
    const base = globalThis.fetch,
      staff = "666666666666666666",
      room = "777777777777777777",
      category = "777777777777777778";
    const rule = (f.rule = {
      id: "999999999999999999",
      guild_id: f.guild,
      name: "Club reminders",
      event_type: 1,
      trigger_type: 5,
      enabled: false,
      trigger_metadata: {
        mention_total_limit: 9,
        mention_raid_protection_enabled: false,
      },
      actions: [
        {
          type: 1,
          metadata: { custom_message: "Please split that announcement" },
        },
      ],
      exempt_roles: [staff],
      exempt_channels: [room],
    });
    const privateRules = [
      { id: f.guild, type: 0, allow: "0", deny: "1024" },
      { id: staff, type: 0, allow: "1024", deny: "0" },
    ];
    globalThis.fetch = async (url, init) => {
      const path = new URL(url).pathname.replace("/api/v10", "");
      if (path.endsWith("/threads/active"))
        return Response.json({ threads: [] });
      if (path.endsWith("/members"))
        return Response.json([
          { user: { id: "owner" }, roles: [] },
          { user: { id: "555555555555555555" }, roles: [] },
          { user: { id: "444444444444444444" }, roles: [staff] },
        ]);
      if (path.endsWith("/channels") && init.method === "GET")
        return Response.json([
          {
            name: "Staff desk",
            id: category,
            type: 4,
            permission_overwrites: privateRules,
          },
          {
            name: "safety-alerts",
            type: 0,
            id: room,
            parent_id: category,
            permission_overwrites: privateRules,
          },
        ]);
      if (path === "/guilds/" + f.guild) {
        const value = await (await base(url, init)).json();
        value.roles[0].permissions = "68608";
        value.roles[2].id = staff;
        value.roles[2].permissions = "8192";
        return Response.json({
          ...value,
          verification_level: 2,
          explicit_content_filter: 2,
          mfa_level: 1,
        });
      }
      if (path.endsWith("/auto-moderation/rules") && init.method === "GET")
        return Response.json([rule]);
      if (
        init.method === "PATCH" &&
        path === "/guilds/" + f.guild + "/auto-moderation/rules/" + rule.id &&
        init.headers["X-Audit-Log-Reason"]
      ) {
        const patch = JSON.parse(init.body);
        f.writes.push(patch);
        Object.assign(rule, patch);
        return Response.json(rule);
      }
      return base(url, init);
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.getByLabel("Server ID", { exact: true }).fill(guild);
  await page
    .getByLabel("Bot token", { exact: true })
    .fill("fictional".repeat(4));
  await page.getByLabel(/Migration visit/).check();
  await page.getByLabel(/This bot is only/).check();
  await button("Start temporary visit").click();
  await button("Verify reaction and scan").click();
  await page.getByText(/Saved locally/).waitFor();
  await button("Skip for now").click();
  await button("Protections").click();
  await page.getByText("Walk me through it · Verification level").click();
  await page.getByText(/Choose Medium or stronger/).waitFor();
  await button("Check again").click();
  await page.getByText(/Checked again against Discord/).waitFor();
  assert.equal(
    await page.getByLabel("Enforcement profile").inputValue(),
    "Balanced",
  );
  await page.getByText("Trusted staff and alert readers").click();
  await page.getByLabel("Trust Staff to read alerts").check();
  await page.getByLabel("Update Club reminders").check();
  const card = page.locator("article").filter({ hasText: "Club reminders" });
  await card.getByText(/Staff list checked/).waitFor();
  await card.getByText(/Try a harmless example/).click();
  await card.getByText(/Possible match/).waitFor();
  await card.getByLabel("Practice message").fill("Hello @one @one");
  await card.getByText(/No simple match/).waitFor();
  await button("Fix it for me · review in Migrate").click();
  await button("Preview security fixes").click();
  await page
    .getByText(/over 9 unique mentions.*over 5 unique mentions/)
    .waitFor();
  await auditScreen(page, "Security preview");
  assert.equal(
    await page.getByLabel(/I separately approve automatic/).count(),
    0,
  );
  await page.getByLabel(/I approve the listed/).check();
  await button("Approve actual changes").click();
  await button("Confirm matching request").waitFor();
  assert.equal(await app.evaluate(() => globalThis.fake.writes.length), 0);
  await button("Confirm matching request").click();
  await page.getByText(/Final audit verified/).waitFor();
  const { rule, writes } = await app.evaluate(() => globalThis.fake);
  assert.equal(writes.length, 1);
  assert.equal(rule.trigger_metadata.mention_total_limit, 5);
  assert.deepEqual(
    rule.actions.map((x) => x.type),
    [1, 2],
  );
  assert.equal(
    rule.actions[0].metadata.custom_message,
    "Please split that announcement",
  );
  assert.equal(rule.exempt_roles.length, 1);
  assert.equal(rule.exempt_channels.length, 1);
  assert.ok(
    !("exempt_channels" in writes[0]) && !("exempt_roles" in writes[0]),
  );
  await button("Protections").click();
  await button("Check again").click();
  await page.getByText(/Checked again against Discord/).waitFor();
  await card.getByText(/Now.*over 5 unique mentions/).waitFor();
  await card.getByText("Optional automatic timeout").click();
  await card.getByLabel("Seconds to silence").fill("60");
  await page.getByLabel("Update Club reminders").check();
  await button("Fix it for me · review in Migrate").click();
  await button("Preview security fixes").click();
  await page.getByLabel(/I approve the listed/).check();
  assert.ok(await button("Approve actual changes").isDisabled());
  await page.getByLabel(/I separately approve automatic/).check();
  await app.evaluate(({ dialog }) => {
    const normal = dialog.showMessageBox;
    dialog.showMessageBox = async (...args) => {
      if (args.at(-1).buttons.includes("Approve automatic timeouts"))
        return { response: 0 };
      return normal(...args);
    };
  });
  await button("Approve actual changes").click();
  await page.getByText(/Automatic timeouts declined/).waitFor();
  assert.equal(await app.evaluate(() => globalThis.fake.writes.length), 1);
  await button("Discard preview").click();
  await button("End visit & remove bot").click();
  await page.getByText(/Bot removal verified/).waitFor();
  console.log(
    "Packaged security profile passed with a custom rule, private alerts, preserved exemptions, verified approval and readback.",
  );
}

export async function botGuide(app, page) {
  const guild = await fictional(app);
  await app.evaluate(() => {
    const f = globalThis.fake;
    Object.assign(f, { other: false, top: true, approved: true });
    const base = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      const path = new URL(url).pathname.replace("/api/v10", "");
      if (path === "/guilds/" + f.guild) {
        const data = await (await base(url, init)).json();
        data.roles[0].permissions = "68608";
        data.roles.push({
          id: "555555555555555555",
          name: "Custom name",
          position: 1,
          managed: true,
          tags: { bot_id: "155149108183695360" },
          permissions: "16384",
        });
        return Response.json(data);
      }
      if (path.endsWith("/auto-moderation/rules"))
        return Response.json([
          {
            id: "999999999999999999",
            guild_id: f.guild,
            name: "Block spam",
            event_type: 1,
            trigger_type: 3,
            enabled: true,
            actions: [{ type: 1 }],
            exempt_roles: [],
            exempt_channels: [],
          },
        ]);
      if (path.endsWith("/channels") && init.method === "GET")
        return Response.json([
          {
            id: "777777777777777777",
            type: 4,
            name: "Entry",
            permission_overwrites: [],
          },
          {
            id: "888888888888888888",
            type: 0,
            name: "welcome",
            parent_id: "777777777777777777",
            permission_overwrites: [],
          },
        ]);
      return base(url, init);
    };
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.getByLabel("Server ID", { exact: true }).fill(guild);
  await page
    .getByLabel("Bot token", { exact: true })
    .fill("fictional".repeat(4));
  await page.getByLabel(/This bot is only/).check();
  await button("Start temporary visit").click();
  await button("Verify reaction and scan").click();
  await page.getByText(/Bot removal verified/).waitFor();
  assert.equal(await app.evaluate(() => globalThis.fake.leaves), 1);
  await button("Bot guides").click();
  await page.getByText(/Budget, websites and access/).click();
  await page.getByLabel("Allow an external verification website").check();
  const summary = page.locator(".handoff ol");
  assert.match(await summary.innerText(), /Discord AutoMod · Prepared/);
  assert.match(await summary.innerText(), /Dyno · installed/);
  const current =
    Date.now() >= Date.parse("2026-12-13") &&
    Date.now() < Date.parse("2027-03-12");
  assert.match(
    await summary.innerText(),
    current ? /Evaluate Captcha.bot/ : /Manual/,
  );
  const card = page
    .locator(".handoff section")
    .filter({ hasText: "Room for Send a custom greeting" });
  await card.getByLabel(/I checked this application/).check();
  if (current) {
    await card.getByLabel(/I finished setup/).check();
    await card.getByLabel(/I confirmed the helper left/).check();
  } else assert.ok(await card.getByLabel(/I finished setup/).isDisabled());
  await card.getByLabel(/I confirmed another service/).check();
  assert.ok(await card.getByLabel(/I confirmed the helper left/).isDisabled());
  await card.getByLabel(/How to handle/).selectOption("Research");
  await card.getByLabel(/Compare providers/).selectOption("ProBot");
  await card.getByText("Setup, member test and removal").click();
  if (current) {
    await card.getByText(/Under member join messages/).waitFor();
    assert.match(await card.innerText(),/Research Only · Reviewed .*Way back/);
  }
  assert.match(await summary.innerText(), /Evaluate ProBot/);
  assert.ok(await card.getByLabel(/I confirmed the helper left/).isDisabled());
  await page.getByText(/Saved locally/).waitFor();
  console.log(
    "Fictional visit, removal, native spam, installed welcome and missing verification passed",
  );
}
