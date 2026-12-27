import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { TEMPLATES } from "../templates";
import { EXAMPLES } from "../ai/prompt";
import { drawioToMermaid } from "../model/fromDrawio";
import { parseDiagram } from "../model/diagram";
import { draw } from "../render/draw";
import { prepare } from "../render/fromCode";
import { colourOf } from "./colour";
import { toDrawio } from "./drawio";
import { sizeOfBytes, sizeOfSvg } from "./picture";
import { boxOf, matrixOf, apply, stepsOf } from "./path";
import {
  cornersOf,
  pageOf,
  thingsOf,
  type LineThing,
  type Page,
  type ShapeThing,
} from "./plan";
import { toPptx } from "./pptx";

async function pageFrom(code: string, name = "Page"): Promise<Page> {
  const { nodes, edges, kind, classDefs, seqItems } = await prepare(code);
  const { svg } = await draw(nodes, edges, kind, { classDefs, seqItems, background: false });
  return pageOf(name, svg, nodes, edges);
}
const PIXEL = Uint8Array.from([137, 80, 78, 71]);
const pixel = () => Promise.resolve(PIXEL);

const xmlOf = (text: string): Document => {
  const doc = new DOMParser().parseFromString(text, "text/xml");
  const error = doc.querySelector("parsererror");
  if (error) throw new Error(`not well-formed: ${error.textContent}`);
  return doc;
};
async function deck(pages: Page[]) {
  const files = unzipSync(await toPptx(pages, pixel));
  const read = (name: string) => xmlOf(strFromU8(files[name]));
  return { files, read, slide: read("ppt/slides/slide1.xml") };
}
const named = (doc: Document, tag: string) => [...doc.getElementsByTagName(tag)];

const FLOW = `flowchart TD
  subgraph team[Team]
    a[Ask & answer] -->|"why <br/> not"| b{Ready?}
  end
  b -->|yes| c([Done])
  b -.-> d[(Store)]
  click c "https://example.com/?a=1&b=2"
`;

describe("reading a drawing", () => {
  it("knows a path by its points, whatever it is written with", () => {
    expect(boxOf(stepsOf("m10 10h20v30H10z"))).toEqual({ x: 10, y: 10, w: 20, h: 30 });
    // An arc with its flags run together, as icons are written.
    const half = boxOf(stepsOf("M0,0a10 10 0 0120 0"));
    expect(half.w).toBeCloseTo(20);
    expect(half.h).toBeCloseTo(10, 1);
    const turned = apply(matrixOf("translate(5 5) rotate(90) scale(2)"), { x: 1, y: 0 });
    expect(turned.x).toBeCloseTo(5);
    expect(turned.y).toBeCloseTo(7);
  });

  it("finds the corners a line was rounded at", () => {
    const steps = stepsOf("M0,0 L42,0 Q50,0 50,8 L50,100");
    expect(cornersOf(steps)).toEqual([
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 100 },
    ]);
    expect(cornersOf(stepsOf("M0,0 C50,0 50,80 100,80"))).toBeNull();
  });

  it("reads the colours a style may use", () => {
    expect(colourOf("#f80")).toEqual({ hex: "ff8800", alpha: 1 });
    expect(colourOf("rgba(255, 0, 0, 0.5)")).toEqual({ hex: "ff0000", alpha: 0.5 });
    expect(colourOf("hsl(120 100% 50%)")?.hex).toBe("00ff00");
    expect(colourOf("rebeccapurple")?.hex).toBe("663399");
    expect(colourOf("none")).toBeNull();
  });

  it("makes a shape of a node, and ties a line to the two it joins", async () => {
    const things = thingsOf(await pageFrom(FLOW));
    const shape = (key: string) => things.find((t) => t.key === key) as ShapeThing;
    expect(shape("b").figure.outline[0].known).toEqual({ shape: "diamond" });
    expect(shape("b").figure.label?.lines[0][0].text).toBe("Ready?");
    expect(shape("a").within).toBe("team");
    expect(shape("team").frame).toBe(true);
    expect(shape("c").link).toBe("https://example.com/?a=1&b=2");
    const lines = things.filter((t): t is LineThing => t.type === "line");
    expect(lines.map((l) => [l.from?.key, l.to?.key])).toEqual([
      ["a", "b"],
      ["b", "c"],
      ["b", "d"],
    ]);
    expect(lines[0].names[0].text.lines).toHaveLength(2);
  });
});

