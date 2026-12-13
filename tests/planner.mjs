import assert from "node:assert/strict";
export async function planServer(page) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const select = (name) => page.getByRole("combobox", { name, exact: true });
  await page
    .getByLabel("Server name", { exact: true })
    .fill("Fictional Lantern Arcade");
  await select("Starting template").selectOption("Gaming Community");
  await page.getByText(/Combine templates ·/).click();
  await page.getByLabel("Streamer / Content Creator", { exact: true }).check();
  await button("Choose membership").click();
  assert.equal(
    await page.evaluate(() => document.activeElement?.textContent),
    "Welcome new members",
  );
  await page.getByLabel("Use Community Onboarding", { exact: true }).check();
  await select("Membership choice").selectOption("Hybrid");
  await button("Choose activities").click();
  await page.getByText(/Customize activities and services/).click();
  await page.getByLabel("Voice lounge", { exact: true }).check();
  const choice = select("Stream and event announcements");
  assert.ok(await button("Preview my plan").isDisabled());
  await choice.selectOption("Separate");
  await button("Preview my plan").click();
  const list = page.locator(".template-list");
  assert.match(await list.innerText(), /#event-announcements/);
  assert.match(await list.innerText(), /#stream-alerts/);
  await choice.selectOption("Share");
  assert.equal(await list.getByText(/^#rules ·/).count(), 1);
  assert.equal(await list.getByText(/^#announcements ·/).count(), 1);
  assert.doesNotMatch(
    await list.innerText(),
    /#stream-alerts|#event-announcements/,
  );
  await list.getByText(/#guild-leadership · Guild Lead/).waitFor();
  await list.getByText(/#subscriber-chat · Subscriber/).waitFor();
  await page.getByText(/Standard onboarding counts met/).waitFor();
  await button("Build my draft").click();
  await page
    .getByRole("heading", { name: "Fictional Lantern Arcade" })
    .waitFor();
  await page.getByText(/Saved locally/).waitFor();
  await button("Visual editor").click();
  const tree = page.locator(".tree");
  assert.equal(await tree.getByText("#rules", { exact: true }).count(), 1);
  assert.equal(
    await tree.getByText("#announcements", { exact: true }).count(),
    1,
  );
  await tree.getByText("#Voice lounge", { exact: true }).waitFor();
  await button("Guided").click();
  await select("Strategy").selectOption("Complete Redesign");
  await select("Role for Subscriber").selectOption("Subscriber");
  await select("Role for Guild Lead").selectOption("GuildLead");
  await choice.selectOption("Separate");
  await page.getByText(/Saved locally/).waitFor();
  await button("Compare").click();
  assert.equal(
    await page
      .locator(".plan-tree")
      .last()
      .getByText("#announcements", { exact: true })
      .count(),
    1,
  );
  assert.equal(
    await page
      .locator(".plan-tree")
      .last()
      .getByText(/stream-alerts|event-announcements/)
      .count(),
    0,
  );
}
export async function verifyDesign(page) {
  const select = (name) => page.getByRole("combobox", { name, exact: true });
  await page
    .getByRole("button", { name: "Resume last project", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Fictional Lantern Arcade" })
    .waitFor();
  assert.equal(await select("Strategy").inputValue(), "Complete Redesign");
  assert.equal(
    await select("Stream and event announcements").inputValue(),
    "Separate",
  );
  assert.equal(await select("Role for Subscriber").inputValue(), "Subscriber");
  assert.equal(await select("Role for Guild Lead").inputValue(), "GuildLead");
  await page.getByText("Original template and setup checklist").click();
  await page
    .locator(".template-list")
    .getByText(/^#announcements ·/)
    .waitFor();
}
