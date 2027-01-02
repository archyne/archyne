/**
 * Share links, end to end in a real browser:
 *
 *   - "Copy share link" puts a link on the clipboard whose diagram is in the
 *     fragment, pointing at the public demo when the page is on localhost;
 *   - opening it — cold, or pasted into a tab already open, which fires only
 *     `hashchange` — lands the diagram in a document of its own beside the
 *     user's work, never over it, and takes it out of the address so a reload
 *     neither duplicates nor reverts it;
 *   - a first visit, with nothing of the user's yet, gets the diagram and no
 *     leftover "Untitled" tab;
 *   - the legacy `?code=` form no longer overwrites the open document;
 *   - a link Mermaid Live made opens here.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-share.mts
 */
import { chromium, type Page } from "playwright";
import { BASE, CHANNEL, codeUrl, storedSources } from "./env.mts";

const MINE = `flowchart LR
  mine[My own work] --> keep[Must survive]
`;
const SHARED = `---
title: Checkout flow
---
flowchart TD
  cart[Cart] --> pay{Pay?}
  pay -->|yes| done[Thanks]
%% graph:positions {"cart":{"x":0,"y":0},"pay":{"x":0,"y":160},"done":{"x":0,"y":320}}
`;
/** From Mermaid's README: made by Mermaid Live, not by Archyne. */
const MERMAID_LIVE =
  "pako:eNpNkMtqwzAQRX9FzKqFJK7t1km8KDQP6KJQSLOLvZhIY1tgS0GWmgbb_165IaFaiXvOFTPqgGtBkEJR6zOv0Fj2scsU8-ft8I5G5Gw6fe339GN7tnrYaafE45WvRsLW3Ya4bKVWwzVe_xU-FfVsc9hR62rLwvw_2591z7Y3FuUwgYZMg1L4ObrRzMBW1FAGqb8KKtCLGWRq8Ko7CbS0FdJqA2mBdUsTQGf110VxSK1xdJM2EkuDzd2qNQrypQ7s5TQuXcrW-ie5VoUsx9yZ2seVtac2DYIRz0ppK3eccd0ErRTjD1XfyyRIomSBUUzJPMaXOBb8GC4XRfQcFmL-FEYIwzD8AggvcHE";

let failed = false;
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failed = true;
  console.log(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${detail}`}`);
};

interface Snapshot {
  code: string;
  nodes: number;
  docs: Array<{ id: string; name: string; stored: string | null }>;
  activeId: string;
  address: string;
}

type TestWindow = {
  __graphTest: {
    ready(): boolean;
    store: {
      getState(): {
        code: string;
        nodes: unknown[];
        applyCode(code: string): Promise<void>;
      };
    };
    workspace: { getState(): { docs: Array<{ id: string; name: string }>; activeId: string } };
  };
};

const ready = (page: Page) =>
  page.waitForFunction(
    () => (window as unknown as Partial<TestWindow>).__graphTest?.ready(),
    undefined,
    {
      timeout: 30000,
    },
  );

const snapshot = async (page: Page): Promise<Snapshot> => {
  const sources = await storedSources(page);
  return page.evaluate((sources) => {
    const g = (window as unknown as TestWindow).__graphTest;
    const s = g.store.getState();
    const w = g.workspace.getState();
    return {
      code: s.code,
      nodes: s.nodes.length,
      docs: w.docs.map((d) => ({
        id: d.id,
        name: d.name,
        stored: sources[d.id] ?? null,
      })),
      activeId: w.activeId,
      address: location.pathname + location.search + location.hash,
    };
  }, sources);
};

/** Wait until the canvas shows `n` nodes — the diagram has landed. */
const nodesOnCanvas = (page: Page, n: number) =>
  page.waitForFunction(
    (n) => (window as unknown as TestWindow).__graphTest.store.getState().nodes.length === n,
    n,
    { timeout: 15000 },
  );

const browser = await chromium.launch({ channel: CHANNEL, headless: true });

async function fresh() {
  const context = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  return { context, page };
}

let fragment = "";

