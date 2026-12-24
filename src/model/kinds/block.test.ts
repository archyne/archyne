import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  BL,
  addBlockNear,
  addGroupNear,
  addSpaceNear,
  canonicalIds,
  columnsOf,
  layoutBlock,
  moveItem,
  parseBlock,
  renameId,
  rootColumns,
  serializeBlock,
  setItem,
  setRootColumns,
} from "./block";
import type { AnyNode, FlowEdge } from "../types";

const DOC = `block-beta
  columns 3
  web["Web app"] api["API"]:2
  %% the data tier
  block:data["Data"]:3
    columns 2
    db[("Postgres")] cache["Redis"]
  end
  space go<["Ship"]>(right) worker{{"Worker"}}
  web --> api
  api -- "reads" --> db
  worker -.-> cache
  style api fill:#f96
`;

const read = (code: string) => parseBlock(code);
const node = (nodes: AnyNode[], id: string) => nodes.find((n) => n.id === id)!;
/** Mermaid takes it. */
const parses = (code: string) => expect(mermaid.parse(code)).resolves.toBeTruthy();

describe("reading", () => {
  it("reads blocks as shapes, groups as frames, links as connections", async () => {
    await parses(DOC);
    const { nodes, edges, classDefs } = read(DOC);
    expect(nodes.map((n) => [n.id, n.type, n.parentId ?? ""])).toEqual([
      ["web", "shape", ""],
      ["api", "shape", ""],
      ["data", "group", ""],
      ["db", "shape", "data"],
      ["cache", "shape", "data"],
      ["raw8_1", "shape", ""],
      ["worker", "shape", ""],
    ]);
    expect(node(nodes, "db").data.shape).toBe("cylinder");
    expect(node(nodes, "worker").data.shape).toBe("hexagon");
    expect(node(nodes, "raw8_1").data.label).toBe("Ship");
    expect(node(nodes, "api").data.styles).toEqual(["fill:#f96"]);
    expect(
      edges.map((e) => [e.source, e.target, e.data!.label, e.data!.stroke, e.data!.arrow]),
    ).toEqual([
      ["web", "api", "", "normal", "arrow_point"],
      ["api", "db", "reads", "normal", "arrow_point"],
      ["worker", "cache", "", "dotted", "arrow_point"],
    ]);
    expect(classDefs).toEqual({});
  });

  it("lays out the grid: columns, spans, wrapping, groups as wide as their span", () => {
    const { nodes } = read(DOC);
    const box = (id: string) => {
      const n = node(nodes, id);
      return { x: n.position.x, y: n.position.y, w: Number(n.width), h: Number(n.height) };
    };
    const web = box("web");
    const api = box("api");
    expect(web.x).toBe(0);
    expect(api.x).toBe(web.w + BL.gap);
    expect(api.w).toBe(web.w * 2 + BL.gap);
    const data = box("data");
    expect(data.y).toBe(BL.blockH + BL.gap);
    expect(data.w).toBe(web.w * 3 + BL.gap * 2);
    // Inside the group, relative to it: two columns of its own.
    expect(box("db")).toMatchObject({ x: BL.pad, y: BL.pad + BL.header });
    expect(box("cache").x).toBeGreaterThan(box("db").x);
    // The space keeps its cell: the arrow is in the second column.
    expect(box("raw8_1").x).toBe(web.w + BL.gap);
    expect(box("worker").y).toBe(data.y + data.h + BL.gap);
    expect(layoutBlock(nodes)["api"]).toEqual(api);
  });
});

