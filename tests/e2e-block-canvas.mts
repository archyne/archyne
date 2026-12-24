/**
 * Block diagrams on the canvas:
 *
 *   - New… → Block diagram draws its blocks in their grid — a block spanning
 *     two columns as wide as two, a group's blocks inside its frame — with
 *     the grid editor beside it;
 *   - a block picked: relabelled, reshaped, narrowed, moved, its id renamed
 *     in its links — staying picked; Enter adds a block beside it;
 *   - a group picked: its columns, a block added inside it;
 *   - a link drawn from block to block, labelled, deleted; a block deleted
 *     with its links;
 *   - the palette's Group; undone like any other edit; exported as drawn;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-block-canvas.mts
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
        nodes: Array<{ id: string; selected?: boolean }>;
        edges: Array<{ id: string; source: string; target: string }>;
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
const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
const picked = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as TestWindow).__graphTest.store
        .getState()
        .nodes.find((n) => n.selected)?.id ?? null,
  );
const inspector = (page: Page) => page.locator(".inspector").first();
const settle = (page: Page) => page.waitForTimeout(400);
/**
 * The link from `source` to `target` picked. A link is a thin line that
 * other things on the canvas can sit over; picking it through the store
 * tests the fields, not the aim.
 */
const pickLink = (page: Page, source: string, target: string) =>
  page.evaluate(
    ([source, target]) => {
      const store = (
        window as unknown as {
          __graphTest: {
            store: {
              getState(): {
                edges: Array<{ id: string; source: string; target: string }>;
                selectOnly(id: string, t: "edge"): void;
              };
            };
          };
        }
      ).__graphTest.store.getState();
      const link = store.edges.find((e) => e.source === source && e.target === target);
      if (link) store.selectOnly(link.id, "edge");
    },
    [source, target],
  );
/** Until the view stops moving: the same transform twice, 150 ms apart. */
const steady = async (page: Page) => {
  const transform = () =>
    page.locator(".react-flow__viewport").evaluate((el) => (el as HTMLElement).style.transform);
  let last = await transform();
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(150);
    const now = await transform();
    if (now === last) return;
    last = now;
  }
};
const field = (page: Page, label: string) => inspector(page).getByLabel(label, { exact: true });

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("block");
  check("New… → Block diagram", await waitCode(page, /^block-beta\n/));
  await node(page, "api").waitFor({ timeout: 20000 });
  check("its blocks", (await page.locator(".react-flow .shape-node").count()) === 4);
  check("its group", (await page.locator(".react-flow .group-node").count()) === 1);
  check("its links", (await page.locator(".react-flow__edge").count()) === 2);
  // New… fits the view with a short animation: measured during it, two
  // boxes read a few milliseconds apart sit at different zooms and offsets.
  await steady(page);
  const web = (await node(page, "web").boundingBox())!;
  const api = (await node(page, "api").boundingBox())!;
  check(
    "a block spanning two columns as wide as two",
    Math.abs(api.width - web.width * 2) < 30 && Math.abs(api.y - web.y) < 2,
    `${web.width} / ${api.width}`,
  );
  const data = (await node(page, "data").boundingBox())!;
  const db = (await node(page, "db").boundingBox())!;
  check(
    "a group's blocks inside its frame",
    db.x > data.x && db.y > data.y && db.x + db.width < data.x + data.width,
  );
  check(
    "the grid editor beside it",
    await page
      .locator(".block-editor")
      .waitFor({ timeout: 10000 })
      .then(() => true)
      .catch(() => false),
  );
}

{
  console.log("A block");
  await node(page, "api").click();
  check(
    "picked, its label in the inspector",
    (await field(page, "Label").inputValue()) === "API",
  );
  await field(page, "Label").fill("API v2");
  await field(page, "Label").blur();
  check("relabelled", await waitCode(page, /api\["API v2"\]:2\n/), await code(page));
  await settle(page);
  check("and still picked", (await picked(page)) === "api");
  await inspector(page).getByLabel("Shape").selectOption("hexagon");
  check("reshaped", await waitCode(page, /api\{\{"API v2"\}\}:2\n/), await code(page));
  await settle(page);
  await field(page, "Width in columns").fill("1");
  await field(page, "Width in columns").blur();
  check("narrowed", await waitCode(page, /api\{\{"API v2"\}\}\n/), await code(page));
  await settle(page);
  await inspector(page).getByRole("button", { name: "Earlier" }).click();
  check(
    "moved before its neighbour",
    await waitCode(page, /\n {2}api\{\{"API v2"\}\} web\["Web app"\]\n/),
    await code(page),
  );
  await settle(page);
  await field(page, "Id").fill("gateway");
  await field(page, "Id").blur();
  check(
    "its id renamed, in its links",
    await waitCode(page, /gateway\{\{"API v2"\}\}[\s\S]*web --> gateway\n {2}gateway --> db\n/),
    await code(page),
  );
  await settle(page);
  check("and picked by its new id", (await picked(page)) === "gateway");
  await node(page, "gateway").click();
  await page.keyboard.press("Enter");
  check(
    "Enter: a block beside it",
    await waitCode(page, /gateway\{\{"API v2"\}\} new_block\["New block"\] web\["Web app"\]\n/),
    await code(page),
  );
}