{
  console.log("Copy share link");
  const { context, page } = await fresh();
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.evaluate(
    (code) => (window as unknown as TestWindow).__graphTest.store.getState().applyCode(code),
    SHARED,
  );
  await nodesOnCanvas(page, 3);
  await page.getByRole("button", { name: "More" }).click();
  await page
    .getByRole("group", { name: "More" })
    .getByRole("button", { name: "Copy share link" })
    .click();
  await page.getByText("Link copied").first().waitFor({ timeout: 10000 });
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const url = new URL(link);
  check(
    "points at the public demo from localhost",
    url.origin + url.pathname === "https://archyne.github.io/archyne/",
    link.slice(0, 80),
  );
  check(
    "the diagram is in the fragment, not the query",
    url.search === "" && url.hash.startsWith("#pako:"),
    link.slice(0, 80),
  );
  fragment = url.hash;
  await context.close();
}

{
  console.log("Opening a link beside the user's work");
  const { context, page } = await fresh();
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.evaluate(
    (code) => (window as unknown as TestWindow).__graphTest.store.getState().applyCode(code),
    MINE,
  );
  await nodesOnCanvas(page, 2);
  const before = await snapshot(page);
  const mineId = before.activeId;
  check("the user's work is stored", before.docs.find((d) => d.id === mineId)?.stored === MINE);

  // Same document, new fragment: a same-page navigation, only `hashchange`.
  await page.goto(`${BASE}/${fragment}`);
  await nodesOnCanvas(page, 3);
  const after = await snapshot(page);
  check(
    "opens in a new document",
    after.docs.length === 2 && after.activeId !== mineId,
    JSON.stringify(after.docs.map((d) => d.name)),
  );
  check(
    "named after the diagram's title",
    after.docs.find((d) => d.id === after.activeId)?.name === "Checkout flow",
  );
  check(
    "the user's work is untouched",
    after.docs.find((d) => d.id === mineId)?.stored === MINE,
  );
  check("the canvas shows the shared diagram", after.code === SHARED, after.code.slice(0, 60));
  check(
    "the diagram is taken out of the address",
    !after.address.includes("pako"),
    after.address,
  );

  await page.reload();
  await ready(page);
  await nodesOnCanvas(page, 3);
  const reloaded = await snapshot(page);
  check(
    "a reload neither duplicates nor reverts it",
    reloaded.docs.length === 2 && reloaded.code === SHARED,
    `${reloaded.docs.length} docs`,
  );
  await context.close();
}

{
  console.log("A first visit");
  const { context, page } = await fresh();
  await page.goto(`${BASE}/${fragment}`);
  await ready(page);
  await nodesOnCanvas(page, 3);
  const s = await snapshot(page);
  check(
    "one document, no leftover Untitled",
    s.docs.length === 1 && s.docs[0].name === "Checkout flow",
    JSON.stringify(s.docs.map((d) => d.name)),
  );
  check("it is the shared diagram", s.code === SHARED);

  // A second link while the first is still untouched replaces it.
  await page.goto(`${BASE}/#${MERMAID_LIVE}`);
  await nodesOnCanvas(page, 5);
  const s2 = await snapshot(page);
  check(
    "a Mermaid Live link opens, in place of the untouched first one",
    s2.docs.length === 1 && s2.code.startsWith("flowchart LR\n    A[Hard]"),
    `${s2.docs.length} docs, ${s2.code.slice(0, 30)}`,
  );
  await context.close();
}

{
  console.log("Legacy ?code= links");
  const { context, page } = await fresh();
  await page.goto(`${BASE}/`);
  await ready(page);
  await page.evaluate(
    (code) => (window as unknown as TestWindow).__graphTest.store.getState().applyCode(code),
    MINE,
  );
  await nodesOnCanvas(page, 2);
  const mineId = (await snapshot(page)).activeId;
  await page.goto(codeUrl(SHARED));
  await ready(page);
  await nodesOnCanvas(page, 3);
  const s = await snapshot(page);
  check(
    "no longer overwrite the open document",
    s.docs.find((d) => d.id === mineId)?.stored === MINE,
    String(s.docs.find((d) => d.id === mineId)?.stored).slice(0, 40),
  );
  check(
    "open beside it, and leave the address",
    s.docs.length === 2 && !s.address.includes("code="),
    s.address,
  );
  await context.close();
}

await browser.close();
console.log(failed ? "\nSOME CASES FAIL" : "\nshare links behave as described");
process.exit(failed ? 1 : 0);
