/**
 * `npx archyne mcp [folder]`: the MCP server, for an agent to list, read, check
 * and write the diagrams of a folder.
 *
 * Built into one self-contained folder by scripts/build-mcp.mjs, Mermaid's
 * parser included, so that starting it installs nothing: a client gives a
 * server a few seconds to answer before it calls it broken.
 */
import { stat } from "node:fs/promises";
import { resolve } from "node:path";

const args = process.argv.slice(3);

if (args.includes("--help") || args.includes("-h")) {
  console.log(`archyne mcp — the diagrams of a folder, for an agent

  npx archyne mcp [folder]

The folder is the one the server is started in, unless one is given here or in
GRAPH_DIR. The server speaks the Model Context Protocol on its standard input
and output: it is for a client to start, not for a person.

  claude mcp add archyne -- npx -y archyne mcp

It makes no network requests, and reads and writes nothing outside the folder.`);
  process.exit(0);
}

const folder = args.find((a) => !a.startsWith("-"));
if (folder) process.env.GRAPH_DIR = resolve(folder);
const root = process.env.GRAPH_DIR ?? process.cwd();
if (!(await stat(root).catch(() => null))?.isDirectory()) {
  console.error(`Not a folder: ${root}`);
  process.exit(1);
}

const server = new URL("../dist-mcp/server.mjs", import.meta.url);
if (!(await stat(server).catch(() => null))) {
  console.error(
    "The MCP server is not built.\n" +
      "If you are running from a git checkout, run `npm run build:mcp` first.",
  );
  process.exit(1);
}
await import(server.href);
