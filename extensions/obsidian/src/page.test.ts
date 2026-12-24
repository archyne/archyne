import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { pageFor } from "./page";

/**
 * Checked against the app's real `index.html`, as the VS Code extension's
 * rewrite is: the day the page grows a directive this cannot handle, a test
 * says so rather than a blank pane in Obsidian.
 */
const SOURCE = readFileSync(resolve(process.cwd(), "index.html"), "utf8");

// The shape `adapter.getResourcePath` gives: an `app://` origin of its own,
// the file's absolute path, a cache-busting query.
const ORIGIN = "app://97280d22ba1267c2f3f6738cf353e4185097";
const INDEX = `${ORIGIN}/C:/Users/me/My Vault/.obsidian/plugins/archyne/app/index.html?1798114579298`;

const policy = (html: string) =>
  /<meta\s+http-equiv="Content-Security-Policy"[^>]*content="([^"]*)"/is
    .exec(html)![1]
    .replace(/\s+/g, " ");

describe("the app's page, for an Obsidian view", () => {
  const page = pageFor(SOURCE, INDEX);

  it("resolves the app's files from the plugin's folder", () => {
    expect(page).toContain(
      `<base href="${ORIGIN}/C:/Users/me/My Vault/.obsidian/plugins/archyne/app/">`,
    );
  });

  it("lets the page load them under its policy, and its base point there", () => {
    const csp = policy(page);
    expect(csp).toMatch(new RegExp(`script-src [^;]*'self' ${ORIGIN}`));
    expect(csp).toMatch(new RegExp(`base-uri [^;]*${ORIGIN}`));
    expect(csp).not.toContain("base-uri 'none'");
  });

  it("carries the embedding parameters a srcdoc has no query string for", () => {
    const meta = /<meta name="archyne-host" content="([^"]*)">/.exec(page);
    const params = new URLSearchParams(meta![1].replace(/&amp;/g, "&"));
    expect(Object.fromEntries(params)).toEqual({
      embed: "1",
      peer: "parent",
      file: "host",
      styles: "inline",
    });
  });

  it("refuses an address with no origin to add", () => {
    expect(() => pageFor(SOURCE, "index.html")).toThrow();
  });
});
