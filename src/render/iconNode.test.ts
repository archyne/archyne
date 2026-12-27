import { describe, expect, it } from "vitest";
import { registerIconPacks, render } from "./mermaid";
import { iconLayout, measureNode } from "../measureNode";
import { parseDiagram, serializeDiagram } from "../model/diagram";
import type { ShapeNode } from "../model/types";
import { labelIconPacks } from "../labelIcons";
import { iconWithin } from "./iconNode";

const BLOB = "M5 5h9v9z";
registerIconPacks([
  { name: "mine", icons: { prefix: "mine", icons: { blob: { body: `<path d="${BLOB}"/>` } } } },
]);

const nodeOf = async (meta: string) =>
  (await parseDiagram(`flowchart LR\n  a@{ ${meta} }\n`)).nodes[0] as ShapeNode;
const svgOf = async (code: string, theme: "light" | "dark" = "light") =>
  new DOMParser().parseFromString((await render(code, { theme })).svg, "image/svg+xml");
const nodeIn = (doc: Document) => doc.querySelector('[data-id="a"]')!;

describe("a flowchart node that is an icon", () => {
  it("is drawn: the icon, and its name, and no box", async () => {
    const a = nodeIn(await svgOf('flowchart LR\n a@{ icon: "mine:blob", label: "Blob" }'));
    expect(a.querySelector("svg path")?.getAttribute("d")).toBe(BLOB);
    expect(a.textContent).toContain("Blob");
    expect(a.querySelector(".sf")).toBeNull();
  });

  it.each([
    ["circle", "ellipse", 108],
    ["rounded", "rect", 63],
    ["square", "rect", 63],
  ])("stands on a plate when it has a form: %s", async (form, tag, plate) => {
    const meta = `icon: "mine:blob", form: "${form}", label: "Blob"`;
    expect(iconLayout((await nodeOf(meta)).data).plate).toBe(plate);
    const a = nodeIn(await svgOf(`flowchart LR\n a@{ ${meta} }`));
    expect(a.querySelectorAll(".sf")).toHaveLength(1);
    expect(a.querySelector(tag)).not.toBeNull();
  });

  it("is as large as what it shows, and keeps the size the file gives it", async () => {
    const plain = measureNode(await nodeOf('icon: "mine:blob"'));
    expect(plain).toEqual({ width: 64, height: 60 });
    const large = measureNode(await nodeOf('icon: "mine:blob", w: 80, h: 80'));
    expect(large).toEqual({ width: 96, height: 92 });
    const named = measureNode(await nodeOf('icon: "mine:blob", label: "Blob"'));
    expect(named.height).toBeGreaterThan(plain.height);
  });

  it("has its name above it, or below", async () => {
    const at = async (pos: string) =>
      iconLayout((await nodeOf(`icon: "mine:blob", label: "Blob", pos: "${pos}"`)).data);
    const [t, b] = [await at("t"), await at("b")];
    expect(t.wordsTop).toBeLessThan(t.plateTop);
    expect(b.wordsTop).toBeGreaterThan(b.plateTop);
    expect(t.height).toBe(b.height);
  });

  it("is made to fit a size it is dragged to, plate and all", async () => {
    const { data } = await nodeOf('icon: "mine:blob", form: "circle", label: "Blob"');
    const natural = iconLayout(data);
    const twice = iconLayout(data, { width: 400, height: natural.height + 100 });
    expect(twice.plate).toBeCloseTo(natural.plate + 100, -1);
    expect(iconWithin(-20, null)).toBe(8);
  });

  it("takes the colour of its border, and its name none from the plate", async () => {
    const code =
      'flowchart LR\n a@{ icon: "mine:blob", form: "square", label: "Blob" }\n style a fill:#ffeeee';
    const pale = nodeIn(await svgOf(code, "dark"));
    // Dark on the pale plate, in a dark picture; the name stands on the ground.
    expect(pale.querySelector("g[color]")?.getAttribute("color")).toBe("#111111");
    expect(pale.querySelector("tspan")?.getAttribute("style") ?? "").not.toContain("#111111");
    const ringed = nodeIn(await svgOf(`${code},stroke:#cc0000`));
    expect(ringed.querySelector("g[color]")?.getAttribute("color")).toBe("#cc0000");
  });

  it("is what a line ends at, and not the room round it", async () => {
    const doc = await svgOf(
      'flowchart LR\n b[B] --> a@{ icon: "mine:blob", label: "A name far wider than the icon" }',
    );
    const [, x] = /translate\(([\d.]+)/.exec(nodeIn(doc).getAttribute("transform")!)!;
    const [icon] = nodeIn(doc).getElementsByTagName("svg");
    const left = Number(x) + Number(icon.getAttribute("x"));
    const line = [...doc.querySelectorAll("path")].find((p) => p.hasAttribute("marker-end"))!;
    const end = Number(/([\d.]+)[ ,][\d.]+$/.exec(line.getAttribute("d")!)![1]);
    expect(Math.abs(end - left)).toBeLessThan(6);
  });

  it("says which icon there is none of", async () => {
    const { problems } = await render('flowchart LR\n a@{ icon: "mine:nope", label: "A" }');
    expect(problems.map((p) => p.source)).toEqual(["mine:nope"]);
    const usr = await render('flowchart LR\n a@{ icon: "fa:usr", label: "A" }');
    expect(usr.problems[0].message).toMatch(/Did you mean fa:user/);
  });

  it("is written back as it was", async () => {
    const code =
      'flowchart LR\n  a@{ icon: "fa:user", label: "Me", form: "circle", pos: "t", h: 60 }\n';
    expect(serializeDiagram(await parseDiagram(code))).toContain(code.split("\n")[1]);
  });

  it("is in the preview too, when it is one of Font Awesome's", async () => {
    const packs = await labelIconPacks('flowchart LR\n a@{ icon: "fa:user" }');
    expect(packs.map((p) => [p.name, Object.keys(p.icons.icons)])).toEqual([["fa", ["user"]]]);
  });
});
