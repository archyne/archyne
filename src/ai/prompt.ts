import type { DiagramKind } from "../model/types";
import type { AiRequest, ChatMessage } from "./types";

/**
 * The system instructions, sent as-is every turn. Kept to a few short
 * paragraphs: the models Archyne targets are sized to run on an ordinary
 * machine — they have room for a short brief, not for an essay. The forms are
 * shown rather than described, by the worked exchange in `EXAMPLES`.
 */
const SYSTEM = `You draft Mermaid diagrams for the user of a local diagram editor. Reply with Mermaid code only: no prose, no code fences, no "here is". The first line must be a header for the kind of diagram asked of you. The user is looking at a diagram that is already written — shown below — and describes a change to it; edit what is there rather than rewriting from scratch, and keep ids the text refers to. The editor lays the diagram out itself, so say nothing about positions and write no %% graph comments.

Keep the icons and colours already in the document. Colour and icons have their own lines and forms, never brackets or arrows: use the forms the first exchange uses, and to colour something add a style or classDef line rather than changing the node.

House style, which the editor also enforces after you: give a step a shape that says what it is — a decision is {"..."}, a start or end is (["..."]), an input or output is [/"..."/] — and name nodes with short ids and quoted labels. Do not draw a node that only repeats its neighbour, and do not leave a diagram as one unbroken chain when a branch is what the request describes.

The first exchange is an example of the forms to use. It is not about the user's diagram: carry none of its nodes, labels or colours into your answer.`;

/**
 * One worked exchange per family — a document, a request, the edited answer —
 * sent ahead of the real turn as a previous conversation.
 *
 * Measured on the 1.5B model, a brief that only *describes* styling gets none
 * of it right: asked to colour a node it wrote `done{"Done"}[green]` or
 * `done(color:red)`, asked for an icon `db(@{icon: "database"})`, and an ER
 * relationship came back as `CUSTOMER--(ORDER)` — syntax it had to invent,
 * never having been shown any. Shown an example inside the brief instead, the
 * 3B wrote the forms correctly but pasted the example's *content* into its
 * answers: the example flowchart into an empty document, a `style` line for a
 * node that only existed in the example. As an exchange the example teaches
 * the operation — this document, this request, this edit — rather than a
 * picture to copy.
 *
 * Each one is on a subject far from anything a test asks (tickets, books, a
 * kitchen), so that a good answer cannot be the example recited back, and
 * `prompt.test.ts` parses both sides of every one: an example that does not
 * parse would teach the very mistake it is here to prevent. Sequence,
 * architecture and C4 nodes cannot ask for a colour in this editor, so their
 * exchanges show what those families can carry instead.
 */
export const EXAMPLES: Record<
  DiagramKind,
  {
    document: string;
    request: string;
    answer: string;
    /** Names only this exchange uses; see `echoesExample` in generate.ts. */
    marks: string[];
  }
