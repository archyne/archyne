/**
 * What is over what, and what stays where it is, in a browser.
 *
 * The unit tests hold the order the nodes are given in and what a locked one
 * refuses. This holds what they cannot see: which of two boxes is on top where
 * they overlap, on the canvas and in the exported picture, and that a drag and
 * the Delete key leave a locked node alone.
 *
 * Run:  npx tsx tests/e2e-order.mts   (needs the app served — see env.mts)
 */
import { chromium, type Page } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

interface Hooks {
  exportWith(o: Record<string, unknown>): Promise<string>;
  store: {
    getState(): { code: string; nodes: { id: string; position: { x: number; y: number } }[] };
  };
}
type Win = { __graphTest: Hooks };

let failed = false;
function check(label: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failed = true;
  console.log(ok ? `✓ ${label}` : `✗ ${label} — ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page: Page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
page.setDefaultTimeout(15000);
const node = (id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
const state = () =>
  page.evaluate(() => {
    const { code, nodes } = (window as unknown as Win).__graphTest.store.getState();
    return { code, at: Object.fromEntries(nodes.map((n) => [n.id, n.position])) };
  });
const menu = async (id: string, item: string) => {
  // By its left edge, which no other box covers.
  await node(id).click({ button: "right", position: { x: 6, y: 27 } });
  await page.getByRole("menuitem", { name: item, exact: true }).click();
};

await page.goto(
  codeUrl(
    'flowchart LR\n  a[One] --> c[Three]\n  b[Two]\n  style a fill:#ff0000\n  style b fill:#0000ff\n\n%% graph:positions {"a":{"x":0,"y":0},"b":{"x":80,"y":20},"c":{"x":400,"y":0}}\n',
  ),
);
await node("b").waitFor();

/** Which of the two is seen where they overlap: on the canvas, then in the picture. */
const onTop = async () => {
  const canvas = await page.evaluate(() => {
    const [a, b] = ["a", "b"].map((id) =>
      document.querySelector(`.react-flow__node[data-id="${id}"]`)!.getBoundingClientRect(),
    );
    const hit = document.elementFromPoint((b.left + a.right) / 2, (b.top + a.bottom) / 2);
    return hit?.closest(".react-flow__node")?.getAttribute("data-id");
  });
  const url = await page.evaluate(() =>
    (window as unknown as Win).__graphTest.exportWith({ format: "svg", source: "canvas" }),
  );
  const svg = decodeURIComponent(url);
  const picture = svg.indexOf('data-id="a"') > svg.indexOf('data-id="b"') ? "a" : "b";
  return `${canvas}${picture}`;
};
check("the one written last is on top", (await onTop()) === "bb", await onTop());
await menu("a", "Bring to front");
check("brought to the front, the other is", (await onTop()) === "aa", await onTop());
check("the file remembers", (await state()).code.includes('%% graph:nodes {"a":{"z":1}}'));
await menu("a", "Send to back");
check("sent to the back, it is under", (await onTop()) === "bb", await onTop());

await menu("a", "Lock");
const drag = async (id: string) => {
  const box = (await node(id).boundingBox())!;
  await page.mouse.move(box.x + 8, box.y + 12);
  await page.mouse.down();
  await page.mouse.move(box.x + 8, box.y + 160, { steps: 6 });
  await page.mouse.up();
};
const before = (await state()).at;
await drag("a");
await drag("c");
const after = (await state()).at;
check("a locked node is not dragged", after.a.y === before.a.y, after);
check("another is", after.c.y > before.c.y + 50, after);

await node("a").click({ position: { x: 6, y: 27 } });
check(
  "it has no handles to resize it",
  (await node("a").locator(".react-flow__resize-control").count()) === 0,
);
const locked = page.getByLabel("Locked: not moved, resized or deleted");
check("the inspector says it is locked", await locked.isChecked());
await page
  .locator(".react-flow__pane")
  .focus()
  .catch(() => {});
await page.keyboard.press("Delete");
await page.keyboard.press("Control+X");
check("Delete and Ctrl+X leave it", (await node("a").count()) === 1);
await node("a").click({ button: "right", position: { x: 6, y: 27 } });
check(
  "and its menu does not offer them",
  (await page.getByRole("menuitem", { name: /^(Delete|Cut)$/ }).count()) === 0,
);
await page.keyboard.press("Escape");

await locked.uncheck();
await drag("a");
check("let go, it is dragged", (await state()).at.a.y > before.a.y + 50, (await state()).at);
await node("a").click({ position: { x: 6, y: 27 } });
await page.keyboard.press("Delete");
check("and deleted", (await node("a").count()) === 0);

await page.goto(codeUrl("sequenceDiagram\n  A->>B: hi\n"));
await node("A").click({ button: "right" });
await page.getByRole("menuitem", { name: "Copy", exact: true }).waitFor();
check(
  "a sequence's participants, which stand in a row, are not offered it",
  (await page.getByRole("menuitem", { name: /front|back|Lock/ }).count()) === 0,
);

await browser.close();
process.exit(failed ? 1 : 0);
