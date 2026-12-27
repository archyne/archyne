/**
 * What a node opens — `click a href "…" "tip" _blank` — in a browser: written
 * from the inspector, marked on the canvas, followed from there, from the
 * preview and from the viewer, and never in place of the page it is in.
 *
 * The unit tests hold which line of the file is written. This holds what they
 * cannot see: that a click reaches the link and a drag does not, and which
 * tab comes of it.
 *
 * Run:  npx tsx tests/e2e-node-links.mts   (needs the app served — see env.mts)
 */
import { chromium, type Page } from "playwright";
import { BASE, CHANNEL, codeUrl } from "./env.mts";

interface Hooks {
  exportWith(o: Record<string, unknown>): Promise<string>;
  store: { getState(): { code: string } };
}
type Win = { __graphTest: Hooks };

let failed = false;
function check(label: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failed = true;
  console.log(ok ? `✓ ${label}` : `✗ ${label} — ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const context = await browser.newContext({ viewport: { width: 1500, height: 900 } });
// No page is asked for outside: a link's is answered here.
await context.route("https://*.example/**", (route) =>
  route.fulfill({ contentType: "text/html", body: "<title>there</title>" }),
);
const page: Page = await context.newPage();
page.setDefaultTimeout(15000);
const node = (id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
const code = () =>
  page.evaluate(() => (window as unknown as Win).__graphTest.store.getState().code);
/** The address of the tab that `act` opens, or null when it opens none. */
async function opened(act: () => Promise<unknown>): Promise<string | null> {
  const before = page.url();
  const [tab] = await Promise.all([
    context.waitForEvent("page", { timeout: 2500 }).catch(() => null),
    act(),
  ]);
  const url = tab ? (await tab.waitForLoadState(), tab.url()) : null;
  await tab?.close();
  check("  the page stays where it was", page.url() === before, page.url());
  return url;
}

await page.goto(codeUrl("flowchart LR\n  a[One] --> b[Two]\n  style a fill:#abcdef\n"));
await node("a").click();
const address = page.getByLabel("Opens (address)");
await address.fill("https://one.example/a");
await address.press("Enter");
await page.getByLabel("Tooltip of the link").fill('The "one"');
await page.getByLabel("Tooltip of the link").press("Enter");
await page.getByLabel("In a new tab").check();
check(
  "the inspector writes the link, and only that",
  (await code()).startsWith(
    'flowchart LR\n  a[One] --> b[Two]\n  style a fill:#abcdef\n  click a href "https://one.example/a" "The #quot;one#quot;" _blank\n',
  ),
  await code(),
);

const mark = node("a").locator(".node-link");
check("the node has a mark", await mark.isVisible());
check("the other has none", (await node("b").locator(".node-link").count()) === 0);
check(
  "the mark opens the address",
  (await opened(() => mark.click())) === "https://one.example/a",
);

await page.keyboard.press("Escape");
await page.getByRole("tab", { name: "Preview" }).click();
const drawn = page.locator(".preview svg a").first();
await drawn.waitFor();
check(
  "so does the node in the preview",
  (await opened(() => drawn.click())) === "https://one.example/a",
);

const svg = decodeURIComponent(
  await page.evaluate(() =>
    (window as unknown as Win).__graphTest.exportWith({ format: "svg", source: "canvas" }),
  ),
);
check(
  "the exported picture has it",
  svg.includes('<a href="https://one.example/a" target="_blank" rel="noopener">'),
);

await node("a").click();
await address.fill("");
await address.press("Enter");
check("no address, no line", !(await code()).includes("click"), await code());
check("and no mark", (await mark.count()) === 0);
await page.keyboard.press("Control+z");
await mark.waitFor();
check("undone, it is back", (await address.inputValue()) === "https://one.example/a");

await node("b").click();
await address.fill("javascript:alert(1)");
await address.press("Enter");
await page.getByText("Mermaid does not open this kind").waitFor();
const blocked = node("b").locator(".node-link");
check("an address that runs something is not a link", !(await blocked.getAttribute("href")));

/** The two other families, each with its own way of writing one. */
await page.goto(codeUrl("classDiagram\n  class Order\n"));
await node("Order").click();
await address.fill("www.one.example");
await address.press("Enter");
check("a class's opens in a new tab unsaid", await page.getByLabel("In a new tab").isChecked());
await page.getByLabel("In a new tab").uncheck();
check(
  "and is written with where it opens otherwise",
  (await code()).includes('click Order href "https://www.one.example" _self'),
  await code(),
);
const corner = await node("Order").evaluate((el) => {
  const box = el.querySelector(".node-link")!.getBoundingClientRect();
  const top = document.elementFromPoint(box.x + box.width / 2, box.y + 3);
  return top?.className;
});
check("its mark is not cut by the box", String(corner).includes("node-link"), corner);

await page.goto(codeUrl("stateDiagram-v2\n  a --> b\n"));
await node("a").click();
await address.fill("https://one.example/s");
await address.press("Enter");
check("a state's is written", (await code()).includes('click a href "https://one.example/s"'));
check("with no tab to choose", (await page.getByLabel("In a new tab").count()) === 0);

/** The viewer: read-only, and where the links of a published diagram are followed. */
const shared = encodeURIComponent(
  'flowchart LR\n  a[One] --> b[Two]\n  click a "https://one.example/v"\n  click b "docs/b.md"\n',
);
await page.goto(`${BASE}/view.html?code=${shared}`);
const link = page.locator(".panzoom svg a");
await link.first().waitFor();
check(
  "a click in the viewer opens the address",
  (await opened(() => link.first().click())) === "https://one.example/v",
);
const box = (await link.first().boundingBox())!;
const where = () =>
  page.locator(".panzoom-content").evaluate((el) => (el as HTMLElement).style.transform);
const still = await where();
const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
check(
  "a drag that starts on it does not",
  (await opened(async () => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 30, { steps: 5 });
    await page.mouse.up();
  })) === null,
);
check("and moves the picture", (await where()) !== still, still);
check(
  "a path, which is relative to somewhere else, opens nothing",
  (await opened(() => link.nth(1).click())) === null,
);

await browser.close();
process.exit(failed ? 1 : 0);
