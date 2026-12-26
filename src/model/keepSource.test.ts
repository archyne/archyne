import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import { parseDiagram, serializeDiagram, type ParsedDiagram } from "./diagram";
import { keepPreamble } from "./preamble";
import { keepSource } from "./keepSource";

/**
 * What the store does with an edit: read the file, change the model, write
 * it, and put back what the model does not hold.
 */
async function edit(
  code: string,
  change: (g: ParsedDiagram) => void = () => {},
  options?: { comments?: boolean },
): Promise<string> {
  const g = await parseDiagram(code);
  change(g);
  const out = keepSource(code, keepPreamble(code, serializeDiagram({ ...g })), g.kind, options);
  await expect(mermaid.parse(out), out).resolves.toBeTruthy();
  return out;
}

const rename = (id: string, label: string) => (g: ParsedDiagram) => {
  const node = g.nodes.find((n) => n.id === id);
  if (!node) throw new Error(`no ${id}`);
  (node.data as { label: string }).label = label;
};
/** A node and what is in it, and the lines to them; a group alone leaves its members. */
const remove = (id: string) => (g: ParsedDiagram) => {
  g.nodes = g.nodes.filter((n) => n.id !== id && n.parentId !== id);
  const left = new Set(g.nodes.map((n) => n.id));
  g.edges = g.edges.filter((e) => left.has(e.source) && left.has(e.target));
};

/** The line right below the one that has `text` in it. */
function below(code: string, text: string): string {
  const lines = code.split("\n");
  const at = lines.findIndex((l) => l.includes(text));
  if (at < 0) throw new Error(`no "${text}" in:\n${code}`);
  return lines[at + 1].trim();
}

/**
 * One file per family with everything the canvas used to drop in it, the
 * lines that must still be there after an edit elsewhere, and that edit.
 */
export const FILES: Record<
  string,
  { code: string; kept: string[]; change: (g: ParsedDiagram) => void }
