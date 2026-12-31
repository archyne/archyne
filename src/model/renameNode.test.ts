import { describe, expect, it } from "vitest";
import { renameNode } from "./renameNode";

const renamed = async (code: string, from: string, to: string) => {
  const done = await renameNode(code, from, to);
  return "code" in done ? done.code : done.problem;
};

/** The file of issue #235, with what people add to one. */
const SHOP = `erDiagram
    %% ENTITY1 is the old one
    ENTITY1["A"] {
        string ENTITY1 PK "ENTITY1 key"
        string price
    }
    ENTITY2["ENTITY1"] {
        string idB PK
    }

    ENTITY1 ||--o{ ENTITY2 : "ENTITY1 has"
    ENTITY2 }o..o| ENTITY1 : ENTITY1
    ENTITY1 ||--|| ENTITY1 : ""
`;

describe("an entity renamed", () => {
  it("is renamed in every statement, and nowhere else", async () => {
    expect(await renamed(SHOP, "ENTITY1", "ORDER")).toBe(`erDiagram
    %% ENTITY1 is the old one
    ORDER["A"] {
        string ENTITY1 PK "ENTITY1 key"
        string price
    }
    ENTITY2["ENTITY1"] {
        string idB PK
    }

    ORDER ||--o{ ENTITY2 : "ENTITY1 has"
    ENTITY2 }o..o| ORDER : ENTITY1
    ORDER ||--|| ORDER : ""
`);
  });

  it("is renamed where a class, a style and a group say it", async () => {
    const code = (n: string) => `erDiagram
  direction LR
  classDef hot fill:#f00
  subgraph A1 [A]
    ${n}:::hot
    B
  end
  ${n}:::hot ||--|| B:::hot : ""
  ${n} one or more to zero or more B : A
  class B,${n} hot
  style ${n} stroke:#00f
`;
    expect(await renamed(code("A"), "A", "Città")).toBe(code("Città"));
  });

  it("is renamed however tightly it is written", async () => {
    expect(await renamed('erDiagram A||--o{B:"A to B"\nB}|..|{A:x\n', "A", "Z")).toBe(
      'erDiagram Z||--o{B:"A to B"\nB}|..|{Z:x\n',
    );
    expect(await renamed("erDiagram\n  A||--o{B:x\n", "B", "Z")).toBe(
      "erDiagram\n  A||--o{Z:x\n",
    );
  });

  it("goes on being shown under an alias that was spelled like its name", async () => {
    expect(await renamed('erDiagram\n  A["A"]\n  B\n', "A", "Z")).toBe(
      'erDiagram\n  Z["A"]\n  B\n',
    );
  });

  it("keeps the places and the bends that were its own", async () => {
    const code = (n: string) => `erDiagram
  ${n} ||--|| B : x
  ${n} ||--|| B : y

%% graph:positions {"${n}":{"x":1,"y":2},"B":{"x":300,"y":2}}
%% graph:waypoints {"${n}>B":[{"x":5,"y":6}],"${n}>B#1":[{"x":7,"y":8}]}
`;
    expect(await renamed(code("A"), "A", "Z")).toBe(code("Z"));
  });

  it("goes in quotes when it is more than a word, or a word of the syntax", async () => {
    const code = (n: string) => `erDiagram\n  ${n} ||--|| B : x\n  ${n} {\n    int id\n  }\n`;
    for (const to of ["Order line", "a.b", "1st", "class", "end", "to", "(x)"]) {
      expect(await renamed(code("A"), "A", to)).toBe(code(`"${to}"`));
      expect(await renamed(code(`"${to}"`), to, "A")).toBe(code('"A"'));
    }
  });

  it("is not given a name that is another's, or none Mermaid reads", async () => {
    const code = "erDiagram\n  subgraph G\n    A\n  end\n  A ||--|| B : x\n";
    expect(await renamed(code, "A", "B")).toBe("taken");
    expect(await renamed(code, "A", "G")).toBe("taken");
    for (const to of ['a"b', "a%b", "a\\b"])
      expect(await renamed(code, "A", to)).toBe("refused");
  });

  it("is not given a name in quotes where a style has no room for them", async () => {
    const code = "erDiagram\n  A ||--|| B : x\n  style A fill:#f00\n";
    expect(await renamed(code, "A", "Order line")).toBe("refused");
    expect(await renamed(code, "B", "Order line")).toContain('"Order line" : x');
  });

  it("is told from the title and the description, and keeps the front matter", async () => {
    const code = (n: string) => `---
title: A
---
erDiagram
  accTitle: A
  accDescr {
    A and B
  }
  ${n} ||--|| B : x
`;
    expect(await renamed(code("A"), "A", "Z")).toBe(code("Z"));
  });

  it("reads the line ends of Windows", async () => {
    const code = (n: string) =>
      `erDiagram\r\n  ${n} {\r\n    int A\r\n  }\r\n  ${n} ||--|| B : x\r\n`;
    expect(await renamed(code("A"), "A", "Z")).toBe(code("Z").replaceAll("\r\n", "\n"));
  });
});

