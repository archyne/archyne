import type {
  AnyNode,
  FlowEdge,
  ParticipantNode,
  SeqBox,
  SeqEdgeInfo,
  SeqItem,
  SeqOp,
} from "../types";
import { entriesOf, unplaceholder } from "./shared";

/** mermaid sequenceDb LINETYPE constants → syntax operators. */
const OP_BY_TYPE: Record<number, SeqOp> = {
  0: "->>",
  1: "-->>",
  3: "-x",
  4: "--x",
  5: "->",
  6: "-->",
  24: "-)",
  25: "--)",
};

/**
 * The arrows the canvas has no drawing of: the nearest one it has, and how
 * they are written. Each used to be left out of the diagram altogether, and
 * out of the file with the first edit.
 */
const NEAR_BY_TYPE: Record<number, [SeqOp, string]> = {
  33: ["->>", "<<->>"],
  34: ["-->>", "<<-->>"],
  41: ["->>", "-|\\"],
  42: ["->>", "-|/"],
  43: ["->", "-\\\\"],
  44: ["->", "-//"],
  45: ["->>", "/|-"],
  46: ["->>", "\\|-"],
  47: ["->", "//-"],
  48: ["->", "\\\\-"],
  51: ["-->>", "--|\\"],
  52: ["-->>", "--|/"],
  53: ["-->", "--\\\\"],
  54: ["-->", "--//"],
  55: ["-->>", "/|--"],
  56: ["-->>", "\\|--"],
  57: ["-->", "//--"],
  58: ["-->", "\\\\--"],
};

/** A dot on a lifeline, on the message that has one; also statements of their own. */
const CENTRAL_BY_TYPE: Record<number, SeqEdgeInfo["central"]> = {
  59: "to",
  60: "from",
  61: "both",
};

/** Block-opening statement types → keyword. */
const BLOCK_BY_TYPE: Record<number, string> = {
  10: "loop",
  12: "alt",
  15: "opt",
  19: "par",
  22: "rect",
  27: "critical",
  30: "break",
  32: "par_over",
};

/** Divider statement types → keyword. */
const DIVIDER_BY_TYPE: Record<number, string> = {
  13: "else",
  20: "and",
  28: "option",
};

const END_TYPES = new Set([11, 14, 16, 21, 23, 29, 31]);
const PLACEMENT: Record<number, "left" | "right" | "over"> = {
  0: "left",
  1: "right",
  2: "over",
};

function textOf(v: unknown): string {
  if (v && typeof v === "object" && "text" in (v as object)) {
    return unplaceholder(String((v as { text: unknown }).text ?? ""));
  }
  return typeof v === "string" ? unplaceholder(v) : "";
}

/**
 * The sequence db exposes everything as one ordered statement stream —
 * messages, notes, block open/divider/close, activations. We keep that
 * stream as `items`, so structural canvas edits can rebuild the code
 * without losing constructs the canvas doesn't edit yet.
 */
