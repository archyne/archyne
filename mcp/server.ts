/**
 * MCP server exposing Archyne's mermaid diagrams to LLM agents.
 *
 * Diagrams are plain .mmd files under GRAPH_DIR (default: cwd). Agents can
 * list, read, validate, draw, edit and write them; writes are parser-validated, and a
 * rewrite that drops the %% graph:positions line inherits the old manual
 * layout for nodes that still exist.
 *
 * Run:  npx tsx mcp/server.ts
 */
// First: it makes the globals that the rest reads as it is loaded.
import "./dom.ts";

const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");
const { z } = await import("zod");
const path = await import("node:path");
const fs = await import("node:fs/promises");
const { parseDiagram } = await import("../src/model/diagram.ts");
const { readPositions } = await import("../src/model/positions.ts");
const { carriedOver, edited, operation } = await import("./edit.ts");
// The vendors' icons, so that a picture has the ones the editor draws.
await import("../src/iconPacks.ts");
const { render } = await import("../src/render/fromCode.ts");

const ROOT = path.resolve(process.env.GRAPH_DIR ?? process.cwd());
const SKIP_DIRS = new Set(["node_modules", "dist", ".git"]);

function resolveSafe(rel: string): string {
  const abs = path.resolve(ROOT, rel);
  if (abs !== ROOT && !abs.startsWith(ROOT + path.sep)) {
    throw new Error(`Path escapes the diagram root (${ROOT}): ${rel}`);
  }
  return abs;
}

async function listMmd(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) out.push(...(await listMmd(path.join(dir, entry.name))));
    } else if (entry.name.endsWith(".mmd")) {
      out.push(path.relative(ROOT, path.join(dir, entry.name)));
    }
  }
  return out;
}

async function structureOf(code: string) {
  const parsed = await parseDiagram(code);
  return {
    kind: parsed.kind,
    direction: parsed.direction,
    nodes: parsed.nodes.map((n) => ({
      id: n.id,
      type: n.type,
      parent: n.parentId,
      ...n.data,
      direction: undefined,
      // A git graph's commits each carry the file they came from, for the
      // canvas to write back into; a caller has the file already.
      doc: undefined,
    })),
    edges: parsed.edges.map((e) => ({
      source: e.source,
      target: e.target,
      ...e.data,
    })),
    hasManualLayout: readPositions(code) !== null,
  };
}

/** One change to the files at a time: two edits of a file would lose the first. */
let last: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = last.then(work, work);
  last = next.catch(() => {});
  return next;
}

