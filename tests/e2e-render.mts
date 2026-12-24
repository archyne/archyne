/**
 * The rendered SVG, opened as a document nobody helped it become.
 *
 * Every other test here drives the *app*. This one deliberately does not: it
 * builds the string in Node, with no browser anywhere near it, writes it to a
 * file, and asks a browser to open that file cold. No dev server, no React, no
 * stylesheet, no `?code=` — nothing but the string.
 *
 * That is the entire claim behind `RENDERER.local.md`. Archyne can already be
 * *embedded*; what it could not do until now is hand somebody a picture that
 * survives the page that made it. If this passes, it can.
 *
 * Run:  npx tsx tests/e2e-render.mts   (no server needed — that is the point)
 */
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { CHANNEL } from "./env.mts";
import { renderSvg } from "../src/render/renderSvg.js";
import type { AnyNode, DiagramKind, FlowEdge } from "../src/model/types.js";

function shape(id: string, label: string, x: number, y: number, shapeKind = "square"): AnyNode {
  return {
    id,
    type: "shape",
    position: { x, y },
    data: { label, shape: shapeKind, direction: "TB" },
  } as unknown as AnyNode;
}

const NODES: AnyNode[] = [
  shape("start", "Start", 0, 0, "stadium"),
  shape("check", "Valid?", 5, 140, "diamond"),
  shape("work", "Process the request", 0, 300),
  shape("db", "Database", 0, 440, "cylinder"),
];

const EDGES: FlowEdge[] = [
  { id: "e1", source: "start", target: "check", data: { label: "" } },
  { id: "e2", source: "check", target: "work", data: { label: "yes" } },
  { id: "e3", source: "work", target: "db", data: { label: "" } },
];

let failed = false;

function check(label: string, ok: boolean, detail: string): void {
  if (ok) {
    console.log(`✓ ${label}`);
  } else {
    failed = true;
    console.error(`✗ ${label} — ${detail}`);
  }
}

// Built here, in Node. If this line needed a browser the exercise would be
// pointless, so note what it does not do: no jsdom, no globals installed.
const svg = renderSvg(NODES, EDGES, "flowchart");
const file = join(tmpdir(), `archyne-render-${process.pid}.svg`);
await writeFile(file, svg, "utf8");
console.log(`  wrote ${Math.round(svg.length / 1024)} KB to ${file}`);

const browser = await chromium.launch({ channel: CHANNEL, headless: true });
const page = await browser.newPage({ viewport: { width: 900, height: 900 } });
await page.goto(pathToFileURL(file).href);

// Written without an inner named function on purpose: `tsx` compiles one with
// esbuild's `keepNames`, which injects a `__name` helper that does not exist
// in the page Playwright ships the body to.
const drawn = await page.evaluate(() => {
  const rootEl = document.querySelector("svg");
  const rootRect = rootEl?.getBoundingClientRect();
  const labelEl = document.querySelector("text.t");
  const labelRect = labelEl?.getBoundingClientRect();
  const bodyEl = document.querySelector("rect.sf, polygon.sf");
  return {
    root: rootRect ? { w: rootRect.width, h: rootRect.height } : null,
    bodies: document.querySelectorAll("rect.sf, polygon.sf, path.sf, ellipse.sf").length,
    edges: document.querySelectorAll("path.e").length,
    marker: document.querySelectorAll("marker#arch-arrow").length,
    label: labelRect ? { w: labelRect.width, h: labelRect.height } : null,
    edgeLabel: document.querySelector("text.el")?.textContent ?? "",
    // A colour resolved by the document's own `<style>`, which is the thing
    // that has to travel with it.
    bodyFill: bodyEl ? getComputedStyle(bodyEl).fill : "",
  };
});