export function parseSequence(db: Record<string, (...a: unknown[]) => unknown>): {
  nodes: AnyNode[];
  edges: FlowEdge[];
  items: SeqItem[];
  warning?: string;
} {
  const actors = entriesOf(db.getActors?.());
  const messages = (db.getMessages?.() ?? []) as Array<Record<string, unknown>>;
  // Whether text wraps when it does not say: a `wrap:` in front of it is
  // told from the configuration's by the two not agreeing.
  const autoWrap = Boolean(db.autoWrap?.());
  const wrapOf = (v: Record<string, unknown>): { wrap?: boolean } =>
    typeof v.wrap === "boolean" && v.wrap !== autoWrap ? { wrap: v.wrap } : {};

  const boxes: SeqBox[] = [];
  const boxOf = new Map<string, SeqBox>();
  for (const b of (db.getBoxes?.() ?? []) as Array<Record<string, unknown>>) {
    const box: SeqBox = {
      index: boxes.length,
      name: unplaceholder(String(b.name ?? "")),
      fill: String(b.fill ?? "transparent"),
    };
    boxes.push(box);
    for (const actor of (b.actorKeys ?? []) as unknown[]) boxOf.set(String(actor), box);
  }
  const created = new Set(entriesOf(db.getCreatedActors?.()).map(([id]) => id));
  const destroyed = new Set(entriesOf(db.getDestroyedActors?.()).map(([id]) => id));

  const nodes: AnyNode[] = actors.map(([id, a]) => {
    const type = String(a.type ?? "participant");
    const node: ParticipantNode = {
      id,
      type: "participant",
      position: { x: 0, y: 0 },
      data: {
        label: unplaceholder(String(a.description ?? id)),
        ptype: type === "actor" ? "actor" : "participant",
        ...(type !== "actor" && type !== "participant" ? { symbol: type } : {}),
        ...wrapOf(a),
        ...(created.has(id) ? { created: true } : {}),
        ...(destroyed.has(id) ? { destroyed: true } : {}),
        ...(boxOf.has(id) ? { box: boxOf.get(id)! } : {}),
        direction: "TB",
      },
    };
    return node;
  });

  const edges: FlowEdge[] = [];
  const items: SeqItem[] = [];
  let skipped = 0;
  for (const m of messages) {
    const type = typeof m.type === "number" ? m.type : -1;
    const near = NEAR_BY_TYPE[type];
    const op = OP_BY_TYPE[type] ?? near?.[0];
    const from = typeof m.from === "string" ? m.from : undefined;
    const to = typeof m.to === "string" ? m.to : undefined;
    if (op && from && to) {
      const edge: FlowEdge = {
        id: `m${edges.length}_${from}_${to}`,
        source: from,
        target: to,
        data: {
          label: textOf(m.message),
          seq: {
            op,
            ...(near ? { raw: near[1] } : {}),
            ...(CENTRAL_BY_TYPE[Number(m.centralConnection)]
              ? { central: CENTRAL_BY_TYPE[Number(m.centralConnection)] }
              : {}),
            ...wrapOf(m),
          },
        },
      };
      edges.push(edge);
      items.push({ kind: "message", edgeId: edge.id });
      continue;
    }
    if (type === 2 && from) {
      items.push({
        kind: "note",
        placement: PLACEMENT[Number(m.placement)] ?? "over",
        a: from,
        ...(to && to !== from ? { b: to } : {}),
        text: textOf(m.message),
        ...wrapOf(m),
      });
      continue;
    }
    if (BLOCK_BY_TYPE[type]) {
      items.push({ kind: "block", op: BLOCK_BY_TYPE[type], label: textOf(m.message) });
      continue;
    }
    if (DIVIDER_BY_TYPE[type]) {
      items.push({ kind: "divider", op: DIVIDER_BY_TYPE[type], label: textOf(m.message) });
      continue;
    }
    if (END_TYPES.has(type)) {
      items.push({ kind: "end" });
      continue;
    }
    if ((type === 17 || type === 18) && from) {
      items.push({ kind: "active", on: type === 17, actor: from });
      continue;
    }
    if (type === 26) {
      const { start, step, visible } = (m.message ?? {}) as Record<string, unknown>;
      const args =
        visible === false
          ? "off"
          : typeof start === "number"
            ? `${start}${typeof step === "number" && step !== 1 ? ` ${step}` : ""}`
            : "";
      items.push({ kind: "autonumber", ...(args ? { args } : {}) });
      continue;
    }
    // Said again as a statement of its own; the message before it has it.
    if (CENTRAL_BY_TYPE[type]) continue;
    skipped++;
  }

  return {
    nodes,
    edges,
    items,
    ...(skipped > 0
      ? {
          warning: `${skipped} sequence statement(s) of an unsupported kind will be dropped by canvas edits.`,
        }
      : {}),
  };
}

/**
 * Remove the item at `index`. Removing a block also removes its matching
 * end and its top-level dividers, keeping the wrapped content in place.
 */
export function removeSeqItemAt(items: SeqItem[], index: number): SeqItem[] {
  const item = items[index];
  if (!item) return items;
  if (item.kind !== "block") {
    return items.filter((_, i) => i !== index);
  }
  const drop = new Set<number>([index]);
  let depth = 0;
  for (let i = index + 1; i < items.length; i++) {
    const it = items[i];
    if (it.kind === "block") depth++;
    else if (it.kind === "divider" && depth === 0) drop.add(i);
    else if (it.kind === "end") {
      if (depth === 0) {
        drop.add(i);
        break;
      }
      depth--;
    }
  }
  return items.filter((_, i) => !drop.has(i));
}

/* ---------- serialize ---------- */

/** `wrap:` or `nowrap:`, when the text said which. */
function wrapPrefix(wrap: boolean | undefined): string {
  return wrap === undefined ? "" : wrap ? "wrap: " : "nowrap: ";
}

/** A participant's declaration, without its keyword's `create`. */
function participantDecl(p: ParticipantNode): string {
  const { label, ptype, symbol, wrap } = p.data;
  const alias = label !== p.id || wrap !== undefined ? ` as ${wrapPrefix(wrap)}${label}` : "";
  // An actor chosen on the canvas is one, whatever symbol the file had.
  return symbol && ptype !== "actor"
    ? `participant ${p.id}@{ "type": "${symbol}" }${alias}`
    : `${ptype} ${p.id}${alias}`;
}

function boxHeader(box: SeqBox): string {
  if (box.fill !== "transparent") return `box ${box.fill} ${box.name}`.trimEnd();
  // A name that starts with a colour would be read as one. Mermaid decides
  // with the same question.
  const first = box.name.split(/\s+/)[0] ?? "";
  const colour = typeof CSS !== "undefined" && Boolean(CSS.supports?.("color", first));
  return !first || colour ? `box transparent ${box.name}`.trimEnd() : `box ${box.name}`;
}

/** Who a row of the diagram names, a message's two ends included. */
function namedBy(item: SeqItem, byId: Map<string, FlowEdge>): string[] {
  if (item.kind === "message") {
    const e = byId.get(item.edgeId);
    return e ? [e.source, e.target] : [];
  }
  if (item.kind === "note") return item.b ? [item.a, item.b] : [item.a];
  return item.kind === "active" ? [item.actor] : [];
}

