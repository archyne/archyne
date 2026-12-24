/**
 * Railroad diagrams on the canvas:
 *
 *   - New… → Railroad diagram draws each rule its own track, one under the
 *     other, terminals in rounded boxes;
 *   - a rule picked: renamed (every nonterminal naming it with it), its
 *     definition rewritten — the track follows;
 *   - Enter adds a rule after it, Alt+↑ moves it up, Delete removes it;
 *   - exported as drawn; no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-railroad-canvas.mts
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
        nodes: Array<{ id: string; selected?: boolean; data: { label: string } }>;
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
const ruleNode = async (page: Page, label: string) => {
  const id = await page.evaluate(
    (label) =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.data.label === label)?.id ?? "",
    label,
  );
  return page.locator(`.react-flow__node[data-id="${id}"]`);
};
const picked = (page: Page) =>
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
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("railroad");
  check("New… → Railroad diagram", await waitCode(page, /^railroad-beta\n/));
  await page.locator(".react-flow .rrc-rule").first().waitFor({ timeout: 20000 });
  check("a track per rule", (await page.locator(".react-flow .rrc-rule").count()) === 3);
  const d = (await (await ruleNode(page, "digit")).boundingBox())!;
  const n = (await (await ruleNode(page, "number")).boundingBox())!;
  check("one under the other", n.y > d.y);
  check(
    "terminals in rounded boxes",
    (await (await ruleNode(page, "digit")).locator('rect[rx="10"]').count()) === 3,
  );
}

{
  console.log("A rule");
  await (await ruleNode(page, "digit")).click();
  const name = inspector(page).getByLabel("Name", { exact: true });
  await name.fill("figure");
  await name.blur();
  check(
    "renamed, and every nonterminal naming it",
    await waitCode(page, /\n {2}figure = choice[\s\S]*oneOrMore\(nonterminal\("figure"\)\)/),
    await code(page),
  );
  await settle(page);
  check("still picked", (await picked(page)) === "figure");
  const def = inspector(page).getByLabel("Definition");
  await def.fill('choice(terminal("0"), terminal("9"))');
  await def.blur();
  check(
    "its definition rewritten",
    await waitCode(page, /figure = choice\(terminal\("0"\), terminal\("9"\)\);/),
    await code(page),
  );
  await settle(page);
  check(
    "and the track follows",
    (await (await ruleNode(page, "figure")).locator('rect[rx="10"]').count()) === 2,
  );
  await page.keyboard.press("Enter");
  check(
    "Enter: a rule after it",
    await waitCode(page, /terminal\("9"\)\);\n {2}rule = terminal\("text"\);\n/),
    await code(page),
  );
  await settle(page);
  check("picked", (await picked(page)) === "rule");
  await page.keyboard.press("Alt+ArrowUp");
  check(
    "Alt+↑: up one",
    await waitCode(page, /\n {2}rule = terminal\("text"\);\n {2}figure =/),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Delete");
  check("Delete: gone", await waitCode(page, /^(?![\s\S]*rule = )/), await code(page));
  const url = await page.evaluate(() =>
    (window as unknown as TestWindow).__graphTest.exportWith({
      format: "svg",
      source: "canvas",
      background: "dark",
    }),
  );
  const svg = decodeURIComponent(url.replace(/^data:image\/svg\+xml[^,]*,/, ""));
  check("exported as drawn", svg.includes(">figure =</text>") && svg.includes(">9</text>"));
}

await page.screenshot({ path: "e2e-out/railroad-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("railroad");
    await p.locator(".react-flow .rrc-rule").first().waitFor({ timeout: 20000 });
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
    const none = await run();
    check(`nothing picked, ${theme}`, none.length === 0, none.join(", "));
    await (await ruleNode(p, "number")).click();
    const one = await run();
    check(`a rule picked, ${theme}`, one.length === 0, one.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(
  failed ? "\nSOME CASES FAIL" : "\nrailroad diagrams on the canvas behave as described",
);
process.exit(failed ? 1 : 0);
