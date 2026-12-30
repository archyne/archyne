import mermaid from "mermaid";
import { describe, expect, it } from "vitest";
import { drawingOf } from "./drawingTheme";
import { loadFamily } from "./families";
import { readMermaid } from "./fromMermaid";
import type { AnyNode, DiagramKind, XyPictureData } from "./types";

const RED = "#ff0000";

/** Each family with parts of its own colours: which node has one, and what the file says of it. */
const FAMILIES: Array<{
  kind: DiagramKind;
  code: string;
  part: string;
  said: string;
  /** Another part, deleted. */
  other: string;
}> = [
  {
    kind: "pie",
    code: 'pie\n  "One" : 5\n  "Two" : 3\n  "Three" : 2\n',
    part: "Two",
    other: "One",
    said: `pie2: "${RED}"`,
  },
  {
    kind: "radar",
    code: 'radar-beta\n  axis a["A"], b["B"], c["C"]\n  curve x["One"]{1, 2, 3}\n  curve y["Two"]{3, 2, 1}\n',
    part: "Two",
    other: "One",
    said: `cScale1: "${RED}"`,
  },
  {
    kind: "quadrant",
    code: "quadrantChart\n  x-axis Low --> High\n  One: [0.3, 0.6] radius: 12\n  Two: [0.5, 0.2]\n",
    part: "Two",
    other: "One",
    said: `Two: [0.5, 0.2] color: ${RED}`,
  },
  {
    kind: "venn",
    code: 'venn-beta\n  set A["One"]: 10\n  set B["Two"]: 8\n  union A,B["Both"]: 3\n',
    part: "Two",
    other: "Both",
    said: `style B fill:${RED}`,
  },
  {
    kind: "treemap",
    code: 'treemap-beta\n"One": 5\n"Two": 3\n"Three"\n  "Four": 2\n',
    part: "Two",
    other: "One",
    said: `"Two": 3:::Two\n"Three"\n  "Four": 2\nclassDef Two fill:${RED}`,
  },
  {
    kind: "journey",
    code: "journey\n  section One\n    Tea: 5: Me\n  section Two\n    Work: 1: Me\n",
    part: "Two",
    other: "One",
    said: `fillType1: "${RED}"`,
  },
];

async function read(kind: DiagramKind, code: string): Promise<AnyNode[]> {
  await mermaid.parse(code);
  const { db } = await readMermaid(mermaid, code);
  return (await loadFamily(kind)).parse(code, db).nodes;
}
const named = (nodes: AnyNode[], label: string) =>
  nodes.find((n) => n.data.label === label && n.selectable !== false)!;
const paint = (nodes: AnyNode[], label: string, own: string | undefined) => {
  const { id } = named(nodes, label);
  return nodes.map((n) => (n.id === id ? ({ ...n, data: { ...n.data, own } } as AnyNode) : n));
};

describe.each(FAMILIES)("a colour of its own in $kind", ({ kind, code, part, said, other }) => {
  it("is written where Mermaid reads it, and nothing else changes", async () => {
    const family = await loadFamily(kind);
    const nodes = await read(kind, code);
    expect(named(nodes, part).data.own).toBeUndefined();
    const painted = paint(nodes, part, RED);
    const next = family.serialize(painted, []);
    expect(next).toContain(said);
    const again = await read(kind, next);
    expect(named(again, part).data.own).toBe(RED);
    expect(named(again, other).data.own).toBeUndefined();
    // The canvas is told where the lines went.
    const ids = family.canonicalIds(painted, []);
    for (const label of [part, other])
      expect(ids.get(named(nodes, label).id)).toBe(named(again, label).id);
    // Another, and none.
    expect(family.serialize(paint(again, part, "#00ff00"), [])).toBe(
      next.replace(RED, "#00ff00"),
    );
    expect(family.serialize(paint(again, part, undefined), [])).toBe(code);
  });

  it("is still its own when another is deleted", async () => {
    const family = await loadFamily(kind);
    const nodes = await read(
      kind,
      family.serialize(paint(await read(kind, code), part, RED), []),
    );
    const gone = named(nodes, other).id;
    const left = family.serialize(
      nodes.filter((n) => n.id !== gone && !(n.type === "rdpoint" && n.data.curve === 0)),
      [],
    );
    const again = await read(kind, left);
    expect(named(again, part).data.own).toBe(RED);
    expect(again.some((n) => n.data.label === other)).toBe(false);
  });
});

