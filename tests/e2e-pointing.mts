/**
 * The code and the canvas pointing at each other: what is picked is marked in
 * the code, and a line the caret is put on is picked on the canvas.
 *
 * Run:  npx tsx tests/e2e-pointing.mts   (needs the app served — see env.mts)
 */
import { chromium } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

let failed = false;
function check(label: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failed = true;
  console.log(ok ? `✓ ${label}` : `✗ ${label} — ${JSON.stringify(detail)}`);
}

const LONG = Array.from({ length: 60 }, (_, i) => `  n${i}[Step ${i}] --> n${i + 1}`).join(
  "\n",
);
const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const context = await browser.newContext({ viewport: { width: 1500, height: 900 } });
const page = await context.newPage();
page.setDefaultTimeout(15000);
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(String(e)));

const node = (id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
const marked = () => page.locator(".cm-picked").allTextContents();
const picked = () =>
  page
    .locator(".react-flow__node.selected, .react-flow__edge.selected")
    .evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.id));
const wait = async (test: () => Promise<boolean>) => {
  for (let i = 0; i < 60; i++) {
    if (await test()) return true;
    await page.waitForTimeout(50);
  }
  return false;
};
const marks = (text: string) =>
  wait(async () => (await marked()).map((l) => l.trim()).join("|") === text);
const picks = (id: string | RegExp) =>
  wait(async () => {
    const ids = await picked();
    return ids.length === 1 && (typeof id === "string" ? ids[0] === id : id.test(ids[0] ?? ""));
  });
/** Click in the code, on these words of the line that has them. */
const click = async (words: string) => {
  const at = await page.evaluate((words) => {
    const walk = document.createTreeWalker(
      document.querySelector(".cm-content")!,
      NodeFilter.SHOW_TEXT,
    );
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const i = n.textContent!.indexOf(words);
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + words.length);
      const b = r.getBoundingClientRect();
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    }
    return null;
  }, words);
  if (!at) throw new Error(`no ${words} in the code`);
  await page.mouse.click(at.x, at.y);
};

await page.goto(
  codeUrl(
    "flowchart LR\n  one[First] --> two\n  two[Second] --> three\n  subgraph box [Group]\n    three[Third]\n  end\n",
  ),
);
await node("three").waitFor();
await page.locator(".cm-line").first().waitFor();
await page.waitForTimeout(500);

await node("two").click();
check("a node picked marks its line", await marks("two[Second] --> three"), await marked());
await node("one").click({ modifiers: ["Control"] });
check(
  "and two of them both",
  await marks("one[First] --> two|two[Second] --> three"),
  await marked(),
);
await page.locator(".react-flow__pane").click({ position: { x: 20, y: 20 } });
check("nothing picked, nothing marked", await marks(""), await marked());

await click("Third");
check("a click on a name in the code picks its node", await picks("three"), await picked());
check(
  "the caret stays in the code",
  await page.evaluate(() => !!document.activeElement?.closest(".cm-editor")),
);
await click("-->");
check("on an arrow, the link", await picks(/^e/), await picked());
await click("subgraph");
check("on a subgraph, the group", await picks("box"), await picked());
await page.keyboard.press("ArrowUp");
check(
  "the arrow keys as well",
  await wait(async () => (await picked())[0] !== "box"),
  await picked(),
);

// Typing is not pointing: the inspector would change under the words.
await click("Second");
await picks("two");
await page.keyboard.type("x");
await wait(async () => /x/.test((await node("two").textContent()) ?? ""));
check(
  "typing does not pick anything else",
  (await picked()).every((id) => id === "two"),
  await picked(),
);
await page.keyboard.press("Control+z");

// The words that say it are off the panel, and the node off the canvas.
await page.evaluate(() => localStorage.removeItem("graph:linkDoc"));
await page.goto(codeUrl(`flowchart LR\n${LONG}\n`));
await node("n1").waitFor({ state: "attached" });
await page.locator(".cm-line").first().waitFor();
await page.waitForTimeout(600);
await node("n55").dispatchEvent("click");
check(
  "a long file is scrolled to it",
  await wait(async () => {
    const at = await page
      .locator(".cm-picked")
      .first()
      .boundingBox()
      .catch(() => null);
    const box = await page.locator(".cm-scroller").boundingBox();
    return !!at && !!box && at.y > box.y && at.y < box.y + box.height;
  }),
  await marked(),
);
await page.locator(".react-flow__controls-zoomin").click({ clickCount: 8, delay: 20 });
await page.waitForTimeout(500);
const far = "Step 50";
await click(far);
check(
  "and the canvas moved to what is out of sight",
  await wait(async () => {
    const at = await node("n50").boundingBox();
    const pane = await page.locator(".react-flow").boundingBox();
    return !!at && !!pane && at.x + at.width / 2 > pane.x && at.x < pane.x + pane.width;
  }),
  await node("n50").boundingBox(),
);

// A family that is read by its lines.
await page.evaluate(() => localStorage.removeItem("graph:linkDoc"));
await page.goto(codeUrl('pie title Pets\n  "Dogs" : 386\n  "Cats" : 85\n'));
await page.locator(".cm-line").first().waitFor();
await page.locator(".react-flow__node").first().waitFor({ state: "attached" });
await page.waitForTimeout(500);
await click("85");
check("a slice by its line", await picks("pi2"), await picked());
check("and its line marked", await marks('"Cats" : 85'), await marked());

check("no page errors", errors.length === 0, errors);
await browser.close();
process.exit(failed ? 1 : 0);
