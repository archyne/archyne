/**
 * Tidy up: what overlaps is parted and what wavers is put in line, from the
 * toolbar, the context menu and the command palette, and undone in one go.
 *
 * Run:  npx tsx tests/e2e-tidy.mts   (needs the app served — see env.mts)
 */
import { chromium, type Page } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

let failed = false;
function check(label: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failed = true;
  console.log(ok ? `✓ ${label}` : `✗ ${label} — ${JSON.stringify(detail)}`);
}

const positions = (map: Record<string, object>) =>
  `%% graph:positions ${JSON.stringify(map)}\n`;
const FLOW = `flowchart LR
  subgraph shop [Shop]
    cart[Cart]
    pay[Payment]
  end
  web[Website] --> cart
  cart --> pay
  pay --> bank[Bank]
  pay --> mail[Mail]
${positions({
  shop: { x: 220, y: 0, w: 300, h: 160 },
  cart: { x: 20, y: 60 },
  pay: { x: 60, y: 80 },
  web: { x: 0, y: 63 },
  bank: { x: 640, y: 55 },
  mail: { x: 660, y: 75 },
})}`;

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const context = await browser.newContext({
  viewport: { width: 1500, height: 900 },
  locale: "en-GB",
});
const errors: string[] = [];
const open = async (code: string, first: string): Promise<Page> => {
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(codeUrl(code));
  await page.locator(`.react-flow__node[data-id="${first}"]`).waitFor();
  await page.waitForTimeout(500);
  return page;
};

type Rect = { id: string; group: boolean; x: number; y: number; w: number; h: number };
const drawn = (page: Page): Promise<Rect[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".react-flow__node")].map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.dataset.id!,
        group: el.classList.contains("react-flow__node-group"),
        ...{ x: r.x, y: r.y, w: r.width, h: r.height },
      };
    }),
  );
/** Every pair of plain nodes drawn one over the other. */
const over = (rects: Rect[]): string[] => {
  const plain = rects.filter((r) => !r.group);
  return plain.flatMap((p, i) =>
    plain
      .slice(i + 1)
      .filter(
        (q) =>
          Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > 1 &&
          Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > 1,
      )
      .map((q) => `${p.id}/${q.id}`),
  );
};
const settled = async (page: Page) => {
  await page.waitForTimeout(700);
  return drawn(page);
};
{
  const page = await open(FLOW, "web");
  const before = await drawn(page);
  check(
    "the drawing starts with nodes on top of each other",
    over(before).length === 2,
    before,
  );

  await page.getByRole("button", { name: "Auto-layout", exact: true }).click();
  const item = page.getByRole("button", { name: "Tidy up", exact: true });
  await item.hover();
  check(
    "the menu says what it does",
    await page.getByText("Keeps the drawing, and puts right").isVisible(),
  );
  await item.click();
  const after = await settled(page);
  check("nothing overlaps any more", over(after).length === 0, over(after));

  const at = (rects: Rect[], id: string) => rects.find((r) => r.id === id)!;
  const shop = at(after, "shop");
  const held = ["cart", "pay"].every((id) => {
    const r = at(after, id);
    return (
      r.x >= shop.x - 1 &&
      r.y >= shop.y - 1 &&
      r.x + r.w <= shop.x + shop.w + 1 &&
      r.y + r.h <= shop.y + shop.h + 1
    );
  });
  check("the group holds what is in it", held, after);
  check(
    "who was left of whom is still",
    at(after, "web").x < at(after, "cart").x && at(after, "pay").x < at(after, "bank").x,
    after,
  );

  await page.locator(".react-flow__pane").click({ position: { x: 8, y: 8 } });
  await page.keyboard.press("Control+z");
  const undone = await settled(page);
  check("one undo takes it all back", over(undone).length === 2, over(undone));

  await page.locator(".react-flow__pane").click({ button: "right", position: { x: 8, y: 8 } });
  await page.getByRole("menuitem", { name: "Tidy up" }).click();
  check("the context menu does it too", over(await settled(page)).length === 0);

  await page.locator(".react-flow__pane").click({ position: { x: 8, y: 8 } });
  await page.keyboard.press("Control+k");
  await page.keyboard.type("tidy up");
  await page.keyboard.press("Enter");
  check(
    "a drawing that is tidy says so",
    await page
      .getByText("Nothing to tidy")
      .first()
      .waitFor({ timeout: 5000 })
      .then(
        () => true,
        () => false,
      ),
  );
  await page.close();
}

{
  // Only what is out of line moves.
  const page = await open(
    `flowchart LR\n  a[One] --> b[Two]\n  c[Three]\n${positions({ a: { x: 0, y: 0 }, b: { x: 400, y: 9 }, c: { x: 200, y: 200 } })}`,
    "a",
  );
  const before = await drawn(page);
  await page.locator(".react-flow__pane").click({ button: "right", position: { x: 8, y: 8 } });
  await page.getByRole("menuitem", { name: "Tidy up" }).click();
  const after = await settled(page);
  const y = (rects: Rect[], id: string) => rects.find((r) => r.id === id)!.y;
  check("the row wavered", Math.abs(y(before, "a") - y(before, "b")) > 3, before);
  check("and is level", Math.abs(y(after, "a") - y(after, "b")) < 0.6, after);
  const still = JSON.stringify(before.find((r) => r.id === "c"));
  check("the rest has not moved", still === JSON.stringify(after.find((r) => r.id === "c")), {
    before,
    after,
  });
  await page.close();
}

for (const [name, code, first] of [
  ["a mindmap", "mindmap\n  root((Root))\n    One\n    Two\n", "root"],
  ["a sequence", "sequenceDiagram\n  A->>B: hello\n", "A"],
] as const) {
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(codeUrl(code));
  await page.locator(".react-flow__node").first().waitFor();
  await page.keyboard.press("Control+k");
  await page.keyboard.type("tidy up");
  await page.waitForTimeout(300);
  check(
    `${name} is not offered it`,
    (await page.getByText("Tidy up", { exact: true }).count()) === 0,
    first,
  );
  await page.close();
}

check("no page errors", errors.length === 0, errors);
await browser.close();
process.exit(failed ? 1 : 0);
