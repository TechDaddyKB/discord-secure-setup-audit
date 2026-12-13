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
