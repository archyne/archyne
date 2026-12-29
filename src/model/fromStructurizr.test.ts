import { describe, expect, it } from "vitest";
import { parseDiagram } from "./diagram";
import { structurizrToMermaid } from "./fromStructurizr";
import { readStructurizr, type StElement, type StView } from "./structurizr";

import SHOP from "../../tests/fixtures/storefront.dsl?raw";

const path = (e: StElement): string =>
  `${e.parent ? `${path(e.parent)}/` : ""}${e.of ? "@" : ""}${e.name}`;
const saying = (v: StView) => ({
  elements: v.elements.map(path).sort(),
  relations: (v.steps.length ? v.steps : v.relations)
    .map((r) => `${path(r.from)} > ${path(r.to)} : ${r.descr}`)
    .sort(),
});
/** A brace ends its line in Structurizr; written here on one where it is short. */
const spread = (dsl: string) => dsl.replace(/\{ /g, "{\n").replace(/ \}/g, "\n}");
const views = (model: string, asked: string) =>
  readStructurizr(
    spread(`workspace {\nmodel {\n${model}\n}\nviews {\n${asked}\n}\n}`),
  ).views.map(saying);

/** What Structurizr's own library (6.2.4) puts in each view of the fixture. */
const OFFICIAL = [
  {
    elements: ["Customer", "Mail Service", "Shop"],
    relations: [
      "Customer > Shop : Visits",
      "Mail Service > Customer : Writes to",
      "Shop > Mail Service : Confirms through",
    ],
  },
  {
    elements: ["Customer", "Mail Service", "Shop/Orders", "Shop/Orders API", "Shop/Web Shop"],
    relations: [
      "Customer > Shop/Web Shop : Visits",
      "Shop/Orders API > Mail Service : Confirms through",
      "Shop/Orders API > Shop/Orders : Writes to",
      "Shop/Web Shop > Shop/Orders API : Fills",
    ],
  },
  {
    elements: [
      "Mail Service",
      "Shop/Orders",
      "Shop/Orders API/Cart",
      "Shop/Orders API/Checkout",
      "Shop/Web Shop",
    ],
    relations: [
      "Shop/Orders API/Cart > Shop/Orders API/Checkout : Hands over to",
      "Shop/Orders API/Checkout > Mail Service : Confirms through",
      "Shop/Orders API/Checkout > Shop/Orders : Writes to",
      "Shop/Web Shop > Shop/Orders API/Cart : Fills",
    ],
  },
  {
    elements: [
      "Shop/Orders",
      "Shop/Orders API/Cart",
      "Shop/Orders API/Checkout",
      "Shop/Web Shop",
    ],
    relations: [
      "Shop/Orders > Shop/Orders API/Checkout : Order number",
      "Shop/Orders API/Cart > Shop/Orders API/Checkout : Asks to pay",
      "Shop/Orders API/Checkout > Shop/Orders : Keeps the order",
      "Shop/Web Shop > Shop/Orders API/Cart : Adds a thing",
    ],
  },
  {
    elements: [
      "Customer's Computer",
      "Customer's Computer/@Web Shop",
      "Example Cloud",
      "Example Cloud/Database Server",
      "Example Cloud/Database Server/@Orders",
      "Example Cloud/Load Balancer",
      "Example Cloud/Server",
      "Example Cloud/Server/@Orders API",
    ],
    relations: [
      "Customer's Computer/@Web Shop > Example Cloud/Server/@Orders API : Fills",
      "Example Cloud/Load Balancer > Example Cloud/Server/@Orders API : Passes on to",
      "Example Cloud/Server/@Orders API > Example Cloud/Database Server/@Orders : Writes to",
    ],
  },
];

