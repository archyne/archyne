/**
 * A colour given to one part of a chart — a slice, a curve, a branch — end to
 * end in a real browser, for every kind whose parts Mermaid can colour:
 *
 *   - picked in the inspector it is on the canvas, in the export and in
 *     Mermaid's own drawing of the file;
 *   - the picker stays while colours are tried, and they are one step of undo;
 *   - the part stays the one picked;
 *   - taken back, the file is as it was;
 *   - and all of it again from its row in the table of values, nothing picked.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-part-colours.mts
 */
import { chromium } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

let failed = false;
const check = (label: string, ok: boolean, detail: unknown = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${JSON.stringify(detail)}`}`);
};

type Node = { id: string; type?: string; selected?: boolean; data: { label?: unknown } };
type Win = {
  __graphTest: {
    ready(): boolean;
    exportWith(o: object): Promise<string>;
    store: {
      getState(): {
        code: string;
        nodes: Node[];
        onNodesChange(changes: object[]): void;
      };
    };
  };
};

interface Kind {
  name: string;
  code: string;
  /** The part of it picked, and what it is on the canvas. */
  part: string;
  type: string;
  /** What it is called in the table of values, where the kind has one. */
  row?: string;
}

const KINDS: Kind[] = [
  {
    name: "a pie's slice",
    row: "Open",
    code: 'pie title Orders\n  "Paid" : 40\n  "Open" : 25\n  "Lost" : 15\n',
    part: "Open",
    type: "pislice",
  },
  {
    name: "a radar chart's curve",
    row: "Bea",
    code: 'radar-beta\n  axis a["Speed"], b["Force"], c["Wit"]\n  curve x["Anna"]{4, 3, 5}\n  curve y["Bea"]{2, 5, 3}\n  max 5\n',
    part: "Bea",
    type: "rdcurve",
  },
  {
    name: "an XY chart's series",
    row: "Series 1",
    code: 'xychart-beta\n  x-axis [jan, feb, mar]\n  y-axis "Euro" 0 --> 100\n  bar [30, 60, 45]\n  line [20, 50, 70]\n',
    part: "",
    type: "xybar",
  },
  {
    name: "a quadrant chart's point",
    row: "Camp B",
    code: "quadrantChart\n  x-axis Low --> High\n  y-axis Small --> Big\n  Camp A: [0.3, 0.6]\n  Camp B: [0.7, 0.2]\n",
    part: "Camp B",
    type: "qdpoint",
  },
  {
    name: "a Venn diagram's set",
    code: 'venn-beta\n  set A["Apples"]:10\n  set B["Pears"]:8\n  union A,B["Both"]:3\n',
    part: "Pears",
    type: "vnset",
  },
  {
    name: "a treemap's section",
    row: "Work",
    code: 'treemap-beta\n"Home"\n  "Rent": 20\n  "Food": 10\n"Work"\n  "Desk": 15\n',
    part: "Work",
    type: "tmsection",
  },
  {
    name: "a treemap's leaf",
    row: "Food",
    code: 'treemap-beta\n"Home"\n  "Rent": 20\n  "Food": 10\n"Work"\n  "Desk": 15\n',
    part: "Food",
    type: "tmleaf",
  },
  {
    name: "a journey's section",
    row: "Home",
    code: "journey\n  title My day\n  section Work\n    Make tea: 5: Me\n    Do work: 1: Me, Cat\n  section Home\n    Sit down: 4: Me\n",
    part: "Home",
    type: "jysection",
  },
  {
    name: "a journey's task in no section",
    row: "(before any section)",
    code: "journey\n  Make tea: 5: Me\n  Do work: 1: Me, Cat\n",
    part: "Do work",
    type: "jytask",
  },
  {
    name: "a Sankey diagram's node",
    row: "Power, all",
    code: 'sankey-beta\nCoal,"Power, all",40\nGas,"Power, all",30\n"Power, all",Homes,50\n',
    part: "Power, all",
    type: "sknode",
  },
  {
    name: "a timeline's section",
    code: "timeline\n  section Before\n    2024 : Something\n  section After\n    2025 : Something else\n",
    part: "After",
    type: "tlsection",
  },
  {
    name: "a period of a timeline with no sections",
    code: "timeline\n  2024 : Something\n  2025 : Something else\n",
    part: "2025",
    type: "tlperiod",
  },
  {
    name: "a mind map's branch",
    code: "mindmap\n  root((Shop))\n    Cart\n      Items\n    Payment\n      Card\n",
    part: "Payment",
    type: "mindmap",
  },
  {
    name: "a mind map's branch, from an idea in it",
    code: "mindmap\n  root((Shop))\n    Cart\n      Items\n    Payment\n      Card\n",
    part: "Card",
    type: "mindmap",
  },
];
const TRIED = ["#00aa11", "#0011aa", "#d0106a"];
const LAST = "rgb(208, 16, 106)";

const browser = await chromium.launch({ channel: CHANNEL });
const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
await context.addInitScript("globalThis.__name = (f) => f");

