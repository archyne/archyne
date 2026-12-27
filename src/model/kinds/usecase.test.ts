import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { parseUsecase, serializeUsecase } from "./usecase";
import type { AnyNode, FlowEdge } from "../types";
import { readMermaid } from "../fromMermaid";

const DOC = `usecase-beta
  direction LR
  actor Customer, Clerk(Shop clerk)
  %% the shop
  systemBoundary shop[Online shop]
    Browse(Browse the catalogue)
    Buy[Check out]
  end
  Customer --> Browse
  Customer -- "pays" --> Buy
  Buy ..>:include Pay(Pay by card)
  Clerk --|> Customer
  note for Buy "Needs an account"
  style Buy fill:#f96
`;

async function read(code: string) {
  await expect(mermaid.parse(code)).resolves.toBeTruthy();
  const d = await readMermaid(mermaid, code);
  return parseUsecase(d.db as never, code);
}
const node = (nodes: AnyNode[], id: string) => nodes.find((n) => n.id === id)!;
const relabel = (nodes: AnyNode[], id: string, label: string) =>
  nodes.map((n) =>
    n.id === id
      ? ({
          ...n,
          data: { ...n.data, ...(n.type === "note" ? { text: label } : { label }) },
        } as AnyNode)
      : n,
  );
/** Mermaid takes it, and reads it back as `check` says. */
async function again(code: string) {
  return read(code);
}

describe("reading", () => {
  it("reads actors, use cases, the boundary, the note and every relationship", async () => {
    const { nodes, edges } = await read(DOC);
    expect(nodes.map((n) => [n.id, n.type, n.parentId ?? ""])).toEqual([
      ["shop", "group", ""],
      ["Customer", "ucactor", ""],
      ["Clerk", "ucactor", ""],
      ["Browse", "uccase", "shop"],
      ["Buy", "uccase", "shop"],
      ["Pay", "uccase", ""],
      ["note-0", "note", ""],
    ]);
    expect(node(nodes, "Buy").data.shape).toBe("rect");
    expect(node(nodes, "Buy").data.styles).toEqual(["fill:#f96"]);
    expect(node(nodes, "Clerk").data.label).toBe("Shop clerk");
    expect(edges.map((e) => [e.source, e.target, e.data!.uc!.rel, e.data!.label])).toEqual([
      ["note-0", "Buy", "note", ""],
      ["Customer", "Browse", "association", ""],
      ["Customer", "Buy", "association", "pays"],
      ["Buy", "Pay", "include", ""],
      ["Clerk", "Customer", "generalization", ""],
    ]);
  });

  it("writes back the same text when nothing changed", async () => {
    const { nodes, edges } = await read(DOC);
    expect(serializeUsecase(nodes, edges)).toBe(DOC);
  });
});

