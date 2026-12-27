/**
 * The presentation: a slide to each diagram, a step to each `step` of its links.
 *
 * Run:  npx tsx tests/e2e-present.mts   (needs the app served — see env.mts)
 */
import { chromium } from "playwright";
import { CHANNEL, codeUrl } from "./env.mts";

let failed = false;
function check(label: string, ok: boolean, detail: unknown = ""): void {
  if (!ok) failed = true;
  console.log(ok ? `✓ ${label}` : `✗ ${label} — ${JSON.stringify(detail)}`);
}

const FIRST =
  "flowchart LR\n  A[Start] e1@--> B[Middle]\n  B e2@-->|then| C[Last]\n  e1@{ step: 1 }\n  e2@{ step: 2 }\n";

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const context = await browser.newContext({ viewport: { width: 1400, height: 850 } });
const page = await context.newPage();
page.setDefaultTimeout(15000);
const errors: string[] = [];
page.on("pageerror", (e) => errors.push(String(e)));

const show = page.locator(".present");
const status = show.getByRole("status");
const says = (text: string) => status.filter({ hasText: text }).waitFor();
const start = async () => {
  await page.keyboard.press("Control+Alt+Enter");
  await show.waitFor();
};
/** The nodes and links that are there, by id: what is hidden is out of the tree. */
const seen = () =>
  page.evaluate(() => {
    const root = document.querySelector(".present-slide")!.shadowRoot!;
    return [...root.querySelectorAll("[data-id],[data-for]")]
      .filter((el) => !el.classList.contains("later"))
      .map((el) => (el.localName === "path" ? "link" : (el.getAttribute("data-id") ?? "words")))
      .sort()
      .join(" ");
  });

await page.goto(codeUrl(FIRST));
await page.locator('.react-flow__node[data-id="C"]').waitFor();
await page.locator('.react-flow__node[data-id="C"]').click();
await start();
await says("step 0 of 2");
check("it takes the whole screen", await page.evaluate(() => !!document.fullscreenElement));
check("it begins with what no step brings", (await seen()) === "A", await seen());
await page.keyboard.press("ArrowRight");
await says("step 1 of 2");
check("a step brings its link and where it leads", (await seen()) === "A B link", await seen());
await page.keyboard.press("Space");
await says("step 2 of 2");
check(
  "and the next the rest, words included",
  (await seen()) === "A B C link link words",
  await seen(),
);
check(
  "at the end there is no next",
  await show.getByRole("button", { name: "Next" }).isDisabled(),
);
await page.keyboard.press("Delete");
await page.keyboard.press("Control+X");
await page.keyboard.press("Escape");
await show.waitFor({ state: "detached" });
check(
  "the keys are not for the diagram behind",
  (await page.locator(".react-flow__node").count()) === 3,
);

// A second tab, of a family Mermaid alone draws: two slides, from the one in front.
// A link opens beside a diagram that has been worked on.
await page.evaluate(() => localStorage.removeItem("graph:linkDoc"));
await page.goto(codeUrl("info\n"));
await page.locator(".read-only").waitFor();
await start();
const total = Number(/of (\d+)/.exec((await status.textContent()) ?? "")?.[1]);
check("every tab is a slide", total === 2, await status.textContent());
await show.locator(".present-mermaid svg").waitFor();
check("one Mermaid alone draws is there too", true);
await page.keyboard.press("ArrowLeft");
await says("step 2 of 2");
check(
  "going back finds the slide as it was left",
  (await seen()).startsWith("A B C"),
  await seen(),
);
await page.mouse.click(700, 150);
await show.locator(".present-mermaid svg").waitFor();
check("a click goes on", true);

// The controls, from the keyboard.
for (let i = 0; i < 8; i++) await page.keyboard.press("Tab");
check(
  "Tab stays in the presentation",
  await page.evaluate(() => !!document.activeElement?.closest(".present")),
);
await show.getByRole("button", { name: "End" }).click();
await show.waitFor({ state: "detached" });
check("End closes it", !(await page.evaluate(() => !!document.fullscreenElement)));

// The step, from the inspector.
await page.goto(codeUrl("flowchart LR\n  A --> B\n"));
const link = page.locator(".react-flow__edge");
await link.waitFor({ state: "attached" });
await link.focus();
await page.keyboard.press("Enter");
await page.getByLabel("Step in the presentation").fill("3");
await page.waitForFunction(() =>
  /@\{ step: 3 \}/.test(document.querySelector(".cm-content")?.textContent ?? ""),
);
check("the inspector writes the step as Mermaid has it", true);
await start();
await says("step 0 of 1");
check("and the presentation has it", true);
await page.keyboard.press("Escape");

// A drawing reads left to right in every language: its words start where it says.
await page.evaluate(() => localStorage.setItem("graph:locale", "ar"));
await page.goto(codeUrl("flowchart LR\n  subgraph s [Cloud]\n    A --> B\n  end\n"));
await page.locator('.react-flow__node[data-id="B"]').waitFor();
await start();
await show.locator(".present-slide svg").waitFor();
check(
  "in Arabic a frame's name is inside it",
  await page.evaluate(() => {
    const root = document.querySelector(".present-slide")!.shadowRoot!;
    const frame = root.querySelector('[data-id="s"]')!;
    const box = frame.querySelector("rect")!.getBoundingClientRect();
    return frame.querySelector("text")!.getBoundingClientRect().left > box.left;
  }),
);

check("nothing went wrong on the way", errors.length === 0, errors);
await browser.close();
process.exit(failed ? 1 : 0);
