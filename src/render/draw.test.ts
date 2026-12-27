import { describe, expect, it } from "vitest";
import { registerIconPacks, render } from "./mermaid";

/** The published renderer's own `render`, with no pack registered but these. */
describe("a document drawn by the package", () => {
  it("has the icons and the formulas of its labels, as the editor does", async () => {
    const { svg, problems } = await render(
      'flowchart LR\n a["fa:fa-user Me"] -->|"$$x^2$$"| b["$$\\frac{a}{b}$$"]',
    );
    expect(problems).toEqual([]);
    expect(svg).toMatch(/<g class="t"><g><svg[^>]*viewBox/);
    expect(svg.match(/scale\(0\.1\d+\)/g)).toHaveLength(2);
    expect(svg).not.toMatch(/fa:fa|\$\$/);
  });

  it("has the built-in icons, and those the document carries", async () => {
    const { svg, problems } = await render(
      "architecture-beta\n service a(database)[DB]\n service b(custom:mine)[Mine]\n" +
        '%% graph:icons {"mine":"<svg viewBox=\\"0 0 7 7\\"><path d=\\"M1 1h5v5z\\"/></svg>"}\n',
    );
    expect(problems).toEqual([]);
    expect(svg).toContain("M1 1h5v5z");
    expect(svg).toContain("<ellipse");
  });

  it("says what it could not draw, and draws the rest", async () => {
    const { svg, problems } = await render(
      'flowchart LR\n a["fa:fa-usr Me"] --> b["$$\\fraz{a}{b}$$"]',
    );
    expect(svg).toContain("Me");
    expect(problems).toEqual([
      {
        kind: "icon",
        source: "fa:usr",
        message: expect.stringMatching(/no Font Awesome icon.*Did you mean fa:fa-user/),
      },
      {
        kind: "formula",
        source: "\\fraz{a}{b}",
        message: "Undefined control sequence: \\fraz. Did you mean \\frac?",
      },
    ]);
  });

  const service = (icon: string) => render(`architecture-beta\n service a(${icon})[S]\n`);
  const said = async (icon: string) => (await service(icon)).problems.map((p) => p.message);
  const pack = (d: string) => ({ prefix: "x", icons: { one: { body: `<path d="${d}"/>` } } });

  it("draws from the packs it is given, and says which one is missing", async () => {
    expect(await said("logos:one")).toEqual([
      "No icon pack called logos is registered: add it with registerIconPacks.",
    ]);
    // Mermaid's two shapes: the icons, or how to get them.
    let asked = 0;
    const loader = async () => (asked++, pack("M2 2"));
    registerIconPacks([
      { name: "logos", loader },
      { name: "mine", icons: pack("M3 3") },
    ]);
    expect(asked).toBe(0);
    expect((await service("logos:one")).svg).toContain("M2 2");
    expect((await service("mine:one")).svg).toContain("M3 3");
    await service("logos:one");
    expect(asked).toBe(1);
    expect(await said("logos:nope")).toEqual(["There is no icon by this name."]);
    registerIconPacks([{ name: "logos", icons: pack("M4 4") }]);
    expect((await service("logos:one")).svg).toContain("M4 4");
  });

  it("tells a pack that could not be fetched from a wrong name, and asks again", async () => {
    let online = false;
    const loader = async () => {
      if (!online) throw new Error("offline");
      return pack("M5 5");
    };
    registerIconPacks([{ name: "carbon", loader }]);
    expect(await said("carbon:one")).toEqual([
      "The icon pack carbon could not be loaded: offline",
    ]);
    online = true;
    expect((await service("carbon:one")).svg).toContain("M5 5");
  });

  it("has Azure's icons with an import of their own", async () => {
    expect((await said("azure:virtual-networks"))[0]).toContain(
      'import "archyne-render/azure"',
    );
    await import("./azure");
    expect(await said("azure:virtual-networks")).toEqual([]);
  });

  it("uses the markup it is given, and looks for nothing in its place", async () => {
    const { svg, problems } = await render('flowchart LR\n a["fa:fa-usr Me"]', {
      icons: { "fa:usr": '<svg viewBox="0 0 3 3"><path d="M9 9"/></svg>' },
    });
    expect(problems).toEqual([]);
    expect(svg).toContain("M9 9");
  });
});
