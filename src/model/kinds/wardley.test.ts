import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  add,
  canonicalIds,
  connect,
  dropped,
  parse,
  serialize,
  splitLink,
  withEvolve,
  withLink,
  withTraits,
} from "./wardley";
import type { AnyNode, FlowEdge, WlMapData } from "../types";
import { project } from "../../render/wardley";
import { readMermaid } from "../fromMermaid";

const DOC = `wardley-beta
  title Tea
  anchor Business [0.95, 0.63]
  component Cup of Tea [0.79, 0.61] label [19, -4]
  component Kettle [0.43, 0.35] (build) inertia
  component "Power (grid)" [0.10, 0.70]
  %% the chain
  Business -> Cup of Tea
  Cup of Tea -> Kettle; boils
  Kettle -.-> "Power (grid)"
  evolve Kettle 0.62
  note "Kettles evolve" [0.30, 0.49]
  pipeline Kettle {
    component Electric [0.40]
    component Gas [0.55]
  }
`;

async function read(code: string) {
  await mermaid.parse(code);
  const d = await readMermaid(mermaid, code);
  return parse(code, d.db);
}
const byLabel = (nodes: AnyNode[], label: string) => nodes.find((n) => n.data.label === label)!;
const accepted = (code: string) => expect(mermaid.parse(code)).resolves.toBeTruthy();

describe("reading", () => {
  it("places each component where Mermaid does, links between them", async () => {
    const { nodes, edges } = await read(DOC);
    const map = (nodes.find((n) => n.type === "wlmap")!.data as WlMapData).map;
    const cup = byLabel(nodes, "Cup of Tea");
    const at = project(map, 61, 79);
    expect(cup.position.x + 8).toBeCloseTo(at.x);
    expect(cup.position.y + 8).toBeCloseTo(at.y);
    expect(cup.id).toBe("wl3");
    expect(cup.data).toMatchObject({ role: "component", dx: 19, dy: -4 });
    expect(byLabel(nodes, "Kettle").data).toMatchObject({
      role: "pipeline",
      inertia: true,
      strategy: "build",
      evolve: true,
    });
    expect(byLabel(nodes, "Business").data.role).toBe("anchor");
    expect(byLabel(nodes, "Electric").data.role).toBe("pcomp");
    expect(byLabel(nodes, "Kettles evolve").type).toBe("wlnote");
    expect(edges.map((e) => [e.id, e.data?.wl?.dashed, e.data?.wl?.label])).toEqual([
      ["wle7", false, ""],
      ["wle8", false, "boils"],
      ["wle9", true, ""],
    ]);
    expect(map.trends).toHaveLength(1);
    expect(map.pipelines).toHaveLength(1);
  });

  it("splits a link's ends from its arrow, its flow and its label", () => {
    expect(splitLink("A b -> C")).toMatchObject({ from: "A b", to: "C", flow: "" });
    expect(splitLink('"x -> y" +> C')).toMatchObject({
      from: "x -> y",
      to: "C",
      flow: "forward",
    });
    expect(splitLink("A +'pay'<> B")).toMatchObject({ flow: "bidirectional", label: "pay" });
    expect(splitLink("A -.-> B; why")).toMatchObject({ dashed: true, label: "why" });
    expect(splitLink("component A [0.1, 0.2]")).toBeNull();
  });
});

describe("writing", () => {
  it("writes the file back as it was", async () => {
    const { nodes, edges } = await read(DOC);
    expect(serialize(nodes, edges)).toBe(DOC);
  });

  it("renames a component wherever it is named", async () => {
    const { nodes, edges } = await read(DOC);
    const next = nodes.map((n) =>
      n.data.label === "Kettle"
        ? ({ ...n, data: { ...n.data, label: "Boiler" } } as AnyNode)
        : n,
    );
    const out = serialize(next, edges);
    expect(out).toContain("  component Boiler [0.43, 0.35] (build) inertia\n");
    expect(out).toContain("  Cup of Tea -> Boiler; boils\n");
    expect(out).toContain('  Boiler -.-> "Power (grid)"\n');
    expect(out).toContain("  evolve Boiler 0.62\n");
    expect(out).toContain("  pipeline Boiler {\n");
    await accepted(out);
  });

  it("deletes a component with its links, its evolve and its pipeline", async () => {
    const { nodes, edges } = await read(DOC);
    const gone = byLabel(nodes, "Kettle").id;
    const left = nodes.filter((n) => n.id !== gone);
    const out = serialize(
      left,
      edges.filter((e) => e.source !== gone && e.target !== gone),
    );
    expect(out).not.toMatch(/Kettle\b(?! evolve)/);
    expect(out).not.toContain("pipeline");
    expect(out).toContain("  Business -> Cup of Tea\n");
    await accepted(out);
    // The note, on line 11, is on line 7 once four lines above it are gone.
    expect(canonicalIds(left, edges).get("wl11")).toBe("wl7");
  });

  it("deletes a link alone", async () => {
    const { nodes, edges } = await read(DOC);
    const out = serialize(
      nodes,
      edges.filter((e) => e.id !== "wle8"),
    );
    expect(out).not.toContain("boils");
    expect(out).toContain("component Kettle");
  });
});

