/**
 * Git graphs on the canvas:
 *
 *   - New… → Git graph draws its commits on a lane per branch, with the
 *     steps listed beside it;
 *   - a commit picked: renamed, tagged, typed — staying picked; Enter adds a
 *     commit after it; a branch off it, going back to where it was; Alt+→
 *     moves it a step; another branch merged in; a copy cherry-picked onto
 *     another branch; deleted;
 *   - a branch picked: renamed in every step, a commit added on it;
 *   - the palette's Commit; undone like any other edit; exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-gitgraph-canvas.mts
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
  __graphTest: {
    ready(): boolean;
    exportWith(o: Record<string, unknown>): Promise<string>;
    store: {
      getState(): {
        code: string;
        nodes: Array<{ id: string; type: string; selected?: boolean; data: { label: string } }>;
      };
    };
  };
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
/** The canvas id of the commit (or, with `branch`, the branch label) called `name`. */
const idOf = (page: Page, name: string, type = "gtcommit") =>
  page.evaluate(
    ([name, type]) =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.type === type && n.data.label === name)?.id ?? "",
    [name, type],
  );
const node = async (page: Page, name: string, type = "gtcommit") =>
  page.locator(`.react-flow__node[data-id="${await idOf(page, name, type)}"]`);
const pickedLabel = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.selected)?.data.label ?? null,
  );
const inspector = (page: Page) => page.locator(".inspector").first();
const settle = (page: Page) => page.waitForTimeout(400);

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("gitgraph");
  check("New… → Git graph", await waitCode(page, /^gitGraph\n/));
  await page.locator(".react-flow .gtc-commit").first().waitFor({ timeout: 20000 });
  check("its commits", (await page.locator(".react-flow .gtc-commit").count()) === 6);
  check("a lane per branch", (await page.locator(".react-flow .gtc-branch").count()) === 2);
  check(
    "its links drawn",
    (await page.locator(".react-flow__edge-gtlink").count()) === 6,
    String(await page.locator(".react-flow__edge-gtlink").count()),
  );
  const main = (await (await node(page, "readme")).boundingBox())!;
  const feature = (await (await node(page, "login form")).boundingBox())!;
  check("feature's commits on a lane below main's", feature.y > main.y && feature.x > main.x);
  check(
    "the steps listed beside it",
    await page
      .locator(".git-editor")
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false),
  );
}

{
  console.log("A commit");
  await (await node(page, "readme")).click();
  const id = inspector(page).getByLabel("Id", { exact: true });
  check("picked, its id in the inspector", (await id.inputValue()) === "readme");
  await id.fill("docs");
  await id.blur();
  check("renamed", await waitCode(page, /\n {2}commit id: "docs"\n/), await code(page));
  await settle(page);
  check("and still picked", (await pickedLabel(page)) === "docs");
  const tag = inspector(page).getByLabel("Tag", { exact: true });
  await tag.fill("v0.1");
  await tag.blur();
  check("tagged", await waitCode(page, /commit id: "docs" tag: "v0.1"\n/), await code(page));
  await settle(page);
  await inspector(page).getByLabel("Type").selectOption("REVERSE");
  check(
    "its type set",
    await waitCode(page, /commit id: "docs" tag: "v0.1" type: REVERSE\n/),
    await code(page),
  );
  await settle(page);
  await (await node(page, "docs")).click();
  await page.keyboard.press("Enter");
  check(
    "Enter: a commit after it, on its branch",
    await waitCode(page, /type: REVERSE\n {2}commit\n {2}branch feature\n/),
    await code(page),
  );
  await settle(page);
  await (await node(page, "init")).click();
  await inspector(page).getByRole("button", { name: "Branch from here" }).click();
  check(
    "a branch off it, then back to where it was",
    await waitCode(
      page,
      /commit id: "init"\n {2}branch feature-2\n {2}checkout feature-2\n {2}commit\n {2}checkout main\n {2}commit id: "docs"/,
    ),
    await code(page),
  );
  await settle(page);
  check(
    "the new branch's lane drawn",
    (await page.locator(".react-flow .gtc-branch").count()) === 3,
  );
}

