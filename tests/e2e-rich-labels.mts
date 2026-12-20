/**
 * Bold and italic labels — Mermaid markdown strings — in a real browser:
 *
 *   - the canvas draws them, rather than printing the asterisks;
 *   - editing another node leaves them markdown strings in the file;
 *   - Ctrl+B in the on-canvas editor bolds the selection and makes the label
 *     a markdown string;
 *   - the inspector's checkbox says which a label is, and switches it.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-rich-labels.mts
 */
import { chromium, type Page } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

const DOC = `flowchart LR
  a["\`**Order** placed
_by the customer_\`"] --> b["Ship it"]
%% graph:positions {"a":{"x":0,"y":0},"b":{"x":300,"y":0}}
`;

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
const settle = (page: Page) => page.waitForTimeout(500);

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
await page.goto(codeUrl(DOC));
await ready(page);

console.log("Drawn");
const nodeA = page.locator('.react-flow__node[data-id="a"]');
await nodeA.waitFor({ timeout: 15000 });
check("bold is a <strong>", (await nodeA.locator("strong").textContent()) === "Order");
check("italic is an <em>", (await nodeA.locator("em").textContent()) === "by the customer");
check("no asterisks on the canvas", !((await nodeA.textContent()) ?? "").includes("**"));
await page.screenshot({
  path: "e2e-out/rich-labels.png",
  clip: { x: 150, y: 150, width: 900, height: 450 },
});

console.log("Ctrl+B on the canvas");
const nodeB = page.locator('.react-flow__node[data-id="b"]');
await nodeB.dblclick();
const field = page.locator(".node-rename");
await field.waitFor({ timeout: 10000 });
// Select "Ship" and bold it.
await field.evaluate((el) => (el as HTMLTextAreaElement).setSelectionRange(0, 4));
await page.keyboard.press("Control+b");
await page.keyboard.press("Enter");
await settle(page);
const afterBold = await code(page);
check(
  "the label becomes a markdown string",
  afterBold.includes('b["`**Ship** it`"]'),
  afterBold,
);
check(
  "and the other one is still one",
  afterBold.includes('a["`**Order** placed\n_by the customer_`"]'),
  afterBold,
);
check("drawn bold", (await nodeB.locator("strong").textContent()) === "Ship");

console.log("The inspector's switch");
await nodeB.click();
const box = page.getByRole("checkbox", { name: /Formatted text/ });
await box.waitFor({ timeout: 10000 });
check("says it is formatted", await box.isChecked());
await box.uncheck();
await settle(page);
const plain = await code(page);
check("off: a plain label, asterisks and all", plain.includes('b["**Ship** it"]'), plain);
check("and drawn as typed", ((await nodeB.textContent()) ?? "").includes("**Ship** it"));
await box.check();
await settle(page);
check("on again", (await code(page)).includes('b["`**Ship** it`"]'));

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nformatted labels behave as described");
process.exit(failed ? 1 : 0);
