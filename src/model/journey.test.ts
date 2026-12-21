import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  actors,
  addSection,
  addTask,
  journeyOf,
  moveTask,
  readJourney,
  removeSection,
  renameActor,
  renameSection,
  tasksBySection,
  title,
  withTask,
  withTitle,
  writeJourney,
} from "./journey";

const JOURNEY = `journey
  title My working day
  section Go to work
    Make tea: 5: Me
    Go upstairs: 3: Me
    %% the hard part
    Do work: 1: Me, Cat
  section Go home
    Go downstairs: 5:Me
    Sit down: 4
`;

const parses = (code: string) => expect(mermaid.parse(code)).resolves.toBeTruthy();
const tasks = (code: string) =>
  readJourney(code).flatMap((l) => (l.kind === "task" ? [[l.name, l.score, l.actors]] : []));

describe("reading and writing", () => {
  it("reads sections and tasks, actors or none", () => {
    expect(tasks(JOURNEY)).toEqual([
      ["Make tea", "5", ["Me"]],
      ["Go upstairs", "3", ["Me"]],
      ["Do work", "1", ["Me", "Cat"]],
      ["Go downstairs", "5", ["Me"]],
      ["Sit down", "4", []],
    ]);
    expect(tasksBySection(readJourney(JOURNEY)).map((g) => g.tasks.length)).toEqual([3, 2]);
    expect(title(readJourney(JOURNEY))).toBe("My working day");
  });

  it("writes back the same text when nothing changed", () => {
    expect(writeJourney(readJourney(JOURNEY))).toBe(JOURNEY);
  });

  it("rewrites only the task that changed", async () => {
    const lines = readJourney(JOURNEY);
    const at = lines.findIndex((l) => l.kind === "task" && l.name === "Go upstairs");
    const out = writeJourney(withTask(lines, at, { score: "2", actors: ["Me", "Dog"] }));
    expect(out).toBe(JOURNEY.replace("Go upstairs: 3: Me", "Go upstairs: 2: Me, Dog"));
    await parses(out);
  });

  it("writes colons and actors' commas so Mermaid reads them as typed", async () => {
    let lines = readJourney(JOURNEY);
    const at = lines.findIndex((l) => l.kind === "task" && l.name === "Make tea");
    lines = withTask(lines, at, { name: "Tea: green", actors: ["Me, myself"] });
    lines = renameSection(lines, 2, "Work: morning");
    const out = writeJourney(lines);
    expect(out).toContain("    Tea∶ green: 5: Me myself\n");
    expect(out).toContain("  section Work∶ morning\n");
    await parses(out);
  });
});

describe("the list", () => {
  it("adds a task after another, with its actors", () => {
    const lines = readJourney(JOURNEY);
    const at = lines.findIndex((l) => l.kind === "task" && l.name === "Do work");
    expect(writeJourney(addTask(lines, at, "Lunch"))).toContain(
      "Do work: 1: Me, Cat\n    Lunch: 3: Me, Cat\n",
    );
  });

  it("adds a section at the end with a task, moves and removes", async () => {
    let lines = addSection(readJourney(JOURNEY), "Evening", "Dinner");
    expect(writeJourney(lines).endsWith("  section Evening\n    Dinner: 3\n")).toBe(true);
    const sit = lines.findIndex((l) => l.kind === "task" && l.name === "Sit down");
    lines = moveTask(lines, sit, -1);
    expect(
      tasks(writeJourney(lines))
        .map((t) => t[0])
        .slice(3, 5),
    ).toEqual(["Sit down", "Go downstairs"]);
    lines = removeSection(lines, 2);
    expect(tasks(writeJourney(lines)).map((t) => t[0])).toEqual([
      "Sit down",
      "Go downstairs",
      "Dinner",
    ]);
    expect(writeJourney(lines)).toContain("%% the hard part");
    await parses(writeJourney(lines));
  });

  it("sets and removes the title", () => {
    expect(writeJourney(withTitle(readJourney(JOURNEY), "A day"))).toContain("  title A day\n");
    expect(writeJourney(withTitle(readJourney(JOURNEY), ""))).not.toContain("title");
  });
});

describe("actors", () => {
  it("lists them once, in the order first named", () => {
    expect(actors(readJourney(JOURNEY))).toEqual(["Me", "Cat"]);
  });

  it("renames one in every task, merging with an actor already there", async () => {
    const out = writeJourney(renameActor(readJourney(JOURNEY), "Me", "Ana"));
    expect(out).toContain("Make tea: 5: Ana\n");
    expect(out).toContain("Do work: 1: Ana, Cat\n");
    expect(out).toContain("Go downstairs: 5: Ana\n");
    const merged = writeJourney(renameActor(readJourney(JOURNEY), "Cat", "Me"));
    expect(merged).toContain("Do work: 1: Me\n");
    await parses(out);
  });

  it("tells how the journey went for each", () => {
    expect(journeyOf(readJourney(JOURNEY), "Me")).toEqual({
      tasks: [
        { name: "Make tea", score: 5 },
        { name: "Go upstairs", score: 3 },
        { name: "Do work", score: 1 },
        { name: "Go downstairs", score: 5 },
      ],
      average: 3.5,
    });
    expect(journeyOf(readJourney(JOURNEY), "Cat").average).toBe(1);
  });
});
