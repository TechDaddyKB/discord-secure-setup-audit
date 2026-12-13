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
  page.setDefaultTimeout(5000);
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
