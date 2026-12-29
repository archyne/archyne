import { describe, expect, it } from "vitest";
import { parseDiagram } from "../model/diagram";
import { renderSvg } from "../render/renderSvg";
import { NEW_DIAGRAM } from "../store";
import { animatedSvg, canRun, lengthOf, makeFilm, momentsOf, rowsShown, stillAt } from "./film";
import type { Motion } from "./film";
import { orderOf } from "./stages";

const BUILD: Motion = { what: "build", step: 1000 };
const read = async (code: string) => {
  const g = await parseDiagram(code);
  const seqItems = g.items ?? [];
  const still = renderSvg(g.nodes, g.edges, g.kind, { classDefs: g.classDefs, seqItems });
  return { still, film: (motion = BUILD) => makeFilm(still, { ...g, seqItems }, motion) };
};
const order = async (code: string) => {
  const g = await parseDiagram(code);
  const { count, nodes, edges } = orderOf(g.nodes, g.edges);
  return {
    count,
    nodes: Object.fromEntries(nodes),
    edges: g.edges.map((e) => edges.get(e.id)),
  };
};
const xml = (svg: string) => {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  return doc;
};

describe("the order a drawing is built up in", () => {
  it("follows the links from where they begin", async () => {
    expect(await order("flowchart LR\nA --> B --> C\nA --> D")).toEqual({
      count: 2,
      nodes: { A: 0, B: 1, C: 2, D: 1 },
      edges: [1, 2, 1],
    });
  });

  it("is the file's own where it has steps", async () => {
    const code = "flowchart LR\nA --> B e2@--> C\ne2@{ step: 1 }";
    expect(await order(code)).toMatchObject({ count: 1, nodes: { A: 0, B: 0, C: 1 } });
  });

  it("goes round a ring, and takes what no link reaches from the start", async () => {
    expect(await order("flowchart LR\nA --> B --> C --> A\nD")).toEqual({
      count: 2,
      nodes: { A: 0, B: 1, C: 2, D: 0 },
      edges: [1, 2, 2],
    });
  });

  it("brings a frame with the first thing in it", async () => {
    const code = "flowchart LR\nA --> B --> C\nsubgraph s\nB\nC\nend";
    expect(await order(code)).toMatchObject({ nodes: { A: 0, s: 1, B: 1, C: 2 } });
  });

  it("is one after another with no links, and never very long", async () => {
    const slices = (n: number) =>
      `pie\n${Array.from({ length: n }, (_, i) => `"s${i}" : ${i + 1}`).join("\n")}`;
    expect((await order(slices(4))).count).toBe(3);
    expect((await order(slices(60))).count).toBeLessThan(24);
  });
});

describe("a film", () => {
  it.each(Object.entries(NEW_DIAGRAM))("plays a %s", async (_, code) => {
    const { film, still } = await read(code);
    const built = film();
    const playing = xml(animatedSvg(built));
    // All that was drawn is still there, each thing in no more than one group.
    const had = xml(still).querySelectorAll("path,rect,text,circle,polygon,image").length;
    const extra = built.cuts ? 1 : 0;
    expect(playing.querySelectorAll("path,rect,text,circle,polygon,image")).toHaveLength(
      had + extra,
    );
    if (built.cuts) return;
    for (let i = 1; i <= built.count; i++) {
      expect(playing.querySelector(`.film-${i}`), `step ${i}`).not.toBeNull();
    }
  });

  it("leaves out, at each step, what comes after it", async () => {
    const { film } = await read("flowchart LR\nA --> B --> C");
    const built = film();
    expect(built.count).toBe(2);
    expect(stillAt(built, 0, 0)).toContain(".film-1{display:none}.film-2{display:none}");
    expect(stillAt(built, 1, 0)).not.toContain(".film-1{display");
    expect(stillAt(built, 2, 0)).not.toContain("display:none}");
    const node = xml(stillAt(built, 0, 0)).querySelector('.film-2 [data-id="C"]');
    expect(node).not.toBeNull();
  });

  it("brings the words at the ends of a link with it", async () => {
    const { film } = await read('classDiagram\nA "1" --> "many" B\nB "x" --> "y" C');
    const ends = [...xml(stillAt(film(), 0, 0)).querySelectorAll("text.el")];
    const when = ends.map((t) => [t.textContent, t.parentElement!.getAttribute("class")]);
    expect(Object.fromEntries(when)).toEqual({
      "1": "film-1",
      many: "film-1",
      x: "film-2",
      y: "film-2",
    });
  });

  it("uncovers a sequence a message at a time", async () => {
    const { film } = await read(
      "sequenceDiagram\nA->>B: one\nloop often\nB->>A: two\nend\nNote over A: three",
    );
    const { cuts, count, height } = film();
    expect(count).toBe(3);
    expect(cuts!.every((y, i) => i === 0 || y > cuts![i - 1])).toBe(true);
    expect(cuts!.at(-1)).toBe(height);
  });

  it("has a sequence with no list of its rows", () => {
    expect(rowsShown([], 3)).toHaveLength(4);
  });

  it("runs the links, and only where there are some", async () => {
    const linked = await read("flowchart LR\nA --> B");
    const pie = await read('pie\n"a" : 1\n"b" : 2');
    expect(canRun(linked.still)).toBe(true);
    expect(canRun(pie.still)).toBe(false);
    const running = linked.film({ what: "flow", step: 1000 });
    expect(running.running).toBe(true);
    const playing = animatedSvg(running);
    expect(xml(playing).querySelectorAll("path.film-run")).toHaveLength(1);
    expect(playing).toContain("prefers-reduced-motion");
  });
});

describe("its moments", () => {
  it("last as long as it does, however they are cut", async () => {
    const built = (await read("flowchart LR\nA --> B --> C")).film();
    expect(lengthOf(built)).toBe(4500);
    const sum = (ms: number, merged: boolean) =>
      momentsOf(built, ms, merged).reduce((all, m) => all + m.ms, 0);
    expect(Math.abs(sum(70, true) - 4500)).toBeLessThan(70);
    expect(Math.abs(sum(1000 / 30, false) - 4500)).toBeLessThan(35);
    // A GIF has few frames: the ones where something appears, and the waits.
    expect(momentsOf(built, 70, true).length).toBeLessThan(16);
  });

  it("end where they began, for links that run", async () => {
    const { film } = await read("flowchart LR\nA --> B");
    const moments = momentsOf(film({ what: "flow", step: 1000 }), 70, true);
    expect(moments).toHaveLength(12);
    expect(moments[0].phase).toBe(0);
    expect(moments.at(-1)!.phase).toBeCloseTo(11 / 12);
  });
});
