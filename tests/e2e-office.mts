/**
 * The diagram as shapes in another program, through the dialogs a person uses:
 *
 *   - Export offers PowerPoint and draw.io, and only the options they have;
 *   - the file holds the nodes, the connections tied to them, and the icons;
 *   - Export all writes a slide, or a page, to each diagram of the workspace,
 *     and says which of them it could not draw.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-office.mts [folder to keep the files in]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { chromium, type Page } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

const KEEP = process.argv[2];
let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

const CODE = `architecture-beta
  group cloud(cloud)[Cloud]
  service web(logos:nginx)[Web] in cloud
  service db(database)[Database] in cloud

  web:R -[query]-> L:db
`;

async function saved(page: Page, name: string, press: () => Promise<void>): Promise<Buffer> {
  const [download] = await Promise.all([page.waitForEvent("download"), press()]);
  const bytes = await readFile((await download.path())!);
  if (KEEP) {
    await mkdir(KEEP, { recursive: true });
    await writeFile(join(KEEP, name), bytes);
  }
  check(`${name} is named for what it is`, download.suggestedFilename().endsWith(name));
  return bytes;
}
const count = (text: string, what: RegExp) => (text.match(what) ?? []).length;

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
try {
  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(codeUrl(CODE));
  await page.locator(".react-flow__node").nth(2).waitFor();
  await page.waitForTimeout(600);

  console.log("Export");
  await page.getByRole("button", { name: "Export…" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Format").selectOption("pptx");
  check("no renderer to choose", (await dialog.getByLabel("Source").count()) === 0);
  check("no pixels to choose", (await dialog.getByLabel("Quality").count()) === 0);
  check("on white", (await dialog.getByLabel("Background").inputValue()) === "light");
  check("and it says what the file is", await dialog.getByText("not a picture").isVisible());
  await dialog.locator(".export-preview[aria-busy=false] img").waitFor();
  const deck = unzipSync(
    await saved(page, "diagram.pptx", () =>
      dialog.getByRole("button", { name: "Export PPTX" }).click(),
    ),
  );
  const slide = strFromU8(deck["ppt/slides/slide1.xml"]);
  check("a slide with its words", slide.includes("<a:t>Database</a:t>"), slide.slice(0, 300));
  check(
    "a connector tied at both ends",
    count(slide, /<p:cxnSp>/g) === 1 && count(slide, /<a:(st|end)Cxn /g) === 2,
  );
  check("a white slide", /<p:bg>.*?val="ffffff"/i.test(slide));
  const media = Object.keys(deck).filter((f) => f.startsWith("ppt/media/"));
  check(
    "each icon as a drawing, and as pixels",
    media.filter((f) => f.endsWith(".svg")).length === 3 &&
      media.filter((f) => f.endsWith(".png")).length === 3,
    media.join(" "),
  );
  const png = Buffer.from(deck[media.find((f) => f.endsWith(".png"))!]);
  check("with enough of them", png.readUInt32BE(16) > 60, String(png.readUInt32BE(16)));
  await dialog.waitFor({ state: "hidden" });

  await page.getByRole("button", { name: "Export…" }).first().click();
  await dialog.getByLabel("Format").selectOption("drawio");
  await dialog.locator(".export-preview[aria-busy=false] img").waitFor();
  const drawio = (
    await saved(page, "diagram.drawio", () =>
      dialog.getByRole("button", { name: "Export DRAWIO" }).click(),
    )
  ).toString("utf8");
  check(
    "draw.io: a connector from one service to the other",
    /source="web" target="db"/.test(drawio) && drawio.includes('parent="cloud"'),
  );
  check("draw.io: the icons", count(drawio, /image=data:image\/svg\+xml,/g) === 3);

  check("draw.io: a white page", drawio.includes('background="#ffffff"'));

  console.log("Transparent");
  const clear = async (format: string, button: string) => {
    await page.getByRole("button", { name: "Export…" }).first().click();
    await dialog.getByLabel("Background").selectOption("transparent");
    await dialog.getByLabel("Format").selectOption(format);
    check(
      "chosen before the format, it stays",
      (await dialog.getByLabel("Background").inputValue()) === "transparent",
    );
    await page.waitForTimeout(500);
    await dialog.locator(".export-preview[aria-busy=false] img").waitFor();
    return saved(page, `diagram.${format}`, () =>
      dialog.getByRole("button", { name: button }).click(),
    );
  };
  const open = strFromU8(
    unzipSync(await clear("pptx", "Export PPTX"))["ppt/slides/slide1.xml"],
  );
  check("a slide with no ground of its own", !open.includes("<p:bg>"));
  check(
    "in the colours of a white page",
    open.includes("<a:t>Database</a:t>") &&
      !/f[0-9a-f]f[0-9a-f]f[0-9a-f]"\/><\/a:solidFill><a:latin/i.test(open),
  );
  const page2 = (await clear("drawio", "Export DRAWIO")).toString("utf8");
  check("draw.io: a page with none", !/<mxGraphModel[^>]* background=/.test(page2));

  console.log("Export all");
  await page.getByRole("button", { name: "New diagram" }).first().click();
  await page.waitForTimeout(400);
  await page.locator(".cm-content").first().click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText("sequenceDiagram\n  Ann->>Bob: hello\n");
  await page.locator(".participant-head").nth(1).waitFor();
  await page.waitForTimeout(400);
  const all = async (format: string, name: string) => {
    await page.getByRole("button", { name: "More" }).click();
    await page
      .getByRole("group", { name: "More" })
      .getByRole("button", { name: "Export all diagrams…" })
      .click();
    await page.getByRole("radio", { name: format }).check();
    return saved(page, name, () =>
      page.getByRole("button", { name: "Export", exact: true }).click(),
    );
  };
  const both = unzipSync(await all("A PowerPoint deck", "diagrams.pptx"));
  const slides = Object.keys(both).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
  check("a slide to each diagram", slides.length === 2, String(slides.length));
  check(
    "with the words of each",
    strFromU8(both["ppt/slides/slide1.xml"]).includes("Database") &&
      strFromU8(both["ppt/slides/slide2.xml"]).includes("hello"),
  );
  const pages = (await all("A draw.io file", "diagrams.drawio")).toString("utf8");
  check("a page to each diagram", count(pages, /<diagram /g) === 2);
  check("nothing thrown", errors.length === 0, errors.join(" | "));
} finally {
  await browser.close();
}
if (failed) process.exit(1);
console.log("office export: all good");
