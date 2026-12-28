import { describe, expect, it } from "vitest";
import { readScene } from "../office/scene";
import { toDrawio } from "../office/drawio";
import { pageOf } from "../office/plan";
import { measureNode } from "../measureNode";
import { prepare, render } from "../render/fromCode";
import { useGraphStore } from "../store";
import { inFace, NODE_FONT, setFace, textMetrics } from "../textMetrics";
import { diagramFont, fontSaid, fontStack } from "./fonts";
import type { AnyNode } from "./types";
import { withFont } from "./writeFont";

const FLOW = "flowchart LR\n  a[One] --> b[Two]\n";
const front = (config: string, body = FLOW) => `---\n${config}\n---\n${body}`;

describe("a font's name", () => {
  it("is written so that a stylesheet can hold it", () => {
    expect(fontStack("Georgia")).toBe('"Georgia", serif');
    expect(fontStack("'Open Sans', Arial , sans-serif")).toBe(
      '"Open Sans", "Arial", sans-serif',
    );
    expect(fontStack("Verdana")).toBe('"Verdana", sans-serif');
    expect(fontStack("monospace")).toBe("monospace");
  });
  it("is nothing when it is more than a name", () => {
    for (const bad of [
      "x;} body{display:none",
      'a"><script>',
      "url(http://x)",
      "",
      " , ",
      7,
      null,
      "x".repeat(201),
      "a\\b",
    ]) {
      expect(fontStack(bad), String(bad)).toBeUndefined();
    }
  });
});

describe("the font a file says", () => {
  it("is read wherever Mermaid reads it", () => {
    const said: [string, string | undefined][] = [
      [front("config:\n  fontFamily: Georgia"), '"Georgia", serif'],
      [
        front("config:\n  theme: dark\n  fontFamily: \"'Open Sans', serif\""),
        '"Open Sans", serif',
      ],
      [
        front("config:\n  themeVariables:\n    fontFamily: Arial\n  fontFamily: Georgia"),
        '"Arial", sans-serif',
      ],
      [
        front("config:\n  fontFamily: Georgia\n  themeVariables:\n    fontFamily: Arial"),
        '"Arial", sans-serif',
      ],
      [front("config: { theme: dark, fontFamily: Georgia }"), '"Georgia", serif'],
      [front('config: {"fontFamily": "Courier New"}'), '"Courier New", monospace'],
      [`%%{init: {"fontFamily": "Georgia"}}%%\n${FLOW}`, '"Georgia", serif'],
      [
        `%%{init: {'themeVariables': {'fontFamily': 'Arial'}}}%%\n${FLOW}`,
        '"Arial", sans-serif',
      ],
      [
        `---\nconfig:\n  fontFamily: Arial\n---\n%%{init: {"fontFamily": "Georgia"}}%%\n${FLOW}`,
        '"Georgia", serif',
      ],
      [front("title: fontFamily Georgia"), undefined],
      [front("config:\n  sequence:\n    messageFontFamily: Arial"), undefined],
      [`${FLOW}  c[fontFamily: Georgia]\n`, undefined],
      [FLOW, undefined],
    ];
    for (const [code, stack] of said) expect(diagramFont(code), code).toBe(stack);
  });

  it("is written where it is, and taken away with what it left empty", () => {
    const files = [
      FLOW,
      front("title: T"),
      front("config:\n  theme: dark"),
      front("config:\n    layout: elk\ntitle: T"),
      front("config: { theme: dark }"),
      `%%{init: {"theme": "dark"}}%%\n${FLOW}`,
    ];
    for (const code of files) {
      const written = withFont(code, "Courier New");
      expect(diagramFont(written), written).toBe('"Courier New", monospace');
      expect(diagramFont(withFont(written, "Georgia")), written).toBe('"Georgia", serif');
      expect(withFont(written, null)).toBe(code);
      expect(withFont(code, null)).toBe(code);
    }
    const init = `%%{init: {"theme": "dark", "fontFamily": "Arial"}}%%\n${FLOW}`;
    expect(withFont(init, "Georgia")).toBe(init.replace("Arial", "Georgia"));
    expect(withFont(init, null)).toBe(`%%{init: {"theme": "dark"}}%%\n${FLOW}`);
    const nested = front("config:\n  themeVariables:\n    fontFamily: Arial");
    expect(withFont(nested, null)).toBe(FLOW);
    expect(fontSaid(withFont(FLOW.replace(/\n/g, "\r\n"), "Arial"))?.value).toBe("Arial");
  });
});

