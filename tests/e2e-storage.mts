/**
 * Nothing is lost to another tab, or to a browser with no room left:
 *
 *   - a diagram made in one tab stays in the list when the other one writes,
 *     and shows up there;
 *   - one diagram in two tabs follows along, and is kept twice when both
 *     changed it unseen, each tab staying on its own;
 *   - links opened in several tabs each stay in theirs;
 *   - a diagram that had dropped out of the list is back at the next start;
 *   - what an Archyne from before the database left is taken in, and a page closed
 *     at once, or a diagram too big for localStorage, loses nothing;
 *   - with the storage full the page says so, for as long as it is so, and asks
 *     before it is closed; with room again the work is stored.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-storage.mts
 */
import { createRequire } from "node:module";
import { chromium, type BrowserContext, type Page } from "playwright";
import { BASE, CHANNEL, codeUrl, storedSources } from "./env.mts";

let failed = false;
/** One part of the suite. They run side by side, each in a browser profile of its own. */
type Check = (label: string, ok: boolean, detail?: unknown) => void;
const part = async (title: string, run: (check: Check) => Promise<void>) => {
  const lines = [`\n${title}`];
  const check: Check = (label, ok, detail = "") => {
    if (!ok) failed = true;
    lines.push(`  ${ok ? "✓" : "✗"} ${label}${ok ? "" : ` — ${JSON.stringify(detail)}`}`);
  };
  await run(check).catch((err: unknown) => check("runs to the end", false, String(err)));
  console.log(lines.join("\n"));
};

type Win = {
  __graphTest?: {
    ready(): boolean;
    store: {
      getState(): {
        code: string;
        applyCode(c: string, o?: { record: boolean }): Promise<void>;
        setCodeFromEditor(c: string): void;
      };
    };
  };
};

const ready = (page: Page) =>
  page.waitForFunction(() => (window as unknown as Win).__graphTest?.ready(), undefined, {
    timeout: 30000,
  });
const open = async (context: BrowserContext) => {
  const page = await context.newPage();
  await page.goto(`${BASE}/`);
  await ready(page);
  return page;
};
const code = (page: Page) =>
  page.evaluate(() => (window as unknown as Win).__graphTest!.store.getState().code);
const apply = (page: Page, text: string) =>
  page.evaluate(
    (text) =>
      (window as unknown as Win)
        .__graphTest!.store.getState()
        .applyCode(text, { record: true }),
    text,
  );
const shows = (page: Page, text: string) =>
  page
    .waitForFunction(
      (text) => (window as unknown as Win).__graphTest!.store.getState().code === text,
      text,
      { timeout: 8000 },
    )
    .then(
      () => true,
      () => false,
    );
const tabs = (page: Page) => page.locator(".doc-tab").allInnerTexts();
const tabCount = (page: Page, n: number) =>
  page
    .waitForFunction((n) => document.querySelectorAll(".doc-tab").length === n, n, {
      timeout: 8000,
    })
    .then(
      () => true,
      () => false,
    );

const chart = (label: string) => `flowchart TD\n  a["${label}"] --> b["End"]\n`;

const browser = await chromium.launch({ channel: CHANNEL });

const twoTabs = part("Two tabs", async (check) => {
  const context = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  const one = await open(context);
  await apply(one, chart("Base"));
  const two = await open(context);
  check("the second tab opens the same diagram", await shows(two, chart("Base")));

  await one.getByRole("combobox", { name: "New diagram" }).selectOption("sequence");
  check("a diagram made in one tab appears in the other", await tabCount(two, 2));
  check("which stays on its own", (await code(two)) === chart("Base"), await code(two));
  await apply(two, chart("Edited in two"));
  await two.reload();
  await ready(two);
  check("and is still there after the other wrote", await tabCount(two, 2), await tabs(two));

  await one.locator(".doc-tab").first().click();
  check("the edit of the other tab is here", await shows(one, chart("Edited in two")));
  await apply(one, chart("Edited in one"));
  check("an edit here shows there", await shows(two, chart("Edited in one")));
  await two.keyboard.press("Control+z");
  check("where Ctrl+Z takes it back", await shows(two, chart("Edited in two")));
  check("and here as well", await shows(one, chart("Edited in two")));
  check("with no copies made", (await tabs(one)).length === 2, await tabs(one));

  // Unseen by the other: written and overwritten before any event is handled.
  await two.evaluate(() => {
    window.addEventListener("storage", (e) => e.stopImmediatePropagation(), true);
  });
  const deaf = await context.newPage();
  await deaf.addInitScript(() => {
    window.addEventListener("storage", (e) => e.stopImmediatePropagation(), true);
  });
  await deaf.goto(`${BASE}/`);
  await ready(deaf);
  await apply(one, chart("Ours"));
  await apply(deaf, chart("Theirs"));
  check("changed in both unseen, both are kept", await tabCount(deaf, 3), await tabs(deaf));
  check(
    "and it is said",
    await deaf
      .locator(".toast", { hasText: "Untitled copy" })
      .waitFor({ timeout: 4000 })
      .then(
        () => true,
        () => false,
      ),
  );
  check("neither screen changes for the other", (await code(one)) === chart("Ours"));
  check("here either", (await code(deaf)) === chart("Theirs"), await code(deaf));
  const texts = Object.values(await storedSources(deaf));
  check("one each", texts.includes(chart("Ours")) && texts.includes(chart("Theirs")), texts);
  await context.close();
});

