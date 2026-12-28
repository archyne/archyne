import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  add,
  canonicalIds,
  dropped,
  formatDate,
  move,
  parse,
  parseDate,
  serialize,
  withDates,
} from "./gantt";
import type { AnyNode, GnChartData, GnTaskData } from "../types";
import { readMermaid } from "../fromMermaid";

const DOC = `gantt
  title Kitchen
  dateFormat YYYY-MM-DD
  excludes weekends
  %% the work
  section Strip
    Strip out :done, s1, 2026-03-02, 3d
    Skip :s2, after s1, 2d
  section Fit
    Plumbing :crit, p1, 2026-03-10, 2026-03-13
    Handover :milestone, after p1, 0d
`;

async function read(code: string) {
  await mermaid.parse(code);
  const d = await readMermaid(mermaid, code);
  return parse(code, d.db);
}
const task = (nodes: AnyNode[], label: string) =>
  nodes.find((n) => n.type === "gntask" && n.data.label === label)!;
const data = (n: AnyNode) => n.data as GnTaskData;

describe("reading", () => {
  it("draws a row per task from Mermaid's dates, its section's band behind", async () => {
    const { nodes } = await read(DOC);
    const chart = nodes.find((n) => n.type === "gnchart")!.data as GnChartData;
    expect(chart.chart.sections.map((s) => s.label)).toEqual(["Strip", "Fit"]);
    expect(chart.chart.title).toBe("Kitchen");
    const strip = task(nodes, "Strip out");
    const skip = task(nodes, "Skip");
    // One after the other in time, a row apart.
    expect(skip.position.x).toBeGreaterThan(strip.position.x);
    expect(skip.position.y).toBeGreaterThan(strip.position.y);
    expect(data(strip)).toMatchObject({
      done: true,
      tid: "s1",
      start: "2026-03-02",
      end: "3d",
    });
    expect(data(task(nodes, "Plumbing")).crit).toBe(true);
    const handover = task(nodes, "Handover");
    expect(data(handover).milestone).toBe(true);
    expect(handover.width).toBe(handover.height);
    // Weekends shaded.
    expect(chart.chart.excluded.length).toBeGreaterThan(0);
  });

  it("ids are lines", async () => {
    const { nodes } = await read(DOC);
    expect(task(nodes, "Strip out").id).toBe("gn6");
  });
});

describe("writing", () => {
  it("writes the file back as it was", async () => {
    const { nodes } = await read(DOC);
    expect(serialize(nodes)).toBe(DOC);
  });

  it("renames a task in its line, and deletes one", async () => {
    const { nodes } = await read(DOC);
    const renamed = nodes.map((n) =>
      n.id === task(nodes, "Skip").id
        ? ({ ...n, data: { ...n.data, label: "Sand: walls" } } as AnyNode)
        : n,
    );
    expect(serialize(renamed)).toContain("    Sand walls :s2, after s1, 2d\n");
    const gone = task(nodes, "Plumbing").id;
    const out = serialize(nodes.filter((n) => n.id !== gone));
    expect(out).not.toContain("Plumbing");
    await expect(mermaid.parse(out.replace("after p1", "2026-03-20"))).resolves.toBeTruthy();
    expect(canonicalIds(nodes.filter((n) => n.id !== gone)).get("gn10")).toBe("gn9");
  });
});

describe("edits", () => {
  it("adds a task after the one picked, a milestone, a section", async () => {
    const { nodes } = await read(DOC);
    const edit = add(DOC, task(nodes, "Strip out"), "next")!;
    expect(edit.code.split("\n")[7]).toBe("    New task :1d");
    expect(edit.select).toBe("gn7");
    const ms = add(DOC, null, "milestone")!;
    expect(ms.code.trimEnd().split("\n").at(-1)).toBe("    Milestone :milestone, 0d");
    const sec = add(DOC, null, "section")!;
    expect(sec.code).toMatch(/section New section\n {4}New task :1d\n$/);
    for (const e of [edit, ms, sec]) await expect(mermaid.parse(e.code)).resolves.toBeTruthy();
  });

  it("moves a task among its section's", async () => {
    const { nodes } = await read(DOC);
    const edit = move(DOC, task(nodes, "Skip"), -1)!;
    expect(edit.code).toContain("section Strip\n    Skip :s2, after s1, 2d\n    Strip out");
    expect(edit.select).toBe("gn6");
    expect(move(DOC, task(nodes, "Strip out"), -1)).toBeNull();
  });

  it("rewrites a task's fields", () => {
    expect(withDates(DOC, 7, { start: "2026-03-09" }).code).toContain(
      "    Skip :s2, 2026-03-09, 2d\n",
    );
  });

  it("starts a dragged task on the day it was let go at, its dated end with it", async () => {
    const { nodes } = await read(DOC);
    const chart = (nodes.find((n) => n.type === "gnchart")!.data as GnChartData).chart;
    const day = 864e5 / chart.msPerPx;
    const strip = task(nodes, "Strip out");
    const moved = dropped(DOC, strip, { x: strip.position.x + 2 * day + 3, y: 0 }, nodes);
    expect(moved && "code" in moved && moved.code).toContain(
      "    Strip out :done, s1, 2026-03-04, 3d\n",
    );
    const plumbing = task(nodes, "Plumbing");
    const back = dropped(DOC, plumbing, { x: plumbing.position.x - day, y: 0 }, nodes);
    expect(back && "code" in back && back.code).toContain(
      "    Plumbing :crit, p1, 2026-03-09, 2026-03-12\n",
    );
    const skip = task(nodes, "Skip");
    expect(dropped(DOC, skip, { x: skip.position.x + day, y: 0 }, nodes)).toEqual({
      refused: "gantt.dropAfter",
    });
    expect(dropped(DOC, strip, { x: strip.position.x + 2, y: 0 }, nodes)).toBeNull();
  });

  it("writes and reads the dates of a dayjs format", () => {
    const d = new Date(2026, 2, 4, 9, 5);
    expect(formatDate("YYYY-MM-DD", d)).toBe("2026-03-04");
    expect(formatDate("DD/MM/YY HH:mm", d)).toBe("04/03/26 09:05");
    expect(formatDate("MMM D", d)).toBeNull();
    expect(parseDate("DD/MM/YYYY", "04/03/2026")).toEqual(new Date(2026, 2, 4));
  });
});