describe("edits", () => {
  it("moves a component to where it was dropped, in the file's own style", async () => {
    const { nodes } = await read(DOC);
    const map = (nodes.find((n) => n.type === "wlmap")!.data as WlMapData).map;
    const cup = byLabel(nodes, "Cup of Tea");
    const to = project(map, 70, 50);
    const edit = dropped(DOC, cup, { x: to.x - 8, y: to.y - 8 }, nodes)!;
    expect(edit.code).toContain("  component Cup of Tea [0.50, 0.70] label [19, -4]\n");
    // A pipeline's component moves along its pipeline only.
    const gas = byLabel(nodes, "Gas");
    const along = project(map, 80, 0);
    expect(dropped(DOC, gas, { x: along.x - 8, y: 0 }, nodes)!.code).toContain(
      "    component Gas [0.80]\n",
    );
    const pct = "wardley-beta\n  component A [45.0, 20.0]\n";
    const { nodes: p } = await read(pct);
    const pm = (p.find((n) => n.type === "wlmap")!.data as WlMapData).map;
    const a = project(pm, 30, 60);
    expect(dropped(pct, byLabel(p, "A"), { x: a.x - 8, y: a.y - 8 }, p)!.code).toBe(
      "wardley-beta\n  component A [60.0, 30.0]\n",
    );
  });

  it("adds components, anchors, notes, and what the one picked needs", async () => {
    const { nodes } = await read(DOC);
    const comp = add(DOC, null, "component")!;
    expect(comp.code).toContain("  }\n  component New component [0.50, 0.50]\n");
    const next = add(DOC, byLabel(nodes, "Cup of Tea"), "next")!;
    expect(next.code).toContain("  component New component [0.64, 0.61]\n");
    expect(next.code).toContain("  Cup of Tea -> New component\n");
    for (const e of [comp, next, add(DOC, null, "anchor")!, add(DOC, null, "note")!]) {
      await accepted(e.code);
    }
  });

  it("links two components, and refuses what is not a new link", async () => {
    const { nodes } = await read(DOC);
    const edit = connect(DOC, byLabel(nodes, "Business"), byLabel(nodes, "Kettle"));
    expect(edit && "code" in edit && edit.code).toContain(
      'Kettle -.-> "Power (grid)"\n  Business -> Kettle\n',
    );
    expect(connect(DOC, byLabel(nodes, "Business"), byLabel(nodes, "Cup of Tea"))).toEqual({
      refused: "wardley.linkExists",
    });
  });

  it("rewrites a link, a component's traits and its evolve", async () => {
    const flow = withLink(DOC, 8, { flow: "forward", label: "heat" })!;
    expect(flow.code).toContain("  Cup of Tea +'heat'> Kettle\n");
    const traits = withTraits(DOC, 4, { strategy: "buy", inertia: false })!;
    expect(traits.code).toContain("  component Kettle [0.43, 0.35] (buy)\n");
    expect(withEvolve(DOC, "Kettle", null).code).not.toContain("evolve Kettle");
    expect(withEvolve(DOC, "Cup of Tea", 0.9).code).toContain("  evolve Cup of Tea 0.90\n");
    for (const e of [flow, traits]) await accepted(e.code);
    const { edges } = await read(flow.code);
    expect((edges as FlowEdge[])[1].data?.wl).toMatchObject({ flow: "forward", label: "heat" });
  });
});
