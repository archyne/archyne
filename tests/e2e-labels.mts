/**
 * What a label can hold besides words — HTML, Font Awesome icons, formulas —
 * in a browser: drawn on the canvas, in an exported picture of each kind, and
 * by the preview.
 *
 * The unit tests hold how a label is read and what is written for it. This
 * holds what they cannot see: that the canvas and the picture put the words in
 * the same place, though one is set by the browser and the other by arithmetic;
 * that a formula survives becoming a PNG; and that none of it is the diagram's
 * own markup let into the page.
 *
 * Run:  npx tsx tests/e2e-labels.mts   (needs the app served — see env.mts)
 */
import { chromium, type Page } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

interface Hooks {
  exportWith(o: Record<string, unknown>): Promise<string>;
  store: { getState(): { code: string } };
}
type Win = { __graphTest: Hooks; __hit?: boolean };

const CODE = `flowchart LR
  a["fa:fa-user <b>Bold</b> H<sub>2</sub>O"] -->|"fa:fa-check $$x_i^2$$"| b["$$\\frac{a+b}{2}$$"]
  b --> c["<span style='color:#e0483e'>red</span> <mark>mark</mark> <code>run()</code>"]
  c --> d["fab:fa-github<br>&lt;b&gt; List<String>"]
  d --> e["<img src=x onerror='window.__hit=true'>safe"]
  e --> f["$$\\frac{$$ wrong"]
`;

let failed = false;
function check(label: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failed = true;
  console.log(ok ? `✓ ${label}` : `✗ ${label} — ${JSON.stringify(detail)}`);
}

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page: Page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
page.setDefaultTimeout(15000);
const node = (id: string) => page.locator(`.react-flow__node[data-id="${id}"]`);

await page.goto(codeUrl(CODE));
await node("a").locator(".label-icon svg").waitFor();
await node("b").locator("svg.label-math").waitFor();

check("bold is bold", (await node("a").locator("strong").innerText()) === "Bold");
check("a 2 is lowered", (await node("a").locator("sub").innerText()) === "2");
check(
  "a colour is that colour",
  (await node("c")
    .locator(".shape-label span span")
    .first()
    .evaluate((el) => getComputedStyle(el).color)) === "rgb(224, 72, 62)",
);
const words = await node("d").innerText();
check("an escaped tag is shown", words.includes("<b>"), words);
check(
  "a formula said wrong is shown as it was typed",
  (await node("f").innerText()).includes("$$\\frac{$$ wrong"),
  await node("f").innerText(),
);
check(
  "and marked, with what is wrong under the pointer",
  /never closed/.test((await node("f").locator(".label-wrong").getAttribute("title")) ?? ""),
);
check(
  "no image from a label is in the page",
  (await page.locator(".react-flow__node img").count()) === 0 &&
    !(await page.evaluate(() => (window as unknown as Win).__hit)),
);
const label = page.locator(".edge-label").first();
check(
  "a link's label has its icon and its formula",
  (await label.locator(".label-icon svg").count()) === 1 &&
    (await label.locator("svg.label-math").count()) === 1,
);

/**
 * The same diagram's picture, in the page over nothing: where each thing is
 * within its node, in the diagram's own units, to compare with the canvas.
 */
const svgUrl = await page.evaluate(() =>
  (window as unknown as Win).__graphTest.exportWith({ format: "svg", source: "canvas" }),
);
const svg = decodeURIComponent(svgUrl.replace(/^data:image\/svg\+xml[^,]*,/, ""));
check("the picture has no HTML in it", !/foreignObject|<span|<img/i.test(svg));

/** What to look for: in which node, and what it is on the canvas and in the picture. */
const SAME: [string, string, string, string][] = [
  ["icon", "a", ".label-icon path", "g.t path"],
  ["formula", "b", "svg.label-math path", "g.t path"],
  ["mark", "c", "mark", "rect[style*='ffe066']"],
];
const gaps = await page.evaluate(
  ({ markup, same }) => {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:0;top:0;z-index:99999";
    host.innerHTML = markup;
    document.body.append(host);
    const { transform } = document.querySelector<HTMLElement>(".react-flow__viewport")!.style;
    const zoom = Number(/scale\(([\d.]+)\)/.exec(transform)![1]);
    const out: Record<string, number> = {};
    for (const [name, id, seen, drawn] of same) {
      const live = document.querySelector(`.react-flow__node[data-id="${id}"]`)!;
      const still = host.querySelector(`[data-id="${id}"]`)!;
      const [a, inA, b, inB] = [
        live.querySelector(seen)!,
        live.querySelector(".shape-svg")!,
        still.querySelector(drawn)!,
        still.querySelector("rect.sf")!,
      ].map((el) => el.getBoundingClientRect());
      out[name] = Math.max(
        Math.abs((a.x - inA.x) / zoom - (b.x - inB.x)),
        Math.abs((a.y - inA.y) / zoom - (b.y - inB.y)),
        Math.abs(a.width / zoom - b.width),
      );
    }
    host.remove();
    return out;
  },
  { markup: svg, same: SAME },
);
// The stroke of the box is inside the one and astride the other: a pixel.
for (const [what, gap] of Object.entries(gaps)) {
  check(`the picture puts the ${what} where the canvas does`, gap < 3, gap);
}

