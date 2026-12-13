import { _electron } from "playwright-core";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const profile = mkdtempSync(join(tmpdir(), "setup-test-"));
const app = await _electron.launch({
  args: [".", "--user-data-dir=" + profile, "--password-store=basic"],
  timeout: 15000,
});
try {
  const page = await app.firstWindow();
  // Match the packaged walkthrough on slower virtual displays. Keep all
  // visibility and stability checks active before the first interaction.
  await page.bringToFront();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page
    .getByText("Encrypted projects & backups", { exact: true })
    .waitFor();
  if (!(await page.getByLabel("Local passphrase").isVisible()))
    await page
      .getByText("Encrypted projects & backups", { exact: true })
      .click();
  await page.getByLabel("Local passphrase").fill("fictional test project");
  await page.getByText("Explore a sample audit").click();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const strategy = page.getByRole("combobox", {
    name: "Strategy",
    exact: true,
  });
  await strategy.selectOption("Secure My Existing Layout");
  await page.getByRole("button", { name: "Skip this question" }).click();
  await page.getByText(/1 skipped/).waitFor();
  await strategy.selectOption("Custom Scope");
  await page.getByLabel("#announcements", { exact: true }).check();
  await page.getByText("Create News · sync #announcements").waitFor();
  await button("Accept in draft").click();
  await button("Defer change").click();
  await button("Compare").click();
  assert.equal(await page.getByText(/New category/).count(), 0);
  await page.getByText(/Skipped · Where should #announcements/).waitFor();
  await button("Resume questions").click();
  await page.getByText("Revisit decisions").click();
  await button("Skipped · Where should #announcements go?").click();
  await button("Accept in draft").click();
  assert.ok(await button("Keep proposed change").isDisabled());
  await page.getByLabel(/Include these additional areas/).check();
  await button("Keep proposed change").click();
  await button("Compare").click();
  await page.getByText("News · New category").waitFor();
  await page
    .locator(".plan-tree")
    .last()
    .getByText(/#announcements · Moved/)
    .waitFor();
  await button("Guided").click();
  await strategy.selectOption("Organize and Secure");
  await button("Visual editor").click();
  const intro = page
    .locator(".tree article")
    .filter({ hasText: "#introductions" });
  // The tree scrolls independently. Exercise the actual HTML drag handlers
  // without relying on the virtual display showing both endpoints at once.
  const staff = page.getByRole("button", { name: /^Staff · / });
  const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
  await intro.dispatchEvent("dragstart", { dataTransfer });
  await staff.dispatchEvent("dragover", { dataTransfer });
  await staff.dispatchEvent("drop", { dataTransfer });
  await intro.dispatchEvent("dragend", { dataTransfer });
  await dataTransfer.dispose();
  assert.match(
    await page.locator("dialog").innerText(),
    /#introductions → Staff/,
  );
  await button("Cancel").click();
  await intro.getByRole("combobox").selectOption({ label: "Staff" });
  assert.match(
    await page.locator("dialog").innerText(),
    /Proposed changes\s+introductions/,
  );
  await button("Keep proposed change").click();
  await button("Compare").click();
  await page
    .locator(".plan-tree")
    .last()
    .getByText(/#introductions · Moved/)
    .waitFor();
  await button("Guided").click();
  assert.equal(await strategy.inputValue(), "Organize and Secure");
  assert.equal(
    await page
      .getByRole("heading", { name: /Where should #introductions/ })
      .count(),
    0,
  );
  await button("Security audit").click();
  await page.getByLabel(/Review every role/).check();
  await page
    .getByLabel("Purposes for Member", { exact: false })
    .fill("Benefits, VIP");
  await page
    .locator("form")
    .filter({ hasText: "Purposes for Member" })
    .getByRole("button")
    .click();
  await page.getByText("Confirmed · Benefits, VIP").waitFor();
  await button("Who has access").click();
  await page.getByLabel("Room or category").selectOption({ label: "Staff" });
  await page.getByText(/Cannot see · Cannot read/).waitFor();
  await page.getByLabel("Moderator", { exact: true }).check();
  await page.getByText(/Can see · Can read/).waitFor();
  await button("Category policies").click();
  await button("Create shared template from role rules").click();
  await button("Confirm intended access").click();
  await page.getByText(/Approved purpose/).waitFor();
  await button("Audit history").click();
  await button("Save a draft report").click();
  await page.getByText(/Draft review · rules v/).waitFor();
  await page.getByText("Visual editor").click();
  page.on("dialog", (d) => d.accept());
  await page
    .locator("article")
    .filter({ hasText: "#old-reports" })
    .getByRole("combobox")
    .selectOption({ label: "Community" });
  await page.getByLabel(/I understand who could read/).check();
  await page.getByRole("button", { name: "Keep proposed change" }).click();

  await page.getByRole("button", { name: "Compare" }).click();
  await page
    .getByText(/History risk · Member/)
    .first()
    .waitFor();
  await page.getByText(/Saved locally/).waitFor();
  assert.deepEqual(errors, []);
  console.log("Desktop smoke passed");
} finally {
  await app.close();
  rmSync(profile, { recursive: true, force: true });
}