const dropped = part("A diagram that had dropped out of the list", async (check) => {
  const context = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  const page = await open(context);
  await apply(page, chart("Kept"));
  await page.evaluate(
    (text) => localStorage.setItem("graph:doc:dlost", text),
    `---\ntitle: Payments\n---\n${chart("Lost")}`,
  );
  await page.reload();
  await ready(page);
  check(
    "is back, by its title",
    (await tabs(page)).join().includes("Payments"),
    await tabs(page),
  );
  check("beside the one that was open", (await code(page)) === chart("Kept"), await code(page));
  check(
    "and it is said",
    await page
      .locator(".toast", { hasText: "put back" })
      .waitFor({ timeout: 8000 })
      .then(
        () => true,
        () => false,
      ),
  );
  await context.close();
});

const links = part("Links opened in several tabs", async (check) => {
  const context = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  const pages: Page[] = [];
  for (const name of ["First", "Second", "Third"]) {
    const page = await context.newPage();
    await page.goto(codeUrl(chart(name)));
    await ready(page);
    pages.push(page);
  }
  await pages[0].waitForTimeout(1000);
  const shown = await Promise.all(pages.map(code));
  check(
    "each goes on showing its own",
    ["First", "Second", "Third"].every((name, i) => shown[i] === chart(name)),
    shown,
  );
  check("and all are in the list", await tabCount(pages[2], 3), await tabs(pages[2]));
  await context.close();
});

/** As an Archyne before the database left things: everything in `localStorage`. */
const before = part("Diagrams from before there was a database", async (check) => {
  const context = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  await context.addInitScript(
    (docs) => {
      if (localStorage.getItem("seeded")) return;
      localStorage.setItem("seeded", "1");
      const meta = docs.map(([id]) => ({
        id,
        name: `${id}.mmd`,
        updatedAt: 1,
        path: null,
        savedCode: docs[0][1],
      }));
      localStorage.setItem(
        "graph:workspace",
        JSON.stringify({ v: 1, activeId: docs[2][0], docs: meta }),
      );
      for (const [id, code] of docs) localStorage.setItem(`graph:doc:${id}`, code);
    },
    [
      ["d1", chart("Saved")],
      ["d2", chart("Changed since")],
      ["d3", chart("Open")],
    ],
  );
  const page = await open(context);
  check("are all in the list", (await tabs(page)).length === 3, await tabs(page));
  check("the one that was open is open", (await code(page)) === chart("Open"));
  const dirty = async (n: number) => {
    await page.locator(".doc-tab").nth(n).click();
    await shows(page, n === 0 ? chart("Saved") : chart("Changed since"));
    return page.locator(".doc-tab").nth(n).locator(".file-dirty").count();
  };
  const marks = [await dirty(0), await dirty(1)];
  check("what its file does not have is told from what it has", marks.join() === "0,1", marks);
  const sources = await storedSources(page);
  check("they are in the database", sources.d1 === chart("Saved"), sources);
  const left = await page.evaluate(() =>
    Object.keys(localStorage).filter((k) => /^graph:(doc|wait):/.test(k)),
  );
  check("and no longer where they were", left.length === 0, left);

  // Typed and closed in the same breath, before the database can have it.
  await page.evaluate((text) => {
    (window as unknown as Win).__graphTest!.store.getState().setCodeFromEditor(text);
    location.reload();
  }, chart("Last word"));
  await page.waitForLoadState("load");
  await ready(page);
  check("a page closed at once loses nothing", (await code(page)) === chart("Last word"));

  // Two that localStorage would not hold together.
  const big = (name: string) => `${chart(name)}%% ${"x".repeat(4_000_000)}\n`;
  await apply(page, big("Big"));
  await page.locator(".doc-tab").first().click();
  await shows(page, chart("Saved"));
  await apply(page, big("Bigger"));
  await page.waitForFunction(async () => {
    const all = await navigator.storage.estimate();
    return (all.usage ?? 0) > 0;
  });
  check("nothing is said of big ones", (await page.locator(".storage-warning").count()) === 0);
  await page.reload();
  await ready(page);
  check("and they are there after a reload", (await code(page)) === big("Bigger"));
  check("both of them", (await storedSources(page)).d2 === big("Big"));

  await context.addInitScript(() => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name: string, v?: number) => {
      if (name === "archyne-documents" && sessionStorage.getItem("shut"))
        throw new Error("shut");
      return open(name, v);
    };
  });
  await page.evaluate(() => sessionStorage.setItem("shut", "1"));
  await page.reload();
  await ready(page);
  const warning = page.locator(".storage-warning");
  check("a database that does not open is said", (await warning.innerText()).includes("3"));
  await page.evaluate(() => sessionStorage.removeItem("shut"));
  await warning.getByRole("button").click();
  await page.waitForFunction(() => document.querySelectorAll(".doc-tab").length >= 3);
  const names = (await tabs(page)).join();
  check("and they are all back with it", /d1/.test(names) && /d2/.test(names), names);
  await context.close();
});

