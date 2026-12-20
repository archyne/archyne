import { beforeEach, describe, expect, it } from "vitest";
import { parseDiagram, serializeDiagram } from "../diagram";
import { layoutTimeline } from "./timeline";
import { useGraphStore } from "../../store";
import type { TimelinePeriodNode } from "../types";

const DOC = `timeline
  title Product roadmap
  2023 : Idea
  section Discovery
    Q1 : Interviews : Note#58; survey at 10:30
  section Delivery
    Q2 : Beta
    Q3
`;

const periods = (nodes: unknown[]) =>
  (nodes as TimelinePeriodNode[]).filter((n) => n.type === "tlperiod");

describe("reading a timeline", () => {
  it("has its title, sections and periods, in written order", async () => {
    const p = await parseDiagram(DOC);
    expect(p.kind).toBe("timeline");
    expect(p.title).toBe("Product roadmap");
    expect(p.nodes.map((n) => n.id)).toEqual(["title", "s0", "s1", "p0", "p1", "p2", "p3"]);
    const ps = periods(p.nodes);
    expect(ps.map((x) => x.data.label)).toEqual(["2023", "Q1", "Q2", "Q3"]);
    expect(ps.map((x) => x.data.section)).toEqual([null, "s0", "s1", "s1"]);
    expect(ps[3].data.events).toEqual([]);
  });

  it("reads an escaped colon back as the colon that was typed", async () => {
    const ps = periods((await parseDiagram(DOC)).nodes);
    expect(ps[1].data.events).toEqual(["Interviews", "Note: survey at 10:30"]);
  });
});

describe("writing it back", () => {
  it("reads back as the same timeline", async () => {
    const first = await parseDiagram(DOC);
    const code = serializeDiagram({
      kind: "timeline",
      direction: first.direction,
      nodes: first.nodes,
      edges: [],
      title: first.title,
    });
    const again = await parseDiagram(code);
    const shape = (p: typeof first) =>
      periods(p.nodes).map((n) => [
        n.id,
        n.data.label,
        n.data.events.join("|"),
        n.data.section,
      ]);
    expect(shape(again)).toEqual(shape(first));
    expect(again.title).toBe(first.title);
  });

  it("escapes only the colon that would split an event", async () => {
    const first = await parseDiagram(DOC);
    const code = serializeDiagram({
      kind: "timeline",
      direction: "LR",
      nodes: first.nodes,
      edges: [],
    });
    expect(code).toContain("Note#58; survey at 10:30");
  });

  it("keeps a top-to-bottom timeline top to bottom", async () => {
    const first = await parseDiagram("timeline TD\n  2020 : A\n");
    expect(first.direction).toBe("TD");
    const code = serializeDiagram({
      kind: "timeline",
      direction: first.direction,
      nodes: first.nodes,
      edges: [],
    });
    expect(code.startsWith("timeline TD\n")).toBe(true);
  });
});

describe("the layout", () => {
  it("left to right: periods in order, each section's band over its own periods", async () => {
    const p = await parseDiagram(DOC);
    const at = layoutTimeline(p.nodes, "LR");
    expect(at.p0.x).toBeLessThan(at.p1.x);
    expect(at.p1.x).toBeLessThan(at.p2.x);
    expect(at.s0.x).toBe(at.p1.x);
    expect(at.s1.x).toBe(at.p2.x);
    expect(at.s1.x + at.s1.w).toBe(at.p3.x + at.p3.w);
    expect(at.title.y).toBeLessThan(at.s0.y);
    expect(at.s0.y + at.s0.h).toBeLessThan(at.p1.y);
  });

  it("top to bottom: one under the other, on one straight axis", async () => {
    const p = await parseDiagram(DOC.replace("timeline", "timeline TD"));
    const at = layoutTimeline(p.nodes, "TD");
    expect(new Set([at.p0.x, at.p1.x, at.p2.x, at.p3.x]).size).toBe(1);
    expect(at.p0.y).toBeLessThan(at.p1.y);
    expect(at.s0.y).toBeLessThan(at.p1.y);
  });
});

describe("editing on the canvas", () => {
  const settle = () => new Promise((r) => setTimeout(r, 400));
  beforeEach(async () => {
    await useGraphStore.getState().applyCode(DOC, { record: false });
  });

  it("adds a period straight after the selected one, in its section, selected", async () => {
    const s = useGraphStore.getState();
    s.onNodesChange([{ type: "select", id: "p1", selected: true }]);
    s.addTimelinePeriod();
    await settle();
    expect(useGraphStore.getState().code).toMatch(
      /Q1 : [^\n]*\n {4}New period\n {2}section Delivery/,
    );
    expect(
      useGraphStore
        .getState()
        .nodes.filter((n) => n.selected)
        .map((n) => n.id),
    ).toEqual(["p2"]);
  });

  it("starts a new section at the end, with a period in it", async () => {
    useGraphStore.getState().addTimelinePeriod({ section: "new" });
    await settle();
    expect(useGraphStore.getState().code).toMatch(/section New section\n {4}New period\n$/);
  });

  it("adds an event to a period", async () => {
    useGraphStore.getState().addTimelineEvent("p2");
    await settle();
    expect(useGraphStore.getState().code).toContain("Q2 : Beta : New event");
  });

  it("deleting a section keeps its periods, under the section before it", async () => {
    useGraphStore.getState().onNodesChange([{ type: "remove", id: "s1" }]);
    await settle();
    const code = useGraphStore.getState().code;
    expect(code).not.toContain("Delivery");
    expect(code).toMatch(/section Discovery\n(?: {4}.*\n)* {4}Q2 : Beta\n {4}Q3/);
  });

  it("moves a period later within its section", async () => {
    useGraphStore.getState().moveTimelinePeriod("p2", 1);
    await settle();
    expect(useGraphStore.getState().code).toMatch(/Q3\n {4}Q2 : Beta/);
  });
});
