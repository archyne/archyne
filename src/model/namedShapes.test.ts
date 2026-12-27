import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { parseDiagram, serializeDiagram } from "./diagram";
import { editSource } from "./editSource";
import type { AnyNode, ShapeNode } from "./types";

type Data = ShapeNode["data"];
const data = (nodes: AnyNode[], id: string) => nodes.find((n) => n.id === id)!.data as Data;

async function written(code: string, change: (nodes: AnyNode[]) => void = () => {}) {
  const g = await parseDiagram(code);
  change(g.nodes);
  const out = serializeDiagram(g);
  await expect(mermaid.parse(out)).resolves.toBeTruthy();
  return { out, nodes: g.nodes, again: (await parseDiagram(out)).nodes };
}

describe("a shape said by name", () => {
  it("is drawn as what it names, and keeps the name it had", async () => {
    const { out, nodes } = await written(
      'flowchart LR\n  a@{ shape: database, label: "Orders" } --> b@{ shape: document, label: "Invoice" }\n  c@{ shape: bpmn-start }\n',
    );
    expect(data(nodes, "a").shape).toBe("cylinder");
    expect(data(nodes, "b").shape).toBe("doc");
    expect(out).toContain('a@{ shape: database, label: "Orders" }');
    expect(out).toContain('b@{ shape: document, label: "Invoice" }');
    expect(out).toContain("c@{ shape: bpmn-start");
  });

  it("loses that name with another shape, brackets or not", async () => {
    const code = 'flowchart LR\n  a@{ shape: database, label: "One" }\n  b[Two]\n';
    const { out, again } = await written(code, (nodes) => {
      data(nodes, "a").shape = "diamond";
      data(nodes, "b").shape = "cloud";
    });
    expect(out).toContain('a{"One"}');
    expect(out).toContain('b@{ shape: cloud, label: "Two" }');
    expect(data(again, "b")).toMatchObject({ shape: "cloud", label: "Two" });
  });

  it("keeps a label plain, bold or empty", async () => {
    const { out, again } = await written(
      'flowchart LR\n  a["snake_case_name"]\n  b["`**Bold**`"]\n  c[" "]\n  d["say #quot;hi#quot;"]\n',
      (nodes) => ["a", "b", "c", "d"].forEach((id) => (data(nodes, id).shape = "doc")),
    );
    expect(out).toContain('a@{ shape: doc, label: "snake_case_name", labelType: string }');
    expect(data(again, "a").markdown).toBeUndefined();
    expect(data(again, "b")).toMatchObject({ label: "**Bold**", markdown: true });
    expect(data(again, "c").label.trim()).toBe("");
    expect(data(again, "d").label).toBe("say #quot;hi#quot;");
  });

  it("goes into the line that has the node, after its class", async () => {
    const edited = async (code: string, id: string, shape: "doc" | "hexagon") => {
      const g = await parseDiagram(code);
      const before = serializeDiagram(g);
      data(g.nodes, id).shape = shape;
      return editSource(code, before, serializeDiagram(g), g.kind);
    };
    const doc = "flowchart LR\n  A[One]:::hot & B --> C\n  classDef hot fill:#f96\n";
    const named = doc.replace("A[One]:::hot", 'A:::hot@{ shape: doc, label: "One" }');
    expect(await edited(doc, "A", "doc")).toBe(named);
    expect(await edited(named, "A", "hexagon")).toBe(doc.replace("[One]", '{{"One"}}'));
    expect(await edited(doc, "C", "doc")).toBe(
      doc.replace("--> C", '--> C@{ shape: doc, label: "C" }'),
    );
  });

  it("says no label for a bar that has none", async () => {
    const { out } = await written("flowchart LR\n  a --> f@{ shape: fork }\n");
    expect(out).toContain("f@{ shape: fork }");
  });
});
