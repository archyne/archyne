/**
 * The next node: a line let go over the empty canvas, the plus beside a node,
 * and the keyboard, each a node already joined and ready to be named.
 *
 * Run:  npx tsx tests/e2e-next-node.mts   (needs the app served — see env.mts)
 */
import { chromium, type Page } from "playwright";
import { GRID } from "../src/guides.ts";
import { CHANNEL, codeUrl } from "./env.mts";

let failed = false;
function check(label: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failed = true;
  console.log(ok ? `✓ ${label}` : `✗ ${label} — ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const context = await browser.newContext({ viewport: { width: 1500, height: 900 } });
const errors: string[] = [];

const node = (page: Page, id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);
/** The Mermaid, without the lines Archyne keeps for itself. */
const source = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".cm-line")]
      .map((l) => l.textContent ?? "")
      .filter((l) => l.trim() && !l.startsWith("%%"))
      .join("\n"),
  );
const until = (page: Page, re: RegExp) =>
  page
    .waitForFunction(
      ([src, flags]) =>
        new RegExp(src, flags).test(
          [...document.querySelectorAll(".cm-line")].map((l) => l.textContent).join("\n"),
        ),
      [re.source, re.flags] as const,
      { timeout: 6000 },
    )
    .then(
      () => true,
      () => false,
    );
const open = async (code: string, first: string) => {
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(codeUrl(code));
  await node(page, first).waitFor();
  await page.locator(".cm-line").first().waitFor();
  // The view fits the drawing once it is measured.
  await page.waitForTimeout(500);
  return page;
};
const naming = (page: Page) =>
  page
    .waitForFunction(
      () => {
        const el = document.activeElement as HTMLTextAreaElement | null;
        return !!el?.closest(".react-flow__node") && el.selectionEnd! - el.selectionStart! > 0;
      },
      undefined,
      { timeout: 6000 },
    )
    .then(
      () => true,
      () => false,
    );
const box = async (page: Page, id: string) => (await node(page, id).boundingBox())!;
const pull = async (page: Page, id: string, side: string, by: [number, number]) => {
  await node(page, id).hover();
  const h = (await node(page, id)
    .locator(`.react-flow__handle[data-handleid="${side}"]`)
    .boundingBox())!;
  const [x, y] = [h.x + h.width / 2, h.y + h.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + by[0] / 2, y + by[1] / 2, { steps: 4 });
  await page.mouse.move(x + by[0], y + by[1], { steps: 4 });
  await page.mouse.up();
  return { x: x + by[0], y: y + by[1] };
};

async function flowchart(): Promise<void> {
  const page = await open("flowchart LR\n  a{Choice} --> b[Two]\n", "a");
  const at = await pull(page, "a", "B", [0, 200]);
  check("a line let go over nothing makes a node, ready to be named", await naming(page));
  await page.keyboard.type("Three");
  await page.keyboard.press("Enter");
  check("named by typing", await until(page, /\["?Three"?\]/), await source(page));
  const code = await source(page);
  const id = /(\w+)\["?Three"?\]/.exec(code)![1];
  check("joined to the node it was pulled from", new RegExp(`a --> ${id}`).test(code), code);
  check("the line that was there is as it was", code.includes("a{Choice} --> b[Two]"), code);
  const b = await box(page, id);
  // To the grid, and so half a step off at the most, in pixels of a view that is zoomed.
  const zoom = await page
    .locator(".react-flow__viewport")
    .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
  const off = [b.x + b.width / 2 - at.x, b.y + b.height / 2 - at.y].map((v) =>
    Math.abs(v / zoom),
  );
  check(
    "where the line was let go",
    off.every((v) => v <= GRID / 2 + 0.5),
    {
      b,
      at,
      zoom,
      off,
    },
  );
  await page.locator(".react-flow__pane").click({ position: { x: 30, y: 30 } });
  await page.keyboard.press("Control+z");
  await until(page, /New node/);
  await page.keyboard.press("Control+z");
  await node(page, id).waitFor({ state: "detached" });
  check(
    "one step of undo takes the node and its line",
    (await source(page)) === "flowchart LR\n  a{Choice} --> b[Two]",
    await source(page),
  );

  await pull(page, "a", "B", [0, 25]);
  await page.waitForTimeout(400);
  check(
    "a line hardly pulled makes nothing",
    (await page.locator(".react-flow__node").count()) === 2,
  );

  // The plus.
  await node(page, "b").click();
  const plus = page.getByRole("button", { name: "Add the next node →" });
  await plus.click();
  check("the plus makes one too", await naming(page));
  await page.keyboard.type("Four");
  await page.keyboard.press("Enter");
  await until(page, /\["?Four"?\]/);
  const four = /(\w+)\["?Four"?\]/.exec(await source(page))![1];
  const [bb, fb] = [await box(page, "b"), await box(page, four)];
  check(
    "beside it, on that side, in line",
    fb.x > bb.x + bb.width && Math.abs(fb.y + fb.height / 2 - bb.y - bb.height / 2) < 3,
    { bb, fb },
  );
  // Where one is already, the next goes to the side of it.
  await node(page, "b").click();
  await page.keyboard.press("Alt+Shift+ArrowRight");
  check("the keyboard as well", await naming(page));
  await page.keyboard.press("Escape");
  const ids = await page
    .locator(".react-flow__node")
    .evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.id!));
  const boxes = await Promise.all(ids.map((i) => box(page, i)));
  const over = boxes.some((p, i) =>
    boxes.some(
      (q, k) =>
        k > i &&
        p.x < q.x + q.width &&
        q.x < p.x + p.width &&
        p.y < q.y + q.height &&
        q.y < p.y + p.height,
    ),
  );
  check("no two on top of each other", ids.length === 4 && !over, boxes);
  await page.close();
}

async function container(): Promise<void> {
  const page = await open(
    "flowchart LR\n  subgraph g [Group]\n    a[One]\n  end\n  z[Far] --> a\n",
    "a",
  );
  await node(page, "a").click();
  await page.keyboard.press("Alt+Shift+ArrowLeft");
  await naming(page);
  await page.keyboard.type("In");
  await page.keyboard.press("Enter");
  await until(page, /\["?In"?\]/);
  const code = await source(page);
  check(
    "one after a node in a group is in the group",
    /subgraph g \[Group\][\s\S]*\["?In"?\][\s\S]*\n {2}end/.test(code),
    code,
  );
  const id = /(\w+)\["?In"?\]/.exec(code)![1];
  const [g, n] = [await box(page, "g"), await box(page, id)];
  check(
    "which makes room for it",
    n.x > g.x && n.y > g.y && n.x + n.width < g.x + g.width && n.y + n.height < g.y + g.height,
    { g, n },
  );
  await page.close();
}

/** Every family the canvas places by hand: a second one, joined to the first. */
const FAMILIES: Array<[string, string, string, RegExp]> = [
  ["state", "stateDiagram-v2\n  Idle --> Busy\n", "Busy", /Busy --> \w+/],
  ["er", "erDiagram\n  CUSTOMER ||--o{ ORDER : places\n", "ORDER", /ORDER \S+ ENTITY/],
  ["class", "classDiagram\n  Animal <|-- Duck\n", "Duck", /Duck \S+ Class/],
  [
    "architecture",
    "architecture-beta\n  service db(database)[Db]\n  service web(server)[Web]\n  db:R --> L:web\n",
    "web",
    /web:R -+>? L:svc/,
  ],
  [
    "c4",
    'C4Context\n  Person(u, "User")\n  System(s, "System")\n  Rel(u, s, "Uses")\n',
    "s",
    /Rel\(s, el/,
  ],
  [
    "requirement",
    "requirementDiagram\n  requirement login {\n    id: 1\n    text: t\n  }\n",
    "login",
    /login - \w+ -> Requirement/,
  ],
  [
    "use case",
    "usecase-beta\n  actor U\n  U --> Browse(Log in)\n",
    "Browse",
    /-->[\s\S]*Use case/,
  ],
  ["swimlane", "swimlane-beta\n  subgraph l [Lane]\n    a[One]\n  end\n", "a", /a --> n/],
];
async function family([name, code, id, joined]: (typeof FAMILIES)[number]): Promise<void> {
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(`${name}: ${e}`));
  await page.goto(codeUrl(code));
  const from = id ? node(page, id) : page.locator(".react-flow__node").last();
  await from.waitFor();
  await page.locator(".cm-line").first().waitFor();
  await page.waitForTimeout(500);
  const before = await page.locator(".react-flow__node").count();
  await from.click();
  await page.keyboard.press("Alt+Shift+ArrowRight");
  const named = await naming(page);
  await page.keyboard.press("Escape");
  const ok = await until(page, joined);
  check(
    `${name}: joined, and its name open`,
    ok && named && (await page.locator(".react-flow__node").count()) === before + 1,
    { named, code: await source(page) },
  );
  check(`${name}: the file still reads`, !(await page.locator(".parse-error").count()));
  await page.close();
}

/** Close beside another node there is no plus: it would be over it. */
async function crowded(): Promise<void> {
  const page = await open(
    'flowchart LR\n  a[A] --> b[B]\n  a --> c[C]\n\n%% graph:positions {"a":{"x":0,"y":0},"b":{"x":130,"y":0},"c":{"x":0,"y":400}}\n',
    "a",
  );
  await node(page, "a").click();
  await page.locator(".next-node").first().waitFor();
  const sides = await page
    .locator(".next-node")
    .evaluateAll((els) => els.map((e) => e.ariaLabel!));
  check(
    "no plus over the node next to it",
    sides.length === 3 && !sides.some((s) => s.endsWith("→")),
    sides,
  );
  await node(page, "b").hover();
  await page.close();
}

await Promise.all([flowchart(), container(), crowded()]);
for (let i = 0; i < FAMILIES.length; i += 3) {
  await Promise.all(FAMILIES.slice(i, i + 3).map(family));
}

check("no page errors", errors.length === 0, errors);
await browser.close();
process.exit(failed ? 1 : 0);