{
  console.log("Moving, merging, copying");
  await (await node(page, "hotfix")).click();
  await page.keyboard.press("Alt+ArrowLeft");
  check(
    "Alt+←: a step back, past the checkout — onto feature",
    await waitCode(
      page,
      /commit id: "validation"\n {2}commit id: "hotfix" type: HIGHLIGHT\n {2}checkout main\n/,
    ),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Alt+ArrowRight");
  check(
    "Alt+→: and back",
    await waitCode(page, /checkout main\n {2}commit id: "hotfix" type: HIGHLIGHT\n/),
    await code(page),
  );
  await settle(page);
  await (await node(page, "init")).click();
  check(
    "a branch made later is not offered at a commit before it",
    (await inspector(page).getByLabel("Cherry-pick onto").locator("option").count()) === 0,
  );
  await (await node(page, "docs")).click();
  await inspector(page).getByLabel("Cherry-pick onto").selectOption("feature-2");
  await inspector(page).getByRole("button", { name: "Cherry-pick", exact: true }).click();
  check(
    "a copy cherry-picked onto another branch",
    await waitCode(
      page,
      /type: REVERSE\n {2}checkout feature-2\n {2}cherry-pick id: "docs"\n {2}checkout main\n/,
    ),
    await code(page),
  );
  await settle(page);
  check(
    "shown with Mermaid's tag",
    (await page.locator(".react-flow .gtc-tag", { hasText: "cherry-pick:docs" }).count()) === 1,
  );
  await (await node(page, "hotfix")).click();
  await inspector(page).getByLabel("Merge in").selectOption("feature-2");
  await inspector(page).getByRole("button", { name: "Merge", exact: true }).click();
  check(
    "another branch merged in after it",
    await waitCode(page, /commit id: "hotfix" type: HIGHLIGHT\n {2}merge feature-2\n/),
    await code(page),
  );
  await settle(page);
  await (await node(page, "validation")).click();
  await inspector(page).getByRole("button", { name: "Delete commit" }).click();
  check("a commit deleted", await waitCode(page, /^(?![\s\S]*validation)/), await code(page));
}

{
  console.log("A branch");
  await settle(page);
  await (await node(page, "feature", "gtbranch")).click();
  const name = inspector(page).getByLabel("Name", { exact: true });
  check("picked, its name in the inspector", (await name.inputValue()) === "feature");
  await name.fill("auth");
  await name.blur();
  check(
    "renamed in every step",
    await waitCode(page, /branch auth\n {2}checkout auth\n[\s\S]*merge auth tag: "v1.0"/),
    await code(page),
  );
  await settle(page);
  await (await node(page, "auth", "gtbranch")).click();
  await inspector(page).getByRole("button", { name: "Commit on this branch" }).click();
  check("a commit added on it", await waitCode(page, /\n {2}checkout auth\n {2}commit\n$/));
}

{
  console.log("The palette, undo, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 20, y: 600 } });
  await page.locator(".palette").getByRole("button", { name: "Commit", exact: true }).click();
  check(
    "the palette's Commit, at the end",
    await waitCode(page, /checkout auth\n {2}commit\n {2}commit\n$/),
    await code(page),
  );
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /checkout auth\n {2}commit\n$/), await code(page));
  const url = await page.evaluate(() =>
    (window as unknown as TestWindow).__graphTest.exportWith({
      format: "svg",
      source: "canvas",
      background: "dark",
    }),
  );
  const svg = decodeURIComponent(url.replace(/^data:image\/svg\+xml[^,]*,/, ""));
  check(
    "exported as drawn: commits, lanes, names",
    (svg.match(/<g data-id="g\d+"/g) ?? []).length ===
      (await page.locator(".react-flow .gtc-commit").count()) && svg.includes(">auth</text>"),
  );
}

await page.screenshot({ path: "e2e-out/gitgraph-canvas-e2e.png" });

{
  console.log("Accessibility (axe, WCAG 2.2 AA)");
  const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  for (const theme of ["dark", "light"]) {
    const audit = await browser.newContext({
      viewport: { width: 1400, height: 1000 },
      bypassCSP: true,
    });
    const p = await audit.newPage();
    await p.addInitScript((theme) => localStorage.setItem("graph:theme", theme), theme);
    await p.goto(`${BASE}/`);
    await ready(p);
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("gitgraph");
    await p.locator(".react-flow .gtc-commit").first().waitFor({ timeout: 20000 });
    await p.addScriptTag({ path: axePath });
    const run = () =>
      p.evaluate(async () => {
        // @ts-expect-error axe is injected above, not imported.
        const results = await window.axe.run(
          { include: [".react-flow", ".inspector"] },
          { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] } },
        );
        return (results.violations as Array<{ id: string }>).map((v) => v.id);
      });
    await (await node(p, "hotfix")).click();
    const commit = await run();
    check(`a commit picked, ${theme}`, commit.length === 0, commit.join(", "));
    await (await node(p, "main", "gtbranch")).click();
    const branch = await run();
    check(`a branch picked, ${theme}`, branch.length === 0, branch.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\ngit graphs on the canvas behave as described");
process.exit(failed ? 1 : 0);