describe("a colour in a longer styling", () => {
  it("of a quadrant chart's point, with a note after it", async () => {
    const code =
      "quadrantChart\n  x-axis Low --> High\n  One: [0.3, 0.6] radius: 12, color: #112233, stroke-color: #000000 %% mine\n";
    const family = await loadFamily("quadrant");
    const nodes = await read("quadrant", code);
    expect(named(nodes, "One").data.own).toBe("#112233");
    expect(family.serialize(paint(nodes, "One", RED), [])).toBe(code.replace("#112233", RED));
    expect(family.serialize(paint(nodes, "One", undefined), [])).toBe(
      code.replace(" color: #112233,", ""),
    );
  });

  it("of a Venn diagram's overlap, beside others", async () => {
    const code =
      'venn-beta\n  set A["One"]: 10\n  set B["Two"]: 8\n  union A,B["Both"]: 3\n  style A,B color:#ffffff\n  style A fill:#112233,stroke:#000000\n';
    const family = await loadFamily("venn");
    const nodes = await read("venn", code);
    const both = family.serialize(paint(nodes, "Both", RED), []);
    expect(both).toBe(code.replace("color:#ffffff", `color:#ffffff,fill:${RED}`));
    expect(family.serialize(paint(nodes, "One", undefined), [])).toBe(
      code.replace("fill:#112233,", ""),
    );
  });
});

describe("the series of an XY chart", () => {
  const CODE =
    'xychart-beta\n  x-axis [a, b]\n  bar "One" [1, 2]\n  line "Two" [2, 1]\n  line "Three" [3, 1]\n';
  const own = (nodes: AnyNode[]) =>
    (nodes.find((n) => n.type === "xypicture")!.data as XyPictureData).own;
  const painted = (nodes: AnyNode[], colours: Array<string | undefined>) =>
    nodes.map((n) =>
      n.type === "xypicture" ? ({ ...n, data: { ...n.data, own: colours } } as AnyNode) : n,
    );

  it("have theirs in one list, the others the colour they had", async () => {
    const family = await loadFamily("xychart");
    const nodes = await read("xychart", CODE);
    expect(own(nodes)).toEqual([undefined, undefined, undefined]);
    const next = family.serialize(painted(nodes, [undefined, RED, undefined]), []);
    expect(next).toMatch(/plotColorPalette: "#[0-9a-f]{6}, #ff0000, #[0-9a-f]{6}"/);
    const again = await read("xychart", next);
    expect(own(again)).toEqual([undefined, RED, undefined]);
    expect(drawingOf(next)).toBeUndefined();
    const bar = nodes.find((n) => n.type === "xybar")!.id;
    expect(family.canonicalIds(painted(nodes, [undefined, RED, undefined]), []).get(bar)).toBe(
      again.find((n) => n.type === "xybar")!.id,
    );
    expect(family.serialize(painted(again, [undefined, undefined, undefined]), [])).toBe(CODE);
  });

  it("keep theirs when one before them is deleted, and when one is added", async () => {
    const { addSeries, readXy, removeSeries, series, writeXy } = await import("./xychart");
    const family = await loadFamily("xychart");
    const nodes = await read("xychart", CODE);
    const code = family.serialize(painted(nodes, [undefined, RED, "#00ff00"]), []);
    const lines = readXy(code);
    const less = writeXy(removeSeries(lines, series(lines)[0].index));
    expect(own(await read("xychart", less))).toEqual([RED, "#00ff00"]);
    const last = writeXy(removeSeries(lines, series(lines)[2].index));
    expect(own(await read("xychart", last))).toEqual([undefined, RED]);
    expect(own(await read("xychart", writeXy(addSeries(lines, "bar"))))).toEqual([
      undefined,
      RED,
      "#00ff00",
      undefined,
    ]);
  });
});

