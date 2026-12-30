import { describe, expect, it } from "vitest";
import { setting, withSettingAt } from "./settings";

const PIE1 = ["themeVariables", "pie1"];
const BODY = 'pie\n  "a" : 1\n';

/** Every way a config is written. */
const FILES: Record<string, string> = {
  none: BODY,
  title: `---\ntitle: Pets\n---\n${BODY}`,
  "an empty config": `---\nconfig:\n---\n${BODY}`,
  "a theme": `---\nconfig:\n  theme: forest\n---\n${BODY}`,
  "variables, four deep": `---\nconfig:\n    themeVariables:\n        fontFamily: Georgia\n        pie2: "#222222"\n    theme: base\ntitle: Pets\n---\n${BODY}`,
  "a family's own": `---\nconfig:\n  pie:\n    donutHole: 0.4\n  themeVariables:\n    xyChart:\n      backgroundColor: "#fff"\n---\n${BODY}`,
  braces: `---\nconfig: { theme: base, themeVariables: { pie2: "#222222" } }\n---\n${BODY}`,
  "empty braces": `---\nconfig: {}\n---\n${BODY}`,
  "variables between braces": `---\nconfig:\n  themeVariables: { "pie2": '#222222' }\n---\n${BODY}`,
  "notes and gaps": `---\n# mine\nconfig: # all of it\n  # the look\n  theme: base # plain\n\n  themeVariables:\n    # one\n    pie2: '#222222' # grey\n---\n${BODY}`,
  "a list": `---\nconfig:\n  secure:\n    - theme\n    - look\n  theme: base\n---\n${BODY}`,
};

describe("a setting of the file's config", () => {
  for (const [name, code] of Object.entries(FILES)) {
    it(`is written, changed and taken out: ${name}`, () => {
      const one = withSettingAt(code, PIE1, "#ff0000");
      expect(setting(one, PIE1)).toBe("#ff0000");
      // With all there was still there.
      for (const path of [["theme"], ["themeVariables", "pie2"], ["pie", "donutHole"]]) {
        expect(setting(one, path)).toBe(setting(code, path));
      }
      const two = withSettingAt(one, PIE1, "#00ff00");
      expect(two).toBe(one.replace("#ff0000", "#00ff00"));
      const gone = withSettingAt(two, PIE1, null);
      expect(setting(gone, PIE1)).toBeUndefined();
      // But for a config that had nothing in it, which goes too.
      expect(gone).toBe(/an empty config|empty braces/.test(name) ? BODY : code);
    });
  }

  it("is written among those of its own kind", () => {
    expect(
      withSettingAt(
        FILES["a theme"],
        ["themeVariables", "xyChart", "plotColorPalette"],
        "#1, #2",
      ),
    ).toBe(
      `---\nconfig:\n  theme: forest\n  themeVariables:\n    xyChart:\n      plotColorPalette: "#1, #2"\n---\n${BODY}`,
    );
  });

  it("by a name that is not a word, in quotes", () => {
    const path = ["sankey", "nodeColors", 'Coal: "raw"'];
    const code = withSettingAt("sankey-beta\na,b,1\n", path, "#ff0000");
    expect(code).toContain('\n      "Coal: \\"raw\\"": "#ff0000"\n');
    expect(setting(code, path)).toBe("#ff0000");
    expect(withSettingAt(code, path, null)).toBe("sankey-beta\na,b,1\n");
  });

  it("is that of the directive, which has the last word", () => {
    const code = `---\nconfig:\n  themeVariables:\n    pie1: "#111111"\n---\n%%{init: {"theme": "base", "themeVariables": {"pie1": "#ff0000", "pie2": "#222222"}}}%%\n${BODY}`;
    expect(setting(code, PIE1)).toBe("#ff0000");
    const changed = withSettingAt(code, PIE1, "#00ff00");
    expect(changed).toBe(code.replace("#ff0000", "#00ff00"));
    const gone = withSettingAt(code, PIE1, null);
    expect(setting(gone, PIE1)).toBeUndefined();
    expect(gone).toBe(
      `%%{init: {"theme": "base", "themeVariables": {"pie2": "#222222"}}}%%\n${BODY}`,
    );
  });

  it("keeps the ends of the lines", () => {
    const code = FILES["a theme"].replace(/\n/g, "\r\n");
    const one = withSettingAt(code, PIE1, "#ff0000");
    expect(one.replace(/\r\n/g, "")).not.toContain("\n");
    expect(withSettingAt(one, PIE1, null)).toBe(code);
  });
});
