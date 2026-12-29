import { afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  ARCHYNE,
  drawingOf,
  loadDrawing,
  lookOf,
  onPaper,
  setUsualLook,
  themeSaid,
} from "./drawingTheme";
import { THEMES } from "./themes";
import { withLookSaid, withSetting } from "./writeDrawing";
import { diagramFont } from "./fonts";

const BODY = "flowchart LR\n  a --> b\n";

beforeAll(async () => {
  await loadDrawing(`---\nconfig:\n  theme: dark\n---\n${BODY}`);
});

describe("the theme a file says", () => {
  it("is none until it is said", () => {
    expect(drawingOf(BODY)).toBeUndefined();
    expect(drawingOf(`---\ntitle: Orders\n---\n${BODY}`)).toBeUndefined();
  });

  it("is read from the settings, in either way of writing them", () => {
    expect(themeSaid(`---\nconfig:\n  theme: forest\n---\n${BODY}`)).toBe("forest");
    expect(themeSaid(`---\nconfig: { look: handDrawn, theme: "neutral" }\n---\n${BODY}`)).toBe(
      "neutral",
    );
  });

  it("is not a word of the title, nor of what follows the settings", () => {
    expect(themeSaid(`---\ntitle: "theme: dark"\n---\n${BODY}`)).toBeUndefined();
    expect(
      themeSaid(`---\nconfig:\n  look: classic\ntitle: "a, theme: dark"\n---\n${BODY}`),
    ).toBeUndefined();
  });

  it("leaves one we do not know in Archyne's own colours", () => {
    expect(drawingOf(`---\nconfig:\n  theme: ours\n---\n${BODY}`)).toBeUndefined();
    expect(drawingOf(`---\nconfig:\n  theme: constructor\n---\n${BODY}`)).toBeUndefined();
  });
});

describe("writing it", () => {
  it("adds, changes and takes away, and leaves no empty settings behind", () => {
    const dark = withSetting(BODY, "theme", "dark");
    expect(dark).toBe(`---\nconfig:\n  theme: dark\n---\n${BODY}`);
    const both = withSetting(dark, "look", "handDrawn");
    expect(drawingOf(both)).toEqual({ theme: THEMES.dark, sketch: true });
    expect(themeSaid(withSetting(both, "theme", "forest"))).toBe("forest");
    expect(withSetting(withSetting(both, "look", null), "theme", null)).toBe(BODY);
    expect(withSetting(BODY, "theme", null)).toBe(BODY);
  });

  it("keeps what else the file says, and how its lines end", () => {
    const file = `---\r\ntitle: Orders\r\nconfig:\r\n  fontFamily: Verdana\r\n---\r\nflowchart LR\r\n  a\r\n`;
    const said = withSetting(file, "theme", "neutral");
    expect(said).toContain("title: Orders\r\n");
    expect(said).toContain("  fontFamily: Verdana\r\n");
    expect(said.replaceAll("\r\n", "")).not.toContain("\n");
    expect(withSetting(said, "theme", null)).toBe(file);
  });

  it("writes into settings kept on one line", () => {
    const file = `---\nconfig: { theme: dark, fontFamily: Verdana }\n---\n${BODY}`;
    const forest = withSetting(file, "theme", "forest");
    expect(themeSaid(forest)).toBe("forest");
    expect(forest).toContain("fontFamily: Verdana");
    expect(forest.match(/config:/g)).toHaveLength(1);
    const plain = withSetting(file, "theme", null);
    expect(themeSaid(plain)).toBeUndefined();
    expect(plain).toContain("fontFamily: Verdana");
    const hand = withSetting(file, "look", "handDrawn");
    expect(drawingOf(hand)).toEqual({ theme: THEMES.dark, sketch: true });
    const only = `---\nconfig: { theme: dark }\n---\n${BODY}`;
    expect(withSetting(only, "theme", null)).toBe(BODY);
    expect(hand.match(/config:/g)).toHaveLength(1);
  });
});

describe("said in an init directive", () => {
  const file = `%%{init: {'theme': 'dark', 'themeVariables': {'primaryColor': '#fff'}}}%%\n${BODY}`;

  it("is read, and has the last word over the front matter", () => {
    expect(themeSaid(file)).toBe("dark");
    expect(themeSaid(`---\nconfig:\n  theme: forest\n---\n${file}`)).toBe("dark");
    expect(themeSaid(`%%{init: {"themeVariables": {"a": "b"}}}%%\n${BODY}`)).toBeUndefined();
  });

  it("is changed and taken away there", () => {
    expect(withSetting(file, "theme", "forest")).toBe(file.replace("dark", "forest"));
    expect(withSetting(file, "theme", null)).toBe(file.replace("'theme': 'dark', ", ""));
    expect(withSetting(`%%{init: {"look": "x", "theme": "dark"}}%%\n`, "theme", null)).toBe(
      `%%{init: {"look": "x"}}%%\n`,
    );
  });
});

describe("the look of all of a user's diagrams", () => {
  afterEach(() => setUsualLook({ theme: ARCHYNE, sketch: false }));

  it("is that of a file that says none, its font with it", () => {
    setUsualLook({ theme: "default", sketch: true });
    expect(drawingOf(BODY)).toEqual({ theme: THEMES.default, sketch: true });
    expect(diagramFont(BODY)).toContain("Segoe Print");
  });

  it("gives way to what the file says, Archyne's own among it", () => {
    setUsualLook({ theme: "default", sketch: true });
    expect(lookOf(withSetting(BODY, "theme", "forest"))).toEqual({
      theme: "forest",
      sketch: true,
    });
    const own = withSetting(withSetting(BODY, "theme", ARCHYNE), "look", "classic");
    expect(drawingOf(own)).toBeUndefined();
    expect(diagramFont(own)).toBeUndefined();
  });

  it("is said in a file handed to somebody else, where it does not say its own", () => {
    expect(withLookSaid(BODY)).toBe(BODY);
    setUsualLook({ theme: "neutral", sketch: true });
    const handed = withLookSaid(BODY);
    const dark = withLookSaid(withSetting(BODY, "theme", "dark"));
    setUsualLook({ theme: ARCHYNE, sketch: false });
    expect(lookOf(handed)).toEqual({ theme: "neutral", sketch: true });
    expect(lookOf(dark)).toEqual({ theme: "dark", sketch: true });
  });
});

describe("what goes with it", () => {
  it("writes by hand too, unless a font is said", () => {
    const hand = withSetting(BODY, "look", "handDrawn");
    expect(diagramFont(hand)).toContain("Segoe Print");
    expect(
      diagramFont(`---\nconfig:\n  look: handDrawn\n  fontFamily: Verdana\n---\n${BODY}`),
    ).toMatch(/^"?Verdana/);
  });

  it("gives a white page the light colours", () => {
    expect(onPaper({ theme: THEMES.dark, sketch: false })).toBeUndefined();
    expect(onPaper({ theme: THEMES.dark, sketch: true })).toEqual({ sketch: true });
    expect(onPaper({ theme: THEMES.forest, sketch: false })?.theme).toBe(THEMES.forest);
  });
});