describe("a treemap's class", () => {
  const fill = async (code: string, label: string, own: string | undefined) => {
    const family = await loadFamily("treemap");
    return family.serialize(paint(await read("treemap", code), label, own), []);
  };

  it("is left to the others in it, and its other styling kept", async () => {
    const code =
      'treemap-beta\n"One": 5:::big\n"Two": 3:::big\nclassDef big fill:#112233,color:#ffffff\n';
    expect(await fill(code, "Two", RED)).toBe(
      code.replace('"Two": 3:::big', '"Two": 3:::Two') +
        `classDef Two fill:${RED},color:#ffffff\n`,
    );
    expect(await fill(code, "Two", undefined)).toBe(
      code.replace('"Two": 3:::big', '"Two": 3:::Two') + "classDef Two color:#ffffff\n",
    );
  });

  it("is changed where one node alone is in it", async () => {
    const code =
      'treemap-beta\nclassDef big fill:#112233,color:#ffffff\n"One": 5:::big\n"Two": 3\n';
    expect(await fill(code, "One", RED)).toBe(code.replace("#112233", RED));
    expect(await fill(code, "One", undefined)).toBe(code.replace("fill:#112233,", ""));
  });

  it("goes when it has nothing left to say, and the lines after it are found", async () => {
    const code = `treemap-beta\nclassDef one fill:${RED}\n"One": 5:::one\n"Two": 3\n`;
    const family = await loadFamily("treemap");
    const nodes = await read("treemap", code);
    const plain = paint(nodes, "One", undefined);
    const next = family.serialize(plain, []);
    expect(next).toBe('treemap-beta\n"One": 5\n"Two": 3\n');
    const again = await read("treemap", next);
    expect(family.canonicalIds(plain, []).get(named(nodes, "Two").id)).toBe(
      named(again, "Two").id,
    );
  });
});

describe("a journey's sections", () => {
  const FRONT =
    '---\nconfig:\n  themeVariables:\n    fillType0: "#111111"\n    fillType1: "#222222"\n---\n';
  const CODE = `${FRONT}journey\n  section One\n    Tea: 5: Me\n  section Two\n    Work: 1: Me\n`;

  it("are edited in a file with settings above them", async () => {
    const nodes = await read("journey", CODE);
    expect(named(nodes, "Work").data).toMatchObject({ editable: true, own: "#222222" });
    const { readJourney } = await import("./journey");
    expect(readJourney(CODE).filter((l) => l.kind === "task")).toHaveLength(2);
  });

  it("take their colours along, and tasks before them have the first's", async () => {
    const { readJourney, writeJourney } = await import("./journey");
    const lines = readJourney(CODE);
    const at = lines.findIndex((l) => l.kind === "section");
    const swapped = [...lines.slice(0, at), ...lines.slice(at + 2), ...lines.slice(at, at + 2)];
    const nodes = await read("journey", writeJourney(swapped));
    expect(named(nodes, "Two").data).toMatchObject({ fill: 0, own: "#222222" });
    expect(named(nodes, "One").data).toMatchObject({ fill: 1, own: "#111111" });
    const loose = await read("journey", CODE.replace("journey\n", "journey\n  Wake: 3: Me\n"));
    expect(named(loose, "Wake").data).toMatchObject({ fill: 0, own: "#111111" });
    expect(named(loose, "One").data).toMatchObject({ fill: 0, own: "#111111" });
    expect(named(loose, "Two").data).toMatchObject({ fill: 1, own: "#222222" });
  });
});