{
  console.log("A group");
  await settle(page);
  await node(page, "data").click({ position: { x: 20, y: 8 } });
  check("picked", (await picked(page)) === "data");
  await field(page, "Columns").fill("1");
  await field(page, "Columns").blur();
  check(
    "its columns",
    await waitCode(page, /block:data\["Data"\]:3\n {4}columns 1\n/),
    await code(page),
  );
  await settle(page);
  await inspector(page).getByRole("button", { name: "Add block inside" }).click();
  check(
    "a block added inside it",
    await waitCode(page, /cache\["Redis"\] new_block2\["New block"\]\n {2}end/),
    await code(page),
  );
  await settle(page);
  const db = (await node(page, "db").boundingBox())!;
  const cache = (await node(page, "cache").boundingBox())!;
  check("one column now: its blocks stacked", cache.y > db.y && Math.abs(cache.x - db.x) < 2);
}

{
  console.log("Links");
  await settle(page);
  await node(page, "web").hover();
  const from = node(page, "web").locator(".react-flow__handle-bottom");
  const to = node(page, "cache").locator(".react-flow__handle-top");
  await node(page, "web").click();
  const a = (await from.boundingBox())!;
  await node(page, "cache").hover();
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  check(
    "drawn from block to block",
    await waitCode(page, /\n {2}web --> cache\n/),
    await code(page),
  );
  await settle(page);
  await pickLink(page, "web", "cache");
  await field(page, "Label").fill("caches");
  await field(page, "Label").blur();
  check(
    "labelled",
    await waitCode(page, /\n {2}web -- "caches" --> cache\n/),
    await code(page),
  );
  await settle(page);
  await pickLink(page, "web", "cache");
  await inspector(page).getByRole("button", { name: "Delete link" }).click();
  check("deleted", await waitCode(page, /^(?![\s\S]*web -- "caches")/), await code(page));
  await settle(page);
  await node(page, "gateway").click();
  await page.keyboard.press("Delete");
  check(
    "a block deleted with its links",
    await waitCode(page, /^(?![\s\S]*gateway)/),
    await code(page),
  );
}

{
  console.log("The palette, undo, export");
  await settle(page);
  await page.locator(".react-flow__pane").click({ position: { x: 20, y: 600 } });
  await page.locator(".palette").getByRole("button", { name: "Group", exact: true }).click();
  check(
    "the palette's Group, holding a block",
    await waitCode(
      page,
      /block:new_group\["New group"\]\n {4}new_block\d*\["New block"\]\n {2}end/,
    ),
    await code(page),
  );
  await settle(page);
  await page.keyboard.press("Control+z");
  check("undone", await waitCode(page, /^(?![\s\S]*new_group)/), await code(page));
  const url = await page.evaluate(() =>
    (window as unknown as TestWindow).__graphTest.exportWith({
      format: "svg",
      source: "canvas",
      background: "dark",
    }),
  );
  const svg = decodeURIComponent(url.replace(/^data:image\/svg\+xml[^,]*,/, ""));
  check(
    "exported as drawn",
    ["web", "data", "db", "cache"].every((id) => svg.includes(`data-id="${id}"`)) &&
      svg.includes(">Postgres<"),
  );
}

await page.screenshot({ path: "e2e-out/block-canvas-e2e.png" });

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
    await p.getByRole("combobox", { name: "New diagram" }).selectOption("block");
    await node(p, "api").waitFor({ timeout: 20000 });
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
    await node(p, "api").click();
    const block = await run();
    check(`a block picked, ${theme}`, block.length === 0, block.join(", "));
    await node(p, "data").click({ position: { x: 20, y: 8 } });
    const group = await run();
    check(`a group picked, ${theme}`, group.length === 0, group.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(
  failed ? "\nSOME CASES FAIL" : "\nblock diagrams on the canvas behave as described",
);
process.exit(failed ? 1 : 0);
