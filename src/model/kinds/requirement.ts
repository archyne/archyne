import type {
  AnyNode,
  ClassDefs,
  Direction,
  FlowEdge,
  ReqRelation,
  ReqRisk,
  ReqType,
  ReqVerify,
  RequirementNode,
} from "../types";
import { REQ_RELATIONS } from "../types";
import {
  classDefLines,
  classDefsOf,
  classesAndStyles,
  classLines,
  defaultStyles,
  entriesOf,
  styleLines,
  unplaceholder,
} from "./shared";

/**
 * SysML requirement diagrams, as mermaid's `requirementDiagram` writes them.
 *
 * The one part of SysML mermaid draws natively. Its other diagrams map onto
 * families Archyne already edits — a block definition diagram is a class
 * diagram of «block»s, a state machine is a state diagram — so they arrive
 * as templates rather than as families of their own.
 */

/** What mermaid reports a requirement's type as, back to its keyword. */
const TYPE_BY_NAME: Record<string, ReqType> = {
  Requirement: "requirement",
  "Functional Requirement": "functionalRequirement",
  "Interface Requirement": "interfaceRequirement",
  "Performance Requirement": "performanceRequirement",
  "Physical Requirement": "physicalRequirement",
  "Design Constraint": "designConstraint",
};

const RISKS = new Set<string>(["Low", "Medium", "High"]);
const VERIFY = new Set<string>(["Analysis", "Demonstration", "Inspection", "Test"]);

/**
 * A name as the syntax will take it back.
 *
 * Bare when it is a plain identifier, quoted otherwise: the lexer reads
 * `a-b.c` as three tokens and fails, while `"a-b.c"` is one name — and a
 * quoted name works everywhere a bare one does, `style` and `class` included.
 * A double quote cannot be escaped inside one, so it becomes a single quote.
 *
 * A keyword is quoted too, though it looks like an identifier: the lexer is
 * case-insensitive and takes `risk`, `Test` or `element` as the keyword, so
 * `requirement risk {` does not parse. The list is the lexer's own words.
 */
export function reqName(name: string): string {
  const bare = /^[A-Za-z_]\w*$/.test(name) && !RESERVED.has(name.toLowerCase());
  return bare ? name : `"${name.replace(/"/g, "'")}"`;
}

const RESERVED = new Set(
  [
    "title accTitle accDescr requirementDiagram id text risk verifyMethod",
    "requirement functionalRequirement interfaceRequirement",
    "performanceRequirement physicalRequirement designConstraint",
    "low medium high analysis demonstration inspection test element",
    "contains copies derives satisfies verifies refines traces type docref",
    "style classDef class",
  ]
    .join(" ")
    .toLowerCase()
    .split(" "),
);

/** A field value, always quoted: text routinely carries colons and commas. */
function value(v: string): string {
  return `"${v.replace(/"/g, "'").replace(/\n/g, " ")}"`;
}

export function parseRequirement(db: Record<string, (...a: unknown[]) => unknown>): {
  nodes: AnyNode[];
  edges: FlowEdge[];
  classDefs: ClassDefs;
} {
  const classDefs = classDefsOf(db.getClasses?.());
  const defaults = defaultStyles(db.getClasses?.());

  const common = (v: Record<string, unknown>) => classesAndStyles(v, classDefs, defaults);

  const nodes: AnyNode[] = [];
  for (const [name, v] of entriesOf(db.getRequirements?.())) {
    const risk = String(v.risk ?? "");
    const verify = String(v.verifyMethod ?? "");
    const node: RequirementNode = {
      id: name,
      type: "requirement",
      position: { x: 0, y: 0 },
      data: {
        label: name,
        reqType: TYPE_BY_NAME[String(v.type)] ?? "requirement",
        ...(v.requirementId ? { reqId: String(v.requirementId) } : {}),
        ...(v.text ? { text: unplaceholder(String(v.text)) } : {}),
        ...(RISKS.has(risk) ? { risk: risk as ReqRisk } : {}),
        ...(VERIFY.has(verify) ? { verifyMethod: verify as ReqVerify } : {}),
        ...common(v),
        direction: "TB",
      },
    };
    nodes.push(node);
  }
  for (const [name, v] of entriesOf(db.getElements?.())) {
    const node: RequirementNode = {
      id: name,
      type: "requirement",
      position: { x: 0, y: 0 },
      data: {
        label: name,
        reqType: "element",
        ...(v.type ? { elementType: String(v.type) } : {}),
        ...(v.docRef ? { docRef: String(v.docRef) } : {}),
        ...common(v),
        direction: "TB",
      },
    };
    nodes.push(node);
  }

  const rels = (db.getRelationships?.() ?? []) as Array<Record<string, unknown>>;
  const edges: FlowEdge[] = rels.map((r, i) => {
    const rel = String(r.type) as ReqRelation;
    return {
      id: `e${i}_${r.src}_${r.dst}`,
      source: String(r.src),
      target: String(r.dst),
      data: {
        label: "",
        req: { rel: (REQ_RELATIONS as readonly string[]).includes(rel) ? rel : "traces" },
      },
    };
  });

  return { nodes, edges, classDefs };
}

/* ---------- serialize ---------- */

export function serializeRequirement(
  direction: Direction,
  nodes: AnyNode[],
  edges: FlowEdge[],
  classDefs: ClassDefs = {},
): string {
  const lines: string[] = ["requirementDiagram"];
  if (direction !== "TB" && direction !== "TD") lines.push(`  direction ${direction}`);

  const reqs = nodes.filter((n): n is RequirementNode => n.type === "requirement");
  // Requirements first, then the elements that answer them: the order a
  // reader expects, and the order mermaid's own examples use.
  const ordered = [
    ...reqs.filter((n) => n.data.reqType !== "element"),
    ...reqs.filter((n) => n.data.reqType === "element"),
  ];
  for (const n of ordered) {
    const d = n.data;
    // An empty body is still a body: mermaid requires the braces.
    lines.push(`  ${d.reqType} ${reqName(n.id)} {`);
    if (d.reqType === "element") {
      if (d.elementType) lines.push(`    type: ${value(d.elementType)}`);
      if (d.docRef) lines.push(`    docref: ${value(d.docRef)}`);
    } else {
      if (d.reqId) lines.push(`    id: ${value(d.reqId)}`);
      if (d.text) lines.push(`    text: ${value(d.text)}`);
      if (d.risk) lines.push(`    risk: ${d.risk.toLowerCase()}`);
      if (d.verifyMethod) lines.push(`    verifymethod: ${d.verifyMethod.toLowerCase()}`);
    }
    lines.push("  }");
  }

  if (edges.length > 0) lines.push("");
  for (const e of edges) {
    const rel = e.data?.req?.rel ?? "traces";
    lines.push(`  ${reqName(e.source)} - ${rel} -> ${reqName(e.target)}`);
  }

  const named = ordered.map((n) => ({ id: reqName(n.id), data: n.data }));
  const styling = [...classDefLines(classDefs), ...classLines(named), ...styleLines(named)];
  if (styling.length > 0) lines.push("", ...styling);

  return lines.join("\n") + "\n";
}
