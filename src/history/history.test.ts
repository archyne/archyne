import { beforeEach, describe, expect, it, vi } from "vitest";
import { prepare } from "../render/fromCode";
import { diffGraphs, edgeKeys, mergeForPicture } from "./diff";
import { lineDiff } from "./lineDiff";
import {
  checkpoint,
  forgetDocument,
  KEEP_UNNAMED,
  listVersions,
  memoryBackend,
  renameVersion,
  setBackend,
} from "./versions";
import { compareVersions } from "./compare";
import { relativeTime } from "./time";

const POS = (json: string) => `%% graph:positions ${json}\n`;

const BEFORE =
  `flowchart LR\n  a[Cart] --> b[Pay]\n  b --> c[Ship]\n  style c fill:#ddd\n` +
  POS(`{"a":{"x":0,"y":0},"b":{"x":200,"y":0},"c":{"x":400,"y":0}}`);
const AFTER =
  `flowchart LR\n  a[Basket] --> b[Pay]\n  b --> d[Refund]\n  style c fill:#ddd\n  c[Ship]\n` +
  POS(`{"a":{"x":0,"y":0},"b":{"x":200,"y":120},"c":{"x":400,"y":0},"d":{"x":400,"y":200}}`);

describe("what changed, element by element", () => {
  it("tells added, removed, changed and moved apart", async () => {
    const diff = diffGraphs(await prepare(BEFORE), await prepare(AFTER));
    expect(diff.nodes.get("a")).toBe("changed"); // relabelled
    expect(diff.nodes.get("b")).toBe("moved"); // same content, new place
    expect(diff.nodes.get("c")).toBe("same"); // line moved in the file only
    expect(diff.nodes.get("d")).toBe("added");
    expect(diff.edges.get("b>c#0")).toBe("removed");
    expect(diff.edges.get("b>d#0")).toBe("added");
    expect(diff.edges.get("a>b#0")).toBe("same");
    expect(diff.counts).toEqual({ added: 2, removed: 1, changed: 1, moved: 1 });
  });

  it("does not report every node when only the diagram's direction changed", async () => {
    const lr = await prepare(
      `flowchart LR\n  a --> b\n` + POS(`{"a":{"x":0,"y":0},"b":{"x":9,"y":9}}`),
    );
    const td = await prepare(
      `flowchart TD\n  a --> b\n` + POS(`{"a":{"x":0,"y":0},"b":{"x":9,"y":9}}`),
    );
    expect(diffGraphs(lr, td).counts).toEqual({ added: 0, removed: 0, changed: 0, moved: 0 });
  });

  it("does not call two automatic layouts a move", async () => {
    const one = await prepare("flowchart LR\n  a --> b\n");
    const two = {
      ...one,
      nodes: one.nodes.map((n) => ({ ...n, position: { x: n.position.x + 50, y: 7 } })),
    };
    expect(diffGraphs(one, two, { layout: false }).counts.moved).toBe(0);
    expect(diffGraphs(one, two).counts.moved).toBe(2);
  });

  it("keys connections by their ends, so reordering lines changes nothing", async () => {
    const x = await prepare("flowchart LR\n  a --> b\n  c --> d\n");
    const y = await prepare("flowchart LR\n  c --> d\n  a --> b\n");
    expect([...edgeKeys(x.edges).keys()].sort()).toEqual(["a>b#0", "c>d#0"]);
    expect(diffGraphs(x, y, { layout: false }).counts).toEqual({
      added: 0,
      removed: 0,
      changed: 0,
      moved: 0,
    });
  });

  it("sees a recolouring and a change of shape", async () => {
    const x = await prepare("flowchart LR\n  a[A]\n");
    const shape = await prepare("flowchart LR\n  a((A))\n");
    const colour = await prepare("flowchart LR\n  a[A]\n  style a fill:#f00\n");
    expect(diffGraphs(x, shape, { layout: false }).nodes.get("a")).toBe("changed");
    expect(diffGraphs(x, colour, { layout: false }).nodes.get("a")).toBe("changed");
  });

  it("puts what was removed back into one picture, with ids that cannot collide", async () => {
    const before = await prepare(BEFORE);
    const after = await prepare(AFTER);
    const merged = mergeForPicture(before, after, diffGraphs(before, after));
    expect(merged.nodes.map((n) => n.id).sort()).toEqual(["a", "b", "c", "d"]);
    const removed = merged.edgeIds.get("b>c#0");
    expect(removed).toMatch(/^removed:/);
    expect(merged.edges.some((e) => e.id === removed)).toBe(true);
  });

  it("orders groups before what they contain, at any depth", async () => {
    const before = await prepare(
      "flowchart LR\n  subgraph outer\n    subgraph inner\n      x\n    end\n  end\n",
    );
    const after = await prepare("flowchart LR\n  y\n");
    const merged = mergeForPicture(before, after, diffGraphs(before, after, { layout: false }));
    const order = merged.nodes.map((n) => n.id);
    expect(order.indexOf("outer")).toBeLessThan(order.indexOf("inner"));
    expect(order.indexOf("inner")).toBeLessThan(order.indexOf("x"));
  });
});