> = {
  flowchart: {
    document: `flowchart TD
  a(["Ticket opened"]) --> b["Triage"]
  b --> s[("Ticket store")]
  s --> c(["Closed"])`,
    request:
      "send urgent tickets to on-call first, colour that step orange, and give the store a database icon",
    answer: `flowchart TD
  a(["Ticket opened"]) --> u{"Urgent?"}
  u -- yes --> p["Page on-call"]
  u -- no --> b["Triage"]
  p --> b
  b --> s
  s@{ icon: "carbon:data-base", label: "Ticket store", pos: "t" }
  s --> c(["Closed"])
  style p fill:#f97316,color:#fff`,
    marks: ["Ticket", "on-call", "Triage"],
  },
  state: {
    document: `stateDiagram-v2
  [*] --> Draft
  Draft --> Published : publish
  Published --> [*]`,
    request: "add an Archived state after Published, and colour it grey",
    answer: `stateDiagram-v2
  [*] --> Draft
  Draft --> Published : publish
  Published --> Archived : archive
  Archived --> [*]
  classDef old fill:#9ca3af,color:#fff
  class Archived old`,
    marks: ["Draft", "Published", "Archived"],
  },
  er: {
    document: `erDiagram
  AUTHOR {
    int id PK
    string name
  }`,
    request: "an author writes many books",
    answer: `erDiagram
  AUTHOR {
    int id PK
    string name
  }
  BOOK {
    int id PK
    int author_id FK
    string title
  }
  AUTHOR ||--o{ BOOK : "writes"`,
    marks: ["AUTHOR", "BOOK"],
  },
  class: {
    document: `classDiagram
  class Library {
    +string name
  }`,
    request: "a library holds many books; colour Book blue",
    answer: `classDiagram
  class Library {
    +string name
  }
  class Book {
    +string title
    +borrow() bool
  }
  Library "1" --> "*" Book : holds
  style Book fill:#3b82f6,color:#fff`,
    marks: ["Library"],
  },
  sequence: {
    document: `sequenceDiagram
  actor C as Customer
  participant K as Kitchen
  C->>K: order a pizza`,
    request: "the kitchen confirms the order, and note that it bakes for ten minutes",
    answer: `sequenceDiagram
  actor C as Customer
  participant K as Kitchen
  C->>K: order a pizza
  K-->>C: order confirmed
  Note right of K: bakes for ten minutes`,
    marks: ["Kitchen", "pizza"],
  },
  architecture: {
    document: `architecture-beta
  group app(cloud)[App]
  service api(server)[API] in app`,
    request: "add a database the API writes to",
    answer: `architecture-beta
  group app(cloud)[App]
  service api(server)[API] in app
  service store(database)[Store] in app
  api:R --> L:store`,
    marks: ["Store"],
  },
  c4: {
    document: `C4Context
  title Library
  Person(reader, "Reader")
  System(lib, "Catalogue")
  Rel(reader, lib, "Searches")`,
    request: "the catalogue sends reminders through an external mail service",
    answer: `C4Context
  title Library
  Person(reader, "Reader")
  System(lib, "Catalogue")
  System_Ext(mail, "Mail service")
  Rel(reader, lib, "Searches")
  Rel(lib, mail, "Sends reminders via")`,
    marks: ["Catalogue", "Reader"],
  },
  requirement: {
    document: `requirementDiagram
  requirement brew_time {
    id: "K-1"
    text: "The kettle shall boil one litre in under three minutes."
    risk: medium
    verifymethod: test
  }
  element heater {
    type: "block"
  }
  heater - satisfies -> brew_time`,
    request: "add a derived safety requirement for automatic shut-off, verified by a test case",
    answer: `requirementDiagram
  requirement brew_time {
    id: "K-1"
    text: "The kettle shall boil one litre in under three minutes."
    risk: medium
    verifymethod: test
  }
  functionalRequirement auto_off {
    id: "K-2"
    text: "The kettle shall switch off when it boils dry."
    risk: high
    verifymethod: test
  }
  element heater {
    type: "block"
  }
  element dry_boil_test {
    type: "test case"
  }
  heater - satisfies -> brew_time
  auto_off - derives -> brew_time
  dry_boil_test - verifies -> auto_off`,
    marks: ["brew_time", "heater"],
  },
  mindmap: {
    document: `mindmap
  root((Garden))
    Vegetables
      Tomatoes
      Beans
    Flowers`,
    request: "add herbs with basil and mint, and make the vegetables a rounded box",
    answer: `mindmap
  root((Garden))
    veg("Vegetables")
      Tomatoes
      Beans
    Flowers
    Herbs
      Basil
      Mint`,
    marks: ["Garden", "Tomatoes"],
  },
  timeline: {
    document: `timeline
  title Kitchen renovation
  section Planning
    March : Measure : Pick tiles
  section Works
    April : Demolition`,
    request: "add plumbing in April and a May handover period",
    answer: `timeline
  title Kitchen renovation
  section Planning
    March : Measure : Pick tiles
  section Works
    April : Demolition : Plumbing
    May : Handover`,
    marks: ["Kitchen renovation", "Pick tiles"],
  },
  kanban: {
    document: `kanban
  Todo
    [Order paint]
  Doing
    [Strip wallpaper]@{ assigned: 'Ana' }
  Done`,
    request: "add sanding as high priority, and move the wallpaper to done",
    answer: `kanban
  Todo
    [Order paint]
    [Sand the walls]@{ priority: 'High' }
  Doing
  Done
    [Strip wallpaper]@{ assigned: 'Ana' }`,
    marks: ["Order paint", "Strip wallpaper"],
  },
  sankey: {
    document: `sankey-beta
Salary,Budget,3000
Budget,Rent,1200
Budget,Food,500`,
    request: "add 300 of savings out of the budget",
    answer: `sankey-beta
Salary,Budget,3000
Budget,Rent,1200
Budget,Food,500
Budget,Savings,300`,
    marks: ["Salary", "Rent"],
  },
  gitgraph: {
    document: `gitGraph
  commit id: "init"
  branch feature
  checkout feature
  commit id: "login"`,
    request: "merge the feature into main and tag it v1",
    answer: `gitGraph
  commit id: "init"
  branch feature
  checkout feature
  commit id: "login"
  checkout main
  merge feature tag: "v1"`,
    marks: ["init", "login"],
  },
  block: {
    document: `block-beta
  columns 2
  web["Web app"] api["API"]
  web --> api`,
    request: "add a database under the API, linked from it",
    answer: `block-beta
  columns 2
  web["Web app"] api["API"]
  space db[("Database")]
  web --> api
  api --> db`,
    marks: ["Web app", "API"],
  },
  usecase: {
    document: `usecase-beta
  actor Student
  Enrol(Enrol in a course)
  Student --> Enrol`,
    request: "add a teacher who grades, and make enrolling include paying",
    answer: `usecase-beta
  actor Student, Teacher
  Enrol(Enrol in a course)
  Grade(Grade work)
  Pay(Pay the fee)
  Student --> Enrol
  Teacher --> Grade
  Enrol ..>:include Pay`,
    marks: ["Student", "Enrol in a course"],
  },
  swimlane: {
    document: `swimlane-beta
  subgraph sales[Sales]
    quote[Write a quote]
  end
  subgraph legal[Legal]
    review[Review terms]
  end
  quote --> review`,
    request: "after legal, the customer signs",
    answer: `swimlane-beta
  subgraph sales[Sales]
    quote[Write a quote]
  end
  subgraph legal[Legal]
    review[Review terms]
  end
  subgraph customer[Customer]
    sign[Sign]
  end
  quote --> review
  review --> sign`,
    marks: ["Write a quote", "Review terms"],
  },
  ishikawa: {
    document: `ishikawa-beta
  Slow checkout
    Software
      Payment provider timeouts
    People
      Untrained cashiers`,
    request: "add a hardware category with old card readers",
    answer: `ishikawa-beta
  Slow checkout
    Software
      Payment provider timeouts
    People
      Untrained cashiers
    Hardware
      Old card readers`,
    marks: ["Slow checkout", "Payment provider timeouts"],
  },
  eventmodeling: {
    document: `eventmodeling
  tf 01 ui Catalogue
  tf 02 cmd BorrowBook
  tf 03 evt BookBorrowed`,
    request: "add a read model of the loans after the event, and a screen showing it",
    answer: `eventmodeling
  tf 01 ui Catalogue
  tf 02 cmd BorrowBook
  tf 03 evt BookBorrowed
  tf 04 rmo Loans
  tf 05 ui MyLoans`,
    marks: ["Catalogue", "BookBorrowed"],
  },
  gantt: {
    document: `gantt
  dateFormat YYYY-MM-DD
  section Kitchen
    Strip out :k1, 2026-03-02, 3d
    Plumbing :k2, after k1, 4d`,
    request: "add tiling after the plumbing, two days, and mark it critical",
    answer: `gantt
  dateFormat YYYY-MM-DD
  section Kitchen
    Strip out :k1, 2026-03-02, 3d
    Plumbing :k2, after k1, 4d
    Tiling :crit, k3, after k2, 2d`,
    marks: ["Strip out", "Plumbing"],
  },
  wardley: {
    document: `wardley-beta
  anchor Reader [0.95, 0.50]
  component Library [0.70, 0.40]
  component Catalogue [0.50, 0.60]
  Reader -> Library
  Library -> Catalogue`,
    request: "add shelving under the library, quite commoditised",
    answer: `wardley-beta
  anchor Reader [0.95, 0.50]
  component Library [0.70, 0.40]
  component Catalogue [0.50, 0.60]
  component Shelving [0.40, 0.85]
  Reader -> Library
  Library -> Catalogue
  Library -> Shelving`,
    marks: ["Reader", "Catalogue"],
  },
  quadrant: {
    document: `quadrantChart
  title Reading list
  x-axis Short --> Long
  y-axis Light --> Deep
  Essays: [0.2, 0.7]
  Novels: [0.8, 0.4]`,
    request: "add a long, deep history book",
    answer: `quadrantChart
  title Reading list
  x-axis Short --> Long
  y-axis Light --> Deep
  Essays: [0.2, 0.7]
  Novels: [0.8, 0.4]
  History: [0.85, 0.9]`,
    marks: ["Essays", "Novels"],
  },
  packet: {
    document: `packet-beta
  title Sensor frame
  0-7: "Kind"
  8-15: "Length"`,
    request: "add a 16-bit reading after the length",
    answer: `packet-beta
  title Sensor frame
  0-7: "Kind"
  8-15: "Length"
  16-31: "Reading"`,
    marks: ["Kind", "Length"],
  },
  treemap: {
    document: `treemap-beta
"Garden"
    "Roses": 12
    "Tulips": 30`,
    request: "add a vegetable patch section with 20 carrots",
    answer: `treemap-beta
"Garden"
    "Roses": 12
    "Tulips": 30
"Vegetable patch"
    "Carrots": 20`,
    marks: ["Roses", "Tulips"],
  },
  treeview: {
    document: `treeView-beta
  recipes/
    soups/
      leek.md
    bread.md`,
    request: "add a tomato soup recipe",
    answer: `treeView-beta
  recipes/
    soups/
      leek.md
      tomato.md
    bread.md`,
    marks: ["leek.md", "bread.md"],
  },
  venn: {
    document: `venn-beta
  set Tea: 10
  set Coffee: 12`,
    request: "add the people who drink both, about four",
    answer: `venn-beta
  set Tea: 10
  set Coffee: 12
  union Tea,Coffee ["Both"]: 4`,
    marks: ["Tea", "Coffee"],
  },
  cynefin: {
    document: `cynefin-beta
  complex
    "Choosing a garden layout"
  clear
    "Watering"`,
    request: "add pest control to complicated",
    answer: `cynefin-beta
  complex
    "Choosing a garden layout"
  clear
    "Watering"
  complicated
    "Pest control"`,
    marks: ["Choosing a garden layout", "Watering"],
  },
  agentflow: {
    document: `agentflow LR
  order[/Order comes in/] --> check{In stock?}
  check -->|yes| pack(Pack it)`,
    request: "when it is not in stock, look it up with the supplier tool",
    answer: `agentflow LR
  order[/Order comes in/] --> check{In stock?}
  check -->|yes| pack(Pack it)
  check -->|no| supplier[[Ask the supplier]]`,
    marks: ["Order comes in", "Pack it"],
  },
  railroad: {
    document: `railroad-beta
  greeting = choice(terminal("hi"), terminal("hello"));`,
    request: "add a rule for a farewell: bye or goodbye",
    answer: `railroad-beta
  greeting = choice(terminal("hi"), terminal("hello"));
  farewell = choice(terminal("bye"), terminal("goodbye"));`,
    marks: ["greeting", "hello"],
  },
  pie: {
    document: `pie
  title Garden
  "Roses" : 12
  "Tulips" : 30`,
    request: "add daisies, twenty of them",
    answer: `pie
  title Garden
  "Roses" : 12
  "Tulips" : 30
  "Daisies" : 20`,
    marks: ["Roses", "Tulips"],
  },
  xychart: {
    document: `xychart-beta
  title "Visitors"
  x-axis [Mon, Tue, Wed]
  bar "Visits" [120, 150, 90]`,
    request: "add Thursday with 200 visits",
    answer: `xychart-beta
  title "Visitors"
  x-axis [Mon, Tue, Wed, Thu]
  bar "Visits" [120, 150, 90, 200]`,
    marks: ["Mon", "Visits"],
  },
  radar: {
    document: `radar-beta
  axis q["Quality"], p["Price"], s["Speed"]
  curve a["Ours"]{8, 6, 7}
  max 10`,
    request: "add a competitor scoring 6, 8 and 5",
    answer: `radar-beta
  axis q["Quality"], p["Price"], s["Speed"]
  curve a["Ours"]{8, 6, 7}
  curve b["Competitor"]{6, 8, 5}
  max 10`,
    marks: ["Quality", "Ours"],
  },
  journey: {
    document: `journey
  title Checking in
  section Arrive
    Find the desk: 3: Guest
    Queue: 2: Guest`,
    request: "add getting the key, which goes well",
    answer: `journey
  title Checking in
  section Arrive
    Find the desk: 3: Guest
    Queue: 2: Guest
    Get the key: 5: Guest`,
    marks: ["Find the desk", "Queue"],
  },
};