const noRoom = part("No room left", async (check) => {
  const context = await browser.newContext({
    viewport: { width: 1300, height: 850 },
    bypassCSP: true,
  });
  const page = await open(context);
  const warning = page.locator(".storage-warning");
  await apply(page, chart("Before"));
  check("nothing is said while it is stored", (await warning.count()) === 0);
  // The database refuses, as it does when the disk is full. Playwright has a way
  // of setting its quota, which Edge takes no notice of.
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args) {
      if (document.documentElement.dataset.full)
        throw new DOMException("", "QuotaExceededError");
      return put.apply(this, args);
    };
    document.documentElement.dataset.full = "1";
  });
  // And localStorage, where it would be noted, is filled.
  await page.evaluate(() => {
    for (let size = 1 << 20, i = 0; size >= 1;) {
      try {
        localStorage.setItem(`fill${i++}`, "x".repeat(size));
      } catch {
        size >>= 1;
      }
    }
  });
  const long = chart("After, with a good deal more to say than there was before");
  await apply(page, long);
  await warning.waitFor({ timeout: 5000 });
  check("it is said", (await warning.innerText()).includes("Untitled"));
  await page.waitForTimeout(7000);
  check("and not for a moment only", await warning.isVisible());
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

  await page.addScriptTag({ path: createRequire(import.meta.url).resolve("axe-core") });
  for (const theme of ["dark", "light"]) {
    const bad = await page.evaluate(async (theme) => {
      document.documentElement.dataset.theme = theme;
      const axe = (window as unknown as { axe: typeof import("axe-core") }).axe;
      const r = await axe.run(".storage-warning", {
        runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
      });
      return r.violations.map((v) => v.id);
    }, theme);
    check(`readable and reachable, ${theme}`, bad.length === 0, bad);
  }

  // A page nobody has touched may be closed without asking.
  await page.locator(".react-flow__pane").click({ position: { x: 5, y: 5 } });
  let asked = false;
  page.once("dialog", (d) => {
    asked = d.type() === "beforeunload";
    void d.dismiss();
  });
  await page.close({ runBeforeUnload: true });
  await page.waitForTimeout(800);
  check("closing the page asks first", asked && !page.isClosed());

  await page.evaluate(() => delete document.documentElement.dataset.full);
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("fill")) localStorage.removeItem(key);
    }
  });
  await warning.waitFor({ state: "detached", timeout: 8000 });
  await page.reload();
  await ready(page);
  check("with room again the work is stored", (await code(page)) === long, await code(page));
  await context.close();
});

await Promise.all([twoTabs, dropped, links, before, noRoom]);
await browser.close();
console.log(failed ? "\nFAILED" : "\nAll good");
process.exit(failed ? 1 : 0);