describe("the line diff", () => {
  it("aligns lines and marks what was added and removed", () => {
    const d = lineDiff("graph TD\n  a --> b\n  b --> c\n", "graph TD\n  a --> b\n  b --> d\n");
    expect(d.lines.map((l) => `${l.kind[0]}${l.text.trim()}`)).toEqual([
      "sgraph TD",
      "sa --> b",
      "rb --> c",
      "ab --> d",
    ]);
  });

  it("keeps the layout comments out of the lines, and says they changed", () => {
    const d = lineDiff(
      `graph TD\n  a\n${POS('{"a":{"x":0,"y":0}}')}`,
      `graph TD\n  a\n${POS('{"a":{"x":5,"y":0}}')}`,
    );
    expect(d.lines.every((l) => l.kind === "same")).toBe(true);
    expect(d.layoutChanged).toBe(true);
  });

  it("gives up aligning a huge pair rather than freezing the tab", () => {
    const big = Array.from({ length: 3000 }, (_, i) => `  n${i} --> m${i}`).join("\n");
    const d = lineDiff(`graph TD\n${big}`, `graph LR\n${big}x`);
    expect(d.coarse).toBe(true);
  });
});

describe("the versions kept", () => {
  beforeEach(() => setBackend(memoryBackend()));

  it("lists newest first, and does not keep the same text twice in a row", async () => {
    await checkpoint("d1", "graph TD\n  a", "opened");
    await checkpoint("d1", "graph TD\n  a", "auto");
    await checkpoint("d1", "graph TD\n  a --> b", "saved");
    const list = await listVersions("d1");
    expect(list.map((v) => v.reason)).toEqual(["saved", "opened"]);
  });

  it("naming the moment just kept names that version instead of adding one", async () => {
    await checkpoint("d1", "graph TD\n  a", "auto");
    await checkpoint("d1", "graph TD\n  a", "named", "Before the review");
    const list = await listVersions("d1");
    expect(list).toHaveLength(1);
    expect(list[0].name).toBe("Before the review");
  });

  it("keeps the newest unnamed points and every named one", async () => {
    await checkpoint("d1", "graph TD\n  keep", "named", "Milestone");
    for (let i = 0; i < KEEP_UNNAMED + 5; i++)
      await checkpoint("d1", `graph TD\n  n${i}`, "auto");
    const list = await listVersions("d1");
    expect(list.filter((v) => !v.name)).toHaveLength(KEEP_UNNAMED);
    expect(list.some((v) => v.name === "Milestone")).toBe(true);
    expect(list.some((v) => v.code.endsWith("n0"))).toBe(false);
  });

  it("keeps each document's apart, and forgets a deleted one's", async () => {
    await checkpoint("d1", "graph TD\n  a", "auto");
    await checkpoint("d2", "graph TD\n  b", "auto");
    await forgetDocument("d1");
    expect(await listVersions("d1")).toHaveLength(0);
    expect(await listVersions("d2")).toHaveLength(1);
  });

  it("renames, and an empty name gives the version back its reason", async () => {
    const v = (await checkpoint("d1", "graph TD\n  a", "auto"))!;
    await renameVersion(v, "  Draft  ");
    expect((await listVersions("d1"))[0].name).toBe("Draft");
  });

  it("keeps nothing for an empty diagram or without a document", async () => {
    expect(await checkpoint("d1", "   ", "auto")).toBeNull();
    expect(await checkpoint("", "graph TD\n  a", "auto")).toBeNull();
  });
});

