/**
 * What `npm publish` would send, installed and started as a stranger would.
 *
 * Everything else tests the checkout, where every dependency is at hand: an
 * import the build forgot, or a file `files` leaves out, works here and fails
 * on the machine of whoever runs `npx archyne`. So the package is packed,
 * installed in an empty folder without a network, and asked for both the
 * things it does.
 *
 * Run:  npm run build && npm run test:package
 */
import assert from "node:assert/strict";
import { execSync, spawn } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = readFileSync(join(root, "package.json"), "utf8");
const home = mkdtempSync(join(tmpdir(), "archyne-package-"));
const quiet = { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] };

/** The answer of the server to each request, in the order they were sent. */
async function ask(child, requests) {
  const answers = [];
  let text = "";
  const all = new Promise((done, fail) => {
    child.on("exit", (code) => fail(new Error(`the server stopped (${code})`)));
    setTimeout(() => fail(new Error("no answer in 30 seconds")), 30_000).unref();
    child.stdout.on("data", (chunk) => {
      text += chunk;
      const lines = text.split("\n");
      text = lines.pop();
      // Anything that is not the protocol would break a client here.
      answers.push(...lines.map((l) => JSON.parse(l)));
      if (answers.length === requests.filter((r) => r.id).length) done(answers);
    });
  });
  for (const r of requests) child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...r }) + "\n");
  return all;
}

try {
  execSync(`npm pack --pack-destination "${home}"`, { ...quiet, cwd: root });
  const tarball = join(
    home,
    readdirSync(home).find((f) => f.endsWith(".tgz")),
  );
  assert.equal(readFileSync(join(root, "package.json"), "utf8"), manifest);
  const size = (statSync(tarball).size / 1e6).toFixed(0);
  console.log(`✓ packed, ${size} MB to download, and package.json is as it was`);

  const app = join(home, "app");
  mkdirSync(app);
  writeFileSync(join(app, "package.json"), '{"private":true}');
  execSync(`npm install --offline --no-audit --no-fund "${tarball}"`, {
    ...quiet,
    cwd: app,
  });
  const installed = readdirSync(join(app, "node_modules")).filter((n) => !n.startsWith("."));
  assert.deepEqual(installed, ["archyne"]);
  console.log("✓ installed without a network, and nothing else with it");

  const bin = join(app, "node_modules", "archyne", "bin", "archyne.mjs");
  const sbom = JSON.parse(readFileSync(join(bin, "..", "..", "sbom.json"), "utf8"));
  assert.ok(sbom.components.some((c) => c.name === "mermaid"));
  console.log("✓ it says what it carries");

  const mcp = spawn(process.execPath, [bin, "mcp"], {
    cwd: app,
    stdio: ["pipe", "pipe", "inherit"],
  });
  const [hello, drawn] = await ask(mcp, [
    {
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "check", version: "0" },
      },
    },
    { method: "notifications/initialized" },
    {
      id: 2,
      method: "tools/call",
      params: { name: "draw_diagram", arguments: { code: "flowchart TD\n  a --> b\n" } },
    },
  ]);
  mcp.removeAllListeners("exit").kill();
  assert.equal(hello.result.serverInfo.version, JSON.parse(manifest).version);
  assert.equal(drawn.result.content[0].mimeType, "image/png");
  console.log("✓ `archyne mcp` draws a diagram");

  const port = 4291;
  const editor = spawn(process.execPath, [bin, "--no-open", "--port", String(port)], {
    cwd: app,
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((done, fail) => {
    editor.stdout.once("data", done);
    editor.on("exit", (code) => fail(new Error(`the editor stopped (${code})`)));
  });
  const page = await fetch(`http://127.0.0.1:${port}/`);
  editor.removeAllListeners("exit").kill();
  assert.match(await page.text(), /<div id="root">/);
  console.log("✓ `archyne` serves the editor");
} finally {
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
