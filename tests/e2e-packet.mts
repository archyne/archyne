/**
 * Packet diagrams, their fields edited by width beside Mermaid's drawing:
 *
 *   - New… → Packet diagram opens one, drawn read-only, its fields listed
 *     with the bits each covers, and laid out on a ruler of 32-bit rows;
 *   - a field widened, moved, added or removed, the bit numbers following;
 *   - a file with a gap keeps the editor open, says where, and closes it;
 *   - no WCAG 2.2 AA violations.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-packet.mts
 */
import { createRequire } from "node:module";
import { chromium, type Page } from "playwright";
import { BASE, CHANNEL, codeUrl } from "./env.mts";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

type TestWindow = {
  __graphTest: { ready(): boolean; store: { getState(): { code: string } } };
};
const ready = (page: Page) =>
  page.waitForFunction(
    () => (window as unknown as Partial<TestWindow>).__graphTest?.ready(),
    undefined,
    { timeout: 30000 },
  );
const code = (page: Page) =>
  page.evaluate(() => (window as unknown as TestWindow).__graphTest.store.getState().code);
const waitCode = (page: Page, test: RegExp) =>
  page
    .waitForFunction(
      (src) =>
        new RegExp(src).test(
          (window as unknown as TestWindow).__graphTest.store.getState().code,
        ),
      test.source,
      { timeout: 10000 },
    )
    .then(() => true)
    .catch(() => false);
const drawn = (page: Page, text: string) =>
  page
    .waitForFunction(
      (text) => document.querySelector(".read-only-preview svg")?.textContent?.includes(text),
      text,
      { timeout: 15000 },
    )
    .then(() => true)
    .catch(() => false);
const editor = (page: Page) => page.locator(".packet-editor");
const ranges = (page: Page) => editor(page).locator(".pk-range").allTextContents();

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 1400, height: 1100 } });

{
  console.log("A new one");
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.getByRole("combobox", { name: "New diagram" }).selectOption("packet");
  check("New… → Packet diagram", await waitCode(page, /^packet-beta\n/));
  await editor(page).waitFor({ timeout: 20000 });
  check(
    "its fields with the bits each covers",
    JSON.stringify(await ranges(page)) ===
      JSON.stringify(["0–15", "16–31", "32–47", "48–63", "64–95"]),
    JSON.stringify(await ranges(page)),
  );
  check(
    "on a ruler of 32-bit rows, a 32-bit field on a row of its own",
    (await editor(page).locator(".pk-segment").count()) === 5 &&
      (await editor(page)
        .locator(".pk-segment")
        .last()
        .evaluate((e) => getComputedStyle(e).gridRowStart)) === "3",
  );
  check("Mermaid draws it", await drawn(page, "Destination port"));
}

{
  console.log("Widths and order");
  const width = editor(page).getByLabel("Width of Length in bits");
  await width.fill("8");
  await width.blur();
  check(
    "a field narrowed, the fields after it renumbered",
    await waitCode(page, /32-39: "Length"\n {2}40-55: "Checksum"\n {2}56-87: "Data"\n/),
    await code(page),
  );
  check("and nothing before it", (await code(page)).includes('  16-31: "Destination port"\n'));
  await editor(page).getByRole("button", { name: "Move Checksum up" }).click();
  check(
    "moved, the bits following",
    await waitCode(page, /32-47: "Checksum"\n {2}48-55: "Length"\n/),
    await code(page),
  );
  await editor(page).getByRole("button", { name: "Add field" }).click();
  check(
    "a field added after the last",
    await waitCode(page, /56-87: "Data"\n {2}88-95: "New field"\n$/),
  );
  await editor(page).getByRole("button", { name: "Delete Source port" }).click();
  check(
    "a field removed, the rest moved up to bit 0",
    await waitCode(page, /title UDP header\n {2}0-15: "Destination port"\n/),
    await code(page),
  );
  check("the drawing follows", await drawn(page, "New field"));
}

{
  console.log("A file with a gap");
  const gap = await browser.newPage({ viewport: { width: 1400, height: 1100 } });
  await gap.goto(codeUrl('packet-beta\n  0-15: "A"\n  20-31: "B"\n'));
  await editor(gap).waitFor({ timeout: 20000 });
  check(
    "keeps the editor open, saying where",
    (await editor(gap).locator(".pk-problem").textContent())!.includes("start at bit 16"),
  );
  await editor(gap).getByRole("button", { name: "Close the gaps" }).click();
  check("and closes it", await waitCode(gap, /0-15: "A"\n {2}16-27: "B"\n$/), await code(gap));
  check("drawn again", await drawn(gap, "B"));
  await gap.close();
}

await page.screenshot({ path: "e2e-out/packet-e2e.png" });

{
  console.log("Accessibility (axe, WCAG 2.2 AA)");
  const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
  for (const theme of ["dark", "light"]) {
    const audit = await browser.newContext({
      viewport: { width: 1400, height: 1100 },
      bypassCSP: true,
    });
    const p = await audit.newPage();
    await p.addInitScript((theme) => localStorage.setItem("graph:theme", theme), theme);
    // With a gap, so the warning and the marked field are audited too.
    await p.goto(codeUrl('packet-beta\n  0-15: "A"\n  20-31: "B"\n  32: "Flag"\n'));
    await editor(p).locator(".pk-problem").first().waitFor({ timeout: 20000 });
    await p.addScriptTag({ path: axePath });
    const violations = await p.evaluate(async () => {
      // @ts-expect-error axe is injected above, not imported.
      const results = await window.axe.run(document.querySelector(".packet-editor"), {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag22aa"] },
      });
      return (results.violations as Array<{ id: string }>).map((v) => v.id);
    });
    check(`the fields, ${theme}`, violations.length === 0, violations.join(", "));
    await audit.close();
  }
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\npacket diagrams behave as described");
process.exit(failed ? 1 : 0);