export function serializeSequence(
  nodes: AnyNode[],
  edges: FlowEdge[],
  items: SeqItem[] = [],
): string {
  const lines: string[] = ["sequenceDiagram"];
  // Left-to-right position on the canvas defines participant order.
  const participants = nodes
    .filter((n): n is ParticipantNode => n.type === "participant")
    .sort((a, b) => a.position.x - b.position.x);
  const byId = new Map(edges.map((e) => [e.id, e]));
  // Messages drawn on the canvas but not yet in the stream go at the end.
  const listed = new Set(items.flatMap((it) => (it.kind === "message" ? [it.edgeId] : [])));
  const rows: SeqItem[] = [
    ...items,
    ...edges
      .filter((e) => !listed.has(e.id))
      .map((e): SeqItem => ({ kind: "message", edgeId: e.id })),
  ];

  // Where each participant is first named, and its last message.
  const first = new Map<string, number>();
  const last = new Map<string, number>();
  rows.forEach((row, i) => {
    for (const id of namedBy(row, byId)) {
      if (!first.has(id)) first.set(id, i);
      if (row.kind === "message") last.set(id, i);
    }
  });
  // What is written just before and just after a row. A participant can be
  // created only by the message that first reaches it, and Mermaid refuses
  // the file otherwise — so one whose message has gone is declared at the
  // top, like any other. One that stands to the right of a created one, and
  // is not named before it, is declared after it: Mermaid puts lanes in the
  // order they are declared.
  const before = new Map<number, string[]>();
  const after = new Map<number, string[]>();
  const add = (to: Map<number, string[]>, at: number, line: string) =>
    to.set(at, [...(to.get(at) ?? []), line]);
  const boxed = new Set<number>();
  let made = -1;
  for (const p of participants) {
    const at = first.get(p.id) ?? Infinity;
    const row = rows[at];
    const maker = row?.kind === "message" ? byId.get(row.edgeId) : undefined;
    const box = p.data.box;
    if (p.data.created && !box && maker?.target === p.id && maker.source !== p.id) {
      add(before, at, `create ${participantDecl(p)}`);
      made = Math.max(made, at);
    } else if (box) {
      if (boxed.has(box.index)) continue;
      boxed.add(box.index);
      lines.push(`  ${boxHeader(box)}`);
      for (const q of participants) {
        if (q.data.box?.index === box.index) lines.push(`    ${participantDecl(q)}`);
      }
      lines.push("  end");
    } else if (made >= 0 && at > made) {
      add(after, made, participantDecl(p));
    } else {
      lines.push(`  ${participantDecl(p)}`);
    }
  }
  for (const p of participants) {
    const at = last.get(p.id);
    if (p.data.destroyed && at !== undefined) add(before, at, `destroy ${p.id}`);
  }

  let depth = 1;
  const pad = () => "  ".repeat(depth);

  const emitMessage = (e: FlowEdge) => {
    const seq = e.data?.seq;
    const op = seq?.raw ?? seq?.op ?? "->>";
    const out = seq?.central === "from" || seq?.central === "both" ? "()" : "";
    const into = seq?.central === "to" || seq?.central === "both" ? "()" : "";
    const text = `${wrapPrefix(seq?.wrap)}${seq?.wrap === undefined ? " " : ""}${e.data?.label ?? ""}`;
    lines.push(`${pad()}${e.source}${out}${op}${into}${e.target}:${text}`.trimEnd());
  };

  rows.forEach((item, at) => {
    for (const line of before.get(at) ?? []) lines.push(`${pad()}${line}`);
    switch (item.kind) {
      case "message": {
        const e = byId.get(item.edgeId);
        if (e) emitMessage(e); // deleted messages simply vanish from the stream
        break;
      }
      case "note": {
        const where =
          item.placement === "over"
            ? `over ${item.a}${item.b ? `,${item.b}` : ""}`
            : `${item.placement} of ${item.a}`;
        lines.push(
          `${pad()}Note ${where}:${item.wrap === undefined ? " " : ""}${wrapPrefix(item.wrap)}${item.text}`,
        );
        break;
      }
      case "block":
        lines.push(`${pad()}${item.op}${item.label ? ` ${item.label}` : ""}`);
        depth++;
        break;
      case "divider":
        depth = Math.max(1, depth - 1);
        lines.push(`${pad()}${item.op}${item.label ? ` ${item.label}` : ""}`);
        depth++;
        break;
      case "end":
        depth = Math.max(1, depth - 1);
        lines.push(`${pad()}end`);
        break;
      case "active":
        lines.push(`${pad()}${item.on ? "activate" : "deactivate"} ${item.actor}`);
        break;
      case "autonumber":
        lines.push(`${pad()}autonumber${item.args ? ` ${item.args}` : ""}`);
        break;
    }
    for (const line of after.get(at) ?? []) lines.push(`${pad()}${line}`);
  });
  return lines.join("\n") + "\n";
}