describe("words measured in another font", () => {
  const width = (family = NODE_FONT.family) =>
    textMetrics().measure("some words", { family, size: 16 }).width;

  it("only while it is at hand, and only where ours was asked for", () => {
    const [own, mono] = [width(), width("Consolas, monospace")];
    inFace('"Verdana", sans-serif', () => {
      expect(width()).toBeGreaterThan(own * 1.1);
      expect(width("Consolas, monospace")).toBe(mono);
    });
    expect(width()).toBe(own);
    expect(() =>
      inFace('"Verdana"', () => {
        throw new Error();
      }),
    ).toThrow();
    expect(width()).toBe(own);
  });

  it("for a node that names its own", () => {
    const state = (styles: string[]) =>
      ({
        id: "s",
        type: "state",
        position: { x: 0, y: 0 },
        data: { label: "Quite a long name for a state", stateType: "normal", styles },
      }) as unknown as AnyNode;
    expect(measureNode(state(["font-family:Verdana"])).width).toBeGreaterThan(
      measureNode(state([])).width * 1.1,
    );
  });
});

describe("a diagram in a font of its own", () => {
  const faces = (svg: string) => [
    ...new Set(
      [...svg.matchAll(/font-family[=:]"?([^;>]*?)(?=["};]?[ ;>}])/g)].map((m) => m[1]),
    ),
  ];

  it("is drawn in it, whatever the family, and named nowhere else", async () => {
    const bodies = [
      FLOW + "  a -->|label| b\n",
      "classDiagram\n  class A {\n    +int id\n  }\n  A --> B : has\n",
      "sequenceDiagram\n  A->>B: hi\n  Note over A: n\n",
      'railroad-beta\n  list = sequence(terminal("a"), nonterminal("b"));\n',
      "mindmap\n  root\n    a\n",
      "timeline\n  2024 : a\n",
      "kanban\n  c[Col]\n    t[Task]\n",
      "sankey-beta\n\na,b,3\n",
      'pie\n  "a" : 3\n',
      "gantt\n  section S\n  a :a1, 2024-01-01, 3d\n",
      "journey\n  section S\n  t: 3: Me\n",
      'packet-beta\n0-15: "f"\n',
      "quadrantChart\n  x-axis A --> B\n  p: [0.3, 0.6]\n",
      "gitGraph\n  commit\n",
      'treemap-beta\n"a"\n  "b": 3\n',
    ];
    for (const body of bodies) {
      const { svg } = await render(front("title: T\nconfig:\n  fontFamily: Georgia", body));
      expect(svg, body).not.toMatch(/Segoe UI|Cascadia/);
      expect(svg, body).toContain("Georgia");
      expect((await render(body)).svg, body).not.toContain("Georgia");
    }
  });

  it("lets the title and a node have another", async () => {
    const code =
      front("title: T\nconfig:\n  fontFamily: Georgia", FLOW) +
      '  style b font-family:Courier New\n%% graph:title {"font":"Impact"}\n';
    const { svg } = await render(code);
    const of = (word: string) =>
      new RegExp(`font-family="([^"]*)"[^>]*>${word}<`).exec(svg)?.[1];
    expect([of("One"), of("Two"), of("T")]).toEqual([
      "&quot;Georgia&quot;, serif",
      "&quot;Courier New&quot;, monospace",
      "&quot;Impact&quot;, sans-serif",
    ]);
    expect(faces(svg).length).toBeGreaterThan(0);

    const { nodes, edges } = await prepare(code);
    const drawio = toDrawio([pageOf("p", svg, nodes, edges)]);
    for (const face of ["Georgia", "Courier New", "Impact"]) {
      expect(drawio).toContain(`fontFamily=${face}`);
    }
    expect(readScene(svg).parts.length).toBeGreaterThan(0);
  });

  it("leaves a label that speaks of our font as it is", async () => {
    const code = front(
      "config:\n  fontFamily: Georgia",
      'flowchart LR\n  a["font-family=#quot;Segoe UI, system-ui, sans-serif#quot;"]\n',
    );
    expect((await render(code)).svg).toContain("Segoe UI");
  });

  it("two at a time, each in its own", async () => {
    const wide = front(
      "config:\n  fontFamily: Verdana",
      "stateDiagram-v2\n  a: A state with quite a long name\n",
    );
    const alone = [await render(wide), await render(wide.replace("Verdana", "Garamond"))];
    const together = await Promise.all([
      render(wide),
      render(wide.replace("Verdana", "Garamond")),
    ]);
    expect(together.map((r) => r.svg)).toEqual(alone.map((r) => r.svg));
    expect(alone[0].width).toBeGreaterThan(alone[1].width);
  });

  it("is chosen in the editor, and kept through an edit", async () => {
    const S = () => useGraphStore.getState();
    await S().applyCode(FLOW);
    await S().setFont("Georgia");
    expect(S().code).toBe(front("config:\n  fontFamily: Georgia"));
    S().updateNodeData("a", { label: "Changed", styles: ["font-family:Comic Sans MS"] });
    expect(S().code).toContain("fontFamily: Georgia");
    expect(S().code).toContain("style a font-family:Comic Sans MS");
    await S().applyCode(S().code);
    const a = S().nodes.find((n) => n.id === "a")!;
    expect((a.data as { styles?: string[] }).styles).toEqual(["font-family:Comic Sans MS"]);
    await S().setFont(null);
    expect(S().code).not.toContain("Georgia");
    setFace(undefined);
  });
});
