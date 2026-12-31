/**
 * The side panel's width, how its height is shared, and the editor's type size.
 *
 * Both are stores with unit tests (`src/layoutStore.test.ts`,
 * `src/prefs.test.ts`), and both are worthless if the number never reaches
 * the screen: a width the stylesheet overrides, a font size CodeMirror's own
 * theme wins over, a divider whose hit area is behind the panel. None of that
 * is visible outside a browser.
 *
 * Formatting is covered from the other end too (`src/format.test.ts`); what
 * is checked here is that the command reaches the document — through the
 * button and through Shift+Alt+F.
 *
 * The folded `%% graph:…` section is here for a third reason: folding is a
 * view state, and every edit made on the canvas replaces the whole document.
 * Only a browser can say whether the section stays shut when a node moves.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-panel.mts
 */
import { chromium } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

const MESSY = `flowchart TD
subgraph edge [Edge]
a[Start] --> b[Work]
end
b --> c[Done]`;

const TIDY = `flowchart TD
  subgraph edge [Edge]
    a[Start] --> b[Work]
  end
  b --> c[Done]`;

let failed = false;

function check(label: string, ok: boolean, detail: string): void {
  if (ok) {
    console.log(`✓ ${label}`);
  } else {
    failed = true;
    console.error(`✗ ${label} — ${detail}`);
  }
}

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(codeUrl(MESSY));
await page.waitForSelector(".side-resizer");
await page.waitForTimeout(1200);

const sideWidth = async () => (await page.locator(".side").boundingBox())?.width ?? 0;
const fontSize = () =>
  page.locator(".cm-editor").evaluate((el) => getComputedStyle(el).fontSize);
const source = () => page.locator(".cm-content").innerText();

/* ---------- the divider ---------- */

const initial = await sideWidth();
check("the panel starts at the width the stylesheet gives it", initial === 380, `${initial}px`);

