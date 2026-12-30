/**
 * A diagram's theme, end to end in a real browser:
 *
 *   - picked in the inspector it is written in the file, drawn on the canvas
 *     and in the export, and Ctrl+Z takes it back;
 *   - the panels keep the app's colours;
 *   - every family can be read in every theme: no word, on the canvas, in the
 *     colour of what it stands on;
 *   - by hand, every box has its border gone over, where it is;
 *   - the look a user gives all their diagrams is that of every one that says
 *     none, in the export too, is kept, is written in no file but a shared one,
 *     and one diagram can do without it;
 *   - the import preview is not drawn in the theme of the open diagram;
 *   - Mermaid's own preview stands on the page the file's theme is meant for.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-themes.mts
 */
import { chromium, type Page } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

let failed = false;
const check = (label: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${JSON.stringify(detail)}`}`);
};

type Win = {
  __graphTest: {
    ready(): boolean;
    store: {
      getState(): {
        code: string;
        edges: unknown[];
        applyCode(code: string, opts?: { record?: boolean }): Promise<void>;
        requestFit(): void;
      };
    };
  };
};

const BODIES: Record<string, string> = {
  flowchart:
    "flowchart TD\n  a((Customer)) --> b[Cart]\n  subgraph s [Shop]\n    b -->|yes| c[(Orders)]\n  end\n",
  class: "classDiagram\n  class Order {\n    +int id\n    +pay() bool\n  }\n",
  er: "erDiagram\n  ORDER {\n    int id PK\n    string state\n  }\n",
  state:
    "stateDiagram-v2\n  state c <<choice>>\n  [*] --> Draft\n  Draft --> c\n  state Paid {\n    Packing\n  }\n  Draft --> Paid\n",
  sequence:
    "sequenceDiagram\n  participant U as User\n  U->>S: Order\n  Note over S: Checks it\n  alt paid\n    S-->>U: Thanks\n  else not\n    S-->>U: Try again\n  end\n",
  c4: 'C4Context\n  Person(u, "Customer", "Buys")\n  System_Ext(p, "Bank", "Pays")\n  Rel(u, p, "Uses")\n',
  mindmap: "mindmap\n  root((Shop))\n    Cart\n    Payment\n",
  architecture: "architecture-beta\n  group g(cloud)[API]\n  service s(server)[Server] in g\n",
  kanban: "kanban\n  todo[To do]\n    t1[Write it]\n",
  timeline: "timeline\n  2024 : Something\n  2025 : Something else\n",
  pie: 'pie title Orders\n  "Paid" : 40\n  "Open" : 25\n  "Lost" : 15\n  "Late" : 12\n  "Other" : 8\n',
  gantt:
    "gantt\n  title Plan\n  dateFormat YYYY-MM-DD\n  section Build\n  Design :done, a1, 2026-01-01, 10d\n  Code :active, a2, after a1, 20d\n  section Ship\n  Test :crit, a3, after a2, 9d\n  Release :a4, after a3, 9d\n",
  gitgraph:
    'gitGraph\n  commit\n  branch dev\n  checkout dev\n  commit tag: "v1"\n  branch fix\n  checkout fix\n  commit\n  checkout main\n  merge dev\n',
  radar:
    'radar-beta\n  title Skills\n  axis a["Speed"], b["Force"], c["Wit"]\n  curve x["Anna"]{4, 3, 5}\n  curve y["Bea"]{2, 5, 3}\n  max 5\n',
  xychart:
    'xychart-beta\n  title "Sales"\n  x-axis [jan, feb, mar]\n  y-axis "Euro" 0 --> 100\n  bar [30, 60, 45]\n  line [20, 50, 70]\n',
  treemap: 'treemap-beta\n"A"\n  "A1": 20\n  "A2": 10\n"B"\n  "B1": 15\n"C"\n  "C1": 15\n',
  venn: 'venn-beta\n  title Sets\n  set A["Apples"]:10\n  set B["Pears"]:8\n  union A,B["Both"]:3\n',
  quadrant:
    "quadrantChart\n  title Reach\n  x-axis Low --> High\n  y-axis Small --> Big\n  quadrant-1 Expand\n  quadrant-2 Promote\n  quadrant-3 Drop\n  quadrant-4 Improve\n  Camp A: [0.3, 0.6]\n",
  packet: 'packet-beta\n  title UDP\n  0-15: "Source"\n  16-31: "Destination"\n',
  journey:
    "journey\n  title My day\n  section Work\n    Make tea: 5: Me\n    Do work: 1: Me, Cat\n  section Home\n    Sit down: 4: Me\n",
  cynefin: 'cynefin-beta\n  title Work\n  complex\n    "Research"\n  clear\n    "Payroll"\n',
  railroad:
    'railroad-beta\n  title Numbers\n  digit = choice(terminal("0"), terminal("1"));\n  number = zeroOrMore(nonterminal("digit"));\n',
  wardley:
    "wardley-beta\n  title Tea\n  anchor Public [0.95, 0.6]\n  component Tea [0.8, 0.6]\n  component Water [0.4, 0.8]\n  Public -> Tea\n  Tea -> Water\n",
  sankey: "sankey-beta\n  Coal,Power,40\n  Gas,Power,30\n  Power,Homes,50\n",
  eventmodeling: "eventmodeling\n\ntf 01 ui CartUI\ntf 02 cmd AddItem\ntf 03 evt ItemAdded\n",
  ishikawa: "ishikawa-beta\n  Late orders\n    People\n      Too few\n    Tools\n      Old\n",
  treeview: 'treeView-beta\n  "src"\n    "main.ts"\n    "app.ts"\n',
  usecase: "usecase-beta\n  actor User\n  Buy(Buy)\n  User --> Buy\n",
};