describe("a class renamed", () => {
  it("is renamed in every statement, and nowhere else", async () => {
    const code = (n: string) => `classDiagram
  %% A is the base
  class ${n}["A shop"] {
    +A other
    +sell(A a) A
  }
  class ${n}:::hot
  namespace Shop {
    class B~A~
  }
  ${n} <|-- B : A has
  B "1" *-- "A" ${n}
  ${n}..>C
  ${n} : +int A
  <<interface>> ${n}
  note for ${n} "A note on A"
  link ${n} "https://example.com/A"
  cssClass "B,${n}" hot
  style ${n} fill:#fff
  classDef hot fill:#f00
`;
    expect(await renamed(code("A"), "A", "Order")).toBe(code("Order"));
  });

  it("goes in backticks when it is more than a word", async () => {
    const code = (n: string) =>
      `classDiagram\n  class ${n} {\n    +int x\n  }\n  ${n} <|-- B\n`;
    expect(await renamed(code("A"), "A", "Order line")).toBe(code("`Order line`"));
    expect(await renamed(code("`Order line`"), "Order line", "A-1")).toBe(code("A-1"));
    expect(await renamed(code("A"), "A", "B")).toBe("taken");
    expect(await renamed(code("A"), "A", "a`b")).toBe("refused");
  });

  it("is told from one whose name holds its own", async () => {
    expect(await renamed("classDiagram\n  A-1 <|-- A\n  A --> AB\n", "A", "Z")).toBe(
      "classDiagram\n  A-1 <|-- Z\n  Z --> AB\n",
    );
  });
});

describe("a participant renamed", () => {
  it("is renamed in every statement, and nowhere else", async () => {
    const code = (n: string) => `sequenceDiagram
  title A and B
  box A
    participant ${n} as A shop
    actor B
  end
  ${n}->>+B: A says A->>B
  loop A
    B-->>-${n}: hi
  end
  Note over ${n},B: A note
  note right of ${n}: A
  activate ${n}
  ${n}-)B: x
  deactivate ${n}
  create participant C
  ${n}->>C: x
  links ${n}: {"A": "https://example.com/A"}
`;
    expect(await renamed(code("A"), "A", "Shop")).toBe(code("Shop"));
    // Mermaid reads the alias as more of a name that has a space in it.
    expect(await renamed(code("A"), "A", "The shop")).toBe("refused");
    expect(await renamed(code("A"), "A", "C")).toBe("taken");
    expect(await renamed(code("A"), "A", "x: y")).toBe("refused");
  });
});

it("a participant is given a name of two words, and another back", async () => {
  const code = (n: string) =>
    `sequenceDiagram\n  ${n}->>B: hi\n  Note over ${n},B: A\n  B->>+${n}: x\n  deactivate ${n}\n`;
  expect(await renamed(code("A"), "A", "The shop")).toBe(code("The shop"));
  expect(await renamed(code("The shop"), "The shop", "A")).toBe(code("A"));
});

describe("an actor or a use case renamed", () => {
  it("is renamed in every statement, and nowhere else", async () => {
    const code = (n: string, u: string) => `usecase-beta
  actor ${n}(A person), B
  systemBoundary shop[A shop]
    ${u}(U the first)
    V[Check A out]
  end
  ${n} --> ${u}
  B -- "A or U" --> ${u}
  ${u} ..>:include V
  note for ${u} "U and A"
  classDef hot fill:#f00
  class ${n},${u} hot
  style ${u} stroke:#00f
`;
    expect(await renamed(code("A", "U"), "A", "Buyer")).toBe(code("Buyer", "U"));
    expect(await renamed(code("A", "U"), "U", "Browse")).toBe(code("A", "Browse"));
    expect(await renamed(code("A", "U"), "A", "V")).toBe("taken");
  });
});
