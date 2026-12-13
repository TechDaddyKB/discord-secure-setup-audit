import { auditScreen, keyboardWalk } from "./accessibility.mjs";
import { planServer, verifyDesign } from "./planner.mjs";
import { _electron } from "playwright-core";
import {
  readFileSync,
  realpathSync,
  mkdtempSync,
  rmSync,
  readdirSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
const executablePath = readFileSync("out/executable.txt", "utf8").trim();
const root = mkdtempSync(join(tmpdir(), "packaged-test-"));
const fallback = process.argv.includes("--fallback");
const local = join(root, "local");
let app;
async function launch(profile) {
  const args = [
    "--user-data-dir=" + profile,
    "--disable-background-networking",
  ];
  if (process.platform === "linux")
    args.push("--password-store=" + (fallback ? "basic" : "gnome-libsecret"));
  app = await _electron.launch({
    executablePath,
    args,
    chromiumSandbox: true,
    timeout: 45000,
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  await page
    .getByText("Encrypted projects & backups", { exact: true })
    .waitFor();
  const config = await app.evaluate(({ app, BrowserWindow, safeStorage }) => {
    const w = BrowserWindow.getAllWindows()[0];
    const prefs = w.webContents.getLastWebPreferences();
    return {
      packaged: app.isPackaged,
      backend:
        process.platform === "linux"
          ? safeStorage.getSelectedStorageBackend()
          : process.platform,
      sandbox: prefs.sandbox,
      isolation: prefs.contextIsolation,
      node: prefs.nodeIntegration,
      path: app.getPath("userData"),
    };
  });
  console.log(config);
  assert.equal(realpathSync(config.path), realpathSync(profile));
  assert.ok(
    config.packaged && config.sandbox && config.isolation && !config.node,
  );
  assert.equal(await page.evaluate(() => typeof window.require), "undefined");
  assert.equal(await page.evaluate(() => typeof window.process), "undefined");
  const status = await page.evaluate(() => window.desktop.call("status"));
  console.log("Secure storage", status.secure);
  assert.equal(status.secure, !fallback);
  await page.context().setOffline(true);
  await app.evaluate(({ dialog }) => {
    globalThis.requests = 0;
    globalThis.fetch = async () => {
      globalThis.requests++;
      throw Error("Offline");
    };
    const original = dialog.showMessageBox;
    dialog.showMessageBox = async () => {
      dialog.showMessageBox = original;
      return { response: 0 };
    };
  });
  await assert.rejects(
    page.evaluate(() =>
      window.desktop.call(
        "connect",
        "fictional".repeat(4),
        "123456789012345678",
        15,
        false,
      ),
    ),
    /canceled before contacting/,
  );
  await assert.rejects(
    page.evaluate(() => window.desktop.call("apply")),
    /Unsupported action/,
  );

  return page;
}
const recoveryFile = join(root, "recovery.txt");
const archive = join(root, "portable.vault");
const portable = "fictional portable passphrase";
const password = fallback ? "fictional local passphrase" : "";
async function saveTo(path) {
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ filePath, canceled: false });
  }, path);
}
async function readFrom(path) {
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({
      filePaths: [path],
      canceled: false,
    });
  }, path);
}
async function localPassword(page, value) {
  const field = page.getByLabel("Local passphrase");
  if (!(await field.isVisible()))
    await page
      .getByText("Encrypted projects & backups", { exact: true })
      .click();
  await field.fill(value);
}
async function compare(page) {
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  for (const line of [
    "old-reports → Community · review access",
    "History risk · Member could read older messages in old-reports. Create a fresh channel instead.",
    "Member gains old-reports",
    "Member can now post in old-reports",
  ]) {
    await page.getByText(line, { exact: true }).waitFor();
  }
  await page.getByText(/Saved locally/).waitFor();
}
async function stop() {
  assert.equal(await app.evaluate(() => globalThis.requests), 0);
  await app.close();
  app = undefined;
}
try {
  await (
    await import("./first-owner.mjs")
  ).firstOwner({
    launch,
    stop,
    desktop: () => app,
    profile: join(root, "first-owner"),
    password,
    localPassword,
  });
  let page = await launch(local);
  if (fallback) {
    await page.getByText("Explore a sample audit").click();
    await page.getByText(/Unsaved ·/).waitFor();
    assert.ok(!readdirSync(local).some((x) => x.endsWith(".vault")));
    await page.getByRole("button", { name: "Project", exact: true }).click();
    await localPassword(page, password);
    await page.getByText("Enable encrypted saving").click();
  } else await page.getByText("Explore a sample audit").click();
  await page.getByText(/Saved locally/).waitFor();
  await app.evaluate(({ app }) => {
    app.once("browser-window-created", (_, sheet) => {
      sheet.webContents.print = (options, done) => {
        const html = decodeURIComponent(sheet.webContents.getURL());
        globalThis.printed =
          !options.silent &&
          html.includes("TDD2-") &&
          html.includes("Keep this sheet private") &&
          !html.includes("old-reports");
        done(false, "Canceled");
      };
    });
  });
  await page.getByRole("button", { name: "Print recovery key" }).click();
  await page.getByText("No key created. Try again or skip.").waitFor();
  assert.equal(await app.evaluate(() => globalThis.printed), true);
  await page.getByText("Skip for now").click();
  await page.getByRole("button", { name: "Project", exact: true }).click();
  await saveTo(recoveryFile);
  await page.getByRole("button", { name: "Save recovery key" }).click();
  await page
    .getByText("Recovery enabled. Store your key and file separately.")
    .waitFor();
  assert.ok(existsSync(recoveryFile));
  await page.getByText("Visual editor").click();
  page.on("dialog", (d) => d.accept());
  await page
    .locator("article")
    .filter({ hasText: "#old-reports" })
    .getByRole("combobox")
    .selectOption({ label: "Community" });
  const keep = page.getByRole("button", { name: "Keep proposed change" });
  assert.ok(await keep.isDisabled());
  await page
    .getByRole("button", { name: "Create an empty room instead" })
    .waitFor();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel" })
    .click();
  await page
    .locator("article")
    .filter({ hasText: "#old-reports" })
    .getByRole("combobox")
    .selectOption({ label: "Community" });
  assert.ok(await keep.isDisabled());
  await page.getByLabel(/I understand who could read/).check();
  await page.getByRole("button", { name: "Keep proposed change" }).click();

  await compare(page);
  await stop();
  const path = join(
    local,
    readFileSync(join(local, "last"), "utf8") + ".vault",
  );
  const text = readFileSync(path, "utf8");
  const code = readFileSync(recoveryFile, "utf8").split("\n")[2];
  assert.equal(JSON.parse(text).header.system, !fallback);
  assert.ok(!text.includes("old-reports") && !text.includes(code));
  page = await launch(local);
  await localPassword(page, password);
  await page.getByText("Resume last project").click();
  await compare(page);
  await page.getByRole("button", { name: "Project", exact: true }).click();
  await saveTo(archive);
  await page.getByLabel("Portable file password").fill(portable);
  await page.getByRole("button", { name: "Export encrypted backup" }).click();
  await page.getByText("Encrypted backup exported.").waitFor();
  await stop();
  page = await launch(join(root, "other"));
  await localPassword(page, "another account password");
  await readFrom(path);
  await page.getByText("Recover a project").click();
  await page.getByLabel("Recovery key", { exact: true }).fill(code);
  await page.getByText("Choose surviving project file").click();
  await compare(page);
  assert.ok(readFileSync(path, "utf8") === text);
  await page.getByText("← Projects").click();
  await localPassword(page, "new project password");
  await readFrom(archive);
  await page.getByLabel("Portable file password").fill(portable);
  await page.getByText("Open encrypted file").click();
  await compare(page);
  await stop();
  await (
    await import("./review.mjs")
  ).exchange({ launch, stop, root, localPassword, saveTo, readFrom });
  page = await launch(join(root, "visits"));
  await localPassword(page, "practice account password");
  const profile = join(root, "visits");
  const full = join(root, "recovery.vault");
  let expires;
  await (
    await import("./visits.mjs")
  ).visits(app, page, async () => {
    const label = page.getByText(/1 previous assignment/);
    expires = await label.innerText();
    const names = readdirSync(profile).filter((n) => n.endsWith(".undo"));
    assert.equal(names.length, 1);
    assert.doesNotMatch(
      readFileSync(join(profile, names[0]), "utf8"),
      /555555555555555555|secret-name/,
    );
    await page.getByText("Remove member sample", { exact: true }).click();
    await page.getByText(/Saved locally/).waitFor();
    await label.waitFor();
    await page.getByLabel("Export type").selectOption("full");
    await saveTo(full);
    await page.getByLabel("Portable file password").fill(portable);
    await page.getByRole("button", { name: "Export encrypted backup" }).click();
    await page.getByText("Encrypted backup exported.").waitFor();
    assert.doesNotMatch(
      readFileSync(full, "utf8"),
      /555555555555555555|secret-name/,
    );
  });
  // Stop the disposable app without the BrowserWindow close event to model
  // a power loss. The transport is still the in-memory practice fixture.
  const closed = app.waitForEvent("close");
  await app
    .evaluate(({ app }) => setImmediate(() => app.exit(0)))
    .catch(() => {});
  await closed;
  assert.ok(existsSync(join(profile, "visit-open")));
  page = await launch(profile);
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBoxSync = () => 0;
  });
  await page.getByText(/An earlier visit may not have ended/).waitFor();
  assert.equal(
    (await page.evaluate(() => window.desktop.call("status"))).minutes,
    0,
  );
  assert.equal(
    await page.getByLabel("Bot token", { exact: true }).inputValue(),
    "",
  );
  console.log(
    "Verified restart warning, remembered disabled timer and no retained token.",
  );
  await stop();
  const restored = join(root, "full-import");
  page = await launch(restored);
  await localPassword(page, "second machine passphrase");
  await readFrom(full);
  await page.getByLabel("Portable file password").fill(portable);
  await page.getByText("Open encrypted file").click();
  await page.getByText(/Saved locally/).waitFor();
  await page.getByRole("button", { name: "Project", exact: true }).click();
  assert.equal(
    await page.getByText(/1 previous assignment/).innerText(),
    expires,
  );
  page.once("dialog", (d) => d.accept());
  await page.getByText("Delete undo records", { exact: true }).click();
  await page.getByText("Local undo records deleted.").waitFor();
  assert.equal(
    readdirSync(restored).filter((n) => n.endsWith(".undo")).length,
    0,
  );
  assert.ok(existsSync(full));
  await page.getByRole("button", { name: "Guided", exact: true }).click();
  await page.getByText("Create separate offline draft").click();
  await page.getByText(/Separate offline draft/).waitFor();
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page.getByText("Compare category history access").click();
  await page.getByText("Proposed access", { exact: true }).waitFor();
  await auditScreen(page, "Category access comparison");
  await page.getByText(/Saved locally/).waitFor();
  assert.equal(
    readdirSync(restored).filter((n) => n.endsWith(".vault")).length,
    2,
  );
  await page
    .getByRole("button", { name: "Visual editor", exact: true })
    .click();
  await page.getByText("Add categories and roles").waitFor();
  console.log("Separate offline draft preserved the Check Only project.");
  await stop();
  console.log(
    "Packaged full recovery import, original expiration and deletion passed.",
  );
  console.log(
    "Packaged offline preview, restart, recovery and portable import passed.",
  );
  const designProfile = join(root, "combined-plan");
  page = await launch(designProfile);
  await localPassword(page, password);
  await planServer(page);
  await stop();
  page = await launch(designProfile);
  await localPassword(page, password);
  await verifyDesign(page);
  await stop();
  console.log(
    "Packaged template consolidation, offline redesign and restart passed.",
  );
  page = await launch(join(root, "migration"));
  await localPassword(page, password);
  const kit = join(root, "emergency.kit");
  await saveTo(kit);
  const { migration } = await import("./visits.mjs");
  const interrupted = await migration(app, page);
  assert.ok(existsSync(kit) && existsSync(kit + ".html"));
  await stop();
  interrupted[1].permission_overwrites[0].deny = String(
    BigInt(interrupted[1].permission_overwrites[0].deny) | 65536n,
  );
  page = await launch(join(root, "kit-recovery"));
  await localPassword(page, password);
  await readFrom(kit);
  await migration(app, page, interrupted);
  await stop();
  page = await launch(join(root, "protections"));
  await localPassword(page, password);
  await (await import("./visits.mjs")).protections(app, page);
  await stop();
  page = await launch(join(root, "bots"));
  await auditScreen(page, "Projects");
  await localPassword(page, password);
  {
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Explore a sample audit").click();
    await page.getByText(/Saved locally/).waitFor();
    await button("Skip for now").click();
    await keyboardWalk(page);
    await button("Membership").click();
    const existing = page.getByRole("combobox", {
      name: "Existing members",
      exact: true,
    });
    const helpChoice = page.getByRole("combobox", {
      name: "If verification fails",
      exact: true,
    });
    assert.equal(await existing.inputValue(), "Phase in · return visit");
    assert.equal(await helpChoice.inputValue(), "Manual staff approval");
    for (const choice of [
      "Verify everyone",
      "Keep current access",
      "Verify selected groups",
      "Phase in · resident bot",
      "Phase in · return visit",
    ]) {
      await existing.selectOption(choice);
      assert.equal(await existing.inputValue(), choice);
    }
    for (const choice of [
      "Ticket service",
      "External contact",
      "Wait for recovery",
      "Manual staff approval",
    ]) {
      await helpChoice.selectOption(choice);
      assert.equal(await helpChoice.inputValue(), choice);
    }
    await page.getByText(/A date alone does nothing/).waitFor();
    await page.getByText(/Saved locally/).waitFor();
    await button("Bot guides").click();
    await page.getByText(/Budget, websites and access/).click();
    await page.getByLabel("Allow an external verification website").check();
    const panel = page.locator(".handoff");
    await panel
      .getByText(/Discord AutoMod/)
      .first()
      .waitFor();
    const welcome = page.getByLabel("Room for Send a custom greeting");
    assert.match(
      await welcome.locator("option:checked").innerText(),
      /#welcome/,
    );
    await page
      .getByLabel("How to handle Send a custom greeting")
      .selectOption("Manual");
    await panel.getByText(/Compare 15 candidates/).click();
    assert.equal(await panel.locator("article").count(), 15);
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    for (const [title, name] of [
      ["Save private setup book", "owner"],
      ["Save shareable checklist", "share"],
    ]) {
      const path = join(root, name + ".html");
      await saveTo(path);
      await button(title).click();
      await page.getByText(/Open the HTML file/).waitFor();
      const text = readFileSync(path, "utf8");
      assert.match(text, /Stop spam/);
      if (name === "owner") assert.match(text, /Lantern Club/);
      else assert.doesNotMatch(text, /Lantern Club|#welcome|Dyno|Captcha.bot/);
    }
    await page.getByText(/Saved locally/).waitFor();
    console.log("Private guide and separate checklist passed");
  }
  await stop();
  page = await launch(join(root, "bot-visit"));
  await localPassword(page, password);
  await (await import("./visits.mjs")).botGuide(app, page);
  await stop();
} finally {
  await app?.close();
  rmSync(root, { recursive: true, force: true });
}