/** Drawn with nothing but bands, whose colours tell one flow from the next. */
const PLAIN = ["sankey"];

const browser = await chromium.launch({ channel: CHANNEL });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
await context.addInitScript("globalThis.__name = (f) => f");

const open = async (code: string): Promise<Page> => {
  const page = await context.newPage();
  await page.goto(codeUrl(code));
  await page.waitForFunction(
    () => (window as unknown as Partial<Win>).__graphTest?.ready(),
    undefined,
    { timeout: 30000 },
  );
  return page;
};
const codeOf = (page: Page) =>
  page.evaluate(() => (window as unknown as Win).__graphTest.store.getState().code);
const apply = async (page: Page, code: string) => {
  await page.evaluate(async (c) => {
    const s = (window as unknown as Win).__graphTest.store.getState();
    await s.applyCode(c, { record: true });
    // All of it in the window: what is outside has nothing under it to read.
    s.requestFit();
  }, code);
  // The view travels there: it has arrived when it stays, all of it inside.
  await page.evaluate(async () => {
    const until = Date.now() + 5000;
    for (let still = 0, was = ""; still < 2 && Date.now() < until;) {
      await new Promise((done) => setTimeout(done, 70));
      const { x, y, right, bottom } = document
        .querySelector(".react-flow")!
        .getBoundingClientRect();
      const boxes = [...document.querySelectorAll(".react-flow__node")].map((n) =>
        n.getBoundingClientRect(),
      );
      // What draws a family comes with the first of it.
      const written = document.querySelector(".react-flow__viewport")!.textContent!.trim();
      const inside =
        written &&
        boxes.every((b) => b.x >= x && b.y >= y && b.right <= right && b.bottom <= bottom);
      const now = boxes.map((b) => `${b.x},${b.y}`).join(" ");
      still = inside && now === was ? still + 1 : 0;
      was = now;
    }
  });
};
const paint = (page: Page, selector: string, what: "backgroundColor" | "fill") =>
  page.evaluate(
    ([s, w]) => getComputedStyle(document.querySelector(s)!)[w as "fill"],
    [selector, what],
  );

/* ---------- from the inspector ---------- */

const page = await open(BODIES.flowchart);
const plain = await codeOf(page);
const panel = await paint(page, ".code-panel", "backgroundColor");
await page
  .locator("label", { hasText: /^Theme/ })
  .locator("select")
  .selectOption("forest");
