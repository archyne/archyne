import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { parseDiagram, presentEdge, serializeDiagram } from "./diagram";
import { freeLinkId, headScale, linkPaint, withLinkFlow, withLinkStyle } from "./linkStyle";
import { renderSvg } from "../render/renderSvg";
import { autoLayout } from "../layout/autoLayout";
import { setResolvedTheme } from "../edgeTheme";

const paints = async (code: string) => {
  const g = await parseDiagram(code);
  return g.edges.map((e) => linkPaint(e.data, g.classDefs));
};

describe("what a file says of a link's looks", () => {
  it("reads `linkStyle`, by number and for all", async () => {
    expect(
      await paints(
        "flowchart LR\nA --> B --> C\nlinkStyle default stroke:#00f,stroke-width:4px\nlinkStyle 1 stroke:#f00,color:#0a0",
      ),
    ).toEqual([
      { stroke: "#00f", width: 4 },
      { stroke: "#f00", width: 4, color: "#0a0" },
    ]);
  });

  it("reads a class on its name, under what is said of the link itself", async () => {
    expect(
      await paints(
        "flowchart LR\nA e1@--> B\nclassDef hot stroke:#f00,stroke-dasharray:3 3,opacity:0.5\nclass e1 hot\nlinkStyle 0 stroke:#0f0",
      ),
    ).toEqual([{ stroke: "#0f0", dash: "3 3", opacity: "0.5" }]);
  });

  it("reads each way to say that it moves", async () => {
    const flow = async (more: string) =>
      (await paints(`flowchart LR\nA e1@--> B\n${more}`))[0].flow;
    expect(await flow("e1@{ animate: true }")).toBe("fast");
    expect(await flow("e1@{ animate: false }")).toBeUndefined();
    expect(await flow("e1@{ animation: slow }")).toBe("slow");
    expect(
      await flow(
        "classDef m stroke-dasharray: 9\\,5,animation: dash 50s linear infinite;\nclass e1 m",
      ),
    ).toBe("slow");
  });

  it("does not write `linkStyle default` out on a link", async () => {
    const g = await parseDiagram("flowchart LR\nA --> B\nlinkStyle default stroke:#00f");
    expect(serializeDiagram(g)).not.toContain("linkStyle 0");
  });
});

describe("changing it", () => {
  it("sets, replaces and removes a declaration, and leaves nothing behind", () => {
    const red = withLinkStyle(undefined, "stroke", "#f00");
    expect(red).toEqual({ styles: ["stroke:#f00"] });
    expect(withLinkStyle(red, "stroke", "#0f0")).toEqual({ styles: ["stroke:#0f0"] });
    expect(withLinkStyle(red, "stroke-width", null)).toEqual(red);
    expect(withLinkStyle(red, "stroke", null)).toBeUndefined();
  });

  it("names a link to set it moving, and keeps the name it has", () => {
    expect(withLinkFlow(undefined, "fast", "e3")).toEqual({
      id: "e3",
      meta: { animation: "fast" },
    });
    expect(
      withLinkFlow({ id: "mine", meta: { animate: true, step: 2 } }, "slow", "e3"),
    ).toEqual({ id: "mine", meta: { step: 2, animation: "slow" } });
    expect(withLinkFlow({ id: "mine", meta: { animate: true } }, undefined, "e3")).toEqual({
      id: "mine",
    });
  });

  it("takes a name nothing has, node or link", async () => {
    const g = await parseDiagram("flowchart LR\ne1 e2@--> B");
    expect(freeLinkId(g.nodes, g.edges)).toBe("e3");
  });

  for (const header of ["flowchart LR", "swimlane-beta LR", "agentflow-beta"]) {
    it(`survives being saved in ${header}`, async () => {
      const g = await parseDiagram(`${header}\nA --> B\nB --> C`);
      g.edges[1].data!.link = withLinkFlow(
        withLinkStyle(undefined, "stroke", "#ff0000"),
        "slow",
        "e1",
      );
      const code = serializeDiagram(g);
      await expect(mermaid.parse(code), code).resolves.toBeTruthy();
      expect((await paints(code))[1], code).toEqual({ stroke: "#ff0000", flow: "slow" });
    });
  }
});

