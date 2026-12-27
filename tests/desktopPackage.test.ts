import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The installed app has only the packages electron-builder.yml names. One more
 * `require` in desktop/ works from the checkout, and stops the app from opening
 * on the computer of whoever installs it.
 */
describe("the desktop app's packages", () => {
  const root = join(__dirname, "..");
  const packed = readFileSync(join(root, "electron-builder.yml"), "utf8");

  it("are all in the installer", () => {
    const required = readdirSync(join(root, "desktop"))
      .filter((f) => f.endsWith(".cjs"))
      .flatMap((f) => [
        ...readFileSync(join(root, "desktop", f), "utf8").matchAll(/require\("([^"]+)"\)/g),
      ])
      .map((m) => m[1])
      .filter((name) => name !== "electron" && !/^(node:|\.)/.test(name));
    expect(required).toContain("fflate");
    for (const name of required) expect(packed).toContain(`- node_modules/${name}/**`);
  });
});