await page.waitForFunction(() =>
  (window as unknown as Win).__graphTest.store.getState().code.includes("theme: forest"),
);
await page.waitForTimeout(400);
check(
  "the canvas takes the theme's ground",
  (await paint(page, ".react-flow__background", "backgroundColor")) === "rgb(255, 255, 255)",
  await paint(page, ".react-flow__background", "backgroundColor"),
);
check(
  "a box takes its colour",
  (await paint(page, ".react-flow__viewport .shape-fill", "fill")) === "rgb(205, 228, 152)",
  await paint(page, ".react-flow__viewport .shape-fill", "fill"),
);
check(
  "the panels keep the app's",
  (await paint(page, ".code-panel", "backgroundColor")) === panel,
);
await page
  .locator("label", { hasText: /^Hand-drawn/ })
  .locator("input")
  .click();
await page.waitForSelector(".sketched .shape-stroke");
check(
  "by hand, a group has its frame too",
  (await page.locator(".group-node > .hand-frame").count()) === 1,
);
check("and the file says so", /look: handDrawn/.test(await codeOf(page)), await codeOf(page));
await page.locator(".react-flow__pane").click({ position: { x: 5, y: 5 } });
await page.keyboard.press("Control+z");
await page.waitForFunction(() => !document.querySelector(".sketched"));
await page.keyboard.press("Control+z");
await page.waitForFunction(() => !document.querySelector(".canvas-wrap[data-drawing]"));
check("undo takes both back, and leaves the file as it was", (await codeOf(page)) === plain);

/* ---------- every family can be read in every theme ---------- */

const themes = ["default", "dark", "neutral", "forest", "base", "redux", "redux-dark"];
const jobs = Object.entries(BODIES);
await Promise.all(
  Array.from({ length: 3 }, async () => {
    const page = await open("flowchart LR\n  a\n");
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const [name, body] = job;
      const faint: string[] = [];
      for (const theme of themes) {
        await apply(page, `---\nconfig:\n  theme: ${theme}\n---\n${body}`);
        faint.push(
          ...(await page.evaluate((theme) => {
            const canvas = document.createElement("canvas").getContext("2d", {
              willReadFrequently: true,
            })!;
            const over = (colour: string, on: number[], alpha = 1) => {
              canvas.globalAlpha = 1;
              canvas.fillStyle = `rgb(${on.join(",")})`;
              canvas.fillRect(0, 0, 1, 1);
              canvas.globalAlpha = alpha;
              canvas.fillStyle = colour;
              canvas.fillRect(0, 0, 1, 1);
              return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
            };
            const light = (c: number[]) => {
              const [r, g, b] = c.map((v) => {
                const s = v / 255;
                return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
              });
              return 0.2126 * r + 0.7152 * g + 0.0722 * b;
            };
            const out: string[] = [];
            const view = document.querySelector(".react-flow__viewport")!;
            // Everything answers for its place, what takes no clicks too.
            const all = document.createElement("style");
            all.textContent = ".react-flow__viewport * { pointer-events: auto !important; }";
            document.head.append(all);
            const walk = document.createTreeWalker(view, NodeFilter.SHOW_TEXT);
            while (walk.nextNode()) {
              const el = walk.currentNode.parentElement!;
              const said = walk.currentNode.textContent!.trim();
              const box = el.getBoundingClientRect();
              if (!said || !box.width || el.closest("style, title, defs")) continue;
              const own = getComputedStyle(el);
              if (own.visibility === "hidden") continue;
              // What it stands on, from the ground up.
              const ground = getComputedStyle(
                document.querySelector(".react-flow__background")!,
              ).backgroundColor;
              const under = document
                .elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2)
                .filter((e) => view.contains(e))
                .reverse();
              if (!under.length) out.push(`${theme}: "${said}" is out of the window`);
              const shape = el.closest(".shape-node")?.querySelector(".shape-fill");
              let on = over(ground, [255, 255, 255]);
              for (const e of new Set([...under, ...(shape ? [shape] : [])])) {
                const s = getComputedStyle(e);
                const isText = e.tagName === "text" || e.tagName === "tspan";
                let fill = e instanceof SVGGeometryElement && !isText ? s.fill : "";
                const shades = /url\("?#([^")]+)/.exec(fill)?.[1];
                if (shades)
                  fill = getComputedStyle(
                    document.getElementById(shades)!.querySelector("stop")!,
                  ).stopColor;
                on = over(
                  fill && fill !== "none" ? fill : s.backgroundColor,
                  on,
                  Number(fill ? s.fillOpacity : 1) * Number(s.opacity),
                );
              }
              const ink = el instanceof SVGElement ? own.fill : own.color;
              const [a, b] = [light(over(ink, on)), light(on)];
              const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
              if (ratio < 2.5)
                out.push(`${theme}: "${said}" ${ink} on ${on} ${ratio.toFixed(1)}`);
            }
            all.remove();
            if (!view.textContent!.trim()) out.push("nothing is written");
            return out;
          }, theme)),
        );
      }
      check(`${name}: read in every theme`, faint.length === 0, faint);
    }
    await page.close();
  }),
);