describe("drawing it", () => {
  const svg = async (code: string, theme: "dark" | "light" = "light") => {
    const g = await parseDiagram(code);
    const { positions } = await autoLayout(g.nodes, g.edges, g.direction, "auto", g.kind);
    const nodes = g.nodes.map((n) => ({
      ...n,
      position: { x: positions[n.id].x, y: positions[n.id].y },
    }));
    return renderSvg(nodes, g.edges, g.kind, { theme, classDefs: g.classDefs });
  };

  it("gives the canvas the colour, the width, the dashes and the motion", async () => {
    const [plain, own] = (
      await parseDiagram(
        "flowchart LR\nA --> B e1@--> C\ne1@{ animation: fast }\nlinkStyle 1 stroke:#ff0000,stroke-width:4px",
      )
    ).edges;
    expect(plain.style).toMatchObject({ strokeWidth: 1.5 });
    expect(plain.style).not.toHaveProperty("animation");
    expect(own.style).toMatchObject({
      stroke: "#ff0000",
      strokeWidth: 4,
      strokeDasharray: "9 5",
      animation: "link-flow 20s linear infinite",
    });
    expect(own.markerEnd).toMatchObject({ color: "#ff0000" });
  });

  it("takes them off again", async () => {
    const [edge] = (await parseDiagram("flowchart LR\nA -- x --> B\nlinkStyle 0 color:#0a0"))
      .edges;
    expect(edge.labelStyle).toEqual({ color: "#0a0" });
    const plain = presentEdge("flowchart", {
      ...edge,
      data: { ...edge.data!, link: undefined },
    });
    expect(plain.labelStyle).toBeUndefined();
  });

  it("does not leave a dark label on the dark canvas", async () => {
    const code = "flowchart LR\nA -- x --> B\nlinkStyle 0 color:#111111";
    expect((await parseDiagram(code)).edges[0].labelStyle).toBeUndefined();
    setResolvedTheme("light");
    try {
      expect((await parseDiagram(code)).edges[0].labelStyle).toEqual({ color: "#111111" });
    } finally {
      setResolvedTheme("dark");
    }
    expect(await svg(code, "dark")).not.toContain("fill:#111111");
    expect(await svg(code, "light")).toContain("fill:#111111");
  });

  it("puts them in an exported picture, the head in the line's colour", async () => {
    const out = await svg(
      "flowchart LR\nA --> B\nB --> C\nlinkStyle 1 stroke:#ff0000,stroke-width:4px",
    );
    expect(out).toContain('style="stroke:#ff0000;stroke-width:4"');
    const id = /marker-end="url\(#(arch-arrow__[^)]+)\)"/.exec(out)![1];
    const marker = out.split(`<marker id="${id}"`)[1].split("</marker>")[0];
    expect(marker).toContain('fill="#ff0000"');
    expect(out).not.toContain("@keyframes");
    expect(await svg("flowchart LR\nA e1@--> B\ne1@{ animate: true }")).toContain(
      'class="e flow-fast"',
    );
  });

  it("ends `--o` in a circle and `--x` in a cross", async () => {
    const code = "flowchart LR\nA --o B\nB --x C";
    expect((await parseDiagram(code)).edges.map((e) => e.markerEnd)).toEqual([
      "flow-circle",
      "seq-cross",
    ]);
    const out = await svg(code);
    expect(out).toContain("url(#flow-circle)");
    expect(out).toContain("url(#seq-cross)");
  });

  it("lets no colour out of its attribute", async () => {
    const g = await parseDiagram("flowchart LR\nA --o B");
    g.edges[0].data!.link = { styles: ['stroke:"/><script>x</script>'] };
    const edge = presentEdge("flowchart", g.edges[0]);
    const out = renderSvg(g.nodes, [edge], "flowchart", { theme: "dark" });
    expect(out).not.toContain("<script>");
  });

  it("keeps a wide line's head in proportion", () => {
    expect(headScale(1.5)).toBe(1);
    expect(headScale(3)).toBe(1);
    // Wider than its line, and not five times the ordinary one.
    expect(headScale(8) * 8 * 18 * 0.4).toBeGreaterThan(8 * 2);
    expect(headScale(8) * 8).toBeLessThan(8);
  });
});
