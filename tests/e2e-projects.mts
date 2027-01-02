/**
 * Collections of diagrams, end to end in a real browser:
 *
 *   - importing a Markdown file offers every Mermaid fence in it as a page,
 *     all ticked, and opens each in a tab named after its heading;
 *   - Export all diagrams writes the workspace as one Markdown document, or
 *     as a .zip of .mmd files;
 *   - either one, imported again, gives back the same diagrams.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-projects.mts
 */
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { chromium, type Page } from "playwright";
import { BASE, CHANNEL, storedSources } from "./env.mts";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

const README = [
  "# Our system",
  "",
  "Prose that is not a diagram.",
  "",
  "## Checkout",
  "",
  "```mermaid",
  "flowchart LR",
  "  cart[Cart] --> pay[Pay]",
  "```",
  "",
  "## Login",
  "",
  "```mermaid",
  "sequenceDiagram",
  "  User->>App: sign in",
  "```",
  "",
  "## Data",
  "",
  "```mermaid",
  "erDiagram",
  "  ORDER ||--o{ LINE : has",
  "```",
  "",
].join("\n");

type TestWindow = {
  __graphTest: {
    ready(): boolean;
    workspace: { getState(): { docs: Array<{ id: string; name: string }> } };
  };
};

const ready = (page: Page) =>
  page.waitForFunction(
    () => (window as unknown as Partial<TestWindow>).__graphTest?.ready(),
    undefined,
    { timeout: 30000 },
  );
const docNames = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as TestWindow).__graphTest.workspace.getState().docs.map((d) => d.name),
  );
const docCodes = async (page: Page) => {
  const stored = await storedSources(page);
  const ids = await page.evaluate(() =>
    (window as unknown as TestWindow).__graphTest.workspace.getState().docs.map((d) => d.id),
  );
  return ids.map((id) => stored[id] ?? "");
};

/** Choose a file for Import, and accept every page the preview offers. */
async function importAll(
  page: Page,
  name: string,
  mimeType: string,
  buffer: Buffer,
  pages: number,
) {
  await page.setInputFiles('input[type="file"]', { name, mimeType, buffer });
  await page.locator(".import-modal").waitFor({ timeout: 30000 });
  const button = page.getByRole("button", { name: `Import ${pages} pages`, exact: true });
  const offered = await button
    .waitFor({ timeout: 15000 })
    .then(() => true)
    .catch(() => false);
  check(`${name}: all ${pages} offered and ticked`, offered);
  if (offered) await button.click();
  await page.locator(".import-modal").waitFor({ state: "hidden", timeout: 30000 });
}

async function exportAll(page: Page, format: "markdown" | "zip"): Promise<Buffer> {
  await page.getByRole("button", { name: "More" }).click();
  await page
    .getByRole("group", { name: "More" })
    .getByRole("button", { name: "Export all diagrams…" })
    .click();
  await page
    .getByRole("radio", {
      name: format === "zip" ? "A .zip of .mmd files" : "One Markdown document",
    })
    .check();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export", exact: true }).click(),
  ]);
  return readFile((await download.path())!);
}

const browser = await chromium.launch({ channel: CHANNEL, headless: true });

async function freshPage() {
  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    acceptDownloads: true,
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/`);
  await ready(page);
  return { context, page };
}

let exportedMd: Buffer = Buffer.alloc(0);
let exportedZip: Buffer = Buffer.alloc(0);
let originals: string[] = [];

{
  console.log("Import a README");
  const { context, page } = await freshPage();
  await importAll(page, "README.md", "text/markdown", Buffer.from(README), 3);
  const names = await docNames(page);
  check(
    "each diagram in a tab named after its heading",
    ["Checkout", "Login", "Data"].every((h) => names.some((n) => n.includes(h))),
    names.join(" | "),
  );

  console.log("Export all");
  originals = (await docCodes(page)).filter((c) =>
    /flowchart LR|sequenceDiagram|erDiagram/.test(c),
  );
  exportedMd = await exportAll(page, "markdown");
  const md = exportedMd.toString("utf8");
  check(
    "as one Markdown document, a heading and a fence per diagram",
    (md.match(/^## /gm) ?? []).length >= 3 && (md.match(/^```mermaid$/gm) ?? []).length >= 3,
    md.slice(0, 120),
  );
  exportedZip = await exportAll(page, "zip");
  check("as a .zip", exportedZip.subarray(0, 2).toString("latin1") === "PK");
  await context.close();
}

for (const [label, name, mime, data] of [
  ["Markdown", "diagrams.md", "text/markdown", () => exportedMd],
  ["ZIP", "diagrams.zip", "application/zip", () => exportedZip],
] as const) {
  console.log(`Read the ${label} back`);
  const { context, page } = await freshPage();
  const content = data();
  // Both were exported from the same workspace, so they hold as many
  // diagrams as the Markdown has fences.
  const count = (exportedMd.toString("utf8").match(/^```mermaid$/gm) ?? []).length;
  await importAll(page, name, mime, content, count);
  const codes = await docCodes(page);
  check(
    `the ${label} gives back every diagram, unchanged`,
    originals.every((o) => codes.some((c) => c.trim() === o.trim())),
    `${codes.length} documents`,
  );
  await context.close();
}

{
  console.log("Accessibility (axe, WCAG 2.2 AA)");
  // Its own context: injecting axe needs the CSP bypassed.
  const audit = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    bypassCSP: true,
  });
  const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  const page = await audit.newPage();
  await page.goto(`${BASE}/`);
  await ready(page);
  const run = async () => {
    await page.addScriptTag({ path: axePath });
    return page.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
  };
  await page.setInputFiles('input[type="file"]', {
    name: "README.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(README),
  });
  await page.locator(".import-modal .import-page-list").waitFor({ timeout: 30000 });
  const preview = await run();
  check("the Markdown import preview", preview.length === 0, preview.join(", "));
  await page.keyboard.press("Escape");
  await page.locator(".import-modal").waitFor({ state: "hidden", timeout: 15000 });
  await page.getByRole("button", { name: "More" }).click();
  await page
    .getByRole("group", { name: "More" })
    .getByRole("button", { name: "Export all diagrams…" })
    .click();
  await page.locator(".export-all-formats").waitFor({ timeout: 15000 });
  const dialog = await run();
  check("the Export all dialog", dialog.length === 0, dialog.join(", "));
  await audit.close();
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\ncollections behave as described");
process.exit(failed ? 1 : 0);
