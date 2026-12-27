import { beforeEach, describe, expect, it } from "vitest";
import { inOrder } from "./order";
import { readNodeStyles } from "./nodeStyle";
import { renderSvg } from "../render/renderSvg";
import { useGraphStore } from "../store";

const S = () => useGraphStore.getState();
const load = (code: string) => S().applyCode(code);
const select = (...ids: string[]) =>
  useGraphStore.setState({
    nodes: S().nodes.map((n) => ({ ...n, selected: ids.includes(n.id) })),
  });
const at = (id: string) => S().nodes.find((n) => n.id === id)!.position;
const drawn = () =>
  [...renderSvg(S().nodes, S().edges, S().kind).matchAll(/<g data-id="([^"]+)"/g)].map(
    (m) => m[1],
  );

const CODE = `flowchart LR
  subgraph g[Outer]
    subgraph h[Inner]
      a[One]
    end
  end
  subgraph k[Other]
    b[Two]
  end
  c[Three] --> d[Four]
`;

beforeEach(() => load(CODE));

describe("bringing to the front and sending to the back", () => {
  it("draws the node last, or first, on the canvas and in the picture", () => {
    select("a");
    S().stackSelection("front");
    expect(inOrder(S().nodes).at(-1)!.id).toBe("a");
    expect(drawn().at(-1)).toBe("a");
    S().stackSelection("back");
    const leaves = drawn().filter((id) => "abcd".includes(id));
    expect(leaves[0]).toBe("a");
  });

  it("keeps several in the order they have among themselves", () => {
    const before = drawn().filter((id) => id === "a" || id === "b");
    select("a", "b");
    S().stackSelection("front");
    expect(drawn().slice(-2)).toEqual(before);
  });

  it("keeps a container under what it holds and before it", () => {
    select("h");
    S().stackSelection("front");
    select("g");
    S().stackSelection("front");
    const order = drawn();
    expect(order.indexOf("k")).toBeLessThan(order.indexOf("g"));
    expect(order.indexOf("g")).toBeLessThan(order.indexOf("h"));
    expect(order.indexOf("h")).toBeLessThan(order.indexOf("a"));
  });

  it("is kept in the file, whose text stays as it was", async () => {
    select("c");
    S().stackSelection("front");
    const { code } = S();
    expect(code.startsWith(CODE)).toBe(true);
    expect(readNodeStyles(code)).toEqual({ c: { z: 1 } });
    await load(code);
    expect(drawn().at(-1)).toBe("c");
  });

  it("changes nothing where nothing was moved", () => {
    const { nodes } = S();
    expect(inOrder(nodes)).toBe(nodes);
  });
});

describe("a locked node", () => {
  beforeEach(() => {
    select("c");
    S().lockSelection(true);
  });

  it("is written down, and let go", () => {
    expect(readNodeStyles(S().code)).toEqual({ c: { locked: true } });
    S().lockSelection(false);
    expect(S().code).not.toContain("graph:nodes");
  });

  it("is not nudged, resized or deleted, by itself or with others", () => {
    const [c, d] = [at("c"), at("d")];
    select("c", "d");
    S().nudgeSelection(10, 0);
    expect(at("c")).toEqual(c);
    expect(at("d")).toEqual({ x: d.x + 10, y: d.y });
    S().resizeNode("c", 400, 400);
    expect(S().nodes.find((n) => n.id === "c")!.style?.width).not.toBe(400);
    S().deleteSelection();
    expect(S().nodes.map((n) => n.id)).toContain("c");
    expect(S().nodes.map((n) => n.id)).not.toContain("d");
    select("c");
    expect(S().cutSelection()).toBe(false);
  });

  it("is what the others are lined up with", () => {
    const c = at("c");
    select("c", "d");
    S().alignSelection("top");
    expect(at("c")).toEqual(c);
  });

  it("stays where it is when the rest is arranged, which stands round it", async () => {
    useGraphStore.setState({
      nodes: S().nodes.map((n) => (n.id === "c" ? { ...n, position: { x: 1000, y: 500 } } : n)),
    });
    await S().runAutoLayout();
    expect(at("c")).toEqual({ x: 1000, y: 500 });
    // Its neighbour came along: left behind, it would be near the origin.
    expect(Math.hypot(at("d").x - 1000, at("d").y - 500)).toBeLessThan(500);
  });

  it("gives copies that are not locked", () => {
    S().copySelection();
    S().pasteClipboard();
    expect(readNodeStyles(S().code)).toEqual({ c: { locked: true } });
    S().duplicateNode("c");
    expect(readNodeStyles(S().code)).toEqual({ c: { locked: true } });
  });
});

it("ignores what a hand-written line says that is not so", () => {
  expect(
    readNodeStyles(
      '%% graph:nodes {"a":{"z":"9","locked":"yes"},"b":{"z":1.5},"c":{"z":-2,"locked":true}}',
    ),
  ).toEqual({ c: { z: -2, locked: true } });
});
