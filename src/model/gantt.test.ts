import { describe, expect, it } from "vitest";
import {
  addSection,
  addTask,
  moveTask,
  readGantt,
  renameSection,
  setting,
  tasksBySection,
  type GanttTask,
  withId,
  withSetting,
  withTask,
  writeGantt,
} from "./gantt";
import { parseDiagram } from "./diagram";

const PLAN = `gantt
    title Launch plan
    dateFormat YYYY-MM-DD
    excludes weekends
    %% a comment
    section Design
    Research           :done, r1, 2026-01-05, 5d
    Mockups            :active, after r1, 3d
    section Build
    Backend            :crit, b1, after r1, 2w
    Release            :milestone, until b1
    click b1 href "https://example.com"
`;

const tasks = (code: string) =>
  readGantt(code).filter((l): l is GanttTask => l.kind === "task");

describe("reading a gantt chart", () => {
  it("reads each task's fields by count, as Mermaid does", () => {
    const t = tasks(PLAN);
    expect(t.map((x) => [x.name, x.tags.join(" "), x.id, x.start, x.end])).toEqual([
      ["Research", "done", "r1", "2026-01-05", "5d"],
      ["Mockups", "active", "", "after r1", "3d"],
      ["Backend", "crit", "b1", "after r1", "2w"],
      ["Release", "milestone", "", "", "until b1"],
    ]);
  });

  it("keeps settings, comments and click lines out of the tasks", () => {
    expect(tasks(PLAN)).toHaveLength(4);
    expect(setting(readGantt(PLAN), "title")).toBe("Launch plan");
  });

  it("writes back byte for byte when nothing changed", () => {
    expect(writeGantt(readGantt(PLAN))).toBe(PLAN);
  });
});

describe("editing it", () => {
  it("rewrites only the task that changed", () => {
    const lines = readGantt(PLAN);
    const i = lines.findIndex((l) => l.kind === "task" && l.name === "Mockups");
    const out = writeGantt(withTask(lines, i, { end: "4d", tags: ["done"] }));
    expect(out).toContain("    Mockups :done, after r1, 4d\n");
    expect(out).toContain("    Research           :done, r1, 2026-01-05, 5d\n");
  });

  it("leaves fields out from the front, the way Mermaid counts them", () => {
    const lines = readGantt(PLAN);
    const i = lines.findIndex((l) => l.kind === "task" && l.name === "Backend");
    expect(writeGantt(withTask(lines, i, { id: "", start: "" }))).toContain(
      "Backend :crit, 2w",
    );
  });

  it("keeps a colon or comma in a name from being read as the meta", () => {
    const lines = readGantt(PLAN);
    const i = lines.findIndex((l) => l.kind === "task" && l.name === "Research");
    expect(writeGantt(withTask(lines, i, { name: "Phase 1: research, interviews" }))).toContain(
      "Phase 1 research interviews :done",
    );
  });

  it("adds a task after another, a section with a task, and moves a task in its section", () => {
    let lines = readGantt(PLAN);
    const research = lines.findIndex((l) => l.kind === "task" && l.name === "Research");
    lines = addTask(lines, research);
    expect(writeGantt(lines)).toMatch(/Research[^\n]*\n {4}New task :1d\n {4}Mockups/);
    lines = moveTask(lines, research, 1);
    expect(writeGantt(lines)).toMatch(/New task :1d\n {4}Research/);
    lines = addSection(lines);
    expect(writeGantt(lines)).toMatch(/section New section\n {6}New task :1d\n$/);
    expect(tasksBySection(lines)).toHaveLength(3);
  });

  it("renames a section, and sets, changes or removes a setting", () => {
    let lines = readGantt(PLAN);
    const design = lines.findIndex((l) => l.kind === "section");
    lines = renameSection(lines, design, "Discovery");
    lines = withSetting(lines, "title", "Q1 plan");
    lines = withSetting(lines, "excludes", "");
    lines = withSetting(lines, "axisFormat", "%d %b");
    const out = writeGantt(lines);
    expect(out).toContain("section Discovery");
    expect(out).toContain("title Q1 plan");
    expect(out).not.toContain("excludes");
    expect(out).toMatch(/^gantt\n {2}axisFormat %d %b\n/);
  });

  it("produces what Mermaid accepts", async () => {
    let lines = readGantt(PLAN);
    lines = addSection(lines);
    lines = withTask(lines, lines.length - 1, {
      name: "Ship",
      id: "s1",
      start: "after b1",
      end: "1d",
    });
    await expect(parseDiagram(writeGantt(lines))).resolves.toMatchObject({ kind: "gantt" });
  });
});

describe("a task's id", () => {
  const PLAN = (id: string) => `gantt
  dateFormat YYYY-MM-DD
  One :${id}, 2026-01-01, 3d
  Two :crit, b, after ${id}, 3d
  Three :c, after b ${id}, until ${id}
  Four :2d
  click ${id},b href "https://example.com/a"
`;
  const given = (line: number, to: string, starts = "") => {
    const lines = withId(readGantt(PLAN("a")), line, to, starts);
    return typeof lines === "string" ? lines : writeGantt(lines);
  };

  it("is changed for every task that waits for it, and every click", () => {
    expect(given(2, "first")).toBe(PLAN("first"));
  });

  it("is not another's, nor a word a task line reads as something else", () => {
    expect(given(2, "b")).toBe("taken");
    for (const to of ["done", "vert", "a b", "a,b", "a:b"])
      expect(given(2, to)).toBe("refused");
  });

  it("is given to a task without one along with the day it starts on", () => {
    expect(given(5, "d", "2026-01-07")).toContain("  Four :d, 2026-01-07, 2d\n");
    expect(given(5, "d")).toBe("refused");
  });
});
