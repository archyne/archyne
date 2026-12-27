import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { parseDiagram, serializeDiagram, type ParsedDiagram } from "./diagram";
import { editSource } from "./editSource";
import { withLinkFlow, withLinkStyle } from "./linkStyle";
import type { LinkInfo } from "./types";
import { FILES } from "./keepSource.test";

const write = (g: ParsedDiagram) => serializeDiagram({ ...g });

/** The file after `change`, or null where it is to be written whole. */
async function edit(code: string, change: (g: ParsedDiagram) => void): Promise<string | null> {
  const g = await parseDiagram(code);
  const base = write(g);
  change(g);
  const next = write(g);
  const out = editSource(code, base, next, g.kind);
  if (out === null) return null;
  // The file edited says what the file written whole would have.
  await expect(mermaid.parse(out), out).resolves.toBeTruthy();
  expect(said(g.kind, write(await parseDiagram(out))), out).toEqual(
    said(g.kind, write(await parseDiagram(next))),
  );
  return out;
}

/** What a file says, whatever the order where the order says nothing. */
function said(kind: string, code: string): string[] {
  const lines = code.split("\n").filter((l) => l.trim());
  if (["sequence", "mindmap", "timeline", "kanban"].includes(kind)) return lines;
  const apart = lines.flatMap((line) => {
    const m = /^\s*(class|cssClass)\s+(\S+)\s+(\S+)$/.exec(line);
    if (!m) return [line];
    return m[2]
      .replace(/"/g, "")
      .split(",")
      .map((id) => `${m[1]} ${id} ${m[3]}`);
  });
  // A flowchart's links are counted.
  const links = /flow|swim/.test(kind) ? lines.filter((l) => /-->|~~~|-\.|==/.test(l)) : [];
  return [...links, ...apart.sort()];
}

type Change = (g: ParsedDiagram) => void;
const node = (g: ParsedDiagram, id: string) => g.nodes.find((n) => n.id === id)!;
const rename =
  (id: string, label: string): Change =>
  (g) => {
    (node(g, id).data as { label: string }).label = label;
  };
const remove =
  (id: string): Change =>
  (g) => {
    g.nodes = g.nodes.filter((n) => n.id !== id);
    g.edges = g.edges.filter((e) => e.source !== id && e.target !== id);
  };
const unlink =
  (source: string, target: string): Change =>
  (g) => {
    g.edges = g.edges.filter((e) => e.source !== source || e.target !== target);
  };
const reconnect =
  (source: string, target: string, to: string): Change =>
  (g) => {
    g.edges.find((e) => e.source === source && e.target === target)!.target = to;
  };

describe("an edit in a flowchart as it was written", () => {
  const chart = `flowchart LR
    %% the way in
    A[One]-->B{Two};
    B -- yes --> C([Three]) --> D
    B-->|no|D:::hot

    linkStyle 0,3 stroke:red
    linkStyle 2 stroke:blue
    classDef hot fill:#f00
    click C "https://c.example"
`;

  it("changes nothing when nothing changed", async () => {
    expect(await edit(chart, () => {})).toBe(chart);
  });

  it.each<[string, Change, Array<[string, string]>]>([
    ["renames a node inside a chain", rename("C", "New"), [["C([Three])", 'C(["New"])']]],
    ["names a node that only had an id", rename("D", "New"), [["--> D\n", '--> D["New"]\n']]],
    [
      "relabels a link",
      (g) => {
        g.edges[3].data!.label = "never";
      },
      [["-->|no|D", ' -->|"never"| D']],
    ],
    [
      "cuts a chain, and counts the links again",
      unlink("C", "D"),
      [
        [" --> D\n", "\n"],
        ["linkStyle 0,3", "linkStyle 0,2"],
        ["    linkStyle 2 stroke:blue\n", ""],
      ],
    ],
    [
      "reconnects a link where it stands",
      reconnect("B", "D", "A"),
      [["B-->|no|D:::hot", 'B -->|"no"| A\n    D:::hot']],
    ],
    [
      "takes a node out with its links",
      remove("A"),
      [
        ["A[One]-->B{Two};", "B{Two}"],
        ["linkStyle 0,3", "linkStyle 2"],
        ["linkStyle 2 stroke:blue", "linkStyle 1 stroke:blue"],
      ],
    ],
    [
      "takes a class off",
      (g) => {
        (node(g, "D").data as { classes?: string[] }).classes = [];
      },
      [["D:::hot", "D"]],
    ],
  ])("%s", async (_, change, words) => {
    let want = chart;
    for (const [from, to] of words) {
      expect(want).toContain(from);
      want = want.replace(from, () => to);
    }
    expect(await edit(chart, change)).toBe(want);
  });

  it("puts a new node and its link after the others, before the styles", async () => {
    const out = await edit(chart, (g) => {
      const fresh = structuredClone(node(g, "A"));
      fresh.id = "E";
      (fresh.data as { label: string }).label = "Five";
      g.nodes.push(fresh);
      g.edges.push({ ...structuredClone(g.edges[0]), id: "new", source: "D", target: "E" });
      delete g.edges.at(-1)!.data!.link;
    });
    expect(out).toContain("    D --> E\n\n    linkStyle 0,3 stroke:red\n");
    for (const line of chart.split("\n")) expect(out).toContain(line);
  });

  it("splits `a & b --> c` only where it must", async () => {
    const code = "flowchart TD\n  a[A] & b --> c\n  c --> d\n";
    expect(await edit(code, rename("c", "C"))).toBe(
      'flowchart TD\n  a[A] & b --> c["C"]\n  c --> d\n',
    );
    expect(await edit(code, unlink("b", "c"))).toBe(
      "flowchart TD\n  a[A] --> c\n  b\n  c --> d\n",
    );
  });

  it("leaves the whole file to the writer when a node changes group", async () => {
    const code = "flowchart TD\n  subgraph s\n    a --> b\n  end\n  c\n";
    const move: Change = (g) => {
      node(g, "c").parentId = "s";
    };
    expect(await edit(code, move)).toBeNull();
  });
});

describe("an edit in the other families", () => {
  it("rewords one message, and leaves the spacing of the rest", async () => {
    const code = "sequenceDiagram\n    A->>+B:  hello\n    %% then\n    B-->>-A:hi\n";
    const out = await edit(code, (g) => {
      g.edges[1].data!.label = "bye";
    });
    expect(out).toContain("    A->>+B:  hello\n    %% then\n    B-->>A: bye\n");
  });

  it("declares every participant once one has to be", async () => {
    const out = await edit(
      "sequenceDiagram\n  A->>B: hello\n  C->>A: hi\n",
      rename("B", "Bob"),
    );
    expect(out).toBe(
      "sequenceDiagram\n  participant A\n  participant B as Bob\n  participant C\n  A->>B: hello\n  C->>A: hi\n",
    );
  });

  it("adds a member in the way the class has them", async () => {
    const add: Change = (g) => {
      const { data } = node(g, "A") as unknown as { data: { members: string[] } };
      data.members.push("+fresh");
    };
    expect(await edit("classDiagram\n  class A\n  A : +one\n  A <|-- B\n", add)).toBe(
      "classDiagram\n  class A\n  A : +one\n  A : +fresh\n  A <|-- B\n",
    );
    expect(await edit("classDiagram\n  class A{\n      +one\n  }\n", add)).toBe(
      "classDiagram\n  class A{\n      +one\n      +fresh\n  }\n",
    );
  });

  it("drops a block with nothing left in it, which Mermaid would not read", async () => {
    expect(
      await edit("classDiagram\n  namespace N {\n    class A\n  }\n  class B\n", remove("A")),
    ).toBe("classDiagram\n  class B\n");
    expect(
      await edit(
        'C4Context\n  Boundary(b, "B") {\n    System(s, "S")\n  }\n  System(t, "T")\n',
        remove("s"),
      ),
    ).toBe('C4Context\n  System(t, "T")\n');
  });

  it("keeps an entity whose only relation goes", async () => {
    expect(
      await edit("erDiagram\n  A ||--o{ B : has\n  B ||--|| C : is\n", unlink("A", "B")),
    ).toBe("erDiagram\n  B ||--|| C : is\n  A\n");
  });

  it("indents a new branch as the tree is", async () => {
    const code = "mindmap\n    root((R))\n        One\n        Two\n";
    const out = await edit(code, (g) => {
      const one = g.nodes.find((n) => (n.data as { label: string }).label === "One")!;
      const fresh = structuredClone(one);
      fresh.id = "new";
      (fresh.data as { label: string }).label = "Leaf";
      g.nodes.push(fresh);
      g.edges.push({
        ...structuredClone(g.edges[0]),
        id: "new",
        source: one.id,
        target: "new",
      });
    });
    expect(out).toMatch(/ {8}One\n {9,}Leaf\n {8}Two\n$/);
  });
});

describe.each(Object.entries(FILES))(
  "a %s file with everything in it",
  (_, { code, change }) => {
    it("is itself after no edit", async () => {
      expect(await edit(code, () => {})).toBe(code);
    });

    it("keeps its other lines word for word", async () => {
      const out = await edit(code, change);
      expect(out).not.toBeNull();
      const gone = code.split("\n").filter((line) => !out!.split("\n").includes(line));
      expect(gone.length, gone.join("\n")).toBeLessThanOrEqual(1);
    });

    it("says the same as the file written whole, or leaves it to the writer", async () => {
      const g = await parseDiagram(code);
      for (const n of g.nodes) {
        if ("label" in n.data) await edit(code, rename(n.id, "New name"));
        if (!g.nodes.some((m) => m.parentId === n.id) && g.kind !== "mindmap" && !g.items) {
          await edit(code, remove(n.id));
        }
      }
      if (g.kind === "mindmap" || g.items) return;
      for (const e of g.edges) await edit(code, unlink(e.source, e.target));
    });
  },
);

describe("how a link looks", () => {
  const link =
    (at: number, change: (link: LinkInfo | undefined) => LinkInfo | undefined): Change =>
    (g) => {
      const data = g.edges[at].data!;
      data.link = change(data.link);
    };
  const colour = (at: number, value: string | null) =>
    link(at, (l) => withLinkStyle(l, "stroke", value));

  it("is said on a line of its own when nothing was", async () => {
    expect(await edit("flowchart LR\n  A --> B -- x --> C;\n", colour(1, "#f00"))).toBe(
      "flowchart LR\n  A --> B -- x --> C;\n  linkStyle 1 stroke:#f00\n",
    );
  });

  it("changes where it was said", async () => {
    const code =
      "flowchart LR\n  linkA --> B --> C\n    linkStyle 1 stroke:#0f0,color:red\n  D\n";
    expect(await edit(code, colour(1, "#f00"))).toBe(
      code.replace("stroke:#0f0,color:red", "color:red,stroke:#f00"),
    );
  });

  it("parts from the links it was said with", async () => {
    const code = "flowchart LR\n  A --> B --> C\n  linkStyle 0,1 stroke:#0f0\n  %% end\n";
    expect(await edit(code, colour(1, "#f00"))).toBe(
      code.replace(
        "linkStyle 0,1 stroke:#0f0",
        "linkStyle 0 stroke:#0f0\n  linkStyle 1 stroke:#f00",
      ),
    );
  });

  it("is taken out, its line with it", async () => {
    const code = "flowchart LR\n  A --> B --> C\n  linkStyle 1 stroke:#0f0\n  %% end\n";
    expect(await edit(code, colour(1, null))).toBe(
      code.replace("  linkStyle 1 stroke:#0f0\n", ""),
    );
  });

  it("leaves `linkStyle default` alone", async () => {
    const code = "flowchart LR\n  A --> B --> C\n  linkStyle default stroke:#00f\n";
    expect(await edit(code, colour(0, "#f00"))).toBe(`${code}  linkStyle 0 stroke:#f00\n`);
  });

  it("moves, under a name it is given in its chain", async () => {
    const code = "flowchart LR\n  A --> B -- x --> C\n  C --> D\n";
    expect(
      await edit(
        code,
        link(1, (l) => withLinkFlow(l, "fast", "e1")),
      ),
    ).toBe(
      code
        .replace("  C --> D", '  e1@{ animation: "fast" }\n  C --> D')
        .replace("B --", "B e1@--"),
    );
  });

  it("moves, said below the link and never above it", async () => {
    // Above, `e1` would be a node.
    const code = "flowchart LR\n  A[One]\n  subgraph S\n    B --> C\n  end\n  A --> B\n";
    const said = '  e1@{ animation: "slow" }\n';
    const slow = (at: number) => link(at, (l) => withLinkFlow(l, "slow", "e1"));
    expect(await edit(code, slow(1))).toBe(code.replace("A -->", "A e1@-->") + said);
    expect(await edit(code, slow(0))).toBe(
      code.replace("B -->", "B e1@-->").replace("  end\n", `  end\n${said}`),
    );
  });

  it("moves otherwise, and stops, where its name says so", async () => {
    const code = "flowchart LR\n  A e1@--> B --> C\n  e1@{ animate: true }\n  C --> D\n";
    expect(
      await edit(
        code,
        link(0, (l) => withLinkFlow(l, "slow", "e9")),
      ),
    ).toBe(code.replace("animate: true", 'animation: "slow"'));
    expect(
      await edit(
        code,
        link(0, (l) => withLinkFlow(l, undefined, "e9")),
      ),
    ).toBe(code.replace("  e1@{ animate: true }\n", ""));
  });
});

it("is quick on a large file", async () => {
  const lines = Array.from({ length: 1500 }, (_, i) => `  n${i}[Node ${i}] --> n${i + 1}`);
  const code = `flowchart TD\n${lines.join("\n")}\n`;
  const nodes = Array.from({ length: 1501 }, (_, i) => `  n${i}["Node ${i}"]`);
  const links = Array.from({ length: 1500 }, (_, i) => `  n${i} --> n${i + 1}`);
  const base = `flowchart TB\n${nodes.join("\n")}\n\n${links.join("\n")}\n`;
  const start = performance.now();
  const out = editSource(code, base, base.replace('"Node 700"', '"New"'), "flowchart");
  expect(performance.now() - start).toBeLessThan(1500);
  expect(out).toBe(code.replace("[Node 700]", '["New"]'));
});