describe("writing back", () => {
  it("writes the same text when nothing changed", () => {
    const { nodes, edges } = read(DOC);
    expect(serializeBlock(nodes, edges)).toBe(DOC);
  });

  it("writes a label changed on the canvas into its line alone", async () => {
    const { nodes, edges } = read(DOC);
    const renamed = nodes.map((n) =>
      n.id === "cache" ? ({ ...n, data: { ...n.data, label: "Redis cluster" } } as AnyNode) : n,
    );
    const code = serializeBlock(renamed, edges);
    expect(code).toBe(DOC.replace('cache["Redis"]', 'cache["Redis cluster"]'));
    await parses(code);
  });

  it("deletes a block with its links, a group with what it holds, a link alone", async () => {
    const { nodes, edges } = read(DOC);
    const noApi = serializeBlock(
      nodes.filter((n) => n.id !== "api"),
      edges.filter((e) => e.source !== "api" && e.target !== "api"),
    );
    expect(noApi).not.toMatch(/api/);
    expect(noApi).toContain(`  web["Web app"]\n`);
    await parses(noApi);
    const noData = serializeBlock(
      nodes.filter((n) => !["data", "db", "cache"].includes(n.id)),
      edges.filter((e) => !["db", "cache"].includes(e.target)),
    );
    expect(noData).not.toMatch(/Postgres|Redis|block:data|end/);
    await parses(noData);
    const noLink = serializeBlock(nodes, edges.slice(1));
    expect(noLink).not.toContain("web --> api");
    await parses(noLink);
  });

  it("writes a link drawn on the canvas, labelled, after the others", async () => {
    const { nodes, edges } = read(DOC);
    const drawn: FlowEdge = {
      id: "new",
      source: "web",
      target: "worker",
      data: { label: "jobs", stroke: "normal", arrow: "arrow_point" },
    };
    const code = serializeBlock(nodes, [...edges, drawn]);
    expect(code).toContain(`  worker -.-> cache\n  web -- "jobs" --> worker\n  style api`);
    await parses(code);
    expect(canonicalIds(nodes, [...edges, drawn]).get("new")).toBe("e12");
  });
});

describe("edits of the lines", () => {
  it("adds a block just after the one picked, or inside a group picked", async () => {
    const beside = addBlockNear(DOC, "db", "Queue");
    expect(beside.select).toBe("queue");
    expect(beside.code).toContain(`db[("Postgres")] queue["Queue"] cache["Redis"]\n`);
    await parses(beside.code);
    const inside = addBlockNear(DOC, "data", "Queue");
    expect(read(inside.code).nodes.find((n) => n.id === "queue")!.parentId).toBe("data");
    const top = addBlockNear(DOC, null, "Queue");
    expect(read(top.code).nodes.find((n) => n.id === "queue")!.parentId).toBeUndefined();
    await parses(top.code);
  });

  it("adds a space, and a group holding a block", async () => {
    await parses(addSpaceNear(DOC, "web").code);
    const group = addGroupNear(DOC, null, "Edge", "CDN");
    expect(group.select).toBe("edge");
    expect(read(group.code).nodes.find((n) => n.id === "cdn")!.parentId).toBe("edge");
    await parses(group.code);
  });

  it("renames an id in its links and styles", async () => {
    const edit = renameId(DOC, "api", "gateway");
    expect(edit.select).toBe("gateway");
    expect(edit.code).toContain('web --> gateway\n  gateway -- "reads" --> db\n');
    expect(edit.code).toContain("style gateway fill:#f96\n");
    await parses(edit.code);
  });

  it("sets a block's shape and width, a group's columns", async () => {
    const shaped = setItem(DOC, "web", { shape: "stadium", width: 1 });
    expect(shaped.code).toContain(`web(["Web app"])`);
    await parses(shaped.code);
    const cols = setItem(DOC, "data", { columns: "1" });
    expect(columnsOf(cols.code, "data")).toBe(1);
    expect(columnsOf(DOC, null)).toBe(3);
    await parses(cols.code);
    expect(rootColumns(setRootColumns(DOC, "4").code)).toBe("4");
  });

  it("swaps a block with its neighbour, and not past the end of its grid", async () => {
    const moved = moveItem(DOC, "db", 1)!;
    expect(moved.code).toContain(`cache["Redis"] db[("Postgres")]`);
    await parses(moved.code);
    expect(moveItem(DOC, "cache", 1)).toBeNull();
  });
});

describe("front matter above the header", () => {
  const WITH = `---\ntitle: Services\nconfig:\n  theme: forest\n---\n${DOC}`;

  it("is not read as blocks, and comes back as it was", async () => {
    const { nodes, edges } = parseBlock(WITH);
    const labels = nodes.map((n) => String(n.data.label));
    for (const l of ["---", "title: Services", "theme: forest"])
      expect(labels).not.toContain(l);
    expect(serializeBlock(nodes, edges)).toBe(WITH);
    await expect(mermaid.parse(serializeBlock(nodes, edges))).resolves.toBeTruthy();
  });
});