describe("the diagrams written whole", () => {
  const own = (nodes: AnyNode[], label: string) =>
    nodes.find((n) => n.data.label === label)?.data.own;
  const painted = (nodes: AnyNode[], label: string, colour: string | undefined) =>
    nodes.map((n) =>
      n.data.label === label ? ({ ...n, data: { ...n.data, own: colour } } as AnyNode) : n,
    );

  it("have a mind map's branches in their places, whoever moves", async () => {
    const { parseMindmap, serializeMindmap, withColours } = await import("./kinds/mindmap");
    const open = async (code: string) => {
      await mermaid.parse(code);
      return parseMindmap((await readMermaid(mermaid, code)).db as never, code);
    };
    const code = "mindmap\n  Shop\n    Cart\n      Items\n    Payment\n      Card\n";
    const { nodes, edges } = await open(code);
    const next = withColours(code, painted(nodes, "Payment", RED), code, edges);
    expect(next).toContain(`cScale2: "${RED}"`);
    const again = await open(next);
    expect(["Payment", "Card", "Cart", "Items"].map((l) => own(again.nodes, l))).toEqual([
      RED,
      RED,
      undefined,
      undefined,
    ]);
    // The branch before it gone, it is the first.
    const left = again.nodes.filter((n) => !["Cart", "Items"].includes(n.data.label));
    const body = serializeMindmap(left, again.edges);
    const moved = withColours(next.replace(/mindmap[^]*/, body), left, next, again.edges);
    expect(moved).toContain(`cScale1: "${RED}"`);
    expect(moved).not.toContain("cScale2");
    // And none: the settings go with the last of them.
    expect(withColours(next, painted(again.nodes, "Payment", undefined), next, edges)).toBe(
      code,
    );
  });

  it("have a timeline's sections, or its periods with none", async () => {
    const { parseTimeline, withColours } = await import("./kinds/timeline");
    const open = async (code: string) => {
      await mermaid.parse(code);
      return parseTimeline((await readMermaid(mermaid, code)).db as never, code).nodes;
    };
    const code =
      "timeline\n  section Before\n    2024 : One\n  section After\n    2025 : Two\n";
    const next = withColours(code, painted(await open(code), "After", RED));
    expect(next).toContain(`cScale1: "${RED}"`);
    const again = await open(next);
    expect(["After", "2025", "Before"].map((l) => own(again, l))).toEqual([
      RED,
      RED,
      undefined,
    ]);
    // One more section takes none of the colours there are, nor the file's for its place.
    const more = next.replace("cScale1:", 'cScale2: "#123456"\n    cScale1:');
    const nodes = await open(more);
    const added = {
      id: "x",
      type: "tlsection",
      position: { x: 0, y: 0 },
      data: { label: "New", sectionIndex: 2 },
    };
    expect(withColours(more, [...nodes, added as AnyNode])).toBe(more);

    const plain = "timeline\n  2024 : One\n  2025 : Two\n";
    const each = await open(plain);
    expect(each.map((n) => n.data.sectionIndex)).toEqual([0, 1]);
    expect(withColours(plain, painted(each, "2025", RED))).toContain(`cScale1: "${RED}"`);
    const alike = await open(
      `---\nconfig:\n  timeline:\n    disableMulticolor: true\n---\n${plain}`,
    );
    expect(alike.map((n) => n.data.sectionIndex)).toEqual([-1, -1]);
  });

  it("have a Sankey diagram's nodes by the name they have now", async () => {
    const { parseSankey, serializeSankey, withColours } = await import("./kinds/sankey");
    const code = 'sankey-beta\nCoal,"Power, all",40\n"Power, all",Homes,50\n';
    const { nodes, edges } = parseSankey(code);
    const next = withColours(code, painted(nodes, "Power, all", RED), code);
    expect(next).toContain(`"Power, all": "${RED}"`);
    await mermaid.parse(next);
    const again = parseSankey(next);
    expect(own(again.nodes, "Power, all")).toBe(RED);
    // Renamed, its colour is under the new name alone.
    const renamed = again.nodes.map((n) =>
      n.data.label === "Power, all" ? { ...n, data: { ...n.data, label: "Grid" } } : n,
    ) as AnyNode[];
    const after = withColours(serializeSankey(renamed, again.edges), renamed, next);
    expect(after).toContain(`Grid: "${RED}"`);
    expect(after).not.toContain("Power");
    // Deleted, it is not left for another of that name.
    const rest = again.nodes.filter((n) => n.data.label !== "Power, all");
    expect(
      withColours("sankey-beta\n" + next.split("---\n")[2].slice(12), rest, next),
    ).not.toContain(RED);
    expect(withColours(next, painted(again.nodes, "Power, all", undefined), next)).toBe(code);
    expect(edges).toHaveLength(2);
  });
});