check(
  "the browser opened it as an SVG document",
  (drawn.root?.w ?? 0) > 0,
  JSON.stringify(drawn.root),
);
check("every node body is in it", drawn.bodies === NODES.length, `found ${drawn.bodies}`);
check("every edge is in it", drawn.edges === EDGES.length, `found ${drawn.edges}`);
check("the arrowhead came with it", drawn.marker === 1, `found ${drawn.marker}`);
check(
  "the labels laid out as real text, with a box of their own",
  (drawn.label?.w ?? 0) > 0 && (drawn.label?.h ?? 0) > 0,
  JSON.stringify(drawn.label),
);
check("an edge label came across", drawn.edgeLabel === "yes", `got "${drawn.edgeLabel}"`);
check(
  "the paint travelled with the picture, not with a page",
  drawn.bodyFill.replace(/\s/g, "") === "rgb(28,31,43)",
  `computed fill is ${drawn.bodyFill}`,
);

/*
 * The case the whole approach turns on: the same SVG through `<img>`.
 *
 * A browser draws an `<img>`-loaded SVG in a restricted mode, and a
 * `<foreignObject>`'s HTML is **not painted** in it — which is how the labels
 * used to disappear, leaving boxes with no words in them, in exactly the place
 * that mattered most: pre-rendering diagrams to `.svg` files beside a document
 * is the one route that needs nobody's cooperation, and `<img>` is how those
 * files get shown. GitHub, resvg, librsvg and most PDF pipelines have the same
 * restriction.
 *
 * So this does not merely check that the image loads. It rasterises it and
 * counts pixels of the text colour: if the labels were still in a foreignObject
 * there would be none.
 */
const asImage = await page.evaluate(async (markup) => {
  const img = new Image();
  const done = new Promise<boolean>((resolve) => {
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
  });
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
  const ok = await done;
  if (!ok) return { ok, width: 0, textPixels: 0 };

  // The page here *is* the SVG document, where `createElement` builds an
  // element in the SVG namespace — and an SVG "canvas" has no 2D context.
  const canvas = document.createElementNS(
    "http://www.w3.org/1999/xhtml",
    "canvas",
  ) as HTMLCanvasElement;
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  // The label colour is #ebebf0; anti-aliasing spreads it, so anything near it
  // counts. The node fill (#1c1f2b) and the ground (#0f1014) are nowhere close.
  let textPixels = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] > 200 && data[i + 1] > 200 && data[i + 2] > 200) textPixels++;
  }
  return { ok, width: img.naturalWidth, textPixels };
}, svg);

check(
  "it loads as an <img>, at its stated size",
  asImage.ok && asImage.width > 0,
  JSON.stringify(asImage),
);
check(
  "and its labels are actually painted there, which foreignObject never was",
  asImage.textPixels > 200,
  `${asImage.textPixels} pixels of label colour — near zero means the text did not render`,
);

/*
 * Every other family that has a drawing, opened the same way.
 *
 * Shallower than the flowchart above on purpose: what the flowchart case
 * establishes is that the *mechanism* works — a string, a file, a browser, real
 * paint. What these add is that each family produces a document with its own
 * content in it, rather than an empty `<svg>` that happens to parse.
 */
let column = 0;
const node = (id: string, type: string, data: Record<string, unknown>, y: number): AnyNode => {
  // Participants sit on one row at a fixed pitch, so they need distinct x.
  const x = type === "participant" ? column++ * 220 : 0;
  return { id, type, position: { x, y }, data } as unknown as AnyNode;
};