describe("what a Structurizr view holds", () => {
  it("is what Structurizr puts in it", () => {
    expect(readStructurizr(SHOP).views.map(saying)).toEqual(OFFICIAL);
  });

  it("is worked out for a file that asks for no views", () => {
    const w = readStructurizr(
      spread(`workspace {
        model {
          u = person "User"
          s = softwareSystem "S" { c = container "C" { k = component "K" } }
          u -> k "uses"
          deploymentEnvironment "Live" { deploymentNode "N" { containerInstance c } }
        }
      }`),
    );
    expect(w.views.map((v) => v.kind)).toEqual([
      "landscape",
      "context",
      "container",
      "component",
      "deployment",
    ]);
    expect(saying(w.views[2]).relations).toEqual(["User > S/C : uses"]);
  });

  it("follows names inside names, and `this`", () => {
    const [view] = views(
      `!identifiers hierarchical
       a = softwareSystem "A" { api = container "API" }
       b = softwareSystem "B" {
         api = container "API"
         db = container "DB" { api -> this "reads" }
       }
       a.api -> b.api "calls"`,
      `container b { include * }`,
    );
    expect(view.relations).toEqual(["A > B/API : calls", "B/API > B/DB : reads"]);
  });

  it("takes out what is excluded, and what follows from it", () => {
    const model = `softwareSystem "A" { a = container "A1" }
       softwareSystem "B" { b = container "B1" }
       r = a -> b "uses"`;
    const [without, only] = views(
      model,
      `systemLandscape one {
         include *
         exclude r
       }
       systemLandscape two {
         include *
         exclude *->*
         include r
       }`,
    );
    expect(without).toEqual({ elements: ["A", "B"], relations: [] });
    expect(only.relations).toEqual(["A > B : uses"]);
  });

  it("chooses by tag, by parent and by what is next to something", () => {
    const model = `a = softwareSystem "A" "" "Old"
       b = softwareSystem "B"
       c = softwareSystem "C"
       a -> b
       b -> c`;
    const elements = (what: string) =>
      views(model, `systemLandscape { include ${what} }`)[0].elements;
    expect(elements(`element.tag==Old`)).toEqual(["A"]);
    expect(elements(`"element.tag!=Old && element.type==SoftwareSystem"`)).toEqual(["B", "C"]);
    expect(elements(`""`)).toEqual([]);
    expect(elements(`->b`)).toEqual(["A", "B"]);
    expect(elements(`->b->`)).toEqual(["A", "B", "C"]);
  });

  it("keeps the copies of a system apart in a deployment", () => {
    const [view] = views(
      `s = softwareSystem "S" {
         db = container "DB"
         api = container "API" { -> db "uses" }
       }
       deploymentEnvironment "Live" {
         one = deploymentGroup "One"
         two = deploymentGroup "Two"
         deploymentNode "N1" {
           containerInstance api one
           containerInstance db one
         }
         deploymentNode "N2" {
           containerInstance api two
           containerInstance db two
         }
       }`,
      `deployment s "Live" {\ninclude *\n}`,
    );
    expect(view.relations).toEqual(["N1/@API > N1/@DB : uses", "N2/@API > N2/@DB : uses"]);
  });

  it("puts something in between where a deployment has it", () => {
    const [view] = views(
      `s = softwareSystem "S" {
         ui = container "UI"
         api = container "API"
         ui -> api "asks"
       }
       deploymentEnvironment "Live" {
         lb = infrastructureNode "LB"
         deploymentNode "N" {
           containerInstance ui
           containerInstance api
         }
         ui -/> api {
           ui -> lb
           lb -> api "passes on"
         }
       }`,
      `deployment * "Live" {\ninclude *\n}`,
    );
    expect(view.relations).toEqual(["LB > N/@API : passes on", "N/@UI > LB : asks"]);
  });

  it("knows a kind the file makes up, and an arrow", () => {
    const w = readStructurizr(
      `workspace {
        model {
          archetypes {
            service = container {
              technology "Go"
              tags "Service"
            }
            https = -> {
              technology "HTTPS"
            }
          }
          s = softwareSystem "S" {
            a = service "A"
            b = service "B" "" "Rust"
            a --https-> b "calls"
          }
        }
      }`,
    );
    const named = (n: string) => w.elements.find((e) => e.name === n)!;
    expect([named("A").techn, named("B").techn]).toEqual(["Go", "Rust"]);
    expect(named("A").tags).toContain("Service");
    expect(w.relations[0]).toMatchObject({ descr: "calls", techn: "HTTPS" });
  });
});

