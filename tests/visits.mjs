import assert from "node:assert/strict";
// This runs in a disposable packaged app profile. No Discord credentials,
// requests, real server data, timing shortcuts or production test hooks.
async function fictional(app) {
  const id = "111111111111111111";
  await app.evaluate(({ dialog }, guild) => {
    dialog.showMessageBoxSync = () => 0;
    dialog.showMessageBox = async () => ({ response: 1 });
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
        return Response.json({ id: "bot", owner: { id: "owner" } });
      if (path === "/users/@me") return Response.json({ id: "bot", bot: true });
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
              tags: { bot_id: "bot" },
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
      if (path.endsWith("/members"))
        return Response.json([
          {
            user: { id: "555555555555555555", username: "secret-name" },
            roles: ["666666666666666666"],
          },
        ]);
      if (path.endsWith("/members/bot"))
        return Response.json({ roles: ["helper"] });
      if (path === "/users/@me/channels") return Response.json({ id: "dm" });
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
  await page.getByText("Verify reaction and scan").click();
  await page.getByText(/Waiting for the owner/).waitFor();
  await app.evaluate(() => {
    globalThis.fake.approved = true;
  });
  await page.getByText("Verify reaction and scan").click();
  await page.getByText(/Bot removal verified/).waitFor();
  await page.getByRole("heading", { name: "River Club" }).waitFor();
  await page.getByText(/Saved locally/).waitFor();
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
  } else {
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