const FAMILIES: Array<{
  kind: DiagramKind;
  nodes: AnyNode[];
  edges?: FlowEdge[];
  items?: unknown[];
  wants: string;
}> = [
  {
    kind: "state",
    nodes: [
      node("s1", "state", { label: "", stateType: "start", direction: "TB" }, 0),
      node(
        "s2",
        "state",
        { label: "Awaiting review", stateType: "normal", direction: "TB" },
        90,
      ),
    ],
    wants: "Awaiting review",
  },
  {
    kind: "er",
    nodes: [
      node(
        "CUSTOMER",
        "entity",
        {
          label: "CUSTOMER",
          direction: "TB",
          attributes: [
            { type: "int", name: "id", keys: ["PK"], comment: "" },
            { type: "timestamptz", name: "created_at", keys: [], comment: "" },
          ],
        },
        0,
      ),
    ],
    wants: "created_at",
  },
  {
    kind: "class",
    nodes: [
      node(
        "Account",
        "class",
        {
          label: "Account",
          direction: "TB",
          members: ["+id: int"],
          methods: ["+close(): void"],
          annotations: [],
        },
        0,
      ),
    ],
    wants: "+close(): void",
  },
  {
    kind: "sequence",
    nodes: [
      node("U", "participant", { label: "Utente", ptype: "actor", direction: "TB" }, 0),
      node("S", "participant", { label: "Server", ptype: "participant", direction: "TB" }, 0),
    ],
    edges: [{ id: "m1", source: "U", target: "S", data: { label: "chiedi" } }],
    items: [{ kind: "message", edgeId: "m1" }],
    wants: "chiedi",
  },
  {
    kind: "c4",
    nodes: [
      node(
        "app",
        "c4",
        { label: "Payments", c4Shape: "system", descr: "Handles settlement", direction: "TB" },
        0,
      ),
    ],
    wants: "Handles settlement",
  },
  {
    kind: "requirement",
    nodes: [
      node(
        "speed",
        "requirement",
        {
          label: "speed",
          reqType: "performanceRequirement",
          reqId: "R-1",
          text: "Reach 200 km/h",
          direction: "TB",
        },
        0,
      ),
      node(
        "engine",
        "requirement",
        { label: "engine", reqType: "element", direction: "TB" },
        200,
      ),
    ],
    edges: [
      {
        id: "r1",
        source: "engine",
        target: "speed",
        markerEnd: "seq-open",
        data: { label: "", req: { rel: "satisfies" } },
      },
    ],
    wants: "Text: Reach 200 km/h",
  },
  {
    // Placed and sized as the mindmap layout would leave them; the renderer
    // draws what it is given, and needs no layout of its own.
    kind: "mindmap",
    nodes: [
      {
        ...node(
          "mm",
          "mindmap",
          { label: "Launch", shape: "circle", depth: 0, branch: -1 },
          -40,
        ),
        style: { width: 90, height: 90 },
        width: 90,
        height: 90,
      } as AnyNode,
      {
        ...node(
          "mm.0",
          "mindmap",
          { label: "Marketing plan", shape: "rect", depth: 1, branch: 0 },
          -20,
        ),
        position: { x: 160, y: -20 },
        style: { width: 130, height: 36 },
        width: 130,
        height: 36,
      } as AnyNode,
    ],
    edges: [{ id: "mm->mm.0", source: "mm", target: "mm.0", data: { label: "" } }],
    wants: "Marketing plan",
  },
  {
    // A column and a card, placed as the board layout would leave them.
    kind: "kanban",
    nodes: [
      {
        ...node("k0", "kbcolumn", { label: "Todo", index: 0, count: 1 }, 0),
        style: { width: 230, height: 120 },
        width: 230,
        height: 120,
      } as AnyNode,
      {
        ...node(
          "k0.0",
          "kbcard",
          { label: "Write the brief", column: "k0", assigned: "Ana", priority: "High" },
          48,
        ),
        position: { x: 10, y: 48 },
        style: { width: 210, height: 56 },
        width: 210,
        height: 56,
      } as AnyNode,
    ],
    wants: "Write the brief",
  },
  {
    // Two bars and the band between them, as the sankey layout leaves them.
    kind: "sankey",
    nodes: [
      {
        ...node(
          "s0",
          "sknode",
          { label: "Salary", inflow: 0, outflow: 30, h: 200, colour: 0 },
          0,
        ),
        style: { width: 14, height: 200 },
        width: 14,
        height: 200,
      } as AnyNode,
      {
        ...node(
          "s1",
          "sknode",
          { label: "Rent", inflow: 30, outflow: 0, h: 200, colour: 1, labelBefore: true },
          0,
        ),
        position: { x: 204, y: 0 },
        style: { width: 14, height: 200 },
        width: 14,
        height: 200,
      } as AnyNode,
    ],
    edges: [
      {
        id: "f0",
        source: "s0",
        target: "s1",
        data: { label: "", sk: { value: "30", w: 200, sy: 0, ty: 0 } },
      } as FlowEdge,
    ],
    wants: "Salary",
  },
  {
    // Two commits on main and one on a branch, as the git layout leaves them.
    kind: "gitgraph",
    nodes: [
      {
        ...node("b:main", "gtbranch", { label: "main", lane: 0, length: 152 }, -12),
        position: { x: -70, y: -12 },
        style: { width: 46, height: 24 },
        width: 46,
        height: 24,
      } as AnyNode,
      ...[
        ["g1", "init", 0, 0, "main"],
        ["g4", "login", 64, 72, "feature"],
        ["g6", "", 128, 0, "main"],
      ].map(
        ([id, label, x, y, branch]) =>
          ({
            ...node(
              id as string,
              "gtcommit",
              {
                label,
                line: Number((id as string).slice(1)),
                branch,
                lane: y ? 1 : 0,
                kind: id === "g6" ? "merge" : "commit",
                commitType: "",
                tag: id === "g4" ? "v1" : "",
              },
              (y as number) - 10,
            ),
            position: { x: (x as number) - 10, y: (y as number) - 10 },
            style: { width: 20, height: 20 },
            width: 20,
            height: 20,
          }) as AnyNode,
      ),
    ],
    edges: [
      {
        id: "l:1-4",
        source: "g1",
        target: "g4",
        data: { label: "", gt: { mode: "branch", lane: 1, cross: "target" } },
      },
      {
        id: "l:1-6",
        source: "g1",
        target: "g6",
        data: { label: "", gt: { mode: "line", lane: 0 } },
      },
      {
        id: "l:4-6",
        source: "g4",
        target: "g6",
        data: { label: "", gt: { mode: "merge", lane: 1, cross: "source" } },
      },
    ] as FlowEdge[],
    wants: "login",
  },
  {
    // A group holding a block, and a block beside it, as the grid leaves them.
    kind: "block",
    nodes: [
      {
        ...node("data", "group", { label: "Data", subgraphId: "data" }, 0),
        position: { x: 140, y: 0 },
        style: { width: 150, height: 90 },
        width: 150,
        height: 90,
      } as AnyNode,
      {
        ...node("web", "shape", { label: "Web app", shape: "square", direction: "TB" }, 0),
        style: { width: 120, height: 52 },
        width: 120,
        height: 52,
      } as AnyNode,
      {
        ...node("db", "shape", { label: "Postgres", shape: "cylinder", direction: "TB" }, 26),
        position: { x: 12, y: 26 },
        parentId: "data",
        style: { width: 120, height: 52 },
        width: 120,
        height: 52,
      } as AnyNode,
    ],
    edges: [
      {
        id: "e1",
        source: "web",
        target: "db",
        data: { label: "", stroke: "normal", arrow: "arrow_point" },
      } as FlowEdge,
    ],
    wants: "Postgres",
  },
  {
    // An actor and a use case, related, where a layout would leave them.
    kind: "usecase",
    nodes: [
      {
        ...node(
          "Customer",
          "ucactor",
          { label: "Customer", actorType: "normal", direction: "TB" },
          0,
        ),
        style: { width: 64, height: 76 },
        width: 64,
        height: 76,
      } as AnyNode,
      {
        ...node("Buy", "uccase", { label: "Check out", shape: "ellipse", direction: "TB" }, 10),
        position: { x: 160, y: 10 },
        style: { width: 140, height: 56 },
        width: 140,
        height: 56,
      } as AnyNode,
    ],
    edges: [
      {
        id: "edge-0",
        source: "Customer",
        target: "Buy",
        data: { label: "", uc: { rel: "association", arrowType: 0 } },
      } as FlowEdge,
    ],
    wants: "Check out",
  },
  {
    // An effect, one category and one cause, where the fishbone layout puts them.
    kind: "ishikawa",
    nodes: [
      {
        ...node(
          "ik-bones",
          "ikbones",
          {
            label: "",
            strokes: [
              { x1: -160, y1: 0, x2: 0, y2: 0, role: "spine" },
              { x1: -40, y1: 0, x2: -83, y2: -96, role: "bone" },
              { x1: -72, y1: -72, x2: -62, y2: -72, role: "tick" },
            ],
          },
          -124,
        ),
        position: { x: -160, y: -124 },
        style: { width: 300, height: 146 },
        width: 300,
        height: 146,
      } as AnyNode,
      {
        ...node(
          "ik1",
          "iknode",
          { label: "Late deliveries", role: "head", depth: 0, line: 1 },
          -22,
        ),
        style: { width: 140, height: 44 },
        width: 140,
        height: 44,
      } as AnyNode,
      {
        ...node(
          "ik2",
          "iknode",
          { label: "People", role: "category", depth: 1, line: 2 },
          -124,
        ),
        position: { x: -118, y: -124 },
        style: { width: 70, height: 28 },
        width: 70,
        height: 28,
      } as AnyNode,
      {
        ...node("ik3", "iknode", { label: "Untrained", role: "cause", depth: 2, line: 3 }, -84),
        position: { x: -140, y: -84 },
        style: { width: 68, height: 24 },
        width: 68,
        height: 24,
      } as AnyNode,
    ],
    wants: "Untrained",
  },
  {
    // A screen and the command it sends, each in its lane, and the relation.
    kind: "eventmodeling",
    nodes: [
      {
        ...node(
          "em-lanes",
          "emlanes",
          {
            label: "",
            lanes: [
              { y: 0, height: 130, label: "UI/Automation" },
              { y: 140, height: 130, label: "Command/Read Model" },
            ],
            width: 460,
          },
          0,
        ),
        style: { width: 460, height: 270 },
        width: 460,
        height: 270,
      } as AnyNode,
      {
        ...node(
          "em1",
          "emframe",
          { label: "CartScreen", entity: "ui", reset: false, fid: "01", line: 1 },
          15,
        ),
        position: { x: 250, y: 15 },
        style: { width: 120, height: 100 },
        width: 120,
        height: 100,
      } as AnyNode,
      {
        ...node(
          "em2",
          "emframe",
          { label: "AddItem", entity: "cmd", reset: false, fid: "02", line: 2 },
          155,
        ),
        position: { x: 290, y: 155 },
        style: { width: 110, height: 100 },
        width: 110,
        height: 100,
      } as AnyNode,
    ],
    edges: [
      {
        id: "emi:em1>em2",
        source: "em1",
        target: "em2",
        data: { label: "", em: { explicit: false } },
      },
    ],
    wants: "AddItem",
  },
  {
    // A section of one task on its band, and the axis under it.
    kind: "gantt",
    nodes: [
      {
        ...node(
          "gn-chart",
          "gnchart",
          {
            label: "",
            chart: {
              w: 750,
              h: 124,
              bands: [{ y: 48, h: 24, style: 0 }],
              sections: [{ label: "Plan", y: 60 }],
              ticks: [{ x: 75, label: "2026-01-05" }],
              excluded: [],
              axisY: 74,
              title: "Plan",
              t0: 0,
              x0: 75,
              msPerPx: 1,
            },
          },
          0,
        ),
        style: { width: 750, height: 124 },
        width: 750,
        height: 124,
      } as AnyNode,
      {
        ...node(
          "gn4",
          "gntask",
          {
            label: "Research",
            line: 4,
            tid: "r1",
            start: "2026-01-05",
            end: "5d",
            tags: [],
            milestone: false,
            vert: false,
            done: false,
            active: false,
            crit: false,
            section: 0,
            labelAt: "in",
            x: 75,
            editable: true,
          },
          50,
        ),
        position: { x: 75, y: 50 },
        style: { width: 150, height: 20 },
        width: 150,
        height: 20,
      } as AnyNode,
    ],
    wants: "Research",
  },
  {
    // A map's frame, two components and the link between them.
    kind: "wardley",
    nodes: [
      {
        ...node(
          "wl-map",
          "wlmap",
          {
            label: "",
            xLabel: "Evolution",
            yLabel: "Visibility",
            map: {
              w: 900,
              h: 600,
              title: "Tea",
              stages: [{ x: 148, label: "Genesis" }],
              bounds: [249],
              pipelines: [],
              steps: [],
              trends: [],
              annotations: [],
              accelerators: [],
            },
          },
          0,
        ),
        style: { width: 900, height: 600 },
        width: 900,
        height: 600,
      } as AnyNode,
      {
        ...node(
          "wl2",
          "wlnode",
          {
            label: "Cup of Tea",
            role: "component",
            line: 2,
            inertia: false,
            strategy: "",
            evolve: false,
            dx: 8,
            dy: -8,
            editable: true,
          },
          150,
        ),
        position: { x: 600, y: 150 },
        style: { width: 16, height: 16 },
        width: 16,
        height: 16,
      } as AnyNode,
      {
        ...node(
          "wl3",
          "wlnode",
          {
            label: "Kettle",
            role: "component",
            line: 3,
            inertia: true,
            strategy: "build",
            evolve: false,
            dx: 18,
            dy: -18,
            editable: true,
          },
          350,
        ),
        position: { x: 300, y: 350 },
        style: { width: 16, height: 16 },
        width: 16,
        height: 16,
      } as AnyNode,
    ],
    edges: [
      {
        id: "wle4",
        source: "wl2",
        target: "wl3",
        type: "wllink",
        data: { label: "", wl: { dashed: false, flow: "", label: "", line: 4 } },
      },
    ],
    wants: "Kettle",
  },
  {
    // One quadrant, its label, and a point in it.
    kind: "quadrant",
    nodes: [
      {
        ...node(
          "qd-chart",
          "qdchart",
          {
            label: "",
            chart: {
              w: 500,
              h: 500,
              quadrants: [
                {
                  x: 31,
                  y: 45,
                  w: 232,
                  h: 212,
                  text: { text: "Do first", x: 147, y: 50, size: 16, rotation: 0 },
                },
              ],
              axes: [],
              borders: [],
              title: null,
              plot: { x: 31, y: 45, w: 464, h: 424 },
            },
          },
          0,
        ),
        style: { width: 500, height: 500 },
        width: 500,
        height: 500,
      } as AnyNode,
      {
        ...node(
          "qd6",
          "qdpoint",
          { label: "Dark mode", line: 6, fill: "", radius: 5, editable: true },
          167,
        ),
        position: { x: 142, y: 167 },
        style: { width: 10, height: 10 },
        width: 10,
        height: 10,
      } as AnyNode,
    ],
    wants: "Dark mode",
  },
  {
    // A field in the first row, its bits over it.
    kind: "packet",
    nodes: [
      {
        ...node("pk-chart", "pkchart", { label: "", title: "UDP", titleY: 70, w: 1026 }, 0),
        style: { width: 1026, height: 94 },
        width: 1026,
        height: 94,
      } as AnyNode,
      {
        ...node(
          "pk2",
          "pkblock",
          {
            label: "Source port",
            line: 2,
            part: 0,
            lead: 0,
            trail: 15,
            showBits: true,
            bits: 16,
            editable: true,
          },
          15,
        ),
        position: { x: 1, y: 15 },
        style: { width: 507, height: 32 },
        width: 507,
        height: 32,
      } as AnyNode,
    ],
    wants: "Source port",
  },
  {
    // A section and the leaf it holds.
    kind: "treemap",
    nodes: [
      {
        ...node(
          "tm2",
          "tmsection",
          {
            label: "Home",
            line: 2,
            value: null,
            total: 1200,
            colour: 0,
            size: 12,
            showValues: true,
            cls: "",
          },
          0,
        ),
        style: { width: 300, height: 200 },
        width: 300,
        height: 200,
      } as AnyNode,
      {
        ...node(
          "tm3",
          "tmleaf",
          {
            label: "Rent",
            line: 3,
            value: 1200,
            total: 1200,
            colour: 0,
            size: 16,
            showValues: true,
            cls: "",
          },
          35,
        ),
        position: { x: 10, y: 35 },
        style: { width: 280, height: 155 },
        width: 280,
        height: 155,
      } as AnyNode,
    ],
    wants: "Rent",
  },
  {
    // The root and one file under it, the line between.
    kind: "treeview",
    nodes: [
      {
        ...node(
          "tv-picture",
          "tvtree",
          {
            label: "",
            picture: {
              w: 120,
              h: 58,
              lines: [{ x1: 5, y1: 29, x2: 5, y2: 43 }],
              descs: [],
              bands: [],
            },
          },
          0,
        ),
        style: { width: 120, height: 58 },
        width: 120,
        height: 58,
      } as AnyNode,
      {
        ...node(
          "tv2",
          "tvnode",
          {
            label: "main.ts",
            line: 2,
            dir: false,
            icon: false,
            desc: "",
            cls: "",
            editable: true,
          },
          29,
        ),
        position: { x: 15, y: 29 },
        style: { width: 70, height: 29 },
        width: 70,
        height: 29,
      } as AnyNode,
    ],
    wants: "main.ts",
  },
  {
    // One set's circle and its name.
    kind: "venn",
    nodes: [
      {
        ...node(
          "vn2",
          "vnset",
          {
            label: "Design",
            sets: ["Design"],
            line: 2,
            size: 20,
            colour: "#4e79a7",
            stroke: "",
            opacity: 0.1,
            ink: "",
            tx: 100,
            ty: 100,
          },
          0,
        ),
        style: { width: 200, height: 200 },
        width: 200,
        height: 200,
      } as AnyNode,
    ],
    wants: "Design",
  },
  {
    // One item's badge in Complex.
    kind: "cynefin",
    nodes: [
      {
        ...node(
          "cf3",
          "cfitem",
          { label: "New market", domain: "complex", line: 3, editable: true },
          0,
        ),
        style: { width: 100, height: 26 },
        width: 100,
        height: 26,
      } as AnyNode,
    ],
    wants: "New market",
  },
  {
    // A rule of one terminal, its markers and track.
    kind: "railroad",
    nodes: [
      {
        ...node(
          "rr0",
          "rrrule",
          {
            label: "digit",
            index: 0,
            definition: 'terminal("0")',
            editable: true,
            drawing: {
              lines: ["M 75 20 L 90 20", "M 130 20 L 135 20"],
              boxes: [{ kind: "terminal", x: 90, y: 1, w: 40, h: 38, text: "0" }],
              markers: [
                { x: 70, y: 20 },
                { x: 140, y: 20 },
              ],
              name: { x: 0, y: 20, text: "digit =" },
              w: 145,
              h: 59,
            },
          },
          0,
        ),
        style: { width: 145, height: 59 },
        width: 145,
        height: 59,
      } as AnyNode,
    ],
    wants: "digit =",
  },
  {
    // One slice: the whole pie, its share on it.
    kind: "pie",
    nodes: [
      {
        ...node(
          "pi2",
          "pislice",
          {
            label: "All",
            value: 1,
            line: 2,
            colour: 0,
            path: "M225,40 A185,185 0 1 1 225,410 A185,185 0 1 1 225,40 Z",
            tx: 225,
            ty: 86,
            share: "100%",
            editable: true,
          },
          0,
        ),
        style: { width: 450, height: 450 },
        width: 450,
        height: 450,
      } as AnyNode,
    ],
    wants: "100%",
  },
  {
    // A title behind one bar.
    kind: "xychart",
    nodes: [
      {
        ...node(
          "xy-picture",
          "xypicture",
          {
            label: "",
            back: {
              texts: [
                {
                  x: 100,
                  y: 20,
                  text: "Monthly sales",
                  size: 20,
                  anchor: "middle",
                  hang: false,
                  rotate: 0,
                  plot: null,
                },
              ],
              paths: [],
              rects: [],
            },
            scale: null,
            horizontal: false,
            editable: true,
            drawn: [1],
          },
          0,
        ),
        style: { width: 200, height: 200 },
        width: 200,
        height: 200,
      } as AnyNode,
      {
        ...node(
          "xy4-0",
          "xybar",
          {
            label: "Jan",
            value: 3,
            line: 4,
            row: 0,
            series: "Sales",
            plot: 0,
            horizontal: false,
            pin: 0,
            rx: 0,
            ry: 0,
            rw: 40,
            rh: 120,
            named: true,
            editable: true,
          },
          0,
        ),
        style: { width: 40, height: 120 },
        width: 40,
        height: 120,
      } as AnyNode,
    ],
    wants: "Monthly sales",
  },
  {
    // One curve, three axes behind it.
    kind: "radar",
    nodes: [
      {
        ...node(
          "rd-picture",
          "rdpicture",
          {
            label: "",
            title: "Grades",
            axes: ["Math", "Science", "English"],
            ticks: 5,
            polygon: false,
            legend: ["Alice"],
            min: 0,
            max: 100,
            drawn: [true],
            editable: true,
          },
          0,
        ),
        style: { width: 700, height: 700 },
        width: 700,
        height: 700,
      } as AnyNode,
      {
        ...node(
          "rdc0",
          "rdcurve",
          { label: "Alice", curve: 0, path: "M350,100 L550,450 L150,450 Z", editable: true },
          0,
        ),
        style: { width: 700, height: 700 },
        width: 700,
        height: 700,
      } as AnyNode,
    ],
    wants: "Science",
  },
  {
    // One task, under its section.
    kind: "journey",
    nodes: [
      {
        ...node(
          "jy4",
          "jytask",
          {
            label: "Make tea",
            line: 4,
            fill: 0,
            score: 5,
            people: [{ name: "Me", colour: 0 }],
            lines: ["Make tea"],
            order: 0,
            editable: true,
          },
          0,
        ),
        style: { width: 150, height: 50 },
        width: 150,
        height: 50,
      } as AnyNode,
    ],
    wants: "Make tea",
  },
];

