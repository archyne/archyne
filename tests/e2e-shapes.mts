/**
 * The shapes Mermaid has only by name (`@{ shape: doc }`), in a browser: drawn
 * on the canvas and in an exported picture, added from the palette, chosen in
 * the inspector.
 *
 * The unit tests hold the geometry and what is written. This holds what they
 * cannot see: that the palette's folded list opens and adds the shape it
 * shows, and that a link stops at a document's wave and not at its box.
 *
 * Run:  npx tsx tests/e2e-shapes.mts   (needs the app served — see env.mts)
 */
import { chromium, type Page } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

interface Hooks {
  exportWith(o: Record<string, unknown>): Promise<string>;
  store: { getState(): { code: string } };
}
type Win = { __graphTest: Hooks };

const CODE = `flowchart TD
  %% kept
  a:::hot@{ shape: database, label: "Orders" }
  b[Invoice] --> c@{ shape: fork, label: "Never seen" }
  c --> d@{ shape: tri, label: "Up" }
  classDef hot fill:#f96
`;

let failed = false;
function check(label: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failed = true;
  console.log(ok ? `✓ ${label}` : `✗ ${label} — ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page: Page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.setDefaultTimeout(10000);
const code = () =>
  page.evaluate(() => (window as unknown as Win).__graphTest.store.getState().code);
const node = (id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);

await page.goto(codeUrl(CODE));
await node("d").waitFor();

check(
  "a shape under another of its names is drawn as itself",
  (await node("a").locator("path.shape-fill").count()) === 1 &&
    (await node("a").locator("rect").count()) === 0,
);
const words = await node("c").innerText();
check("a bar shows no words", words.trim() === "", words);
const bar = await node("c").boundingBox();
check("and lies across the flow", !!bar && bar.width > bar.height * 3, bar);

await node("b").click();
await page.locator(".inspector select").first().selectOption("doc");
await page.waitForFunction(() =>
  (window as unknown as Win).__graphTest.store.getState().code.includes("shape: doc"),
);
const now = await code();
check(
  "the inspector's choice goes into the line that had the node",
  now.includes('b@{ shape: doc, label: "Invoice" } --> c@{ shape: fork') &&
    now.includes("%% kept") &&
    now.includes('a:::hot@{ shape: database, label: "Orders" }'),
  now,
);
const reach = await page.evaluate(() => {
  const path = document.querySelector<SVGPathElement>(".react-flow__edge-path")!;
  const from = path.getPointAtLength(0).matrixTransform(path.getScreenCTM()!);
  const body = document.querySelector<SVGPolygonElement>(
    '.react-flow__node[data-id="b"] polygon.shape-fill',
  )!;
  const at = from.matrixTransform(body.getScreenCTM()!.inverse());
  // The body's bottom edge under the link, between its two nearest points.
  const under = [...body.points].filter((p) => p.y > 20).sort((p, q) => p.x - q.x);
  const i = under.findIndex((p) => p.x >= at.x);
  const [p, q] = [under[i - 1], under[i]];
  return { at: at.y, edge: p.y + ((q.y - p.y) * (at.x - p.x)) / (q.x - p.x) };
});
check("a link starts on the document's wave", Math.abs(reach.at - reach.edge) < 2, reach);

const more = page.locator(".palette-more");
check(
  "the other shapes are folded away",
  !(await more.locator(".palette-item").first().isVisible()),
);
await more.locator("summary").focus();
await page.keyboard.press("Enter");
check(
  "the list scrolls in its panel, and the page does not",
  await page.evaluate(
    () => document.scrollingElement!.scrollHeight <= document.documentElement.clientHeight,
  ),
);
const cloud = more.locator(".palette-item", { hasText: "Cloud" });
await cloud.click();
await page.waitForFunction(() =>
  (window as unknown as Win).__graphTest.store.getState().code.includes("shape: cloud"),
);
check(
  "and one is added from there",
  /@\{ shape: cloud, label: "New node" \}/.test(await code()),
);

const url = await page.evaluate(() =>
  (window as unknown as Win).__graphTest.exportWith({
    format: "svg",
    source: "canvas",
    background: "light",
  }),
);
const svg = decodeURIComponent(url.replace(/^data:image\/svg\+xml;charset=utf-8,/, ""));
check(
  "the picture has the words that are drawn",
  svg.includes("Invoice") && svg.includes("Orders"),
);
check("and not the bar's", !svg.includes("Never seen"));

await browser.close();
if (failed) process.exit(1);
console.log("\nthe shapes said by name are drawn, chosen and written");
