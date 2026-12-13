// Only called with isolated fictional profiles. Do not load the audit library
// in the shipped app or include field values in failure reports.
import assert from "node:assert/strict";
import axe from "axe-core";

export async function auditScreen(page, name) {
  if (!(await page.evaluate(() => !!window.axe)))
    await page.evaluate(axe.source);
  const result = await page.evaluate(async () => {
    const report = await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
      resultTypes: ["violations", "incomplete"],
    });
    // A sticky header can cover off-screen text during a whole-page scan.
    // Recheck each unresolved element in view. Never discard a failure.
    const contrast = report.incomplete.find(
      (rule) => rule.id === "color-contrast",
    );
    let remaining = 0;
    if (contrast) {
      const origin = [scrollX, scrollY];
      for (const node of contrast.nodes) {
        const target =
          node.target.length === 1 &&
          typeof node.target[0] === "string" &&
          document.querySelector(node.target[0]);
        if (!target) {
          remaining++;
          continue;
        }
        target.scrollIntoView({ block: "center" });
        await new Promise((done) => requestAnimationFrame(done));
        const repeat = await window.axe.run(target, {
          runOnly: ["color-contrast"],
        });
        report.violations.push(...repeat.violations);
        if (!repeat.passes.length || repeat.incomplete.length) remaining++;
      }
      scrollTo(...origin);
    }
    return {
      contrast: contrast ? [contrast.nodes.length, remaining] : undefined,
      passed: report.passes.length,
      violations: report.violations.map((rule) => [
        rule.id,
        rule.nodes.map((node) => node.target),
      ]),
      review: report.incomplete
        .filter((rule) => rule !== contrast || remaining)
        .map((rule) => rule.id),
    };
  });
  if (result.contrast)
    console.log(name, "contrast rechecked and unresolved", ...result.contrast);
  assert.ok(result.passed > 0, name + " had no completed checks");
  assert.deepEqual(
    result.violations,
    [],
    name + " · " + JSON.stringify(result.violations),
  );
  console.log(
    "Accessibility",
    name,
    result.passed,
    "rules passed. Manual checks:",
    result.review.join(", ") || "none flagged",
  );
}
export async function keyboardWalk(page) {
  const nav = page.getByRole("navigation", { name: "Server project" });
  const buttons = nav.getByRole("button");
  const labels = await buttons.allInnerTexts();
  assert.deepEqual(labels, [
    "Guided",
    "Visual editor",
    "Compare",
    "Security audit",
    "Protections",
    "Bot guides",
    "Membership",
    "Messages",
    "Project",
  ]);
  await buttons.nth(1).focus();
  await page.keyboard.press("Shift+Tab");
  for (const [i, name] of labels.entries()) {
    if (i) await page.keyboard.press("Tab");
    const button = buttons.nth(i);
    assert.ok(
      await button.evaluate(
        (b) =>
          document.activeElement === b &&
          getComputedStyle(b).outlineStyle !== "none",
      ),
      "Missing keyboard focus on " + name,
    );
    await page.keyboard.press("Enter");
    await nav
      .getByRole("button", { name, exact: true, pressed: true })
      .waitFor();
    assert.equal(await nav.locator('button[aria-pressed="true"]').count(), 1);
    await auditScreen(page, name);
  }
  await page.keyboard.press("Shift+Tab");
  assert.ok(await buttons.nth(7).evaluate((b) => document.activeElement === b));
  await page.keyboard.press("Space");
  await nav.getByRole("button", { name: "Messages", pressed: true }).waitFor();
}