/**
 * The line that tells the model what to change, every turn. Exported because
 * the stub provider reads the user's request out of the same envelope.
 */
export const EDIT_LABEL = "Change it so that:";

/**
 * What the orchestrator appends when an answer did not parse, to ask for
 * another draw. The stub provider recognises the phrase to *fail its next
 * attempt or not*; a real model reads it as an instruction.
 */
export const RETRY_FEEDBACK = ({ kind, error }: { kind: string; error: string }): string =>
  `That last answer did not parse as valid Mermaid (${error}). Reply again with only valid Mermaid, starting from a ${kind} header.`;

/**
 * What the orchestrator appends when an answer parsed but changed nothing:
 * a model that echoes the document has missed the point of the turn.
 */
export const UNCHANGED_FEEDBACK =
  "That last answer was exactly the diagram already there. Reply again with an actual change to it, still valid Mermaid.";

/**
 * What the orchestrator appends when an answer edited the worked example
 * rather than the user's document — the example is the earlier exchange, and
 * a small model sometimes picks up the wrong diagram to change.
 */
export const EXAMPLE_FEEDBACK =
  "That last answer changed the example from earlier in this conversation, not the user's diagram. Start again from the user's diagram, shown in their last message, and change that.";

/**
 * The turn sent to the model for one generation attempt.
 *
 * The whole picture is in the last user message — the open document — so the
 * model sees what a person preparing the prompt sees, and the retry feedback
 * lands on the same message the request lives in. The family's worked
 * exchange (see `EXAMPLES`) goes before it, as an earlier turn.
 */
export function buildChat(request: AiRequest, feedback?: string): ChatMessage[] {
  const shot = EXAMPLES[request.kind];
  const user = turn(request.kind, request.code, request.request);
  return [
    { role: "system", content: SYSTEM },
    { role: "user", content: turn(request.kind, shot.document, shot.request) },
    { role: "assistant", content: shot.answer },
    { role: "user", content: feedback ? `${user}\n\n${feedback}` : user },
  ];
}

/** One request in the envelope the model is shown, example or real. */
function turn(kind: DiagramKind, code: string, request: string): string {
  return [
    `The open document is a ${kind}. It looks like this:`,
    "",
    code.trim() || "(the diagram is empty)",
    "",
    EDIT_LABEL,
    request,
  ].join("\n");
}
