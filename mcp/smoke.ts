/**
 * End-to-end smoke test: spawns the MCP server over stdio and exercises
 * every tool, including the layout carry-over on rewrite.
 *
 * Run:  npx tsx mcp/smoke.ts            the server from its sources
 *       npx tsx mcp/smoke.ts --built    the one `npx archyne mcp` starts
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";

const root = await mkdtemp(join(tmpdir(), "graph-mcp-"));
const env = process.env as Record<string, string>;
const transport = new StdioClientTransport(
  process.argv.includes("--built")
    ? { command: process.execPath, args: ["bin/archyne.mjs", "mcp", root], env }
    : {
        command: process.platform === "win32" ? "npx.cmd" : "npx",
        args: ["tsx", "mcp/server.ts"],
        env: { ...env, GRAPH_DIR: root },
      },
);
const client = new Client({ name: "smoke", version: "0.0.0" });

function firstText(res: Awaited<ReturnType<Client["callTool"]>>): string {
  const c = (res.content as Array<{ type: string; text?: string }>)[0];
  assert.equal(c.type, "text");
  return c.text ?? "";
}

try {
  await client.connect(transport);

  const tools = await client.listTools();
  const names = tools.tools.map((t) => t.name).sort();
  assert.deepEqual(names, [
    "draw_diagram",
    "edit_diagram",
    "list_diagrams",
    "read_diagram",
    "validate_mermaid",
    "write_diagram",
  ]);
  console.log("✓ tools listed:", names.join(", "));

  // invalid code is rejected
  const bad = await client.callTool({
    name: "validate_mermaid",
    arguments: { code: "flowchart TD\n  a --> --> b\n" },
  });
  assert.equal(bad.isError, true);
  console.log("✓ invalid mermaid rejected");

  // write a diagram with a manual layout
  const v1 = `flowchart TD
  a["Alpha"] --> b{"Beta?"}

%% graph:positions {"a":{"x":100,"y":50},"b":{"x":100,"y":200}}
`;
  const w1 = JSON.parse(
    firstText(
      await client.callTool({
        name: "write_diagram",
        arguments: { path: "demo/flow.mmd", code: v1 },
      }),
    ),
  );
  assert.equal(w1.written, true);
  assert.equal(w1.structure.hasManualLayout, true);
  console.log("✓ diagram written with manual layout");

  // LLM-style rewrite without positions: layout must be carried over
  const v2 = `flowchart TD
  a["Alpha"] --> b{"Beta?"}
  b -->|"yes"| c["Gamma"]
`;
  const w2 = JSON.parse(
    firstText(
      await client.callTool({
        name: "write_diagram",
        arguments: { path: "demo/flow.mmd", code: v2 },
      }),
    ),
  );
  assert.equal(w2.layoutCarriedOver, true);
  const onDisk = await readFile(join(root, "demo", "flow.mmd"), "utf8");
  assert.match(onDisk, /graph:positions/);
  assert.match(onDisk, /"a":\{"x":100,"y":50\}/);
  assert.ok(!/"c":/.test(onDisk), "new node c has no stale position");
  console.log("✓ rewrite without positions carried the old layout over");

  // read it back with structure
  const r = JSON.parse(
    firstText(
      await client.callTool({ name: "read_diagram", arguments: { path: "demo/flow.mmd" } }),
    ),
  );
  assert.equal(r.structure.nodes.length, 3);
  assert.equal(r.structure.edges.length, 2);
  console.log("✓ read_diagram returns code + structure");

  // one line changed, and the layout left where it was
  const e = JSON.parse(
    firstText(
      await client.callTool({
        name: "edit_diagram",
        arguments: {
          path: "demo/flow.mmd",
          operations: [
            { op: "set_label", id: "a", label: "First" },
            { op: "append", text: "  c --> d[Delta]" },
          ],
        },
      }),
    ),
  );
  assert.equal(e.code, await readFile(join(root, "demo", "flow.mmd"), "utf8"));
  assert.match(e.code, /a\["First"\] --> b\{"Beta\?"\}/);
  assert.match(e.code, /c --> d\[Delta\]\n\n%% graph:positions/);
  console.log("✓ edit_diagram changes a label and adds a node");

  const refused = await client.callTool({
    name: "edit_diagram",
    arguments: { path: "demo/flow.mmd", operations: [{ op: "append", text: "a --> --> b" }] },
  });
  assert.equal(refused.isError, true);
  assert.equal(e.code, await readFile(join(root, "demo", "flow.mmd"), "utf8"));
  console.log("✓ an edit that would break the file is refused, and nothing written");

  // a picture, returned and kept
  const drawn = await client.callTool({
    name: "draw_diagram",
    arguments: { path: "demo/flow.mmd", save_as: "demo/flow.png" },
  });
  const [picture] = drawn.content as Array<{ type: string; data: string; mimeType: string }>;
  assert.equal(picture.mimeType, "image/png");
  const png = Buffer.from(picture.data, "base64");
  assert.equal(png.subarray(1, 4).toString(), "PNG");
  assert.ok(png.readUInt32BE(16) > 200 && png.length > 4000, "a picture with something in it");
  assert.deepEqual(await readFile(join(root, "demo", "flow.png")), png);
  console.log("✓ draw_diagram returns a PNG, and keeps it");

  for (const name of ["flow.pptx", "flow.drawio"]) {
    const made = await client.callTool({
      name: "draw_diagram",
      arguments: { path: "demo/flow.mmd", save_as: `demo/${name}` },
    });
    assert.notEqual(made.isError, true, JSON.stringify(made.content).slice(0, 300));
  }
  const deck = await readFile(join(root, "demo", "flow.pptx"));
  assert.equal(deck.subarray(0, 2).toString(), "PK");
  assert.ok(deck.includes("ppt/slides/slide1.xml"));
  const drawio = await readFile(join(root, "demo", "flow.drawio"), "utf8");
  assert.match(drawio, /source="a" target="b"/);
  console.log("✓ and keeps it as a slide or a draw.io page");

  // listing
  const l = JSON.parse(
    firstText(await client.callTool({ name: "list_diagrams", arguments: {} })),
  );
  assert.deepEqual(l.diagrams, [join("demo", "flow.mmd")]);
  console.log("✓ list_diagrams finds the file");

  // path escape is refused
  const esc = await client.callTool({
    name: "read_diagram",
    arguments: { path: "../outside.mmd" },
  });
  assert.equal(esc.isError, true);
  const out = await client.callTool({
    name: "draw_diagram",
    arguments: { path: "demo/flow.mmd", save_as: "../outside.png" },
  });
  assert.equal(out.isError, true);
  console.log("✓ path traversal refused");

  console.log("\nAll MCP smoke checks passed.");
} finally {
  await client.close().catch(() => {});
  await rm(root, { recursive: true, force: true });
}