for (const family of FAMILIES) {
  const markup = renderSvg(family.nodes, family.edges ?? [], family.kind, {
    seqItems: family.items as never,
  });
  const path = join(tmpdir(), `archyne-render-${family.kind}-${process.pid}.svg`);
  await writeFile(path, markup, "utf8");
  await page.goto(pathToFileURL(path).href);
  const seen = await page.evaluate(() => {
    const root = document.querySelector("svg")?.getBoundingClientRect();
    return {
      w: root?.width ?? 0,
      bodies: document.querySelectorAll(
        "[class^='sf'], rect.sf, polygon.sf, rect.c4, path.mmo, rect.kb, rect.sk, g[data-id^='g'] circle, ellipse.sf, g[data-id^='ik'] rect.sf, g[data-id^='em'] rect, g[data-id^='gn'] rect, g[data-id^='wl'] circle, g[data-id^='qd'] circle, g[data-id^='pk'] rect, g[data-id^='tm'] rect, g[data-id^='tv'] text, g[data-id^='vn'] circle, g[data-id^='cf'] rect, g[data-id^='rr'] rect, g[data-id^='pi'] path, g[data-id^='xy'] rect, g[data-id^='rd'] path, g[data-id^='jy'] rect",
      ).length,
      text: document.body?.textContent ?? document.documentElement.textContent ?? "",
    };
  });
  check(
    `${family.kind}: opens as a document with its content in it`,
    seen.w > 0 && seen.bodies > 0 && seen.text.includes(family.wants),
    `width ${seen.w}, ${seen.bodies} bodies, wanted "${family.wants}"`,
  );
}

await browser.close();
console.log(
  failed
    ? "\nstandalone render FAILED"
    : "\nthe SVG stands on its own, outside the app that made it",
);
process.exit(failed ? 1 : 0);