const handle = (await page.locator(".side-resizer").boundingBox())!;
await page.mouse.move(handle.x + handle.width / 2, handle.y + 300);
await page.mouse.down();
await page.mouse.move(handle.x + handle.width / 2 - 160, handle.y + 300, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(200);
const dragged = await sideWidth();
check("dragging the divider widens the panel", dragged === initial + 160, `${dragged}px`);

await page.reload();
await page.waitForSelector(".side-resizer");
await page.waitForTimeout(1000);
check("the width survives a reload", (await sideWidth()) === dragged, `${await sideWidth()}px`);

// Narrow enough that the chosen width no longer fits beside a usable canvas,
// but still above the breakpoint where the panels become drawers.
await page.setViewportSize({ width: 1000, height: 900 });
await page.waitForTimeout(300);
const squeezed = await sideWidth();
check("a narrow window takes the space back", squeezed === 480, `${squeezed}px`);

await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForTimeout(300);
check(
  "and the chosen width returns with the space",
  (await sideWidth()) === dragged,
  `${await sideWidth()}px, expected ${dragged}px`,
);

await page.locator(".side-resizer").focus();
await page.keyboard.press("ArrowLeft");
await page.keyboard.press("ArrowLeft");
const nudged = await sideWidth();
check("arrow keys move the divider", nudged === dragged + 32, `${nudged}px`);

await page.keyboard.press("Home");
await page.waitForTimeout(200);
check(
  "Home hands the width back to the stylesheet",
  (await sideWidth()) === 380,
  `${await sideWidth()}px`,
);

/* ---------- the divider between code and inspector ---------- */

const codeHeight = async () => (await page.locator(".code-panel").boundingBox())?.height ?? 0;
const column = (await page.locator(".side").boundingBox())!;
const below = async () => column.height - (await codeHeight());
const near = (a: number, b: number) => Math.abs(a - b) <= 1;
const seam = page.locator(".inspector-resizer");
const dragSeam = async (by: number) => {
  const box = (await seam.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + by, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(200);
};

const untouched = await below();
await seam.click();
check("a click on the seam moves nothing", (await below()) === untouched, `${await below()}px`);

await dragSeam(-150);
const raised = await below();
check(
  "dragging the seam up gives the inspector the height",
  near(raised, untouched + 150),
  `${untouched}px → ${raised}px`,
);
const inspectorBox = (await page.locator(".inspectors").boundingBox())!;
check(
  "and the inspector fills what it was given",
  near(inspectorBox.height, raised),
  `${inspectorBox.height}px of ${raised}px`,
);
await page.screenshot({ path: "e2e-out/panel-inspector-tall.png" });

await page.reload();
await page.waitForSelector(".inspectors.sized .inspector");
await page.waitForTimeout(1000);
check("the height survives a reload", near(await below(), raised), `${await below()}px`);

await page.locator(".shape-node").first().click();
await page.waitForSelector("#inspector-label");
check(
  "picking a node does not move the seam",
  near(await below(), raised),
  `${await below()}px, expected ${raised}px`,
);

await page.setViewportSize({ width: 1440, height: 600 });
await page.waitForTimeout(300);
const shortColumn = (await page.locator(".side").boundingBox())!.height;
const shortShare = 1 - (await codeHeight()) / shortColumn;
check(
  "a shorter window keeps the share, not the pixels",
  Math.abs(shortShare - raised / column.height) < 0.01,
  `${shortShare} of ${shortColumn}px`,
);
await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForTimeout(300);

await dragSeam(-2000);
check("the code keeps its floor", near(await codeHeight(), 140), `${await codeHeight()}px`);
await dragSeam(2000);
check("and so does the inspector", near(await below(), 100), `${await below()}px`);

await seam.focus();
await page.keyboard.press("ArrowUp");
await page.keyboard.press("ArrowUp");
check("arrow keys move the seam", near(await below(), 132), `${await below()}px`);
// A node is still picked from above, and the canvas moves that by the arrows.
await page.locator(".side-resizer").focus();
await page.keyboard.press("ArrowLeft");
await page.keyboard.press("Home");
await page.waitForTimeout(600);
check(
  "and not the node that is picked, from either divider",
  (await page.locator(".shape-node").count()) > 0 &&
    (await page.locator("#inspector-label").count()) === 1 &&
    !(await source()).includes("graph:"),
  JSON.stringify(await source()),
);
await page.waitForTimeout(200);
check(
  "and it says where it is",
  near(Number(await seam.getAttribute("aria-valuenow")), 132),
  `${await seam.getAttribute("aria-valuenow")}`,
);

await seam.dblclick();
await page.waitForTimeout(200);
check(
  "a double-click hands the height back to the stylesheet",
  (await page.locator(".inspectors.sized").count()) === 0,
  `${await below()}px`,
);
await page.locator(".react-flow__pane").click({ position: { x: 20, y: 20 } });
await page.waitForTimeout(300);
check("which is where it began", near(await below(), untouched), `${await below()}px`);

/* ---------- hiding the panels ---------- */

const canvasWidth = async () =>
  (await page.locator(".canvas-column").boundingBox())?.width ?? 0;
const button = (name: string) => page.getByRole("button", { name, exact: true });
const before = await canvasWidth();
await button("Hide the shapes panel").click();
check(
  "the shapes panel goes, and the canvas takes its room",
  !(await page.locator(".palette").isVisible()) && (await canvasWidth()) > before + 150,
  `${before}px → ${await canvasWidth()}px`,
);
await button("Hide the code panel").click();
check(
  "with both away the canvas has the whole window",
  !(await page.locator(".side").isVisible()) &&
    !(await page.locator(".side-resizer").isVisible()) &&
    (await canvasWidth()) === 1440,
  `${await canvasWidth()}px`,
);
await page.screenshot({ path: "e2e-out/panels-hidden.png" });

await page.reload();
await page.waitForSelector(".shape-node");
await page.waitForTimeout(1000);
check(
  "both stay away after a reload",
  !(await page.locator(".palette").isVisible()) && !(await page.locator(".side").isVisible()),
  "a panel came back",
);

await page.locator(".shape-node").first().click({ button: "right" });
await page.getByRole("menuitem", { name: "Rename" }).click();
await page.waitForTimeout(300);
check(
  "renaming from the menu brings back the panel it happens in, focused",
  (await page.locator("#inspector-label").isVisible()) &&
    (await page.evaluate(() => document.activeElement?.id)) === "inspector-label",
  `focus on ${await page.evaluate(() => document.activeElement?.id)}`,
);
await button("Hide the code panel").click();

await page.setViewportSize({ width: 905, height: 900 });
await page.waitForTimeout(300);
const bar = (await page.locator(".toolbar").boundingBox())!.height;
check("the toolbar stays on one row down to the drawers", bar < 50, `${bar}px high`);

await page.setViewportSize({ width: 800, height: 900 });
await page.waitForTimeout(300);
await button("Code").click();
await page.waitForTimeout(300);
check(
  "hidden on a wide window, it still opens as a drawer on a narrow one",
  (await page.locator(".cm-content").isVisible()) &&
    !(await page.locator(".panel-toggles").isVisible()),
  "the drawer did not open",
);
await page.locator(".drawer-close").click();
await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForTimeout(300);

await page.keyboard.press("Control+k");
await page.keyboard.type("Show the code panel");
await page.keyboard.press("Enter");
await button("Show the shapes panel").click();
check(
  "the command palette and the button bring them back",
  (await page.locator(".palette").isVisible()) && (await sideWidth()) === 380,
  `side ${await sideWidth()}px`,
);

/* ---------- type size ---------- */

check(
  "the editor starts at its default size",
  (await fontSize()) === "12.5px",
  await fontSize(),
);

await page.getByRole("button", { name: "Larger text" }).click();
await page.getByRole("button", { name: "Larger text" }).click();
check("A+ grows the text", (await fontSize()) === "14.5px", await fontSize());

await page.locator(".cm-content").click();
await page.keyboard.press("Control+=");
check("Ctrl+= grows it from the keyboard", (await fontSize()) === "15.5px", await fontSize());

await page.keyboard.press("Control+0");
check("Ctrl+0 puts it back", (await fontSize()) === "12.5px", await fontSize());

/* ---------- formatting ---------- */

check(
  "the document arrives unformatted",
  (await source()) === MESSY,
  JSON.stringify(await source()),
);

await page.getByRole("button", { name: "Format", exact: true }).click();
await page.waitForTimeout(200);
check(
  "the Format button indents it",
  (await source()) === TIDY,
  JSON.stringify(await source()),
);

await page.goto(codeUrl(MESSY));
await page.waitForSelector(".cm-content");
await page.waitForTimeout(1200);
await page.locator(".cm-content").click();
await page.keyboard.press("Shift+Alt+F");
await page.waitForTimeout(200);
check("so does Shift+Alt+F", (await source()) === TIDY, JSON.stringify(await source()));

/* ---------- the metadata section ---------- */

// A diagram carrying the comments the app writes for itself.
const WITH_META = `flowchart TD
  a[Start] --> b[Done]
%% graph:positions {"a":{"x":0,"y":0},"b":{"x":0,"y":120}}
%% graph:styles {"a":{"fill":"#123456"}}
`;

await page.goto(codeUrl(WITH_META));
await page.waitForSelector(".cm-content");
await page.waitForTimeout(1500);

const placeholder = page.locator(".cm-metaFold");
check(
  "the metadata folds into one line that says what it is",
  (await placeholder.count()) === 1 &&
    (await placeholder.innerText()) === "%% graph: positions, styles …",
  `${await placeholder.count()} placeholders: ${await placeholder.innerText().catch(() => "—")}`,
);
check(
  "and the editor no longer shows the raw comments",
  !(await source()).includes("graph:positions {"),
  JSON.stringify(await source()),
);

const stored = await page.evaluate(
  () =>
    (
      window as unknown as { __graphTest: { store: { getState(): { code: string } } } }
    ).__graphTest.store.getState().code,
);
check(
  "folded is not deleted — the document still carries them",
  stored.includes("%% graph:positions") && stored.includes("%% graph:styles"),
  JSON.stringify(stored),
);

// Dragging rewrites `graph:positions`, which replaces the document.
const node = page.locator(".shape-node").first();
const nodeBox = (await node.boundingBox())!;
await page.mouse.move(nodeBox.x + nodeBox.width / 2, nodeBox.y + nodeBox.height / 2);
await page.mouse.down();
await page.mouse.move(nodeBox.x + nodeBox.width / 2 + 80, nodeBox.y + nodeBox.height / 2 + 40, {
  steps: 10,
});
await page.mouse.up();
await page.waitForTimeout(1000);
check(
  "moving a node does not make it spring open",
  (await placeholder.count()) === 1,
  `${await placeholder.count()} placeholders after the drag`,
);

await placeholder.first().click();
await page.waitForTimeout(200);
check(
  "clicking it shows the real lines",
  (await source()).includes("%% graph:positions {") && (await placeholder.count()) === 0,
  JSON.stringify(await source()),
);

await page.reload();
await page.waitForSelector(".cm-content");
await page.waitForTimeout(1500);
check(
  "and having opened it once, it opens that way again",
  (await placeholder.count()) === 0,
  `${await placeholder.count()} placeholders after the reload`,
);

await browser.close();
console.log(failed ? "\npanel FAILED" : "\nthe panel resizes and the editor obeys");
process.exit(failed ? 1 : 0);
