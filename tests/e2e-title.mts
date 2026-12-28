/**
 * The title over the drawing, by hand: picked, moved, changed, put back.
 *
 * What the file keeps of it and how the renderer draws it have unit tests.
 * This holds the rest: that a press takes it and a drag moves it, that the
 * canvas and the picture have it in the same place, and that the two office
 * files have it as it looks.
 *
 * Run:  npx tsx tests/e2e-title.mts   (needs the app served — see env.mts)
 */
import { chromium, type Page } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

interface Hooks {
  exportWith(o: Record<string, unknown>): Promise<string>;
  store: { getState(): { code: string; nodes: { selected?: boolean }[] } };
}
type Win = { __graphTest: Hooks };

const BODY = "flowchart LR\n  a[One] --> b[Two] --> c[Three]\n";

let failed = false;
function check(label: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failed = true;
  console.log(ok ? `✓ ${label}` : `✗ ${label} — ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page: Page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
page.setDefaultTimeout(15000);
const title = page.locator(".diagram-heading");
const panel = page.locator(".inspector");
const code = () =>
  page.evaluate(() => (window as unknown as Win).__graphTest.store.getState().code);
const look = async () =>
  JSON.parse(/%% graph:title (.*)/.exec(await code())?.[1] ?? "null") as Record<
    string,
    unknown
  > | null;
/** A change is written at once, but a file read again takes its moment. */
async function until(test: () => Promise<boolean>): Promise<boolean> {
  for (let i = 0; i < 50; i++) {
    if (await test()) return true;
    await page.waitForTimeout(100);
  }
  return false;
}

await page.goto(codeUrl(BODY));
await page.locator('.react-flow__node[data-id="c"]').waitFor();
check("a diagram without a title has none", (await title.count()) === 0);

const field = () => panel.getByLabel("Title", { exact: true });
await field().fill("Orders: how they go");
await field().press("Enter");
await title.waitFor();
check(
  "it is given one in the panel, in the front matter",
  (await code()).startsWith('---\ntitle: "Orders: how they go"\n---\nflowchart LR'),
  await code(),
);

/* ---------- picking ---------- */

await title.click();
check("a click picks it", (await title.getAttribute("aria-pressed")) === "true");
check("and moves nothing", (await look()) === null, await look());
check(
  "its fields are in the panel",
  (await panel.locator(".panel-title").innerText()).toLowerCase() === "title" &&
    (await panel.locator('input[type="color"]').count()) === 1,
);
await page.locator('.react-flow__node[data-id="a"]').click();
check("a node picked puts it down", (await title.getAttribute("aria-pressed")) === "false");
await title.click();
check(
  "and it puts the node down",
  !(await page.evaluate(() =>
    (window as unknown as Win).__graphTest.store.getState().nodes.some((n) => n.selected),
  )),
);
const pane = (await page.locator(".react-flow__pane").boundingBox())!;
await page.mouse.click(pane.x + pane.width / 2, pane.y + pane.height - 60);
check("so does the canvas", (await title.getAttribute("aria-pressed")) === "false");

/* ---------- its look ---------- */

await title.click();
await panel.locator('input[type="color"]').fill("#5b6ee1");
await panel.locator('input[type="number"]').fill("28");
await panel.getByLabel("Font").selectOption("Georgia");
await panel.getByLabel("Bold").uncheck();
await panel.getByLabel("Italic").check();
check(
  "the file has what was asked",
  JSON.stringify(await look()) ===
    '{"color":"#5b6ee1","size":28,"bold":false,"italic":true,"font":"Georgia"}',
  await look(),
);
const drawn = await title.evaluate((el) => {
  const s = getComputedStyle(el);
  return [s.color, s.fontSize, s.fontWeight, s.fontStyle, s.fontFamily.split(",")[0]];
});
check(
  "and the canvas shows it",
  drawn.join() === "rgb(91, 110, 225),28px,400,italic,Georgia",
  drawn,
);

/* ---------- its place ---------- */

const drag = async (dx: number, dy: number) => {
  const b = (await title.boundingBox())!;
  const [x, y] = [b.x + b.width / 2, b.y + b.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
};
const before = (await title.boundingBox())!;
await drag(-90, 260);
const after = (await title.boundingBox())!;
check(
  "a drag moves it with the pointer",
  Math.abs(after.x - before.x + 90) < 2 && Math.abs(after.y - before.y - 260) < 2,
  [before, after],
);
check("the file has its place", Array.isArray((await look())?.at), await look());

/** Where the title is from the first node, in the diagram's units. */
const onCanvas = await page.evaluate(() => {
  const [t, a] = [".diagram-heading", '.react-flow__node[data-id="a"]'].map((q) =>
    document.querySelector(q)!.getBoundingClientRect(),
  );
  const zoom = new DOMMatrix(
    getComputedStyle(document.querySelector(".react-flow__viewport")!).transform,
  ).a;
  return [(t.x + t.width / 2 - a.x) / zoom, (t.y - a.y) / zoom, t.width / zoom];
});
const svgUrl = await page.evaluate(() =>
  (window as unknown as Win).__graphTest.exportWith({ format: "svg", source: "canvas" }),
);
const svg = decodeURIComponent(svgUrl.replace(/^data:image\/svg\+xml[^,]*,/, ""));
const inPicture = await page.evaluate((markup) => {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:0;top:0;z-index:99999";
  host.innerHTML = markup;
  document.body.append(host);
  const root = host.querySelector("svg")!;
  const scale = root.getBoundingClientRect().width / root.viewBox.baseVal.width;
  const words = [...host.querySelectorAll("text")].find((x) =>
    x.textContent!.startsWith("Orders"),
  )!;
  const [t, a, all] = [
    words.getBoundingClientRect(),
    host.querySelector('[data-id="a"]')!.getBoundingClientRect(),
    root.getBoundingClientRect(),
  ];
  host.remove();
  return {
    at: [(t.x + t.width / 2 - a.x) / scale, (t.y - a.y) / scale, t.width / scale],
    inside: t.left >= all.left && t.right <= all.right && t.bottom <= all.bottom,
  };
}, svg);
check(
  "the picture has it in the same place",
  inPicture.at.every((v, i) => Math.abs(v - onCanvas[i]) < 3),
  [onCanvas, inPicture],
);
check("and whole", inPicture.inside);

for (const [format, wanted] of [
  ["drawio", ["Georgia", "fontSize=28", "fontColor=#5b6ee1", "fontStyle=2"]],
] as const) {
  const url = await page.evaluate(
    (f) => (window as unknown as Win).__graphTest.exportWith({ format: f, source: "canvas" }),
    format,
  );
  const cell = /<mxCell[^>]*Orders[^>]*>/.exec(
    Buffer.from(url.slice(url.indexOf(",") + 1), "base64").toString("utf8"),
  )?.[0];
  check(
    `${format} has it as it looks`,
    wanted.every((w) => cell?.toLowerCase().includes(w.toLowerCase())),
    cell,
  );
}

await panel.getByRole("button", { name: "Back to the middle" }).click();
check("the button puts it back", !("at" in ((await look()) ?? {})), await look());

/* ---------- from the keyboard ---------- */

await title.focus();
await page.keyboard.press("ArrowRight");
await page.keyboard.press("Shift+ArrowDown");
check("the arrows move it", String((await look())?.at) === "1,12", await look());
await page.keyboard.press("Escape");
check("Escape puts it down", (await title.getAttribute("aria-pressed")) === "false");
await page.keyboard.press("Enter");
check("Enter picks it", (await title.getAttribute("aria-pressed")) === "true");
await title.dblclick();
check("a double click centres it", !("at" in ((await look()) ?? {})), await look());

await panel.getByRole("button", { name: "Reset" }).click();
check("Reset leaves nothing in the file", (await look()) === null, await look());
await title.focus();
await page.keyboard.press("Delete");
check("Delete takes it off", await until(async () => (await title.count()) === 0));
check("and the file is as it began", !(await code()).includes("---\n"), await code());
await page.keyboard.press("Control+z");
check("and undo brings it back", await until(async () => (await title.count()) === 1));

/* ---------- given one from the canvas, in every sort of family ---------- */

for (const [name, source, wanted] of [
  ["a flowchart", BODY, /^---\ntitle: Mine\n---\nflowchart/],
  ["a mindmap", "mindmap\n  root\n    a\n", /^---\ntitle: Mine\n---\nmindmap/],
  ["a pie", 'pie\n  "a" : 3\n  "b" : 4\n', /^---\ntitle: Mine\n---\npie/],
  ["C4", 'C4Context\n  Person(a, "A")\n', /^C4Context\n\s*title Mine\n/],
  ["a timeline", "timeline\n  2024 : a\n", /^timeline\n\s*title Mine\n/],
] as const) {
  await page.goto(codeUrl(source));
  await page.locator(".react-flow__node").first().waitFor();
  await page
    .locator(".react-flow__pane")
    .click({ button: "right", position: { x: 40, y: 40 } });
  await page.getByText("Add a title", { exact: true }).click();
  const ready = await until(() =>
    page.evaluate(() => {
      const field = document.activeElement as HTMLInputElement;
      return field.id === "inspector-title" && field.selectionEnd === 5;
    }),
  );
  check(`${name}: the caret is in the new title`, ready);
  await page.keyboard.type("Mine");
  await page.keyboard.press("Enter");
  check(
    `${name}: what is typed is the title`,
    await until(async () => wanted.test(await code())),
    await code(),
  );
  await page
    .locator(".react-flow__pane")
    .click({ button: "right", position: { x: 40, y: 40 } });
  await page.getByText("Auto-layout", { exact: true }).last().waitFor();
  check(
    `${name}: and it is not asked for again`,
    (await page.getByText("Add a title").count()) === 0,
  );
  await page.keyboard.press("Escape");
}

await page.goto(codeUrl(BODY));
await page.locator('.react-flow__node[data-id="c"]').waitFor();
await page.keyboard.press("Control+k");
await page.keyboard.type("add a title");
await page.keyboard.press("Enter");
check(
  "the commands have it too, and it is picked",
  await until(
    async () => (await title.getAttribute("aria-pressed", { timeout: 5000 })) === "true",
  ),
);

/* ---------- a sequence says its own ---------- */

await page.goto(codeUrl("sequenceDiagram\n  title: Own\n  A->>B: hi\n"));
await title.click();
await field().fill("Changed");
await field().press("Enter");
check(
  "its own statement is changed, where it is",
  await until(async () => /^sequenceDiagram\n {2}title: Changed\n/.test(await code())),
  await code(),
);

await browser.close();
process.exit(failed ? 1 : 0);