/* ---------- by hand, where the boxes are ---------- */

const hand = await open("flowchart LR\n  a\n");
for (const [name, body] of Object.entries(BODIES)) {
  if (PLAIN.includes(name)) continue;
  await apply(hand, `---\nconfig:\n  look: handDrawn\n---\n${body}`);
  // The first time a family is opened its links come a moment after its nodes.
  await hand
    .waitForFunction(
      () => {
        const app = (window as unknown as Win).__graphTest;
        const links = app.store.getState().edges.length;
        return document.querySelectorAll(".react-flow__edge path").length >= links;
      },
      null,
      { timeout: 5000 },
    )
    .catch(() => {});
  const off = await hand.evaluate(() => {
    const frames = [...document.querySelectorAll(".hand-frame")];
    // The families drawn as a picture have its lines gone over instead.
    const lines = [
      ...document.querySelectorAll<SVGElement>(".react-flow__viewport path"),
    ].filter(
      (p) =>
        p.style.strokeLinecap === "round" || /^M[\d.-]+ [\d.-]+C/.test(p.getAttribute("d")!),
    );
    if (!frames.length && !lines.length) return ["none"];
    return frames.flatMap((f) => {
      const [a, b] = [f, f.parentElement!].map((e) => e.getBoundingClientRect());
      const far = Math.max(
        Math.abs(a.x - b.x),
        Math.abs(a.y - b.y),
        Math.abs(a.right - b.right),
        Math.abs(a.bottom - b.bottom),
      );
      // On the screen it is as large as the canvas is zoomed.
      const zoom = new DOMMatrix(
        getComputedStyle(document.querySelector(".react-flow__viewport")!).transform,
      ).a;
      return far / zoom > 1 ? [`${f.parentElement!.className}: ${far.toFixed(1)}px off`] : [];
    });
  });
  check(`${name}: its boxes by hand, on their borders`, off.length === 0, off);
}

/* ---------- Mermaid's preview, on the page its theme is meant for ---------- */

await hand.getByRole("tab", { name: "Preview" }).click();
for (const theme of ["dark", "redux-dark", "default", ""]) {
  await apply(hand, (theme && `---\nconfig:\n  theme: ${theme}\n---\n`) + BODIES.flowchart);
  const dark = theme.includes("dark");
  const page = dark
    ? await paint(hand, ".react-flow__background", "backgroundColor")
    : "rgb(255, 255, 255)";
  const stands = await hand
    .waitForFunction(
      (want) => {
        const host = document.querySelector("#panel-preview .preview");
        return host?.querySelector("svg") && getComputedStyle(host).backgroundColor === want;
      },
      page,
      { timeout: 10000 },
    )
    .then(() => true)
    .catch(() => false);
  check(
    `the preview of ${theme || "a file that says none"} stands on ${dark ? "the canvas's ground" : "white"}`,
    stands,
    await paint(hand, "#panel-preview .preview", "backgroundColor"),
  );
}

/* ---------- when what it is drawn with does not come ---------- */

const cut = await context.newPage();
await cut.route(/\/(sketch|themes)[^/]*\.(ts|js)/, (route) => route.abort());
await cut.goto(
  codeUrl(`---\nconfig:\n  theme: forest\n  look: handDrawn\n---\n${BODIES.flowchart}`),
);
check(
  "a diagram is still drawn, plainly",
  await cut
    .waitForSelector(".react-flow__viewport .shape-fill", { timeout: 20000 })
    .then(() => true)
    .catch(() => false),
);
await cut.close();

/* ---------- the look of them all ---------- */