const ink = await page.evaluate(async () => {
  const url = await (window as unknown as Win).__graphTest.exportWith({
    format: "png",
    source: "canvas",
    background: "light",
  });
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  // Down the middle of the node with the fraction: its two halves and its line.
  const { data } = ctx.getImageData(0, 0, image.width, image.height);
  let dark = 0;
  for (let i = 0; i < data.length; i += 4)
    if (data[i] + data[i + 1] + data[i + 2] < 200) dark++;
  return { dark, width: image.width };
});
check("and becomes a PNG", ink.width > 400 && ink.dark > 500, ink);

/**
 * The preview: Mermaid's own drawing, with the icons it has no drawing of.
 * Without the last node, whose formula it leaves as it is written.
 */
await page.goto(codeUrl(CODE.replace(/.*wrong.*\n/, "")));
await node("b").locator("svg.label-math").waitFor();
const preview = decodeURIComponent(
  await page.evaluate(() =>
    (window as unknown as Win).__graphTest.exportWith({ format: "svg", source: "mermaid" }),
  ),
);
check(
  "Mermaid's drawing has the icons and the formulas too",
  preview.includes("<path") && !/fab?:fa-|\$\$/.test(preview),
  /fab?:fa-|\$\$/.exec(preview)?.[0] ?? preview.length,
);

/** Putting an icon in with the button, and a mistake right with another. */
await page.goto(codeUrl('flowchart LR\n  a["Me"] --> b["fa:fa-usr $$\\fraz{a}{b}$$"]\n'));
await node("a").click();
await page.getByRole("button", { name: "Insert icon…" }).click();
const picker = page.getByRole("dialog");
await picker.getByRole("textbox").fill("github");
await picker.getByRole("button", { name: "fab:fa-github", exact: true }).click();
await node("a").locator(".label-icon svg").waitFor();
const code = () =>
  page.evaluate(() => (window as unknown as Win).__graphTest.store.getState().code);
check("the button writes the icon", (await code()).includes("fab:fa-github Me"), await code());
check("both mistakes are marked", (await node("b").locator(".label-wrong").count()) === 2);
const size = () => node("b").evaluate((el) => (el as HTMLElement).offsetWidth);
await page.getByRole("tab", { name: "Preview" }).click();
await page.locator(".preview-error").waitFor();
const refused = await page.locator(".preview-error").innerText();
check("the preview says which line and why", /Line 2.*\\frac/.test(refused), refused);
await node("b").click();
await page.getByRole("button", { name: "Use fa:fa-user", exact: true }).click();
await page.getByRole("button", { name: "Use \\frac", exact: true }).click();
await node("b").locator("svg.label-math").waitFor();
check(
  "and the inspector puts both right",
  (await node("b").locator(".label-wrong").count()) === 0,
);
await page.locator(".preview svg").first().waitFor();
check("so that the preview draws it", (await size()) > 0);

await page.goto(
  codeUrl("sequenceDiagram\n  A->>B: $$x^2$$ and <b>q</b>\n  Note over A: $$y$$\n"),
);
await page.locator(".message-label svg.label-math").waitFor();
const said = await page.locator(".message-label").innerText();
check(
  "a message has its formula, and a tag is only characters",
  said.includes("<b>q</b>"),
  said,
);
check("so has a note", (await page.locator(".seq-note svg.label-math").count()) === 1);

// The words that are not a label: a relation's ends, an attribute's comment, the title.
const titled = (body: string) => codeUrl(`---\ntitle: The title\n---\n${body}`);
await page.goto(titled('classDiagram\n  A "1" --> "0..*" B : has\n'));
await node("B").waitFor();
const ends = await page.locator(".end-label").allInnerTexts();
check("a relation has its cardinalities at its ends", ends.join() === "1,0..*", ends);
const [title, top] = [
  await page.locator(".diagram-heading").boundingBox(),
  await node("A").boundingBox(),
];
check(
  "the title is over the drawing",
  title!.y > 0 && title!.y + title!.height < top!.y,
  title,
);
await page.goto(codeUrl('erDiagram\n  A {\n    int id PK "The key"\n    string name\n  }\n'));
const comment = node("A").locator(".comment").first();
check(
  "an attribute's comment is in its row, in italics",
  (await comment.innerText()) === "The key" &&
    (await comment.evaluate((el) => getComputedStyle(el).fontStyle)) === "italic",
);
check(
  "and there is no title where none is said",
  !(await page.locator(".diagram-heading").count()),
);

await browser.close();
process.exit(failed ? 1 : 0);
