/**
 * The globals of a page, for the code of the editor that this server runs:
 * Mermaid's parser wants a window as its module is read, so this is imported
 * before any of it.
 */
import { JSDOM, VirtualConsole } from "jsdom";

// No console of its own: jsdom says there what it does not implement, a canvas
// to measure text on above all, and the renderer has its own table for that.
const { window } = new JSDOM("<!DOCTYPE html><html><body></body></html>", {
  // An address, without which a page has no localStorage. Nothing is fetched.
  url: "http://localhost/",
  virtualConsole: new VirtualConsole(),
});
const g = globalThis as Record<string, unknown>;
g.window = window;
g.document = window.document;
g.DOMParser = window.DOMParser;
g.XMLSerializer = window.XMLSerializer;
g.Node = window.Node;
g.localStorage = window.localStorage;
g.sessionStorage = window.sessionStorage;