> = {
  flowchart: {
    code: `flowchart TD
  %% the way in
  a@{ icon: "fa:user", form: "circle", label: "X", pos: "t", h: 60 }
  a e1@--> b[One]

  %% the long way
  b ---->|x| c:::hot
  c ~~~ d
  c -...-> d; click d href "https://d.example"
  %% what is inside
  subgraph s1 [First]
    %% sideways
    direction LR
    x --> y
    %% last in s1
  end
  subgraph Two words
    direction BT
    z
  end
  s1 --> z
  class s1 hot
  classDef hot fill:#f00
  classDef default stroke:#111
  e1@{ animate: true, curve: linear }
  class e1 fast
  %% where to go
  click a "https://x.example" "tip" _blank
  click b call foo(1)
  linkStyle 0 stroke:red
  linkStyle default stroke:blue
  linkStyle 1 interpolate basis stroke:green
  %% the end
`,
    kept: [
      "%% the way in",
      "%% the long way",
      "%% what is inside",
      "%% sideways",
      "%% last in s1",
      "%% where to go",
      "%% the end",
      'form: "circle"',
      "a e1@--> b",
      "b ---->",
      "c ~~~ d",
      "c -...-> d",
      "direction LR",
      "direction BT",
      "class c,s1 hot",
      "class e1 fast",
      "classDef default stroke:#111",
      "e1@{ animate: true, curve: linear }",
      'click a "https://x.example" "tip" _blank',
      'click d href "https://d.example"',
      "click b call foo(1)",
      "linkStyle 0 stroke:red",
      "linkStyle default stroke:blue",
      "linkStyle 1 interpolate basis stroke:green",
    ],
    change: rename("b", "Renamed"),
  },
  swimlane: {
    code: `swimlane-beta
  subgraph one [One]
    %% first
    a[A] --> b[B]
  end
  %% across
  b --> c[C]
  click a "https://x.example"
`,
    kept: ["%% first", "%% across", 'click a "https://x.example"'],
    change: rename("b", "Renamed"),
  },
  agentflow: {
    code: `agentflow LR
  %% start here
  ask[Ask] --> plan[Plan]
  plan@{ model: "small" }
  plan --> run["Run it"]@{ shape: task }
  connector mail["Mail"]
  plan --> mail
  flow review [Review]
    %% checks
    check[Check]
  end
  global
    ask
  end
`,
    kept: [
      "%% start here",
      "%% checks",
      'model: "small"',
      "run@{ shape: task }",
      'connector mail["Mail"]',
      "global",
    ],
    change: rename("plan", "Renamed"),
  },
  state: {
    code: `stateDiagram-v2
  direction LR
  %% the machine
  state "Long name" as S {
    direction TB
    [*] --> i1
    %% on
    i1 --> i2
    --
    %% beside it
    [*] --> j1
  }
  A : one
  A : two
  A:::hot --> S
  classDef hot fill:#f00
  class S hot
  %% remember
  note right of A : hi
  note left of A
    several
    lines
  end note
  click A "https://x.example" "tip"
  A --> [*]
  scale 350 width
  hide empty description
`,
    kept: [
      "%% the machine",
      "%% on",
      "%% beside it",
      "%% remember",
      'state "Long name" as S {',
      "direction TB",
      "--\n",
      "A : two",
      "classDef hot fill:#f00",
      "class S,A hot",
      "note right of A : hi",
      "note left of A\n    several\n    lines\n  end note",
      'click A "https://x.example" "tip"',
      "scale 350 width",
      "hide empty description",
    ],
    change: rename("i1", "Renamed"),
  },
  er: {
    code: `erDiagram
  %% people
  A:::hot ||--o{ B : has
  C["Third"] {
    string name PK "c"
    %% not shown
    int id
  }
  subgraph Sales
    %% orders
    D
  end
  %% loose
  A |o..|{ C : x
  classDef hot fill:#f00
  classDef default stroke:#111
  class B hot
`,
    kept: [
      "%% people",
      "%% not shown",
      "%% orders",
      "%% loose",
      "subgraph Sales",
      "classDef hot fill:#f00",
      "classDef default stroke:#111",
      "class A,B hot",
    ],
    change: rename("C", "Renamed"),
  },
  class: {
    code: `classDiagram
  %% animals
  class A["Label A"]:::hot
  class B~T~ {
    <<interface>>
    %% how many
    +int x$
    +foo(a) int*
  }
  A <|-- B : ext
  %% the socket
  bar ()-- A
  namespace N["Space"] {
    %% in space
    class Q
  }
  cssClass "B,Q" hot
  classDef hot fill:#f00
  classDef default stroke:#111
  %% where to go
  click A href "https://x.example" "tip"
  link B "https://y.example"
  callback Q "fn" "tip"
  note for A "a note"
`,
    kept: [
      "%% animals",
      "%% how many",
      "%% the socket",
      "%% in space",
      "%% where to go",
      "bar ()-- A",
      'namespace N["Space"] {',
      'cssClass "Q,A,B" hot',
      "classDef hot fill:#f00",
      "classDef default stroke:#111",
      'click A href "https://x.example" "tip"',
      'link B "https://y.example"',
      'callback Q "fn" "tip"',
    ],
    change: rename("B", "Renamed"),
  },
  sequence: {
    code: `sequenceDiagram
  title My title
  autonumber 10 5
  %% who
  box Aqua Group A
    participant A@{ "type": "database" } as Data base
    %% a person
    actor B
  end
  A->>B: hello
  %% again
  A->>B:wrap: hi #59; there
  # another way to write one
  create participant C as Carl
  A->>C: new
  A<<->>B: both
  A-|\\B: half
  A->>()B: central
  destroy C
  A-xC: bye
  par_over X
    %% at once
    A->>B: 1
  and Y
    B->>A: 2
    %% last at once
  end
  autonumber off
  links A: {"Dash": "https://x.example"}
  link B: Dash @ https://y.example
  properties A: {"class": "x"}
`,
    kept: [
      "title My title",
      "autonumber 10 5",
      "%% who",
      "%% a person",
      "%% again",
      "# another way to write one",
      "%% at once",
      "%% last at once",
      "box Aqua Group A",
      'participant A@{ "type": "database" } as Data base',
      "wrap: hi #59; there",
      "create participant C as Carl",
      "A<<->>B: both",
      "A-|\\B: half",
      "A->>()B: central",
      "destroy C",
      "par_over X",
      "autonumber off",
      'links A: {"Dash": "https://x.example"}',
      "link B: Dash @ https://y.example",
      'properties A: {"class": "x"}',
    ],
    change: rename("B", "Renamed"),
  },
  architecture: {
    code: `architecture-beta
  title Where it runs
  %% the cloud
  group g(cloud)[G]
  %% inside
  service s1(server)[S1] in g
  service s2 "txt"[S2]
  junction j
  %% the wire
  s1:R --> L:s2
  s2:B -[lab]- T:j
  align row s1 s2
`,
    kept: [
      "title Where it runs",
      "%% the cloud",
      "%% inside",
      "%% the wire",
      'service s2 "txt"[S2]',
      "align row s1 s2",
    ],
    change: rename("s1", "Renamed"),
  },
  c4: {
    code: `C4Container
  title T
  %% people
  Person(p, "P", "d", $sprite="spr", $tags="t1", $link="https://x.example")
  Container(c, "C", "Java", "does", $tags="t2")
  System_Boundary(sb, "SB", $tags="b") {
    %% storage
    ContainerDb(db, "DB", "Pg", "stores")
  }
  Boundary(b2, "B2", "custom") {
    System(s2, "S2")
  }
  Deployment_Node(n1, "N1", "ubuntu", "descr") {
    System(s3, "S3")
  }
  %% calls
  Rel(p, c, "uses", "https", "often", $tags="q")
  BiRel(c, db, "x")
  %% looks
  UpdateElementStyle(p, $fontColor="red", $bgColor="grey")
  UpdateRelStyle(p, c, $textColor="blue", $offsetX="5")
  UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")
`,
    kept: [
      "%% people",
      "%% storage",
      "%% calls",
      "%% looks",
      'Person(p, "P", "d", $sprite="spr", $tags="t1", $link="https://x.example")',
      'Container(c, "Renamed", "Java", "does", $tags="t2")',
      'ContainerDb(db, "DB", "Pg", "stores")',
      'Boundary(b2, "B2", "custom") {',
      'Deployment_Node(n1, "N1", "ubuntu", "descr") {',
      'Rel(p, c, "uses", "https", "often", $tags="q")',
      'UpdateElementStyle(p, $fontColor="red", $bgColor="grey")',
      'UpdateRelStyle(p, c, $textColor="blue", $offsetX="5")',
      'UpdateLayoutConfig($c4ShapeInRow="3", $c4BoundaryInRow="1")',
    ],
    change: rename("c", "Renamed"),
  },
  requirement: {
    code: `requirementDiagram
  %% what we need
  requirement r1:::hot {
    id: 1
    %% said by legal
    text: foo
    risk: high
  }
  element e1 {
    type: sim
  }
  %% how we know
  e1 - satisfies -> r1
  classDef hot fill:#f00
  classDef default stroke:#111
`,
    kept: [
      "%% what we need",
      "%% said by legal",
      "%% how we know",
      "classDef hot fill:#f00",
      "classDef default stroke:#111",
      "class r1 hot",
    ],
    change: (g) => {
      (g.nodes.find((n) => n.id === "e1")!.data as { elementType?: string }).elementType = "x";
    },
  },
  mindmap: {
    code: `mindmap
  %% the middle
  root((Launch))
    %% first branch
    Plan
      %% a leaf
      Dates
    Build
    %% the end
`,
    kept: ["%% the middle", "%% first branch", "%% a leaf", "%% the end"],
    change: rename("mm.0", "Renamed"),
  },
  timeline: {
    code: `timeline
  title History
  %% early days
  section Early
    %% the web
    1991 : Web : HTML
    1995 : JavaScript
  %% later
  section Late
    2014 : Mermaid
`,
    kept: ["%% early days", "%% the web", "%% later"],
    change: rename("p0", "Renamed"),
  },
  kanban: {
    code: `kanban
  %% to do
  todo[Todo]
    %% urgent
    a[Write]@{ priority: 'High' }
    b[Read]
  %% finished
  done[Done]
    c[Think]
`,
    kept: ["%% to do", "%% urgent", "%% finished"],
    change: rename("k0.0", "Renamed"),
  },
};