const mine = await browser.newContext({ viewport: { width: 1400, height: 900 } });
await mine.grantPermissions(["clipboard-read", "clipboard-write"]);
await mine.addInitScript("globalThis.__name = (f) => f");
const first = await mine.newPage();
const visit = async (page: Page, code: string) => {
  await page.goto(codeUrl(code));
  await page.waitForFunction(
    () => (window as unknown as Partial<Win>).__graphTest?.ready(),
    undefined,
    { timeout: 30000 },
  );
};
const field = (page: Page) => page.locator("label", { hasText: /^Theme/ }).locator("select");
const forAll = async (page: Page, look: string) => {
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByRole("combobox", { name: "Diagram style" }).selectOption({ label: look });
  await page.keyboard.press("Escape");
};
const boxOf = (page: Page) => paint(page, ".react-flow__viewport .shape-fill", "fill");
const FOREST = "rgb(205, 228, 152)";

await visit(first, BODIES.flowchart);
const asItWas = await codeOf(first);
await forAll(first, "Forest");
await first.waitForSelector(".canvas-wrap[data-drawing]");
check(
  "picked in the menu, the diagram on screen takes it, and its file stays",
  (await boxOf(first)) === FOREST && (await codeOf(first)) === asItWas,
);

const other = "flowchart LR\n  x[Another] --> y\n";
const second = await mine.newPage();
await visit(second, other);
check(
  "another diagram that says nothing has it, after a reload too",
  (await boxOf(second)) === FOREST,
  await boxOf(second),
);
check(
  "and nothing is written in its file",
  !/theme/.test(await codeOf(second)),
  await codeOf(second),
);
const exported = await second.evaluate(() =>
  (
    window as unknown as {
      __graphTest: { exportWith(o: object): Promise<string> };
    }
  ).__graphTest.exportWith({ format: "svg" }),
);
check("its export has it", decodeURIComponent(exported).includes(".sf{fill:#cde498"));

await field(second).selectOption({ label: "Archyne" });
await second.waitForFunction(() => !document.querySelector(".canvas-wrap[data-drawing]"));
check(
  "one diagram can do without it, and says so",
  /theme: archyne/.test(await codeOf(second)),
  await codeOf(second),
);
const mermaid = await second.evaluate(() =>
  (
    window as unknown as {
      __graphTest: { exportWith(o: object): Promise<string> };
    }
  ).__graphTest.exportWith({ format: "svg", source: "mermaid" }),
);
check("which Mermaid still draws", /Another/.test(decodeURIComponent(mermaid)));
await field(second).selectOption("");
await second.waitForFunction(() => document.querySelector(".canvas-wrap[data-drawing]"));
check("and it can go back to being as the others", !/theme/.test(await codeOf(second)));

await second.keyboard.press("Control+k");
await second.keyboard.type("share link");
await second.keyboard.press("Enter");
await second.waitForFunction(async () => (await navigator.clipboard.readText()).includes("#"));
const link = await second.evaluate(() => navigator.clipboard.readText());
const guest = await context.newPage();
await guest.goto(codeUrl("flowchart LR\n  a\n").split("?")[0] + "#" + link.split("#")[1]);
await guest.waitForSelector(".react-flow__viewport .shape-fill");
await guest.waitForTimeout(600);
check(
  "whoever opens a shared one sees it so",
  (await boxOf(guest)) === FOREST,
  await boxOf(guest),
);

await forAll(second, "Archyne");
await second.waitForFunction(() => !document.querySelector(".canvas-wrap[data-drawing]"));
check("Archyne's own can be the look of them all again", !/theme/.test(await codeOf(second)));
await mine.close();

/* ---------- the preview of another file ---------- */

await apply(hand, `---\nconfig:\n  theme: forest\n  look: handDrawn\n---\n${BODIES.flowchart}`);
await hand.setInputFiles('input[type="file"]', {
  name: "other.d2",
  mimeType: "text/plain",
  buffer: Buffer.from("x: Bought\ny: Paid\nx -> y\n"),
});
await hand.locator(".import-canvas .react-flow__node").first().waitFor();
check(
  "the import preview is not drawn as the open diagram is",
  (await hand.locator(".import-canvas .sketched, .import-canvas .hand-frame").count()) === 0 &&
    (await hand.locator(".canvas-wrap .sketched").count()) > 0,
);
await hand.close();

await browser.close();
console.log(failed ? "\nthemes: FAILED" : "\nthemes: all checks passed");
process.exit(failed ? 1 : 0);
