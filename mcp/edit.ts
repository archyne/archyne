/**
 * Small changes to a diagram, each to the lines it is about.
 *
 * An agent that writes a whole file again to change one label says all of it a
 * second time, and may say some of it differently. These go through the
 * editor's own store instead, so that what is written is what the same edit on
 * the canvas writes: the rest of the file, its comments and its layout stay.
 */
import { z } from "zod";
import { parseDiagram, placedByHand, type ParsedDiagram } from "../src/model/diagram.ts";
import { carryOverEdgeStyles } from "../src/model/edgeStyle.ts";
import { CUSTOM, patchIconLibrary, readIconLibrary } from "../src/model/iconLibrary.ts";
import { carryOverNodeStyles } from "../src/model/nodeStyle.ts";
import { isLocked } from "../src/model/order.ts";
import { carryOverTitleStyle } from "../src/model/titleStyle.ts";
import { carryOverPositions, readPositions, stripPositions } from "../src/model/positions.ts";
import { carryOverWaypoints, waypointKeys } from "../src/model/waypoints.ts";
import { useGraphStore } from "../src/store.ts";

/**
 * A file written again, with what the person arranged in the one it replaces.
 * A rewrite that does not mention a line is not read as removing it; one that
 * brings its own keeps its own.
 */
export function carriedOver(previous: string, code: string, parsed: ParsedDiagram): string {
  const ids = parsed.nodes.map((n) => n.id);
  const keys = [...waypointKeys(parsed.edges).values()];
  let next = carryOverPositions(previous, code, ids);
  next = carryOverWaypoints(previous, next, keys);
  next = carryOverEdgeStyles(previous, next, keys);
  next = carryOverNodeStyles(previous, next, ids);
  next = carryOverTitleStyle(previous, next);
  if (readIconLibrary(next)) return next;
  const icons = Object.entries(readIconLibrary(previous) ?? {});
  const used = icons.filter(([name]) => code.includes(`${CUSTOM}:${name}`));
  return used.length > 0 ? patchIconLibrary(next, Object.fromEntries(used)) : next;
}

export const operation = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("set_label"),
    id: z.string().describe("The node's id, as read_diagram gives it"),
    label: z.string(),
  }),
  z.object({
    op: z.literal("remove"),
    id: z.string().describe("The node's id. Its links go with it"),
  }),
  z.object({
    op: z.literal("move"),
    id: z.string(),
    x: z.number(),
    y: z.number().describe("As in the %% graph:positions line: from the corner of its group"),
  }),
  z.object({
    op: z.literal("append"),
    text: z.string().describe("Mermaid lines to add at the end, for new nodes and links"),
  }),
  z.object({
    op: z.literal("replace"),
    old_text: z.string().min(1).describe("Text that is in the file exactly once"),
    new_text: z.string(),
  }),
]);
export type Operation = z.infer<typeof operation>;

/** The file's own lines, and Archyne's after them. */
const LAYOUT = /(?:\s*^%% graph:.*$)+\s*$/m;

function append(code: string, text: string): string {
  const at = LAYOUT.exec(code)?.index ?? code.length;
  const layout = code.slice(at).trim();
  const body = `${code.slice(0, at).trimEnd()}\n${text.replace(/^\n+|\s+$/g, "")}\n`;
  return layout ? `${body}\n${layout}\n` : body;
}

function replace(code: string, before: string, after: string): string {
  const parts = code.split(before.replace(/\r\n?/g, "\n"));
  if (parts.length === 1) throw new Error(`The file does not have this text: ${before}`);
  if (parts.length > 2) {
    throw new Error(`The file has this text ${parts.length - 1} times, not once: ${before}`);
  }
  return parts.join(after);
}

/** The same edit as on the canvas, which the store makes. */
async function onCanvas(
  code: string,
  op: Extract<Operation, { op: "set_label" | "remove" | "move" }>,
): Promise<string> {
  const store = useGraphStore.getState;
  await store().applyCode(code, { record: false });
  const { parseError, nodes, kind } = store();
  if (parseError) throw new Error(parseError);
  const node = nodes.find((n) => n.id === op.id);
  if (!node) {
    const ids = nodes.map((n) => n.id).slice(0, 40);
    throw new Error(`There is no node ${op.id}. There are: ${ids.join(", ")}`);
  }
  const elsewhere = `This cannot be done to ${op.id} in a ${kind} diagram. Try replace.`;
  if (op.op === "set_label") {
    store().updateNodeData(op.id, { label: op.label });
    const { nodes: now } = await parseDiagram(store().code);
    const labels = now.map((n) => (n.data as { label?: string }).label);
    if (!labels.includes(op.label)) throw new Error(elsewhere);
  } else {
    if (isLocked(node))
      throw new Error(`${op.id} is locked: the person wants it left as it is.`);
    if (op.op === "remove") {
      store().deleteElement(op.id, "node");
    } else {
      if (!placedByHand(kind)) throw new Error(`A ${kind} diagram places its nodes itself.`);
      const position = { x: op.x, y: op.y };
      store().onNodesChange([{ type: "position", id: op.id, position, dragging: false }]);
      store().onNodeDragStop();
    }
    if (store().code === code) throw new Error(elsewhere);
  }
  const next = store().code;
  // A file that is laid out afresh each time stays one, unless a place is given.
  return op.op !== "move" && !readPositions(code) ? stripPositions(next) : next;
}

const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The code after every operation, each made on what the one before left. */
export async function edited(source: string, operations: Operation[]): Promise<string> {
  const crlf = source.includes("\r\n");
  let code = source.replace(/\r\n?/g, "\n");
  for (const [i, op] of operations.entries()) {
    try {
      if (op.op === "append") code = append(code, op.text);
      else if (op.op === "replace") code = replace(code, op.old_text, op.new_text);
      else code = await onCanvas(code, op);
    } catch (err) {
      throw new Error(`Nothing was written. Operation ${i + 1} (${op.op}): ${reason(err)}`);
    }
  }
  // At the end only: between two operations a diagram may be empty.
  await parseDiagram(code).catch((err) => {
    throw new Error(`Nothing was written. What is left is not valid mermaid: ${reason(err)}`);
  });
  return crlf ? code.replace(/\n/g, "\r\n") : code;
}