describe("writing what the canvas changed", () => {
  it("relabels where each label is written, or adds one where there was none", async () => {
    const { nodes, edges } = await read(DOC);
    let next = relabel(nodes, "Browse", "Search (all)");
    next = relabel(next, "Customer", "Buyer");
    next = relabel(next, "Pay", "Pay online");
    next = relabel(next, "shop", "Web shop");
    next = relabel(next, "note-0", "Sign in first");
    const code = serializeUsecase(next, edges);
    expect(code).toContain(`    Browse("Search (all)")\n`);
    expect(code).toContain(`  actor Customer(Buyer), Clerk(Shop clerk)\n`);
    expect(code).toContain(`Buy ..>:include Pay(Pay online)\n`);
    expect(code).toContain(`systemBoundary shop[Web shop]\n`);
    expect(code).toContain(`note for Buy "Sign in first"\n`);
    expect(code).toContain("  %% the shop\n");
    const back = await again(code);
    expect(node(back.nodes, "Browse").data.label).toBe("Search (all)");
    expect(node(back.nodes, "Customer").data.label).toBe("Buyer");
  });

  it("reshapes a use case: brackets for a rectangle, parentheses for an ellipse", async () => {
    const { nodes, edges } = await read(DOC);
    const next = nodes.map((n) =>
      n.id === "Browse" ? ({ ...n, data: { ...n.data, shape: "rect" } } as AnyNode) : n,
    );
    const code = serializeUsecase(next, edges);
    expect(code).toContain("    Browse[Browse the catalogue]\n");
    expect(node((await again(code)).nodes, "Browse").data.shape).toBe("rect");
  });

  it("labels an association, and turns an include into an extend", async () => {
    const { nodes, edges } = await read(DOC);
    const next = edges.map((e) =>
      e.id === "edge-0"
        ? { ...e, data: { ...e.data!, label: "looks" } }
        : e.id === "edge-2"
          ? {
              ...e,
              data: { ...e.data!, label: "", uc: { rel: "extend" as const, arrowType: 0 } },
            }
          : e,
    );
    const code = serializeUsecase(nodes, next);
    expect(code).toContain(`  Customer -- "looks" --> Browse\n`);
    expect(code).toContain(`  Buy ..>:extend Pay(Pay by card)\n`);
    const back = await again(code);
    expect(back.edges.find((e) => e.id === "edge-2")!.data!.uc!.rel).toBe("extend");
  });

  it("deletes a relationship, keeping a use case it alone defined", async () => {
    const { nodes, edges } = await read(DOC);
    const code = serializeUsecase(
      nodes,
      edges.filter((e) => e.id !== "edge-2"),
    );
    expect(code).not.toContain("..>:include");
    expect(code).toContain("  Pay(Pay by card)\n");
    expect((await again(code)).nodes.map((n) => n.id)).toContain("Pay");
  });

  it("deletes an actor with its relationships, its neighbour on the line kept", async () => {
    const { nodes, edges } = await read(DOC);
    const code = serializeUsecase(
      nodes.filter((n) => n.id !== "Customer"),
      edges.filter((e) => e.source !== "Customer" && e.target !== "Customer"),
    );
    expect(code).toContain("  actor Clerk(Shop clerk)\n");
    expect(code).not.toMatch(/Customer/);
    await again(code);
  });

  it("deletes a boundary with what it holds, and what names that", async () => {
    const { nodes, edges } = await read(DOC);
    const gone = new Set(["shop", "Browse", "Buy", "note-0"]);
    const code = serializeUsecase(
      nodes.filter((n) => !gone.has(n.id)),
      edges.filter((e) => !gone.has(e.source) && !gone.has(e.target)),
    );
    expect(code).not.toMatch(/systemBoundary|Browse|Buy|note for|style/);
    // Pay was defined only on the include from Buy: it stays.
    expect(code).toContain("  Pay(Pay by card)\n");
    await again(code);
  });

  it("adds new actors, use cases (in their boundary) and relationships", async () => {
    const { nodes, edges } = await read(DOC);
    const added: AnyNode[] = [
      {
        id: "actor1",
        type: "ucactor",
        position: { x: 0, y: 0 },
        data: { label: "Courier", actorType: "normal", direction: "TB" },
      },
      {
        id: "case1",
        type: "uccase",
        position: { x: 0, y: 0 },
        parentId: "shop",
        data: { label: "Track order", shape: "ellipse", direction: "TB" },
      },
    ];
    const link: FlowEdge = {
      id: "new",
      source: "actor1",
      target: "case1",
      data: { label: "", uc: { rel: "association", arrowType: 0 } },
    };
    const code = serializeUsecase([...nodes, ...added], [...edges, link]);
    expect(code).toContain("    Buy[Check out]\n    case1(Track order)\n  end\n");
    expect(code).toContain("\n  actor actor1(Courier)\n  actor1 --> case1\n");
    const back = await again(code);
    expect(node(back.nodes, "case1").parentId).toBe("shop");
  });

  it("keeps what is added when the last line goes in the same write", async () => {
    const { nodes, edges } = await read("usecase-beta\n  actor A, B\n  U(Use)\n  B --> U\n");
    const added: AnyNode = {
      id: "actor1",
      type: "ucactor",
      position: { x: 0, y: 0 },
      data: { label: "New", actorType: "normal", direction: "TB" },
    };
    const code = serializeUsecase(
      [...nodes.filter((n) => n.id !== "B"), added],
      edges.filter((e) => e.source !== "B"),
    );
    expect(code).toBe("usecase-beta\n  actor A\n  U(Use)\n  actor actor1(New)\n");
    await again(code);
  });

  it("adds a boundary drawn on the canvas, with what was added in it", async () => {
    const { nodes, edges } = await read(DOC);
    const added: AnyNode[] = [
      {
        id: "g1",
        type: "group",
        position: { x: 0, y: 0 },
        data: { label: "Back office", subgraphId: "g1" },
      },
      {
        id: "case1",
        type: "uccase",
        position: { x: 0, y: 0 },
        parentId: "g1",
        data: { label: "Refund", shape: "ellipse", direction: "TB" },
      },
    ];
    const code = serializeUsecase([...nodes, ...added], edges);
    expect(code).toContain("\n  systemBoundary g1[Back office]\n    case1(Refund)\n  end\n");
    const back = await again(code);
    expect(node(back.nodes, "case1").parentId).toBe("g1");
  });

  it("turns the diagram, and drops the comments the caller writes afresh", async () => {
    const { nodes, edges } = await read(`${DOC}%% graph:positions {"Buy":{"x":1,"y":2}}\n`);
    const code = serializeUsecase(nodes, edges, "TB");
    expect(code).toContain("  direction TB\n");
    expect(code).not.toContain("graph:positions");
    const none = await read(DOC.replace("  direction LR\n", ""));
    expect(serializeUsecase(none.nodes, none.edges, "LR")).toContain(
      "usecase-beta\n  direction LR\n",
    );
  });
});
