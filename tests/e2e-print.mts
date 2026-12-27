/**
 * The diagram on paper: alone, on one page, turned the way it is wider.
 *
 * `window.print` opens a dialog no test can answer, so it is replaced by a
 * note that it was called, and the browser is asked for the PDF it would have
 * sent to the printer.
 *
 * Run:  npx tsx tests/e2e-print.mts   (needs the app served — see env.mts)
 */
import { chromium } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

let failed = false;
function check(label: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failed = true;
  console.log(ok ? `✓ ${label}` : `✗ ${label} — ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({
  viewport: { width: 1500, height: 900 },
  colorScheme: "dark",
});
page.setDefaultTimeout(15000);
await page.addInitScript(() => {
  const w = window as unknown as { printed: number };
  w.printed = 0;
  window.print = () => void w.printed++;
});
const sheet = page.locator("body > .print-sheet");
const printed = (n: number) =>
  page.waitForFunction((n) => (window as unknown as { printed: number }).printed === n, n);
/** The page sizes of the PDF, in points. */
const pages = async () => {
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString("latin1");
  return [...pdf.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)].map((m) => [
    Number(m[1]),
    Number(m[2]),
  ]);
};
const done = () => page.evaluate(() => void window.dispatchEvent(new Event("afterprint")));

const chain = (dir: string) =>
  `flowchart ${dir}\n${Array.from({ length: 14 }, (_, i) => `  n${i}[Step ${i}] --> n${i + 1}[Step ${i + 1}]`).join("\n")}\n`;

await page.goto(codeUrl(chain("LR")));
await page.locator('.react-flow__node[data-id="n14"]').waitFor({ state: "attached" });
await page.keyboard.press("Control+P");
await printed(1);
check("nothing of it is seen on screen", !(await sheet.isVisible()));
await page.emulateMedia({ media: "print" });
check(
  "on paper there is the diagram and nothing else",
  (await sheet.isVisible()) && !(await page.locator("#root").isVisible()),
);
check(
  "the paper is white in the dark theme",
  await page.evaluate(() => {
    const { colorScheme, backgroundColor } = getComputedStyle(document.documentElement);
    return colorScheme === "light" && backgroundColor === "rgb(255, 255, 255)";
  }),
);
await page.emulateMedia({ media: null });
const svg = decodeURIComponent((await sheet.getAttribute("src")) ?? "");
check("all of it, past the edge of the window", /Step 0\b/.test(svg) && /Step 14\b/.test(svg));
const wide = await pages();
check(
  "a wide one is on one page, on its side",
  wide.length === 1 && wide[0][0] > wide[0][1],
  wide,
);
await done();
check("it is gone when the printing is over", (await sheet.count()) === 0);

await page.goto(codeUrl(chain("TB")));
await page.locator('.react-flow__node[data-id="n14"]').waitFor({ state: "attached" });
await page.keyboard.press("Control+K");
await page.keyboard.type("Print");
await page.keyboard.press("Enter");
await printed(1);
const tall = await pages();
check(
  "a tall one is on one page, upright, from the command palette",
  tall.length === 1 && tall[0][0] < tall[0][1],
  tall,
);
await done();

await page.emulateMedia({ media: "print" });
check(
  "the browser's own Print has the canvas without the panels",
  (await page.locator(".react-flow__node").first().isVisible()) &&
    !(await page.locator(".toolbar").isVisible()) &&
    !(await page.locator(".side").isVisible()),
);
await page.emulateMedia({ media: null });

// One the app only previews is printed from Mermaid's drawing.
await page.goto(codeUrl("info\n"));
await page.locator(".read-only").waitFor();
await page.locator("body").press("Control+P");
await printed(1);
const preview = decodeURIComponent((await sheet.getAttribute("src")) ?? "");
check("one that is only previewed is printed from the preview", preview.includes("<svg"));

await page.goto(codeUrl("flowchart LR\n"));
await page.locator(".toolbar").waitFor();
await page.keyboard.press("Control+P");
await page.locator(".toast", { hasText: "This diagram is empty" }).waitFor();
check("an empty one is said to be, and not printed", (await sheet.count()) === 0);

await browser.close();
process.exit(failed ? 1 : 0);
