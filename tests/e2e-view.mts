/**
 * The read-only viewer an <iframe> embeds (`view.html#pako:…`), against the
 * production build:
 *
 *   - it draws the diagram with Archyne's renderer — real SVG text — and a
 *     family Archyne has no drawing for with Mermaid's;
 *   - it loads none of the editor: no CodeMirror, no canvas, no workspace
 *     written to storage;
 *   - `?theme=` and `&edit=0` do what they say, and "Edit in Archyne" opens
 *     the same diagram in the editor;
 *   - it works framed by another page, and a hostile label stays text;
 *   - "Copy embed code" in the editor writes the iframe that does all this.
 *
 *   npm run build && npm run preview -- --port 4173
 *   ARCHYNE_URL=http://localhost:4173 npx tsx tests/e2e-view.mts
 */
import { createRequire } from "node:module";
import { chromium, type Page } from "playwright";
import { BASE, CHANNEL } from "./env.mts";
import { encodeShare } from "../src/share.ts";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

const FLOW = `---
title: Order flow
---
flowchart LR
  cart[Basket] --> pay{Payment ok?}
  pay -->|yes| ship[Ship it]
`;
const GANTT = `gantt
  title Launch
  dateFormat YYYY-MM-DD
  section Build
  Viewer :a1, 2026-12-01, 5d
`;
const HOSTILE = `flowchart TD
  a["<img src=x onerror=window.__pwned=1>"] --> b["<script>window.__pwned=2</script>"]
`;

const view = (code: string, query = "") => `${BASE}/view.html${query}#${encodeShare(code)}`;

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const context = await browser.newContext({
  viewport: { width: 1000, height: 700 },
  permissions: ["clipboard-read", "clipboard-write"],
});

async function opened(url: string): Promise<{ page: Page; requested: string[] }> {
  const page = await context.newPage();
  const requested: string[] = [];
  page.on("request", (r) => requested.push(r.url()));
  await page.goto(url);
  return { page, requested };
}

{
  console.log("A flowchart");
  const { page, requested } = await opened(view(FLOW));
  await page.locator(".viewer-svg svg").waitFor({ timeout: 30000 });
  const text = await page.locator(".viewer-svg svg").textContent();
  check(
    "drawn by Archyne's renderer, labels as real text",
    /Basket/.test(text ?? "") && /Ship it/.test(text ?? ""),
    text ?? "",
  );
  check(
    "no editor: no code editor, no canvas",
    (await page.locator(".cm-content, .react-flow").count()) === 0,
  );
  check(
    "the editor's entry script is never fetched",
    !requested.some((u) => /\/assets\/index-[^/]+\.js$/.test(u)),
    requested.filter((u) => /index-/.test(u)).join(", "),
  );
  const stored = await page.evaluate(() =>
    Object.keys(localStorage).filter((k) => k.startsWith("graph:")),
  );
  check("nothing written to the reader's storage", stored.length === 0, stored.join(", "));
  const href = await page.locator(".viewer-edit").getAttribute("href");
  check(
    "offers Edit in Archyne, with the same diagram",
    href === `./#${encodeShare(FLOW)}`,
    String(href).slice(0, 40),
  );

  // Following it opens the editor on that diagram.
  const [editor] = await Promise.all([
    context.waitForEvent("page"),
    page.locator(".viewer-edit").click(),
  ]);
  await editor.locator(".react-flow__node").first().waitFor({ timeout: 30000 });
  check(
    "the edit link opens the diagram in the editor",
    (await editor.locator(".react-flow__node").count()) === 3,
  );
  await editor.close();
  await page.close();
}

{
  console.log("Options");
  const { page } = await opened(view(FLOW, "?theme=light&edit=0"));
  await page.locator(".viewer-svg svg").waitFor({ timeout: 30000 });
  check(
    "?theme=light",
    (await page.evaluate(() => document.documentElement.dataset.theme)) === "light",
  );
  check("&edit=0 hides the link", (await page.locator(".viewer-edit").count()) === 0);
  await page.close();

  const empty = await context.newPage();
  await empty.goto(`${BASE}/view.html`);
  await empty.getByText("This link holds no diagram").waitFor({ timeout: 15000 });
  check("no diagram: says so", true);
  await empty.close();
}

{
  console.log("A family Archyne does not draw");
  const { page } = await opened(view(GANTT));
  const ok = await page
    .locator(".panzoom svg")
    .first()
    .waitFor({ timeout: 30000 })
    .then(() => true)
    .catch(() => false);
  check(
    "gantt is drawn by Mermaid",
    ok && /Viewer/.test((await page.locator(".panzoom").textContent()) ?? ""),
  );
  await page.close();
}

{
  console.log("Framed by another page, with hostile labels");
  const page = await context.newPage();
  await page.setContent(
    `<!doctype html><h1>A wiki page</h1><iframe id="d" src="${view(HOSTILE)}" width="800" height="500"></iframe>`,
  );
  const frame = page.frameLocator("#d");
  await frame.locator(".viewer-svg svg").waitFor({ timeout: 30000 });
  const label = await frame.locator(".viewer-svg svg").textContent();
  const pwned = await page
    .frames()[1]
    ?.evaluate(() => (window as unknown as { __pwned?: number }).__pwned);
  const elements = await frame.locator(".viewer-svg svg img, .viewer-svg svg script").count();
  check("renders inside an iframe", (label ?? "").includes("<img"), (label ?? "").slice(-60));
  check(
    "markup in a label is drawn as text, never as an element",
    elements === 0,
    `${elements}`,
  );
  check(
    "a label that is markup stays text and runs nothing",
    pwned === undefined,
    String(pwned),
  );
  await page.close();
}

{
  console.log("Accessibility (axe, WCAG 2.2 AA)");
  // A context of its own: injecting axe needs the CSP bypassed, and that
  // must not leak into the checks above, which test the policy as shipped.
  const audit = await browser.newContext({
    viewport: { width: 1000, height: 700 },
    bypassCSP: true,
  });
  const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  for (const theme of ["dark", "light"]) {
    const page = await audit.newPage();
    await page.goto(view(FLOW, `?theme=${theme}`));
    await page.locator(".viewer-svg svg").waitFor({ timeout: 30000 });
    await page.addScriptTag({ path: axePath });
    const violations = await page.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`no violations, ${theme}`, violations.length === 0, violations.join(", "));
    await page.close();
  }
  await audit.close();
}

{
  console.log("Copy embed code");
  const page = await context.newPage();
  await page.goto(`${BASE}/#${encodeShare(FLOW)}`);
  await page.locator(".react-flow__node").first().waitFor({ timeout: 30000 });
  await page.getByRole("button", { name: "More" }).click();
  await page
    .getByRole("group", { name: "More" })
    .getByRole("button", { name: "Copy embed code" })
    .click();
  await page.getByText("Embed code copied").first().waitFor({ timeout: 10000 });
  const snippet = await page.evaluate(() => navigator.clipboard.readText());
  check(
    "an iframe on the public viewer, titled after the diagram",
    snippet.startsWith('<iframe src="https://archyne.github.io/archyne/view.html#pako:') &&
      snippet.includes('title="Order flow"'),
    snippet.slice(0, 90),
  );
  await page.close();
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nthe viewer behaves as described");
process.exit(failed ? 1 : 0);