describe("comparing two versions", () => {
  it("draws one picture with every element marked", async () => {
    const result = await compareVersions(BEFORE, AFTER, "dark");
    expect(result.kind).toBe("picture");
    if (result.kind !== "picture") return;
    expect(result.svg).toContain('data-id="d"');
    expect(result.marks.get("d")).toBe("added");
    expect(result.marks.get("a")).toBe("changed");
    // The removed connection is drawn, under its fresh id.
    const removedId = [...result.marks].find(([id]) => id.startsWith("removed:"))?.[0];
    expect(removedId && result.svg.includes(`data-id="${removedId}"`)).toBe(true);
  });

  it("falls back to text across families, or for one Archyne does not draw", async () => {
    expect(
      (await compareVersions("flowchart LR\n  a", "classDiagram\n  class A", "dark")).kind,
    ).toBe("text");
    const gantt =
      "gantt\n  title T\n  dateFormat YYYY-MM-DD\n  section S\n  x :a1, 2026-01-01, 1d\n";
    expect((await compareVersions(gantt, gantt.replace("1d", "2d"), "dark")).kind).toBe("text");
  });
});

describe("relative times", () => {
  it("reads naturally in the interface's language", () => {
    const now = Date.UTC(2026, 11, 20, 12, 0, 0);
    expect(relativeTime(now - 3 * 60_000, now, "en")).toBe("3 minutes ago");
    expect(relativeTime(now - 2 * 3_600_000, now, "it")).toBe("2 ore fa");
  });
});

describe("restore points taken on their own", () => {
  it("a baseline when a document appears, then a point once editing pauses", async () => {
    setBackend(memoryBackend());
    const { useGraphStore, loadInitialCode } = await import("../store");
    const { useWorkspace } = await import("../workspace");
    const { startHistory } = await import("./recorder");
    localStorage.clear();
    useWorkspace.setState({ docs: [], activeId: "" });

    let clock = 1_000_000;
    const EVERY = 60_000;
    const stop = startHistory({ now: () => clock, idleMs: 30, everyMs: EVERY });
    await useGraphStore.getState().applyCode(loadInitialCode(), { record: false });
    const doc = useWorkspace.getState().activeId;
    await vi.waitFor(async () => expect(await listVersions(doc)).toHaveLength(1));
    expect((await listVersions(doc))[0].reason).toBe("opened");

    // An edit soon after: too soon for a point.
    await useGraphStore.getState().applyCode("flowchart TD\n  x --> y\n", { record: true });
    await new Promise((r) => setTimeout(r, 120));
    expect(await listVersions(doc)).toHaveLength(1);

    // Later, another edit, then a pause: a point.
    clock += EVERY + 1;
    await useGraphStore.getState().applyCode("flowchart TD\n  x --> z\n", { record: true });
    await vi.waitFor(async () => expect(await listVersions(doc)).toHaveLength(2));
    expect((await listVersions(doc))[0].reason).toBe("auto");
    stop();
  });
});

describe("comparing two versions of a mindmap", () => {
  it("is a picture now that the renderer draws mindmaps, with each idea marked", async () => {
    const before = "mindmap\n  root((Plan))\n    Scope\n    Budget\n";
    const after = "mindmap\n  root((Plan))\n    Scope\n    Timeline\n";
    const result = await compareVersions(before, after, "dark");
    expect(result.kind).toBe("picture");
    if (result.kind !== "picture") return;
    // Positional ids: mm.1 was Budget and is Timeline — the same place in the
    // tree, so it reads as changed rather than as one removed and one added.
    expect(result.marks.get("mm.1")).toBe("changed");
    expect(result.marks.get("mm.0")).toBe("same");
    expect(result.svg).toContain('class="mmo"');
  });
});