describe.each(Object.entries(FILES))("a %s diagram edited on the canvas", (kind, file) => {
  it("keeps every comment and every statement the canvas has no word for", async () => {
    expect((await parseDiagram(file.code)).kind).toBe(kind);
    const out = await edit(file.code, file.change);
    if (kind !== "requirement") expect(out).toContain("Renamed");
    const missing = file.kept.filter((text) => !out.includes(text));
    expect(missing, out).toEqual([]);
    // Once each: written by the canvas or carried over, never both.
    for (const text of file.kept.filter((t) => t.startsWith("%%"))) {
      expect(out.split(`${text}\n`).length - 1, `${text}\n${out}`).toBe(1);
    }
  });

  it("settles: writing the result again changes nothing", async () => {
    const once = await edit(file.code);
    expect(await edit(once)).toBe(once);
  });
});

/** The files above, as they come back from each kind of edit the canvas makes. */
describe("what goes with what it was about, and what stays", () => {
  const FLOW = `flowchart TD
  %% the way in
  a[A] --> b[B]
  %% the store
  b --> c[C]
  %% loose ends
  c --> d[D]
  click b href "https://b.example"
  click c href "https://c.example"
  linkStyle 0 stroke:red
  linkStyle 1,2 stroke:green
`;

  it("drops a click with its node, keeps every comment, and renumbers link styles", async () => {
    const out = await edit(FLOW, remove("b"));
    expect(out).not.toContain("b.example");
    expect(out).toContain('click c href "https://c.example"');
    for (const text of ["%% the way in", "%% the store", "%% loose ends"]) {
      expect(out).toContain(text);
    }
    expect(below(out, "%% loose ends")).toBe("c --> d");
    expect(out).toContain("linkStyle 0 stroke:green");
    expect(out).not.toContain("stroke:red");
  });

  it("follows a node into a group, and out of one", async () => {
    const code = `flowchart TD
  subgraph g [G]
    %% about a
    a[A]
    b[B]
  end
  %% about c
  c[C]
  click a href "https://a.example"
`;
    const out = await edit(code, (g) => {
      g.nodes.find((n) => n.id === "a")!.parentId = undefined;
      g.nodes.find((n) => n.id === "c")!.parentId = "g";
    });
    expect(below(out, "%% about a")).toBe('a["A"]');
    expect(below(out, "%% about c")).toBe('c["C"]');
    expect(out).toContain('click a href "https://a.example"');
  });

  it("takes a direction out with its subgraph, and leaves the comment", async () => {
    const code = `flowchart TD
  subgraph g [G]
    %% across
    direction LR
    a[A]
  end
`;
    const out = await edit(code, (g) => {
      g.nodes = g.nodes.filter((n) => n.id !== "g");
      for (const n of g.nodes) n.parentId = undefined;
    });
    expect(out).not.toContain("direction");
    expect(out).toContain("%% across");
  });

  it("puts a comment back over the link it was over when two nodes have several", async () => {
    const code = `flowchart TD
  %% first
  a -->|1| b
  %% second
  a -->|2| b
`;
    const out = await edit(code, (g) => {
      g.edges[1].data!.label = "two";
    });
    expect(below(out, "%% first")).toBe('a -->|"1"| b');
    expect(below(out, "%% second")).toBe('a -->|"two"| b');
  });

  it("reads statements that share a line, and strings that run over several", async () => {
    const code = `graph TD; a["one
two"] --> b; click a href "https://a.example"
%% after
b --> c
`;
    const out = await edit(code);
    expect(out.startsWith("graph TD\n")).toBe(true);
    expect(out).toContain('click a href "https://a.example"');
    expect(below(out, "%% after")).toBe("b --> c");
  });

  it("leaves the comments behind when a part is copied, and takes the clicks", async () => {
    const out = await edit(FLOW, remove("a"), { comments: false });
    expect(out).not.toContain("%%");
    expect(out).toContain('click b href "https://b.example"');
  });

  it("does not mistake the layout lines at the end for comments", async () => {
    const code = `flowchart TD
  %% mine
  a --> b

%% graph:positions {"a":{"x":0,"y":0}}
%% archyne:edges {"a>b":[[1,2]]}
`;
    const out = await edit(code);
    expect(out).toContain("%% mine");
    expect(out).not.toMatch(/graph:positions|archyne:/);
  });

  it("declares a created participant again once the message that made it is gone", async () => {
    const code = `sequenceDiagram
  A->>B: hi
  create participant C
  B->>C: make
  destroy C
  C->>B: done
  participant D
  D->>A: bye
`;
    const kept = await edit(code);
    expect(below(kept, "create participant C")).toBe("B->>C: make");
    expect(below(kept, "destroy C")).toBe("C->>B: done");
    // Lanes keep their order: D is right of C, so it is declared after it.
    const order = (await parseDiagram(kept)).nodes.map((n) => n.id);
    expect(order).toEqual((await parseDiagram(code)).nodes.map((n) => n.id));

    const out = await edit(code, (g) => {
      const at = g.edges.findIndex((e) => e.data?.label === "make");
      const [gone] = g.edges.splice(at, 1);
      g.items = g.items!.filter((it) => it.kind !== "message" || it.edgeId !== gone.id);
    });
    expect(out).not.toContain("create");
    expect(out).toContain("participant C\n");
  });

  it("moves a note along with its state, and a lost one goes with it", async () => {
    const code = `stateDiagram-v2
  state S {
    a --> b
    note right of a : about a
  }
  c --> S
  note left of c : about c
`;
    const moved = await edit(code, (g) => {
      g.nodes.find((n) => n.id === "a")!.parentId = undefined;
    });
    expect(moved).toMatch(/\n {2}a\n {2}note right of a : about a\n/);
    const gone = await edit(code, remove("c"));
    expect(gone).not.toContain("about c");
    expect(gone).toContain("about a");
  });

  it("shortens an alignment to the services left, and drops it below two", async () => {
    const code = `architecture-beta
  service a(server)[A]
  service b(server)[B]
  service c(server)[C]
  align row a b c
`;
    expect(await edit(code, remove("b"))).toContain("align row a c");
    const one = await edit(code, (g) => (remove("a")(g), remove("b")(g)));
    expect(one).not.toContain("align");
  });

  it("drops a relationship's colours with the relationship", async () => {
    const code = `C4Context
  Person(p, "P")
  System(s, "S")
  Rel(p, s, "uses")
  UpdateRelStyle(p, s, $textColor="red")
  UpdateElementStyle(p, $bgColor="grey")
`;
    const out = await edit(code, (g) => {
      g.edges = [];
    });
    expect(out).not.toContain("UpdateRelStyle");
    expect(out).toContain("UpdateElementStyle(p");
  });

  it("follows a card to another column, and a branch that is renamed", async () => {
    const board = `kanban
  todo[Todo]
    %% this one
    a[Write]
    b[Read]
  done[Done]
`;
    const moved = await edit(board, (g) => {
      const card = g.nodes.find((n) => n.id === "k0.0")!;
      (card.data as { column: string }).column = "k1";
    });
    expect(below(moved, "%% this one")).toBe("a[Write]");
    expect(moved.indexOf("%% this one")).toBeGreaterThan(moved.indexOf("done[Done]"));
  });

  it("keeps the header's own words", async () => {
    expect(await edit("flowchart TD\n  a --> b\n")).toMatch(/^flowchart TD\n/);
    expect(await edit("stateDiagram\n  a --> b\n")).toMatch(/^stateDiagram\n/);
    expect(await edit("classDiagram-v2\n  class A\n")).toMatch(/^classDiagram-v2\n/);
    const turned = await edit("flowchart TD\n  a --> b\n", (g) => {
      g.direction = "LR";
    });
    expect(turned).toMatch(/^flowchart LR\n/);
  });

  it("changes a direction written in the file, and does not keep the old one", async () => {
    const code = "stateDiagram-v2\n  direction LR\n  a --> b\n";
    const out = await edit(code, (g) => {
      g.direction = "TB";
    });
    expect(out).not.toContain("direction LR");
    const other = await edit("stateDiagram-v2\n  direction TB\n  a --> b\n", (g) => {
      g.direction = "RL";
    });
    expect(other.match(/direction/g)).toHaveLength(1);
  });

  it("reads escaped characters as they were written, in every family", async () => {
    const files = [
      "sequenceDiagram\n  A->>B: one #59; two\n",
      "stateDiagram-v2\n  a : one #59; two\n",
      'erDiagram\n  A ||--|| B : "one #59; two"\n',
      'classDiagram\n  class A["one #59; two"]\n',
      'C4Context\n  Person(a, "one #59; two")\n',
      'requirementDiagram\n  requirement r {\n    text: "one #59; two"\n  }\n',
    ];
    for (const code of files) expect(await edit(code), code).toContain("one #59; two");
  });

  it("quotes the names that need it", async () => {
    for (const code of [
      'erDiagram\n  "Order line" ||--|| B : has\n',
      "classDiagram\n  class `Order line`\n  `Order line` --> B\n",
    ]) {
      expect((await parseDiagram(await edit(code))).nodes.map((n) => n.id).sort()).toEqual(
        (await parseDiagram(code)).nodes.map((n) => n.id).sort(),
      );
    }
  });

  it("is quick on a large file", async () => {
    const lines = Array.from({ length: 1500 }, (_, i) => `  %% ${i}\n  n${i} --> n${i + 1}`);
    const code = `flowchart TD\n${lines.join("\n")}\n`;
    const next = `flowchart TD\n${lines.map((l) => l.split("\n")[1]).join("\n")}\n`;
    const start = performance.now();
    const out = keepSource(code, next, "flowchart");
    expect(performance.now() - start).toBeLessThan(1500);
    expect(out).toBe(code);
  });
});
