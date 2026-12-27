#!/usr/bin/env node
/**
 * `npx archyne` opens the editor; `npx archyne mcp` is the server an agent
 * talks to. Two files, because the second must print nothing of its own: its
 * standard output is the protocol.
 */
await import(process.argv[2] === "mcp" ? "./mcp.mjs" : "./serve.mjs");
