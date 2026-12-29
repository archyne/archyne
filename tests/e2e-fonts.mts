/**
 * A diagram in another font: chosen in the panel, for the whole of it, for one
 * node and for the title, and drawn the same on the canvas and in a picture.
 *
 * How the file is read and written has unit tests. This holds what a browser
 * alone can tell: that the boxes fit words that are wider than ours, in every
 * sort of family, and that nothing is left in the font it had.
 *
 * Run:  npx tsx tests/e2e-fonts.mts   (needs the app served — see env.mts)
 */
import { chromium, type Page } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

interface Measured {
  id: string;
  type: string;
  sized: boolean;
  predicted: { width: number; height: number };
  actual: { width: number; height: number };
}
interface Hooks {
  exportWith(o: Record<string, unknown>): Promise<string>;
  measured(): Measured[];
  store: {
    getState(): {
      code: string;
      parseError: string | null;
      newDiagram(kind: string): void;
      applyCode(code: string): Promise<void>;
    };
  };
}
type Win = { __graphTest: Hooks };

let failed = false;
function check(label: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failed = true;
  console.log(ok ? `✓ ${label}` : `✗ ${label} — ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch({ channel: CHANNEL, headless: true });

async function until(page: Page, test: () => Promise<boolean>): Promise<boolean> {
  for (let i = 0; i < 50; i++) {
    if (await test()) return true;
    await page.waitForTimeout(100);
  }
  return false;
}
const open = async (code: string) => {
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
  page.setDefaultTimeout(15000);
  await page.goto(codeUrl(code));
  await page.locator(".react-flow__node").first().waitFor();
  return page;
};
const pictureOf = async (page: Page) => {
  const url = await page.evaluate(() =>
    (window as unknown as Win).__graphTest.exportWith({ format: "svg", source: "canvas" }),
  );
  return decodeURIComponent(url.replace(/^data:image\/svg\+xml[^,]*,/, ""));
};

/* ---------- every family, in fonts wider than ours ---------- */

const BODIES: Record<string, string> = {
  flowchart: "flowchart LR\n  a[Ordered] -->|a long label| b{Paid?}\n",
  class: "classDiagram\n  class Account {\n    +int number\n    +close() void\n  }\n",
  er: 'erDiagram\n  CUSTOMER {\n    int id PK "The key it goes by"\n    string fullName\n  }\n',
  state: "stateDiagram-v2\n  a: Waiting for a first payment\n  a --> b\n",
  sequence: "sequenceDiagram\n  participant A as The customer service\n  A->>B: hello\n",
  requirement:
    "requirementDiagram\n  requirement r1 {\n    id: 1\n    text: it does what it says\n    risk: high\n  }\n",
  c4: 'C4Context\n  Person(a, "A customer of the bank", "Has one or more accounts")\n',
  mindmap: "mindmap\n  root((A central idea))\n    First branch of it\n    Second branch\n",
  timeline: "timeline\n  2024 : Something happened\n  2025 : Something else did\n",
  kanban: "kanban\n  todo[To be done]\n    t1[Write the documentation down]\n",
  sankey: "sankey-beta\n\nElectricity,Households,30\nElectricity,Industry,50\n",
  gitgraph: 'gitGraph\n  commit id: "first"\n  branch development\n  commit id: "second"\n',
};

// The rest as "New…" starts them.
const starts = await open("flowchart LR\n  a\n");
const KINDS =
  "usecase pie architecture block swimlane ishikawa eventmodeling agentflow gantt wardley quadrant packet treemap treeview venn cynefin railroad xychart radar journey";
for (const kind of KINDS.split(" ")) {
  BODIES[kind] = await starts.evaluate(async (k) => {
    const { store } = (window as unknown as Win).__graphTest;
    const before = store.getState().code;
    store.getState().newDiagram(k);
    while (store.getState().code === before) await new Promise((ok) => setTimeout(ok, 20));
    return store.getState().code;
  }, kind);
}
await starts.close();

const families = Object.entries(BODIES);
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let next = families.shift(); next; next = families.shift()) {
      const [name, body] = next;
      const page = await open(`---\nconfig:\n  fontFamily: Verdana\n---\n${body}`).catch(
        (err: Error) => err,
      );
      if (page instanceof Error) {
        check(`${name}: opens`, false, page.message);
        continue;
      }
      await page.waitForTimeout(500);
      const wrong = await page.evaluate((family) => {
        const wrong = new Set<string>();
        const view = document.querySelector(".react-flow__viewport")!;
        const walk = document.createTreeWalker(view, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const el = walk.currentNode.parentElement!;
          const face = getComputedStyle(el).fontFamily;
          // An event model's data is code, in Mermaid's drawing too.
          const code = family === "eventmodeling" && face.includes("monospace");
          if (walk.currentNode.textContent!.trim() && !/^"?Verdana/.test(face) && !code) {
            wrong.add(`${walk.currentNode.textContent}: ${face}`);
          }
        }
        return [...wrong];
      }, name);
      check(`${name}: the canvas is in it, all of it`, wrong.length === 0, wrong);
      const off = await page.evaluate(() =>
        (window as unknown as Win).__graphTest.measured().filter(
          (n) =>
            !n.sized &&
            n.type !== "group" &&
            (Math.abs(n.predicted.width - n.actual.width) > 4 ||
              // A participant is measured with its lifeline.
              (n.type !== "participant" && Math.abs(n.predicted.height - n.actual.height) > 4)),
        ),
      );
      check(`${name}: the boxes are as wide as was worked out`, off.length === 0, off);
      const svg = await pictureOf(page);
      const left = name === "eventmodeling" ? /Segoe UI/ : /Segoe UI|Cascadia/;
      check(`${name}: and so is the picture`, /Verdana/.test(svg) && !left.test(svg));
      // Every word in the picture inside the box it is in.
      const out = await page.evaluate((markup) => {
        const host = document.createElement("div");
        host.style.cssText = "position:fixed;left:0;top:0;z-index:99999";
        host.innerHTML = markup;
        document.body.append(host);
        const all = host.querySelector("svg")!.getBoundingClientRect();
        const past = [...host.querySelectorAll("text")]
          .filter((el) => {
            const b = el.getBoundingClientRect();
            return (
              b.left < all.left - 1 || b.right > all.right + 1 || b.bottom > all.bottom + 1
            );
          })
          .map((el) => el.textContent);
        host.remove();
        return past;
      }, svg);
      check(`${name}: with every word on it`, out.length === 0, out);
      await page.close();
    }
  }),
);

/* ---------- chosen by hand ---------- */

const page = await open(
  "---\ntitle: Orders\n---\nflowchart LR\n  a[One] --> b[Two] --> c[Three]\n",
);
const code = () =>
  page.evaluate(() => (window as unknown as Win).__graphTest.store.getState().code);
const font = page.locator(".inspector").getByRole("combobox", { name: /^Font/ });
const faceOf = (at: string) =>
  page
    .locator(at)
    .first()
    .evaluate((el) => getComputedStyle(el).fontFamily.split(",")[0].replace(/"/g, ""));
const [title, a, b] = [
  ".diagram-heading",
  '.react-flow__node[data-id="a"] .shape-label',
  '.react-flow__node[data-id="b"] .shape-label',
];

await font.selectOption("Georgia");
check(
  "the whole diagram's is in the config",
  await until(page, async () =>
    (await code()).startsWith("---\ntitle: Orders\nconfig:\n  fontFamily: Georgia\n---\n"),
  ),
  await code(),
);
check("the title has it", await until(page, async () => (await faceOf(title)) === "Georgia"));
check("and the nodes", (await faceOf(a)) === "Georgia", await faceOf(a));

await page.locator('.react-flow__node[data-id="b"]').click();
await font.selectOption("Courier New");
check(
  "a node's is in its style",
  await until(page, async () => /style b font-family:Courier New/.test(await code())),
  await code(),
);
check(
  "and only that node has it",
  (await faceOf(b)) === "Courier New" && (await faceOf(a)) === "Georgia",
);

await page.locator('.react-flow__node[data-id="a"]').click({ modifiers: ["Control"] });
check(
  "two that differ say so",
  (await font.locator("option:checked").innerText()) !== "Courier New",
);
await font.selectOption("Verdana");
check(
  "and are given one together",
  await until(
    page,
    async () => (await faceOf(a)) === "Verdana" && (await faceOf(b)) === "Verdana",
  ),
);

await page.locator(title).click();
await font.selectOption("Impact");
check("the title has one to itself", (await faceOf(title)) === "Impact", await faceOf(title));
await font.selectOption({ label: "Another…" });
await page.keyboard.type("No Such Font");
await page.keyboard.press("Enter");
check(
  "any other goes by its name, and one that is missing is said to be",
  /No Such Font is not on this computer/.test(await page.locator(".font-note").innerText()) &&
    (await code()).includes('"font":"No Such Font"'),
  await code(),
);
await font.selectOption({ label: "Same as the diagram" });
check("and it goes back to the diagram's", (await faceOf(title)) === "Georgia");

const preview = await page.evaluate(() =>
  (window as unknown as Win).__graphTest.exportWith({ format: "svg", source: "mermaid" }),
);
const mermaid = decodeURIComponent(preview);
check("Mermaid reads both", /Georgia/.test(mermaid) && /Verdana/.test(mermaid));

await page.locator(".react-flow__pane").click({ position: { x: 40, y: 40 } });
await font.selectOption({ label: "Archyne's own" });
check(
  "taken away, the config goes with it",
  await until(page, async () =>
    (await code()).startsWith("---\ntitle: Orders\n---\nflowchart"),
  ),
  await code(),
);

// One declaration alone, which not every grammar takes as it is written.
for (const kind of ["class", "er", "requirement", "state"]) {
  const one = await open(BODIES[kind]);
  const node = one.locator(".react-flow__node").first();
  await node.click();
  await one
    .locator(".inspector")
    .getByRole("combobox", { name: /^Font/ })
    .selectOption("Courier New");
  await one.locator(".inspector .type-size input").fill("20");
  await one.waitForTimeout(300);
  const back = await one.evaluate(async () => {
    const { store } = (window as unknown as Win).__graphTest;
    await store.getState().applyCode(store.getState().code);
    return [store.getState().parseError, store.getState().code];
  });
  const face = await node.evaluate((el) =>
    [el, ...el.querySelectorAll("*")].some((e) =>
      getComputedStyle(e).fontFamily.startsWith('"Courier New"'),
    ),
  );
  check(`${kind}: a node's font and size open again`, back[0] === null && face, back);
  await one.close();
}

const pie = await open('pie\n  "a" : 3\n  "b" : 4\n');
await pie
  .locator(".inspector-font label", { hasText: /^Font/ })
  .locator("select")
  .selectOption("Georgia");
check(
  "a family with a panel of its own is asked too",
  await until(pie, () =>
    pie.evaluate(() =>
      /^---\nconfig:\n {2}fontFamily: Georgia\n---\npie/.test(
        (window as unknown as Win).__graphTest.store.getState().code,
      ),
    ),
  ),
);

await browser.close();
process.exit(failed ? 1 : 0);
