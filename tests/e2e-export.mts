/**
 * E2E: drive the real app in Edge, run the PNG and PDF export pipelines, and
 * save the results for visual inspection.
 *
 * The PDF half only runs in a browser: the page is built from the pixels of a
 * rendered capture, which needs a canvas to read them back out of.
 *
 * Run:  npm run dev, then npx tsx tests/e2e-export.mts [output.png]
 */
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import { CHANNEL, codeUrl } from "./env.mts";

const OUT = process.argv[2] ?? "export-e2e.png";
const CODE = `architecture-beta
  group g1(cloud)[VPC]
  service web(internet)[Web] in g1
  service db(database)[Database] in g1

  web:R -[query]-> L:db
`;

const url = codeUrl(CODE);
const browser = await chromium.launch({ channel: CHANNEL, headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  page.on("console", (m) => {
    if (m.type() === "error") console.error("[console]", m.text());
  });
  await page.goto(url);
  await page.waitForFunction(
    () =>
      (window as unknown as { __graphTest?: { ready: () => boolean } }).__graphTest?.ready(),
    undefined,
    { timeout: 30000 },
  );
  await page.waitForTimeout(600); // icons/fonts settle
  const dataUrl = await page.evaluate(() =>
    (
      window as unknown as {
        __graphTest: { exportWith: (o: Record<string, unknown>) => Promise<string> };
      }
    ).__graphTest.exportWith({ format: "png" }),
  );
  if (!dataUrl.startsWith("data:image/png;base64,")) {
    throw new Error(`unexpected result: ${dataUrl.slice(0, 120)}`);
  }
  writeFileSync(OUT, Buffer.from(dataUrl.slice(22), "base64"));
  console.log(`saved ${OUT} (${Math.round(dataUrl.length / 1024)} KB b64)`);

  // The last case is the one that exercises the soft mask: a see-through
  // background is the only way an alpha channel reaches the page.
  const cases = [
    { name: "fit", page: "fit", background: "dark" },
    { name: "a4", page: "a4", background: "light" },
    { name: "transparent", page: "fit", background: "transparent" },
  ] as const;

  for (const each of cases) {
    const pdfUrl = await page.evaluate(
      (opts) =>
        (
          window as unknown as {
            __graphTest: { exportWith: (o: Record<string, unknown>) => Promise<string> };
          }
        ).__graphTest.exportWith(opts),
      { format: "pdf", page: each.page, background: each.background },
    );
    const prefix = "data:application/pdf;base64,";
    if (!pdfUrl.startsWith(prefix)) {
      throw new Error(`unexpected PDF result: ${pdfUrl.slice(0, 120)}`);
    }
    const pdf = Buffer.from(pdfUrl.slice(prefix.length), "base64");
    if (!pdf.subarray(0, 8).equals(Buffer.from("%PDF-1.4"))) throw new Error("no PDF header");
    if (!pdf.subarray(-6).equals(Buffer.from("%%EOF\n"))) throw new Error("no PDF end marker");

    // The offsets in the cross-reference table are what a reader trusts, and
    // they can only be wrong once the real capture decides how big it is.
    const body = pdf.toString("latin1");
    const startxref = Number(/startxref\n(\d+)/.exec(body)![1]);
    if (body.slice(startxref, startxref + 4) !== "xref") {
      throw new Error("startxref does not point at the cross-reference table");
    }
    for (const [index, entry] of [...body.matchAll(/^(\d{10}) 00000 n $/gm)].entries()) {
      const at = Number(entry[1]);
      if (!body.startsWith(`${index + 1} 0 obj\n`, at)) {
        throw new Error(`cross-reference entry ${index + 1} points at the wrong byte`);
      }
    }

    const transparent = each.background === "transparent";
    if (body.includes("/SMask") !== transparent) {
      throw new Error(
        transparent
          ? "a transparent background produced no soft mask"
          : "an opaque background produced a soft mask",
      );
    }

    const out = `${OUT.replace(/\.png$/, "")}-${each.name}.pdf`;
    writeFileSync(out, pdf);
    console.log(`saved ${out} (${Math.round(pdf.length / 1024)} KB)`);
  }

  // A sequence's notes and blocks are rows of the store, not nodes, and an
  // export that was not handed them drew the messages and dropped the rest.
  // The participants are on screen by then, measured with their lifelines.
  const sequence = [
    "sequenceDiagram",
    "  participant A",
    "  participant B",
    "  Note over A,B: a note",
    "  alt valid",
    "    A->>B: Look up",
    "  end",
  ].join("\n");
  await page.evaluate((code) => {
    const { store } = (
      window as unknown as {
        __graphTest: {
          store: { getState: () => { applyCode: (code: string) => Promise<unknown> } };
        };
      }
    ).__graphTest;
    return store.getState().applyCode(code);
  }, sequence);
  await page.waitForSelector(".participant-head");
  await page.waitForTimeout(500);
  const svgUrl = await page.evaluate(() =>
    (
      window as unknown as {
        __graphTest: { exportWith: (o: Record<string, unknown>) => Promise<string> };
      }
    ).__graphTest.exportWith({ format: "svg" }),
  );
  const svg = decodeURIComponent(svgUrl.slice(svgUrl.indexOf(",") + 1));
  for (const words of ["a note", "alt [valid]", "Look up"]) {
    if (!svg.includes(words)) throw new Error(`the sequence export lost "${words}"`);
  }
  const head = Number(/<rect class="sf"[^>]* height="([\d.]+)"/.exec(svg)?.[1]);
  if (!(head < 80)) throw new Error(`a participant's head came out ${head}px tall`);
  console.log("the sequence export has its notes, its blocks and its heads");
} finally {
  await browser.close();
}