describe("a draw.io file", () => {
  it("holds every node, connection and name, tied and in its frame", async () => {
    const doc = xmlOf(toDrawio([await pageFrom(FLOW)]));
    const cell = (id: string) => doc.querySelector(`[id="${id}"]`)!;
    expect(cell("a").getAttribute("parent")).toBe("team");
    expect(cell("a").getAttribute("value")).toBe("Ask &amp; answer");
    expect(cell("c").tagName).toBe("UserObject");
    expect(cell("c").getAttribute("link")).toBe("https://example.com/?a=1&b=2");
    const edges = [...doc.querySelectorAll('mxCell[edge="1"]')];
    expect(edges.map((e) => [e.getAttribute("source"), e.getAttribute("target")])).toEqual([
      ["a", "b"],
      ["b", "c"],
      ["b", "d"],
    ]);
    expect(edges[1].getAttribute("value")).toBe("yes");
    expect(edges[2].getAttribute("style")).toContain("dashed=1");
  });

  it("gives no two cells one id, though a node's may look like another's part", async () => {
    const page = await pageFrom("mindmap\n  root((A))\n    B\n      C\n      D\n    E\n");
    const ids = [...xmlOf(toDrawio([page])).querySelectorAll("[id]")].map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("opens again here as the diagram it was", async () => {
    const { code } = drawioToMermaid(toDrawio([await pageFrom(FLOW)]));
    const { nodes, edges } = await parseDiagram(code);
    const labels = nodes.map((n) => (n.data as { label: string }).label);
    for (const label of ["Ready?", "Done", "Store", "Team"]) expect(labels).toContain(label);
    expect(edges).toHaveLength(3);
  });
});

describe("a PowerPoint deck", () => {
  it("ties each connector to its shapes, by ids that are there", async () => {
    const { slide } = await deck([await pageFrom(FLOW)]);
    const ids = named(slide, "p:cNvPr").map((e) => e.getAttribute("id"));
    expect(new Set(ids).size).toBe(ids.length);
    expect(named(slide, "p:cxnSp")).toHaveLength(3);
    const ends = [...named(slide, "a:stCxn"), ...named(slide, "a:endCxn")];
    expect(ends).toHaveLength(6);
    for (const end of ends) expect(ids).toContain(end.getAttribute("id"));
  });

  it("ties a line to a picture without a frame, and keeps its proportions", async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><path d="M0 0h9v9z"/></svg>';
    const page = await pageFrom(
      `flowchart LR
  a@{ img: "data:image/svg+xml;base64,${btoa(svg)}", label: "A", pos: "b", w: 60, h: 60, constraint: "on" }
  a --> b[B]
  style a fill:none,stroke:none`,
    );
    const { slide } = await deck([page]);
    const [picture] = named(slide, "p:pic");
    const [size] = [...picture.getElementsByTagName("a:ext")].filter((e) =>
      e.hasAttribute("cx"),
    );
    expect(Number(size.getAttribute("cx")) / Number(size.getAttribute("cy"))).toBeCloseTo(2, 2);
    const [start] = named(slide, "a:stCxn");
    const id = picture.getElementsByTagName("p:cNvPr")[0].getAttribute("id");
    expect(start.getAttribute("id")).toBe(id);
    expect(toDrawio([page])).toContain("imageAspect=1");
  });

  it("knows how large a picture is", () => {
    expect(sizeOfSvg('<svg width="10" height="20">')).toEqual({ w: 10, h: 20 });
    expect(sizeOfSvg('<svg width="100%" height="100%">')).toBeNull();
    const bytes = (...b: number[]) => sizeOfBytes(Uint8Array.from(b));
    const png = [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82];
    expect(bytes(...png, 0, 0, 1, 0, 0, 0, 0, 9)).toEqual({ w: 256, h: 9 });
    expect(bytes(0x47, 0x49, 0x46, 56, 57, 97, 7, 0, 9, 0)).toEqual({ w: 7, h: 9 });
    const jpeg = [0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 11, 8, 0, 5, 0, 6, 3];
    expect(bytes(...jpeg)).toEqual({ w: 6, h: 5 });
    expect(bytes(1, 2, 3)).toBeNull();
  });

  it("never gives a connector an outline of its own: PowerPoint opens no such file", async () => {
    const curved = await deck([await pageFrom("mindmap\n  root((A))\n    B\n    C\n    D\n")]);
    const lines = named(curved.slide, "p:cxnSp");
    expect(lines).toHaveLength(3);
    for (const line of lines) expect(line.getElementsByTagName("a:custGeom")).toHaveLength(0);
  });

  it("names every part it has, and has every part it names", async () => {
    const icons =
      "architecture-beta\n  service a(server)[A]\n  service b(database)[B]\n  a:R --> L:b\n";
    const { files } = await deck([await pageFrom(FLOW), await pageFrom(icons)]);
    expect(Object.keys(files).filter((f) => f.startsWith("ppt/slides/slide"))).toHaveLength(2);
    for (const [name, bytes] of Object.entries(files)) {
      if (!name.endsWith(".rels")) continue;
      const folder = name.replace(/_rels\/[^/]+$/, "");
      for (const r of named(xmlOf(strFromU8(bytes)), "Relationship")) {
        if (r.getAttribute("TargetMode") === "External") continue;
        const path = new URL(r.getAttribute("Target")!, `http://x/${folder}`).pathname.slice(1);
        expect(files[path], `${name} → ${path}`).toBeDefined();
      }
    }
  });
});

const every = [
  ...TEMPLATES.map((t) => [t.id, t.code] as const),
  ...Object.entries(EXAMPLES).map(([kind, e]) => [kind, e.answer] as const),
];
describe("every family", () => {
  it.each(every)("%s: both files are whole, and keep the words", async (_, code) => {
    const page = await pageFrom(code);
    const words = page.scene.parts
      .flatMap((p) => p.items)
      .flatMap((i) => (i.type === "text" ? i.lines.flat().map((r) => r.text.trim()) : []))
      .filter(Boolean);
    expect(words.length).toBeGreaterThan(0);
    const drawio = xmlOf(toDrawio([page]));
    const values = [...drawio.querySelectorAll("[value],[label]")]
      .map((e) => e.getAttribute("value") ?? e.getAttribute("label") ?? "")
      .map((v) => new DOMParser().parseFromString(v, "text/html").body.textContent)
      .join("\n");
    const { slide } = await deck([page]);
    const said = named(slide, "a:t").map((t) => t.textContent);
    for (const word of words) {
      expect(values).toContain(word);
      expect(said.some((s) => s?.includes(word))).toBe(true);
    }
    for (const at of slide.querySelectorAll("*")) {
      for (const { value } of at.attributes)
        expect(value).not.toMatch(/NaN|Infinity|undefined/);
    }
    expect(toDrawio([page])).not.toMatch(/NaN|Infinity|undefined/);
  });
});
