/**
 * Git graphs' steps, edited as a list — in the inspector when nothing on the
 * canvas is picked, and as the editor of a file Mermaid refuses (see
 * e2e-gitgraph-canvas for the canvas):
 *
 *   - New… → Git graph opens one, drawn on the canvas, its steps listed,
 *     each with the branch it happens on;
 *   - a step's fields change its line and nothing else, and the drawing
 *     follows;
 *   - a new branch is made and switched to in one go; a merge offers the
 *     branch with something to merge;
 *   - a step Mermaid would refuse keeps the editor open, says which and why,
 *     and fixing it brings the drawing back;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-gitgraph.mts
 */
import { createRequire } from "node:module";
import { chromium, type Page } from "playwright";
import { BASE, CHANNEL } from "./env.mts";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

type TestWindow = {
  __graphTest: { ready(): boolean; store: { getState(): { code: string } } };
};
const ready = (page: Page) =>
  page.waitForFunction(
    () => (window as unknown as Partial<TestWindow>).__graphTest?.ready(),
    undefined,
    { timeout: 30000 },
  );
const code = (page: Page) =>
  page.evaluate(() => (window as unknown as TestWindow).__graphTest.store.getState().code);
const waitCode = (page: Page, test: RegExp) =>
  page
    .waitForFunction(
      (src) =>
        new RegExp(src).test(
          (window as unknown as TestWindow).__graphTest.store.getState().code,
        ),
      test.source,
      { timeout: 10000 },
    )
    .then(() => true)
    .catch(() => false);
const drawn = (page: Page, text: string) =>
  page
    .waitForFunction(
      (text) => document.querySelector(".react-flow")?.textContent?.includes(text),
      text,
      { timeout: 15000 },
    )
    .then(() => true)
    .catch(() => false);
const editor = (page: Page) => page.locator(".git-editor");
const lanes = (page: Page) => editor(page).locator(".git-lane").allTextContents();

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("gitgraph");
  check("New… → Git graph", await waitCode(page, /^gitGraph\n/));
  await editor(page).waitFor({ timeout: 20000 });
  check("its steps are listed", (await editor(page).locator(".git-step").count()) === 9);
  check(
    "each on the branch it happens on",
    JSON.stringify(await lanes(page)) ===
      JSON.stringify([
        "on main",
        "on main",
        "on main",
        "on feature",
        "on feature",
        "on feature",
        "on main",
        "on main",
        "on main",
      ]),
    JSON.stringify(await lanes(page)),
  );
  check("the canvas draws it", await drawn(page, "login form"));
}

{
  console.log("A step's fields");
  const tag = editor(page).getByLabel("Tag, step 8");
  await tag.fill("urgent");
  await tag.blur();
  check(
    "its line changes",
    await waitCode(page, /\n {2}commit id: "hotfix" type: HIGHLIGHT tag: "urgent"\n/),
    await code(page),
  );
  check("and nothing else", (await code(page)).includes('  commit id: "readme"\n'));
  await editor(page).getByLabel("Type, step 8").selectOption("REVERSE");
  check("its type", await waitCode(page, /hotfix" type: REVERSE tag/));
  check("the drawing follows", await drawn(page, "urgent"));
}

{
  console.log("New steps");
  await editor(page).getByRole("button", { name: "New branch" }).click();
  check(
    "a branch made and switched to in one go",
    await waitCode(page, /\n {2}branch feature-2\n {2}checkout feature-2\n$/),
    await code(page),
  );
  await editor(page).getByRole("button", { name: "Commit", exact: true }).click();
  check("a commit on it", await waitCode(page, /checkout feature-2\n {2}commit\n$/));
  await editor(page).getByRole("button", { name: "Switch branch" }).click();
  check("back to main", await waitCode(page, /\n {2}commit\n {2}checkout main\n$/));
  await editor(page).getByRole("button", { name: "Merge", exact: true }).click();
  check(
    "a merge of the branch just worked on",
    await waitCode(page, /checkout main\n {2}merge feature-2\n$/),
    await code(page),
  );
  check("drawn", await drawn(page, "feature-2"));
}

{
  console.log("A step Mermaid would refuse");
  // The new branch renamed onto one that exists: Mermaid refuses the file.
  const name = editor(page).getByLabel("New branch name, step 10");
  await name.fill("feature");
  await name.blur();
  check("is written", await waitCode(page, /\n {2}branch feature\n {2}checkout feature-2\n/));
  const step = (n: number) =>
    editor(page)
      .locator(".git-step")
      .nth(n - 1);
  check(
    "the editor stays open, the step marked with why",
    (await step(10).locator(".git-problem").textContent())!.includes("already exists"),
  );
  check(
    "and the steps it leaves stranded: the switch to it, and the merge of it",
    (await step(11).locator(".git-problem").textContent())!.includes("no branch “feature-2”") &&
      (await step(14).locator(".git-problem").textContent())!.includes("no branch “feature-2”"),
  );
  check(
    "summed up at the top",
    (await editor(page).locator(".git-warning").textContent())!.includes(": 3."),
    String(await editor(page).locator(".git-warning").textContent()),
  );
  check(
    "with Mermaid's own reason in the code panel",
    await page
      .getByText("Trying to create an existing branch")
      .first()
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false),
  );
  await name.fill("feature-2");
  await name.blur();
  check(
    "fixed, the warning goes and the drawing comes back",
    (await editor(page)
      .locator(".git-warning")
      .waitFor({ state: "detached", timeout: 10000 })
      .then(() => true)
      .catch(() => false)) && (await drawn(page, "feature-2")),
  );
}

await page.screenshot({ path: "e2e-out/gitgraph-e2e.png" });

{
  console.log("Accessibility (axe, WCAG 2.2 AA)");
  const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  for (const theme of ["dark", "light"]) {
    const audit = await browser.newContext({
      viewport: { width: 1400, height: 1100 },
      bypassCSP: true,
    });
    const p = await audit.newPage();
    await p.addInitScript((theme) => localStorage.setItem("graph:theme", theme), theme);
    // With a refused step, so the marked step and the summary are audited too.
    await p.goto(
      `${BASE}/?code=${encodeURIComponent('gitGraph\n  commit id: "a"\n  branch dev\n  checkout dev\n  commit\n  merge dev\n')}`,
    );
    await editor(p).locator(".git-problem").waitFor({ timeout: 20000 });
    await p.addScriptTag({ path: axePath });
    const violations = await p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document.querySelector(".git-editor"), {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`the steps, ${theme}`, violations.length === 0, violations.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\ngit graphs behave as described");
process.exit(failed ? 1 : 0);
