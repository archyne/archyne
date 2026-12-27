/**
 * A flowchart link's colour, width and motion, from the inspector to the file,
 * the canvas and an exported picture.
 *
 * The unit tests say what is written and what the emitter returns. What they
 * cannot say is what a browser paints: a head is a `<marker>` found by name in
 * another part of the page, and one whose name does not match is not an error
 * but a line with no arrow.
 *
 * Run:  npx tsx tests/e2e-links.mts   (needs the app served — see env.mts)
 */
import { chromium, type Page } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

interface Hooks {
  ready(): boolean;
  exportWith(o: Record<string, unknown>): Promise<string>;
  store: {
    getState(): {
      code: string;
      undo(): void;
      edges: Array<{ id: string }>;
      onEdgesChange(changes: unknown[]): void;
    };
  };
}

const CODE = `flowchart LR
  %% kept
  a[One] -- first --> b[Two] --> c[Three]
  c --o d
  linkStyle 1 stroke:#00aa00
`;

let failed = false;
function check(label: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failed = true;
  console.log(ok ? `✓ ${label}` : `✗ ${label} — ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page: Page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
page.setDefaultTimeout(10000);
const picture: Page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

const code = () =>
  page.evaluate(
    () => (window as unknown as { __graphTest: Hooks }).__graphTest.store.getState().code,
  );

/** What the nth link is painted with, and the head it ends in. */
const PAINT = ([selector, at]: [string, number]) => {
  const path = document.querySelectorAll(selector)[at];
  const style = getComputedStyle(path);
  const id = /#([^"')]+)/.exec(
    path.getAttribute("marker-end") ?? path.getAttribute("markerEnd") ?? "",
  )?.[1];
  const head = id ? document.getElementById(id)?.querySelector("path, polyline") : null;
  return {
    stroke: style.stroke,
    width: style.strokeWidth,
    dash: style.strokeDasharray,
    animation: style.animationName,
    seconds: style.animationDuration,
    head: head ? [getComputedStyle(head).fill, getComputedStyle(head).stroke] : null,
  };
};
const onCanvas = (at: number) =>
  page.evaluate(PAINT, [".react-flow__edge-path", at] as [string, number]);

/** Pick the nth link, as a click on it does. */
async function pick(at: number): Promise<void> {
  await page.evaluate((n) => {
    const s = (window as unknown as { __graphTest: Hooks }).__graphTest.store.getState();
    s.onEdgesChange(s.edges.map((e, i) => ({ type: "select", id: e.id, selected: i === n })));
  }, at);
  await page.waitForSelector(".inspector .color-row");
}

const RED = "rgb(255, 0, 0)";

try {
  await page.goto(codeUrl(CODE));
  await page.waitForFunction(
    () => (window as unknown as { __graphTest?: Hooks }).__graphTest?.ready(),
    undefined,
    { timeout: 30000 },
  );
  const field = (name: string) => page.locator(".inspector").getByLabel(name, { exact: true });

  // By its text: a select's label holds its options' words as well.
  const motion = page.locator(".inspector label", { hasText: "Animation" }).locator("select");

  let paint = await onCanvas(1);
  check(
    "a colour in the file is on the line and on its head",
    paint.stroke === "rgb(0, 170, 0)" && Boolean(paint.head?.includes("rgb(0, 170, 0)")),
    paint,
  );
  check("a round head is found too", (await onCanvas(2)).head !== null);

  await pick(1);
  check(
    "the inspector shows the colour the file gives",
    (await field("Colour").inputValue()) === "#00aa00",
    await field("Colour").inputValue(),
  );

  await pick(0);
  await field("Colour").fill("#ff0000");
  await field("Width").fill("4");
  await motion.selectOption("fast");
  await page.waitForTimeout(200);
  check(
    "the colour is seen while it is being chosen",
    (await onCanvas(0)).stroke === RED,
    await onCanvas(0),
  );
  const written = await code();
  check(
    "the file says it, and the rest of it is as it was",
    written.includes("a[One] e1@-- first --> b[Two] --> c[Three]") &&
      written.includes("%% kept") &&
      written.includes("linkStyle 1 stroke:#00aa00") &&
      written.includes("linkStyle 0 stroke:#ff0000,stroke-width:4px") &&
      written.includes('e1@{ animation: "fast" }'),
    written,
  );

  await pick(1);
  paint = await onCanvas(0);
  check(
    "the canvas draws it",
    paint.stroke === RED &&
      paint.width === "4px" &&
      paint.animation === "link-flow" &&
      Boolean(paint.head?.includes(RED)),
    paint,
  );

  const url: string = await page.evaluate(() =>
    (window as unknown as { __graphTest: Hooks }).__graphTest.exportWith({
      format: "svg",
      source: "canvas",
      background: "light",
    }),
  );
  await picture.setContent(
    decodeURIComponent(url.replace(/^data:image\/svg\+xml;charset=utf-8,/, "")),
  );
  const drawn = await picture.evaluate(PAINT, ["path.e", 0] as [string, number]);
  check(
    "and so does an exported SVG",
    drawn.stroke === RED &&
      drawn.width === "4px" &&
      drawn.animation === "link-flow" &&
      Boolean(drawn.head?.includes(RED)),
    drawn,
  );

  await page.emulateMedia({ reducedMotion: "reduce" });
  await picture.emulateMedia({ reducedMotion: "reduce" });
  check(
    "nothing moves for a reader who asked for stillness",
    (await onCanvas(0)).animation === "none" &&
      (await picture.evaluate(PAINT, ["path.e", 0] as [string, number])).animation === "none",
  );
  await page.emulateMedia({ reducedMotion: "no-preference" });

  await pick(0);
  await motion.selectOption("none");
  await page.locator(".inspector .color-row .mini").click();
  await page.waitForTimeout(200);
  const reset = await code();
  check(
    "Reset and None take it off again",
    !reset.includes("linkStyle 0") && !reset.includes("animation"),
    reset,
  );

  // Dragging through the picker is one change, not one for each colour crossed.
  const before = await code();
  for (const c of ["#110000", "#220000", "#330000"]) await field("Colour").fill(c);
  check("a drag through the picker is written", (await code()).includes("#330000"));
  await page.evaluate(() =>
    (window as unknown as { __graphTest: Hooks }).__graphTest.store.getState().undo(),
  );
  await page.waitForTimeout(300);
  check("and undone in one step", (await code()) === before, await code());
} finally {
  await browser.close();
}

console.log(failed ? "\na link's looks went wrong" : "\na link looks as its file says");
process.exit(failed ? 1 : 0);
