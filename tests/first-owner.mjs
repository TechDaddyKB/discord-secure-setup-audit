import assert from "node:assert/strict";
import { auditScreen } from "./accessibility.mjs";

// This rehearsal exercises the controls. Only people can evaluate comprehension.
export async function firstOwner({
  launch,
  stop,
  profile,
  password,
  localPassword,
  desktop,
}) {
  let page = await launch(profile);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const combo = (name) => page.getByRole("combobox", { name, exact: true });
  const press = (k) => page.keyboard.press(k);
  const focused = (locator) =>
    locator.evaluate((x) => x === document.activeElement);
  const saved = () =>
    page.getByText("Saved locally · encrypted", { exact: true }).waitFor();
  const checkWidth = async (label) =>
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
      label + " horizontal overflow",
    );
  await localPassword(page, password);
  await button("Explore a sample audit").press("Enter");
  await saved();
  assert.ok(await focused(page.getByRole("heading", { name: "Lantern Club" })));
  await desktop().evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].setSize(800, 600),
  );
  const zoom = (keyCode) =>
    desktop().evaluate(({ BrowserWindow }, keyCode) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.focus();
      const modifiers = [process.platform === "darwin" ? "meta" : "control"];
      for (const type of ["keyDown", "keyUp"])
        w.webContents.sendInputEvent({ type, keyCode, modifiers });
    }, keyCode);
  const ratio = await page.evaluate(() => devicePixelRatio);
  for (let i = 0; i < 10; i++) await zoom("=");
  await page.waitForFunction((r) => devicePixelRatio >= 1.98 * r, ratio);
  await checkWidth("Guided at 200%");
  await page.getByText("Help and shortcuts", { exact: true }).press("Enter");
  await page.getByText(/A scan reads settings/).waitFor();
  await page.getByText("Help and shortcuts", { exact: true }).press("Enter");
  await button("Bot guides").press("Enter");
  await page.getByText(/Check #ask-for-help/).waitFor();
  await checkWidth("Bot guides at 200%");
  await button("Visual editor").press("Enter");
  const old = combo("Move and sync #old-reports in Community");
  await checkWidth("Editor at 200%");
  await old.focus();
  await old.selectOption({ label: "Community" });
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  assert.ok(
    await focused(
      dialog.getByRole("heading", { name: "Protect older conversations" }),
    ),
  );
  const member = dialog
    .getByRole("article")
    .filter({
      has: page.getByRole("heading", { name: "Member", exact: true }),
    });
  assert.match(
    await member.innerText(),
    /Before · Hidden.*After · Can read new messages. Can post. Can read old messages./s,
  );
  assert.ok(await button("Keep proposed change").isDisabled());
  await auditScreen(page, "History decision");
  assert.ok(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
  await press("Tab");
  assert.ok(await focused(button("Create an empty room instead")));
  await press("Tab");
  assert.ok(await focused(page.getByLabel(/I understand who could read/)));
  await press("Tab");
  assert.ok(await focused(button("Cancel")));
  assert.ok(
    await button("Cancel").evaluate((b) => {
      const r = b.getBoundingClientRect();
      return b.contains(
        document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
      );
    }),
    "Focused cancellation must be visible",
  );
  await press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.ok(await focused(old), "Cancel should restore focus to the room");
  await zoom("0");
  await page.waitForFunction(
    (r) => Math.abs(devicePixelRatio - r) < 0.02,
    ratio,
  );
  await button("Guided").press("Enter");
  await combo("Strategy").selectOption("Custom Scope");
  await page.getByLabel("#announcements", { exact: true }).press("Space");
  await button("Accept in draft").press("Enter");
  await page
    .getByRole("dialog")
    .getByRole("heading", { name: "Member", exact: true })
    .waitFor();
  assert.match(
    await page.getByRole("dialog").innerText(),
    /After · Can read new messages. Cannot post. Can read old messages./,
  );
  await button("Defer change").press("Enter");
  await page.getByText(/1 skipped/).waitFor();
  await saved();
  await stop();
  page = await launch(profile);
  await localPassword(page, password);
  await button("Resume last project").press("Enter");
  await button("Compare").press("Enter");
  await page.getByText(/Skipped · Where should #announcements/).waitFor();
  assert.equal(await page.getByText(/News · New category/).count(), 0);
  await button("Resume questions").press("Enter");
  await page.getByText("Revisit decisions", { exact: true }).press("Enter");
  await button("Skipped · Where should #announcements go?").press("Enter");
  await button("Accept in draft").press("Enter");
  await page.getByLabel(/Include these additional areas/).press("Space");
  await button("Keep proposed change").press("Enter");
  await button("Compare").press("Enter");
  await page.getByText("News · New category").waitFor();
  page.once("dialog", (d) => d.accept());
  await button("Restore starting layout").press("Enter");
  if (await page.getByRole("dialog").count())
    await button("Keep proposed change").press("Enter");
  await page.getByText("News · New category").waitFor({ state: "hidden" });
  await saved();
  await stop();
  page = await launch(profile);
  await localPassword(page, password);
  await button("Resume last project").press("Enter");
  await button("Compare").press("Enter");
  const trees = page.locator(".plan-tree");
  await trees.last().getByText("#announcements", { exact: true }).waitFor();
  assert.equal(await trees.count(), 2);
  assert.equal(
    (await trees.first().innerText()).split("\n").slice(1).join("\n"),
    (await trees.last().innerText()).split("\n").slice(1).join("\n"),
  );
  await stop();
  console.log(
    "Fictional owner rehearsal passed including 200% zoom, decline, deferral, restart and restored layout",
  );
}
