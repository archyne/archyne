import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useGraphStore } from "../store";
import { useToasts } from "../toast";
import { Inspector } from "./Inspector";

const CODE = `erDiagram
  %% the shop
  ENTITY1["A"] {
    string id PK
  }
  ENTITY2 {
    string id PK
  }
  ENTITY1 ||--o{ ENTITY2 : ""
`;
const code = () => useGraphStore.getState().code;
const picked = () =>
  useGraphStore
    .getState()
    .nodes.filter((n) => n.selected)
    .map((n) => n.id);

beforeEach(async () => {
  await useGraphStore.getState().applyCode(CODE, { picked: new Set(["ENTITY1"]) });
  useToasts.setState({ toasts: [] });
});
afterEach(cleanup);

it("renames the entity through the file, in one step to undo", async () => {
  render(<Inspector />);
  const user = userEvent.setup();
  const name = screen.getByLabelText("Name");
  expect(name).toHaveProperty("value", "ENTITY1");
  await user.clear(name);
  await user.type(name, "ORDER{Enter}");
  await vi.waitFor(() => expect(picked()).toEqual(["ORDER"]));
  expect(code()).toBe(CODE.replaceAll("ENTITY1", "ORDER"));
  expect(screen.getByLabelText("Name")).toHaveProperty("value", "ORDER");
  await useGraphStore.getState().undo();
  expect(code()).toBe(CODE);
});

it("says under the field why a name cannot be given, and leaves it to be put right", async () => {
  render(<Inspector />);
  const user = userEvent.setup();
  const name = screen.getByLabelText("Name");
  await user.clear(name);
  await user.type(name, "ENTITY2{Enter}");
  expect((await screen.findByRole("alert")).textContent).toContain("“ENTITY2” is already used");
  expect(name).toHaveProperty("value", "ENTITY2");
  expect(name.getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(name);
  expect(useToasts.getState().toasts).toHaveLength(0);
  await user.type(name, "b");
  expect(screen.queryByRole("alert")).toBeNull();
  await user.keyboard("{Escape}");
  expect(name).toHaveProperty("value", "ENTITY1");
  await user.clear(name);
  await user.tab();
  expect(name).toHaveProperty("value", "ENTITY1");
  expect(code()).toBe(CODE);
});

it("says it in a message when the field is gone by then", async () => {
  render(<Inspector />);
  const user = userEvent.setup();
  const name = screen.getByLabelText("Name");
  await user.clear(name);
  await user.type(name, "ENTITY2");
  // A click on the empty canvas: both at once.
  fireEvent.blur(name);
  act(() =>
    useGraphStore.setState((s) => ({ nodes: s.nodes.map((n) => ({ ...n, selected: false })) })),
  );
  await vi.waitFor(() => expect(useToasts.getState().toasts).toHaveLength(1));
  expect(code()).toBe(CODE);
});

it("shows an alias only where there is one, and takes one spelled like the name", async () => {
  render(<Inspector />);
  const user = userEvent.setup();
  const alias = screen.getByLabelText("Alias");
  expect(alias).toHaveProperty("value", "A");
  await user.clear(alias);
  expect(code()).not.toContain("[");
  await user.type(alias, "ENTITY1");
  expect(alias).toHaveProperty("value", "ENTITY1");
  await user.type(alias, " old");
  expect(code()).toContain('ENTITY1["ENTITY1 old"]');
});

it("calls the two sides of a relationship by both names", () => {
  useGraphStore.setState((s) => ({
    nodes: s.nodes.map((n) => ({ ...n, selected: false })),
    edges: s.edges.map((e) => ({ ...e, selected: true })),
  }));
  render(<Inspector />);
  expect(screen.getByLabelText("ENTITY1 (A) side")).toBeTruthy();
  expect(screen.getByLabelText("ENTITY2 side")).toBeTruthy();
});

it.each([
  ["class", "classDiagram\n  A <|-- B\n", "classDiagram\n  Z <|-- B\n"],
  ["sequence", "sequenceDiagram\n  A->>B: hi\n", "sequenceDiagram\n  Z->>B: hi\n"],
  ["usecase", "usecase-beta\n  actor A, B\n", "usecase-beta\n  actor Z, B\n"],
])("renames in a %s diagram too", async (_, was, now) => {
  await useGraphStore.getState().applyCode(was, { picked: new Set(["A"]) });
  render(<Inspector />);
  const user = userEvent.setup();
  const name = await screen.findByLabelText("Name");
  expect(screen.getByLabelText("Alias")).toHaveProperty("value", "");
  await user.clear(name);
  await user.type(name, "Z{Enter}");
  await vi.waitFor(() => expect(picked()).toEqual(["Z"]));
  expect(code()).toBe(now);
});

/** What goes by its name alone, and another's: said, and the file left alone. */
it.each([
  ["pie", 'pie\n  "A" : 10\n  "B" : 20\n', "Slice"],
  ["sankey", "sankey-beta\n\nA,C,10\nB,C,5\n", "Name"],
  ["wardley", "wardley-beta\ncomponent A [0.7, 0.6]\ncomponent B [0.6, 0.4]\n", "Name"],
  ["commit", 'gitGraph\n  commit id: "A"\n  commit id: "B"\n', "Id"],
  ["branch", "gitGraph\n  commit\n  branch A\n  commit\n  branch B\n  commit\n", "Name"],
  [
    "requirement",
    "requirementDiagram\n  requirement A {\n    id: 1\n  }\n  requirement B {\n    id: 2\n  }\n",
    "Name",
  ],
  ["block", 'block-beta\n  A["x"] B["y"]\n', "Id"],
  [
    "gantt",
    "gantt\n  dateFormat YYYY-MM-DD\n  x :A, 2026-01-01, 3d\n  y :B, 2026-01-02, 3d\n",
    "Id",
  ],
])("does not give a %s a name that is another's", async (_, was, label) => {
  await useGraphStore.getState().applyCode(was);
  const node = useGraphStore
    .getState()
    .nodes.find((n) => n.data.label === "A" || n.id === "A" || n.data.tid === "A")!;
  useGraphStore.getState().onNodesChange([{ type: "select", id: node.id, selected: true }]);
  const file = code();
  render(<Inspector />);
  const user = userEvent.setup();
  const name = await screen.findByLabelText(new RegExp(`^${label}$`, "i"));
  expect(name).toHaveProperty("value", "A");
  await user.clear(name);
  await user.type(name, "B{Enter}");
  expect((await screen.findByRole("alert")).textContent).toContain("“B” is already used");
  expect(name).toHaveProperty("value", "B");
  expect(code()).toBe(file);
  await user.clear(name);
  await user.type(name, "Z{Enter}");
  await vi.waitFor(() => expect(code()).not.toBe(file));
  expect(code()).toContain("Z");
});

/** The same in the lists there are with nothing picked. */
it.each([
  ["pie", 'pie\n  "A" : 10\n  "B" : 20\n', /^Slice$/],
  ["sankey", "sankey-beta\n\nA,C,10\nB,C,5\n", /name.*A|A.*name/i],
])("nor in the list of a %s", async (_, was, label) => {
  await useGraphStore.getState().applyCode(was);
  const file = code();
  render(<Inspector />);
  const user = userEvent.setup();
  const name = (await screen.findAllByLabelText(label))[0];
  expect(name).toHaveProperty("value", "A");
  await user.clear(name);
  await user.type(name, "B{Enter}");
  expect((await screen.findByRole("alert")).textContent).toContain("“B” is already used");
  expect(code()).toBe(file);
});
