import assert from "node:assert/strict";
import { join } from "node:path";
export async function exchange({
  launch,
  stop,
  root,
  localPassword,
  saveTo,
  readFrom,
}) {
  const local = join(root, "author"),
    plan = join(root, "share.vault"),
    reply = join(root, "reply.vault");
  const pass = "private owner passphrase",
    password = "fictional review password";
  let page = await launch(local);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const filePass = () =>
    page.getByLabel("Portable file password").fill(password);
  await localPassword(page, pass);
  await button("Explore a sample audit").click();
  await page.getByText(/Saved locally/).waitFor();
  await button("Project").click();
  await page.getByLabel("Owner notes").fill("Personal note kept offline");
  await page.getByText(/Saved locally/).waitFor();
  await filePass();
  await page.getByText("Share a sanitized plan").click();
  assert.equal(
    await page.getByLabel("Who will review it?").inputValue(),
    "External Consultant",
  );
  await page.getByLabel("Who will review it?").selectOption("Anonymous Review");
  const outgoing = JSON.parse(
    await page.getByLabel("Share preview").inputValue(),
  );
  assert.doesNotMatch(
    JSON.stringify(outgoing),
    /Personal note|old-reports|Member"|Moderator/,
  );
  await saveTo(plan);
  await button("Save review").click();
  await page.getByText(/Plan exported/).waitFor();
  await page.getByText(/Saved locally/).waitFor();
  await stop();
  page = await launch(join(root, "reviewer"));
  await localPassword(page, "local reviewer passphrase");
  await readFrom(plan);
  await filePass();
  await button("Open encrypted file").click();
  await page.getByText("Offline review", { exact: true }).waitFor();
  await button("Security audit").click();
  await button("Category policies").click();
  const cat = outgoing.draft.rooms.find(
    (x) => x.id === outgoing.draft.rooms.at(-1).parent_id,
  );
  await page
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption(cat.id);
  await page.getByText("Edit this category and its synced rooms").click();
  await page.getByLabel("Whose access?").selectOption({ label: "Role 1" });
  await page.getByLabel("Advanced room permissions").check();
  await page.getByLabel(/Attach files/).selectOption("Deny");
  await button("Visual editor").click();
  page.on("dialog", (d) => d.accept());
  await page
    .locator("article")
    .filter({ hasText: "#" + outgoing.draft.rooms.at(-1).name })
    .getByRole("combobox")
    .selectOption(cat.id);
  await page.getByLabel(/I understand who could read/).check();
  await page.getByRole("button", { name: "Keep proposed change" }).click();

  await button("Project").click();
  assert.equal(await page.getByLabel("Bot token", { exact: true }).count(), 0);
  await page.getByLabel("Review comments").fill("Please review uploads.");
  await page.getByText(/Saved locally/).waitFor();
  await filePass();
  assert.doesNotMatch(
    await page.getByLabel("Share preview").inputValue(),
    /Personal note|old-reports|private-audit/,
  );
  await saveTo(reply);
  await button("Save return review").click();
  await page.getByText(/Review returned to an encrypted file/).waitFor();
  await stop();
  page = await launch(local);
  await localPassword(page, pass);
  await button("Resume last project").click();
  await button("Project").click();
  await filePass();
  await readFrom(reply);
  await button("Open returned review").click();
  await page.getByText(/Reviewer comments · Please review uploads/).waitFor();
  await page.getByLabel(/Member · Attach files/).check();
  await page.getByLabel(/Move or sync old-reports/).waitFor();
  await button("Accept 1 and reject 2").click();
  await page.getByText(/Review recorded/).waitFor();
  await page.getByText(/Saved locally/).waitFor();
  assert.equal(
    await page.getByLabel("Owner notes").inputValue(),
    "Personal note kept offline",
  );
  await button("Compare").click();
  assert.equal(await page.getByText(/History risk · Member/).count(), 0);
  await button("Security audit").click();
  await button("Category policies").click();
  await page
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption({ label: "Community" });
  await page.getByText("Edit this category and its synced rooms").click();
  await page.getByLabel("Whose access?").selectOption({ label: "Member" });
  await page.getByLabel("Advanced room permissions").check();
  assert.equal(await page.getByLabel(/Attach files/).inputValue(), "Deny");
  await stop();
  console.log(
    "Packaged offline collaboration passed across two profiles and an owner restart.",
  );
}