describe("reading the text", () => {
  it("passes over comments, and joins lines and constants", () => {
    const { elements } = readStructurizr(
      [
        "/* one",
        "   two */",
        "workspace {",
        '  !const WHO "World"',
        "  # a comment that ends in a \\",
        "  model {",
        '    // person "Nobody"',
        "    person \\",
        '      "Hello ${WHO}" \\',
        '      "Says \\"hello\\""',
        "  }",
        "}",
      ].join("\n"),
    );
    expect(elements.map((e) => [e.name, e.descr])).toEqual([["Hello World", 'Says "hello"']]);
  });

  it("counts what it names and does not hold", () => {
    const r = structurizrToMermaid(
      `workspace {\nmodel {\n!include people.dsl\nperson "A"\n}\n}`,
    );
    expect(r).toMatchObject({ nodes: 1, dropped: 1 });
  });

  it("refuses a part of a workspace, and one with nothing to draw", () => {
    expect(() => structurizrToMermaid(`person "A"`)).toThrow(/no workspace/);
    expect(() => structurizrToMermaid(`workspace {\n}`)).toThrow(/no views/);
    expect(() => structurizrToMermaid(`workspace {\n!include all.dsl\n}`)).toThrow(
      /other files/,
    );
  });
});

describe("Structurizr into C4", () => {
  it("offers its views as pages, and opens each again in Mermaid", async () => {
    const { pages } = structurizrToMermaid(SHOP);
    expect(pages).toEqual([
      "System Context – Shop",
      "Containers – Shop",
      "Components – Orders API",
      "Buying something",
      "Deployment – Shop – Live",
    ]);
    for (let page = 0; page < pages.length; page++)
      for (const as of structurizrToMermaid(SHOP, undefined, page).families) {
        const { code, nodes, edges } = structurizrToMermaid(SHOP, as, page);
        const back = await parseDiagram(code);
        expect([pages[page], back.nodes.length, back.edges.length]).toEqual([
          pages[page],
          nodes,
          edges,
        ]);
      }
  });

  it("says what each thing is, where it stands and where it leads", () => {
    const { code } = structurizrToMermaid(SHOP, undefined, 1);
    expect(code).toContain(`C4Container\n  title Containers – Shop`);
    expect(code).toContain(`System_Boundary(shop, "Shop") {`);
    expect(code).toContain(
      `    Container(web, "Web Shop", "React", "What customers see.", $link="https://example.com/shop")`,
    );
    expect(code).toContain(`    ContainerDb(db, "Orders", "PostgreSQL", "Every order.")`);
    expect(code).toContain(`  System_Ext(mail, "Mail Service", "Sends letters.")`);
    expect(code).toContain(`Rel(customer, web, "Visits", "HTTPS")`);
  });

  it("draws the machines a deployment is on, and how many", () => {
    const { code } = structurizrToMermaid(SHOP, undefined, 4);
    expect(code).toContain(`C4Deployment`);
    expect(code).toContain(`    Deployment_Node(Server, "Server (x4)", "Ubuntu") {`);
    expect(code).toContain(
      `      Container(apiLive, "Orders API", "Node.js", "Takes orders.")`,
    );
  });

  it("reads the steps as a sequence too, the answers going back", () => {
    const drawn = structurizrToMermaid(SHOP, "sequence", 3);
    expect(drawn.families).toEqual(["c4", "sequence"]);
    expect(drawn.code).toMatch(/^sequenceDiagram/);
    expect(drawn.code).toContain("autonumber");
    expect(drawn.code).toContain("checkout->>db: Keeps the order");
    expect(drawn.code).toContain("db-->>checkout: Order number");
    // Asked of a view that is not one, it is not.
    expect(structurizrToMermaid(SHOP, "sequence", 0).code).toMatch(/^C4Context/);
  });

  it("tells views with the same title apart", () => {
    const { pages } = structurizrToMermaid(
      `workspace {\nmodel {\nperson "A"\n}\nviews {\nsystemLandscape one {\ninclude *\n}\nsystemLandscape two {\ninclude *\n}\n}\n}`,
    );
    expect(pages).toEqual(["System Landscape (one)", "System Landscape (two)"]);
  });

  it("keeps the groups", () => {
    const { code } = structurizrToMermaid(
      `workspace {\nmodel {\ngroup "Head office" {\ngroup "Sales" {\nperson "A"\n}\nperson "B"\n}\n}\n}`,
    );
    expect(code).toContain(`Boundary(Head_office, "Head office", "Group") {`);
    expect(code).toContain(`    Boundary(Sales, "Sales", "Group") {`);
  });
});