function text(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: typeof data === "string" ? data : JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorText(err: unknown) {
  return {
    isError: true,
    content: [
      { type: "text" as const, text: err instanceof Error ? err.message : String(err) },
    ],
  };
}

/**
 * Read from the manifest rather than written here. This string is what an MCP
 * client records and reports as the server it talked to, and a second copy of
 * a version number is a copy that stops being true — this one said 0.1.0
 * across three releases.
 */
const { version } = JSON.parse(
  await fs.readFile(new URL("../package.json", import.meta.url), "utf8"),
) as { version: string };

const server = new McpServer({ name: "archyne", version });

server.registerTool(
  "list_diagrams",
  {
    title: "List diagrams",
    description: `List all mermaid diagram files (.mmd) under the diagram root (${ROOT}).`,
    inputSchema: {},
  },
  async () => text({ root: ROOT, diagrams: await listMmd(ROOT) }),
);

server.registerTool(
  "read_diagram",
  {
    title: "Read diagram",
    description:
      "Read a .mmd diagram file. Returns the raw mermaid source plus a parsed structural summary (nodes, edges, groups). The %% graph:positions comment holds the user's manual layout — preserve it verbatim unless you intend to move nodes.",
    inputSchema: { path: z.string().describe("Path relative to the diagram root") },
  },
  async ({ path: rel }) => {
    try {
      const code = await fs.readFile(resolveSafe(rel), "utf8");
      return text({ path: rel, code, structure: await structureOf(code) });
    } catch (err) {
      return errorText(err);
    }
  },
);

server.registerTool(
  "validate_mermaid",
  {
    title: "Validate mermaid code",
    description:
      "Validate mermaid diagram code without writing anything. Returns the parsed structure, or the parse error. Covers every family Archyne edits on its canvas: flowchart, stateDiagram-v2, erDiagram, classDiagram, sequenceDiagram, C4, architecture-beta, requirementDiagram, mindmap, timeline, kanban, gantt, pie, gitGraph and the rest. A type mermaid can render but Archyne has no canvas for is reported as an error here, because this tool answers with structure rather than with a yes.",
    inputSchema: { code: z.string().describe("Mermaid diagram source") },
  },
  async ({ code }) => {
    try {
      return text({ valid: true, structure: await structureOf(code) });
    } catch (err) {
      return errorText(err);
    }
  },
);

server.registerTool(
  "write_diagram",
  {
    title: "Write diagram",
    description:
      "Create or overwrite a .mmd diagram file. The code is validated with mermaid's parser first — invalid code is rejected and nothing is written. The %% graph: lines at the end of a file hold what the user arranged by hand: places, corners, looks, locks, icons. Those the new code leaves out are carried over for the nodes and edges that still exist. To change part of a file, prefer edit_diagram.",
    inputSchema: {
      path: z.string().describe("Path relative to the diagram root, e.g. docs/flow.mmd"),
      code: z.string().describe("Complete mermaid diagram source"),
    },
  },
  ({ path: rel, code }) =>
    inTurn(async () => {
      try {
        const abs = resolveSafe(rel);
        const parsed = await parseDiagram(code); // validate before touching disk
        const existing = await fs.readFile(abs, "utf8").catch(() => null);
        const finalCode = existing === null ? code : carriedOver(existing, code, parsed);
        await fs.mkdir(path.dirname(abs), { recursive: true });
        await fs.writeFile(abs, finalCode, "utf8");
        return text({
          path: rel,
          written: true,
          layoutCarriedOver: finalCode !== code,
          structure: await structureOf(finalCode),
        });
      } catch (err) {
        return errorText(err);
      }
    }),
);

server.registerTool(
  "edit_diagram",
  {
    title: "Edit diagram",
    description:
      "Change part of a .mmd file and leave the rest as it is: comments, spelling, layout. Prefer it to write_diagram for anything short of a new diagram. The operations are applied in order, each to the result of the one before, and all or none: if one fails, or what they leave is not valid mermaid, nothing is written. In a diagram whose nodes have no ids of their own (a pie, a gantt, a timeline) an id is the node's place, and changes when one before it is removed. Returns the file as it now is.",
    inputSchema: {
      path: z.string().describe("Path relative to the diagram root"),
      operations: z.array(operation).min(1),
    },
  },
  ({ path: rel, operations }) =>
    inTurn(async () => {
      try {
        const abs = resolveSafe(rel);
        const before = await fs.readFile(abs, "utf8");
        const code = await edited(before, operations);
        if (code !== before) await fs.writeFile(abs, code, "utf8");
        return text({ path: rel, written: code !== before, code });
      } catch (err) {
        return errorText(err);
      }
    }),
);

server.registerTool(
  "draw_diagram",
  {
    title: "Draw diagram",
    description:
      "See a diagram: returns a PNG of a .mmd file, or of mermaid code that is not in a file yet, drawn as Archyne draws it, with the user's layout. Use it to check what you wrote: labels that are cut, nodes that overlap, a link that goes the wrong way. Give save_as to also keep the picture as a .png or .svg file, or the diagram as a .pptx slide or a .drawio page: shapes and connectors that can be edited there.",
    inputSchema: {
      path: z.string().optional().describe("Path relative to the diagram root"),
      code: z.string().optional().describe("Mermaid source, instead of a path"),
      theme: z.enum(["light", "dark"]).default("light"),
      save_as: z
        .string()
        .regex(/\.(png|svg|pptx|drawio)$/i, "a .png, .svg, .pptx or .drawio file")
        .optional()
        .describe(
          "Where to keep the picture or the editable file, relative to the diagram root",
        ),
    },
  },
  async ({ path: rel, code, theme, save_as }) => {
    try {
      if ((rel === undefined) === (code === undefined)) {
        throw new Error("Give either a path or code.");
      }
      const source = code ?? (await fs.readFile(resolveSafe(rel!), "utf8"));
      const { svg, width, height, problems } = await render(source, { theme });
      const { toPng } = await import("./picture.ts");
      const { png, scale, missingFonts } = await toPng(svg, { width, height });
      if (save_as) {
        const abs = resolveSafe(save_as);
        await fs.mkdir(path.dirname(abs), { recursive: true });
        const kind = path.extname(save_as).slice(1).toLowerCase();
        const { officeFile } = await import("./office.ts");
        await fs.writeFile(
          abs,
          kind === "svg"
            ? svg
            : kind === "png"
              ? png
              : await officeFile(kind === "pptx" ? "pptx" : "drawio", source, theme, save_as),
        );
      }
      const about = {
        width: Math.round(width),
        height: Math.round(height),
        scale: Number(scale.toFixed(2)),
        ...(save_as ? { saved: save_as } : {}),
        ...(problems.length > 0 ? { problems } : {}),
        ...(missingFonts
          ? { note: "This computer has no font for some of the characters: they are left out." }
          : {}),
      };
      return {
        content: [
          {
            type: "image" as const,
            data: Buffer.from(png).toString("base64"),
            mimeType: "image/png",
          },
          { type: "text" as const, text: JSON.stringify(about) },
        ],
      };
    } catch (err) {
      return errorText(err);
    }
  },
);

await server.connect(new StdioServerTransport());
console.error(`archyne MCP server ready — diagram root: ${ROOT}`);