const one = async ({ name, code, part, type, row }: Kind) => {
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(codeUrl(code));
  const codeOf = () =>
    page.evaluate(() => (window as unknown as Win).__graphTest.store.getState().code);
  /** The colours a drawing has, wherever it says them. */
  const coloursIn = (format: "canvas" | "archyne" | "mermaid") =>
    page.evaluate(async (format) => {
      let root: Element = document.querySelector(".react-flow__viewport")!;
      let host: HTMLElement | null = null;
      if (format !== "canvas") {
        const url = await (window as unknown as Win).__graphTest.exportWith({
          format: "svg",
          ...(format === "mermaid" ? { source: "mermaid" } : {}),
        });
        host = document.createElement("div");
        // A tree of its own, or its rules would paint the page too.
        const tree = host.attachShadow({ mode: "open" });
        tree.innerHTML = decodeURIComponent(url.slice(url.indexOf(",") + 1));
        document.body.append(host);
        root = tree.querySelector("svg")!;
      }
      const out = new Set<string>();
      for (const el of root.querySelectorAll("*")) {
        const s = getComputedStyle(el);
        for (const c of [s.fill, s.stroke, s.stopColor, s.borderTopColor, s.backgroundColor]) {
          out.add(c);
        }
      }
      host?.remove();
      return [...out];
    }, format);
  const until = (want: boolean) =>
    page.waitForFunction(
      ([colour, hex, want]) => {
        const all = document.querySelectorAll(".react-flow__viewport *");
        const has = [...all].some((el) => {
          const s = getComputedStyle(el);
          // Two mix it into what it stands on, and have it as it is in a property.
          if (["--tm", "--vn"].some((p) => s.getPropertyValue(p) === hex)) return true;
          return [s.fill, s.stroke, s.stopColor, s.borderTopColor, s.backgroundColor].includes(
            colour,
          );
        });
        return has === want;
      },
      [LAST, TRIED.at(-1)!, want] as const,
      { timeout: 8000 },
    );
  const told: Array<[string, boolean, unknown]> = [];
  const say = (label: string, ok: boolean, detail: unknown = "") =>
    told.push([label, ok, detail]);
  try {
    await page.waitForFunction(
      (type) => {
        const app = (window as unknown as Partial<Win>).__graphTest;
        return app?.ready() && app.store.getState().nodes.some((n) => n.type === type);
      },
      type,
      { timeout: 20000 },
    );
    const asItWas = await codeOf();
    if (!row)
      await page.evaluate(
        ([part, type]) => {
          const { nodes, onNodesChange } = (
            window as unknown as Win
          ).__graphTest.store.getState();
          const id = nodes.find((n) => n.type === type && (!part || n.data.label === part))!.id;
          onNodesChange(
            nodes.map((n) => ({ type: "select", id: n.id, selected: n.id === id })),
          );
        },
        [part, type] as const,
      );
    const field = row
      ? page.getByLabel(`Colour of ${row}`, { exact: true })
      : page.locator('.inspector input[type="color"]').first();
    await field.waitFor({ timeout: 8000 });
    await field.evaluate((el) => Object.assign(window, { __field: el }));
    // As a picker does while its handle is dragged. Changes soon after one
    // another are one step, and a slow machine is not quick enough: no time
    // passes for the page meanwhile.
    await page.evaluate(() => {
      const now = Date.now();
      Object.assign(window, { __clock: Date.now });
      Date.now = () => now;
    });
    for (const colour of TRIED) {
      await field.evaluate((el, colour) => {
        const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!;
        set!.call(el, colour);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }, colour);
      await page.waitForTimeout(120);
    }
    await page.evaluate(() => {
      Date.now = (window as unknown as { __clock: () => number }).__clock;
    });
    await until(true);
    say("on the canvas", true);
    say(
      "the picker is the same one",
      await page.evaluate(
        () => (window as unknown as { __field: Element }).__field.isConnected,
      ),
    );
    const picked = await page.evaluate(() =>
      (window as unknown as Win).__graphTest.store
        .getState()
        .nodes.filter((n) => n.selected)
        .map((n) => [n.type, n.data.label]),
    );
    if (row) say("still nothing is picked", picked.length === 0, picked);
    else
      say(
        "the part is still picked",
        picked.length === 1 && picked[0][0] === type && (!part || picked[0][1] === part),
        picked,
      );
    say("in the export", (await coloursIn("archyne")).includes(LAST));
    const theirs = await coloursIn("mermaid");
    say("in Mermaid's drawing", theirs.includes(LAST), theirs);
    const painted = await codeOf();
    await page
      .locator(row ? ".inspector .row-colour .mini" : ".inspector .color-row .mini")
      .first()
      .click();
    await until(false);
    say("taken back, the file is as it was", (await codeOf()) === asItWas, await codeOf());
    await page.locator(".react-flow__pane").click({ position: { x: 4, y: 4 } });
    await page.keyboard.press("Control+z");
    await until(true);
    say("undone, the colour is back", (await codeOf()) === painted);
    await page.keyboard.press("Control+z");
    await until(false);
    say("and all that were tried are one step", (await codeOf()) === asItWas, await codeOf());
  } catch (e) {
    say("done to the end", false, [String(e).slice(0, 300), await codeOf().catch(() => "")]);
  }
  say("no error", errors.length === 0, errors);
  await page.close();
  return () => {
    console.log(row ? `${name}, from the table` : name);
    for (const [label, ok, detail] of told) check(label, ok, detail);
  };
};

// A few at a time: each is a page of its own.
const runs = [...KINDS.map((k) => ({ ...k, row: undefined })), ...KINDS.filter((k) => k.row)];
for (let k = 0; k < runs.length; k += 5) {
  for (const tell of await Promise.all(runs.slice(k, k + 5).map(one))) tell();
}

await browser.close();
console.log(failed ? "\nFAILED" : "\nAll good.");
process.exit(failed ? 1 : 0);
